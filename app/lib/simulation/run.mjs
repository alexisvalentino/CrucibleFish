import { randomUUID } from "node:crypto";
import { validateStartupInput } from "../brief.mjs";
import { DEFAULT_JOB_MODELS } from "../budget/model-prices.mjs";
import { normalizeEvidence, extractEvidence, evidenceCoverage } from "./evidence.mjs";
import { deriveSegments } from "./segments.mjs";
import { generatePersonas } from "./personas.mjs";
import { aggregateReplicate, reactPersonas } from "./reactions.mjs";
import { decideVerdict } from "./verdict.mjs";
import { resolveSimulationPreset } from "./presets.mjs";
import { summarizeTrendSeries } from "./trends.mjs";
import { estimatedFirecrawlCredits, planEvidenceSearches } from "./sources.mjs";
import { buildRealWorldTestPlan } from "./lifecycle.mjs";

export const SIMULATION_SCHEMA_VERSION = 1;
export const SIMULATION_RULES_VERSION = "2026-12-03";

const tokenEstimate = (value) => Math.ceil(Buffer.byteLength(typeof value === "string" ? value : JSON.stringify(value ?? ""), "utf8") / 3.2);
const isoNow = () => new Date().toISOString();

function safeError(error) {
  return String(error?.message || "The simulation failed.")
    .replace(/\bsk-[A-Za-z0-9_-]{12,}\b/g, "[credential redacted]")
    .replace(/(api[_-]?key\s*[=:]\s*)[^\s,;]+/ig, "$1[credential redacted]")
    .slice(0, 500);
}

export function estimateSimulationCost({ budgetGate, models = DEFAULT_JOB_MODELS, preset = "standard", expectedEvidence = 20, segments = 6, extraCalls = [] } = {}) {
  const plan = resolveSimulationPreset(preset);
  const extractionCalls = Math.ceil(Math.max(0, expectedEvidence) / 5);
  const personaCalls = segments * Math.ceil(plan.personaCountPerSegment / 50);
  const reactionCalls = segments * Math.ceil(plan.personaCountPerSegment / 50) * plan.seeds.length;
  const calls = [
    ...Array.from({ length: extractionCalls }, () => ["extraction", 7000, 2500]),
    ["clustering", 4000, 3000],
    ...Array.from({ length: personaCalls }, () => ["personas", 9000, 6500]),
    ...Array.from({ length: reactionCalls }, () => ["swarm", 12_000, 7000]),
  ];
  const fixedCostUsd = (Array.isArray(extraCalls) ? extraCalls : []).reduce((sum, call) => {
    const model = String(call?.model || models[call?.job] || DEFAULT_JOB_MODELS[call?.job] || "");
    calls.push([
      String(call?.job || "followup"),
      Math.max(0, Math.ceil(Number(call?.estimatedInputTokens) || 0)),
      Math.max(0, Math.ceil(Number(call?.maxOutputTokens) || 0)),
      model,
    ]);
    return sum + Math.max(0, Number(call?.fixedCostUsd) || 0);
  }, 0);
  let unpricedModel = "";
  const total = calls.reduce((sum, [job, inputTokens, outputTokens, modelOverride = ""]) => {
    const model = modelOverride || models[job] || DEFAULT_JOB_MODELS[job];
    const price = budgetGate?.estimate({ model, inputTokens, outputTokens });
    if (price === null) unpricedModel ||= model;
    return sum + (price ?? 0);
  }, 0);
  const firecrawlSearches = planEvidenceSearches("", plan.firecrawlResults);
  return { estimatedCostUsd: unpricedModel ? null : Number((total + fixedCostUsd).toFixed(6)), unpricedModel, estimatedCalls: calls.length, fixedCostUsd: Number(fixedCostUsd.toFixed(6)), firecrawlCredits: estimatedFirecrawlCredits(firecrawlSearches), preset: plan.name };
}

function hasFeatureBrief(brief) {
  return (Array.isArray(brief.currentFeatures) && brief.currentFeatures.some((feature) => String(feature?.name || "").trim()))
    || String(brief.currentPlan || "").split(/\r?\n|;|•/).some((line) => line.trim().length >= 3);
}

function summarizeCoverage(collection, normalized, extraction, coverage) {
  return {
    status: coverage.status,
    items: coverage.items,
    sources: coverage.sources,
    fields: coverage.fields,
    quotes: coverage.quotes,
    byField: coverage.byField,
    cutItems: normalized.cut + (Number(collection?.cutItems) || 0),
    sourceStatus: (collection?.sources || []).map((row) => ({ id: row.id, ok: row.ok, fetched: row.fetched, skipped: row.skipped, note: row.note })),
    droppedClaims: extraction?.dropped || { unsupportedQuote: 0, malformed: 0 },
    excludedWithoutQuotes: normalized.excludedWithoutQuotes || 0,
  };
}

function whatWouldChange(verdict, coverage) {
  if (verdict.label === "Not enough signal") return `Collect relevant quoted evidence until coverage reaches “enough” (current status: ${coverage.status}).`;
  if (verdict.label === "Fix this first") return "Change the offer to address its leading weakness, then save a new version for comparison.";
  if (verdict.label === "Change the offer") return "Change the proposed price or first listed feature, then save a new version for comparison.";
  return "Run a real-world test and compare observed behavior with this prediction.";
}

function evidenceForStorage(items) {
  return items.filter((item) => item.extracted?.length).map(({ quote, ...item }) => ({
    ...item,
    // Keep only exact source excerpts selected by the extractor; the wider page
    // text stays in the short-lived cache and is not copied into saved runs.
    quote: item.extracted[0].quote,
  }));
}

export async function runSimulation({
  brief: rawBrief = {}, runId = `sim-${Date.now()}-${randomUUID().slice(0, 8)}`,
  preset = "standard", cutoff = "", parentRunId = null, seed = 1,
  collectEvidence, requestJson, settings = {}, budgetGate, store = null,
  createdAt = isoNow(), estimatedAdditionalCalls = [], onProgress = null, onReview = null, signal = null, manifestMetadata = {}, budgetRunId = runId,
} = {}) {
  if (typeof collectEvidence !== "function") throw new Error("Simulation needs an evidence collection function.");
  if (typeof requestJson !== "function") throw new Error("Simulation needs a model request function.");
  if (!budgetGate?.execute || !budgetGate?.summary || !budgetGate?.estimate) throw new Error("Simulation needs the shared budget gate.");
  if (cutoff) {
    const date = String(cutoff);
    const parsed = new Date(`${date}T00:00:00.000Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
      throw new Error("The evidence cutoff must be a real calendar date in YYYY-MM-DD form.");
    }
  }
  const brief = validateStartupInput(rawBrief);
  if (!hasFeatureBrief(brief)) throw new Error("Add at least one concrete feature or current-plan item before simulating reactions.");
  if (store && !(await store.validId(runId))) throw new Error("The run ID is not valid for the versioned run store.");
  const plan = resolveSimulationPreset(preset);
  const modelIds = { ...DEFAULT_JOB_MODELS, ...(settings.models || {}) };
  const preflight = estimateSimulationCost({ budgetGate, models: modelIds, preset: plan.name, expectedEvidence: plan.evidenceCap, segments: 6, extraCalls: estimatedAdditionalCalls });
  if (preflight.estimatedCostUsd === null) throw new Error(`No current price row exists for model “${preflight.unpricedModel}”. Add its rates to app/lib/budget/model-prices.mjs before using it.`);
  if (preflight.estimatedCostUsd > budgetGate.limits.runUsd) {
    const error = new Error(`This simulation is estimated at US$${preflight.estimatedCostUsd}, above the US$${budgetGate.limits.runUsd} per-run cap.`);
    error.code = "BUDGET_EXCEEDED";
    error.status = 429;
    throw error;
  }
  if (preflight.firecrawlCredits > budgetGate.limits.firecrawlRunCredits) {
    const error = new Error(`This simulation is estimated at ${preflight.firecrawlCredits} Firecrawl credits, above the ${budgetGate.limits.firecrawlRunCredits}-credit per-run cap.`);
    error.code = "BUDGET_EXCEEDED";
    error.status = 429;
    throw error;
  }

  if (store) await store.createRun({
    manifest: {
      id: runId, startupName: brief.startupName, status: "running", version: 1,
      parentRunId, createdAt, mode: "evidence-persona-simulation", preset: plan.name,
      modelIds, seed, budget: { estimatedCostUsd: preflight.estimatedCostUsd, costCapUsd: budgetGate.limits.runUsd, firecrawlCreditCap: budgetGate.limits.firecrawlRunCredits },
      ...manifestMetadata,
    },
    brief,
  });

  const gatedRequestJson = (options = {}) => {
    const job = options.job || "followup";
    const model = options.model || modelIds[job] || DEFAULT_JOB_MODELS[job];
    const maxOutputTokens = Number(options.maxTokens) || 3000;
    return budgetGate.execute({
      provider: "openai", runId: budgetRunId, job, model,
      estimatedInputTokens: tokenEstimate({ system: options.system, prompt: options.prompt, schema: options.schema }),
      maxOutputTokens,
      request: (hooks) => requestJson({ ...options, settings, model, ...hooks, signal: signal || options.signal }),
    });
  };

  let phases = { evidence: "pending", extraction: "pending", review: "pending", personas: "pending", reactions: "pending", verdict: "pending" };
  const notify = (phase, status, details = {}) => onProgress?.({ runId, phase, status, phases: { ...phases }, ...details });
  const setPhase = (phase, status) => { phases[phase] = status; notify(phase, status); };
  const throwIfCancelled = () => {
    if (!signal?.aborted) return;
    const error = new Error("The simulation was cancelled.");
    error.code = "ABORT_ERR";
    throw error;
  };
  let overrideRecorded = false;
  try {
    throwIfCancelled();
    setPhase("evidence", "running");
    const collected = await collectEvidence(brief, { preset: plan, cutoff, runId, signal });
    throwIfCancelled();
    const normalized = normalizeEvidence(collected?.items || [], { cutoff, maxItems: plan.evidenceCap, perSource: plan.sourceCap, brief });
    const trends = summarizeTrendSeries(collected?.series || [], { cutoff });
    setPhase("evidence", "complete");

    let evidenceItems = normalized.items;
    let findings = [];
    let extraction = { dropped: { unsupportedQuote: 0, malformed: 0 } };
    let coverage = evidenceCoverage(evidenceItems);
    let segments = [];
    let personas = [];
    let reactionResult = { replicates: [], price: null, features: [], segmentIds: [] };
    let aggregates = [];
    let verdict;
    let wording = { reasonSentence: "", whatWouldChange: "" };

    let canReact = false;
    const canExtract = evidenceItems.length >= 3 && new Set(evidenceItems.map((item) => new URL(item.sourceUrl).hostname.replace(/^www\./, ""))).size >= 2;
    if (canExtract) {
      setPhase("extraction", "running");
      extraction = await extractEvidence({ items: evidenceItems, requestJson: gatedRequestJson, settings, model: modelIds.extraction, runId });
      throwIfCancelled();
      evidenceItems = extraction.items;
      findings = evidenceItems.flatMap((item) => item.extracted || []);
      coverage = extraction.coverage;
      setPhase("extraction", "complete");

      if (coverage.status !== "insufficient") {
        const clustered = await deriveSegments({ findings, requestJson: gatedRequestJson, settings, model: modelIds.clustering, runId });
        throwIfCancelled();
        segments = clustered.segments;
        if (segments.length >= 3) {
          canReact = true;
        } else {
          coverage = { ...coverage, status: "insufficient", note: clustered.dropped || "Evidence could not support three segments." };
        }
      }
    } else {
      setPhase("extraction", "skipped");
    }

    if (typeof onReview === "function") {
      setPhase("review", "awaiting-review");
      const reviewed = await onReview({
        runId, coverage, evidence: evidenceForStorage(evidenceItems), findings: structuredClone(findings),
        segments: structuredClone(segments), trends: structuredClone(trends),
        preflight: structuredClone(preflight),
      });
      throwIfCancelled();
      if (reviewed?.continue !== true) throw new Error("The evidence review was not confirmed.");
      if (coverage.status === "insufficient" && reviewed.override !== true) {
        const error = new Error("Insufficient evidence is blocked until you record an explicit override.");
        error.code = "EVIDENCE_OVERRIDE_REQUIRED";
        error.status = 409;
        throw error;
      }
      overrideRecorded = coverage.status === "insufficient" && reviewed.override === true;
      if (Array.isArray(reviewed.segments)) {
        const labels = new Map(reviewed.segments.map((row) => [String(row?.id || ""), String(row?.name || "").trim().slice(0, 120)]));
        if (labels.size !== segments.length || segments.some((segment) => !labels.has(segment.id) || !labels.get(segment.id))) {
          throw new Error("Segment edits must keep each evidence-derived segment and its source quotes.");
        }
        segments = segments.map((segment) => ({ ...segment, name: labels.get(segment.id) }));
      }
      setPhase("review", "complete");
    }

    throwIfCancelled();
    if (canReact) {
      setPhase("personas", "running");
      personas = await generatePersonas({ segments, countPerSegment: plan.personaCountPerSegment, findings, requestJson: gatedRequestJson, settings, model: modelIds.personas, runId });
      throwIfCancelled();
      setPhase("personas", "complete");
      const completeSegments = segments.filter((segment) => personas.filter((persona) => persona.segmentId === segment.id).length >= plan.personaCountPerSegment);
      if (completeSegments.length !== segments.length) coverage = { ...coverage, status: "insufficient", note: "At least one segment did not receive its full persona sample." };
      else {
        setPhase("reactions", "running");
        reactionResult = await reactPersonas({ personas, segments, findings, brief, requestJson: gatedRequestJson, settings, model: modelIds.swarm, runId, seeds: plan.seeds.map((value) => value + Number(seed || 0) - 1) });
        throwIfCancelled();
        aggregates = reactionResult.replicates.map((replicate) => ({ seed: replicate.seed, ...aggregateReplicate({ reactions: replicate.reactions, personas, segments, features: reactionResult.features, price: reactionResult.price }), sourceCount: coverage.sources }));
        setPhase("reactions", "complete");
      }
    }

    setPhase("verdict", "running");
    const aggregate = aggregates[0] || { segments: [], topObjections: [], features: [], sourceCount: coverage.sources, priceFit: null, behaviorAdjustedTryIntent: 0, sampleCounts: 0 };
    verdict = decideVerdict({ aggregate, replicates: aggregates, coverage: coverage.status });
    wording = { reasonSentence: verdict.reason, whatWouldChange: whatWouldChange(verdict, coverage) };
    verdict.wording = wording;
    setPhase("verdict", "complete");
    const budget = await budgetGate.summary(budgetRunId);
    const result = {
      schemaVersion: SIMULATION_SCHEMA_VERSION,
      rulesVersion: SIMULATION_RULES_VERSION,
      id: runId,
      version: 1,
      parentRunId,
      status: "complete",
      createdAt,
      preset: plan.name,
      input: brief,
      coverage: summarizeCoverage(collected, normalized, extraction, coverage),
      evidence: evidenceForStorage(evidenceItems),
      trends,
      findings,
      segments,
      personas,
      reactions: reactionResult.replicates,
      aggregates,
      verdict,
      budget: { ...budget, budgetRunId, estimatedCostUsd: preflight.estimatedCostUsd, costCapUsd: budgetGate.limits.runUsd, firecrawlCreditCap: budgetGate.limits.firecrawlRunCredits, firecrawlCreditsBudgeted: preflight.firecrawlCredits },
      modelIds,
      seeds: plan.seeds.map((value) => value + Number(seed || 0) - 1),
      phases,
      testPlan: buildRealWorldTestPlan(brief),
      evidenceOverride: overrideRecorded ? { recorded: true, reason: "Founder chose to continue despite insufficient source coverage.", at: isoNow() } : null,
      limits: {
        share: "Segment shares represent this sample of extracted pain references, not market prevalence.",
        persona: "Personas and reactions are synthetic hypotheses, not interviews or a representative survey.",
        intent: aggregates[0]?.statedToActualCalibration || { factor: null, status: "uncalibrated" },
      },
    };
    if (store) {
      await store.writeSimulation(runId, result);
      await store.writeManifest(runId, { status: "complete", budget: result.budget, verdict: verdict.label, completedAt: isoNow(), evidenceOverride: result.evidenceOverride });
    }
    return result;
  } catch (error) {
    const budget = await budgetGate.summary(budgetRunId).catch(() => null);
    const status = signal?.aborted || error?.code === "ABORT_ERR" ? "cancelled" : "error";
    const failure = { id: runId, status, createdAt, preset: plan.name, phases, error: safeError(error), budget, schemaVersion: SIMULATION_SCHEMA_VERSION };
    if (store) {
      await store.writeSimulation(runId, failure).catch(() => {});
      await store.writeManifest(runId, { status, error: safeError(error), budget, completedAt: isoNow() }).catch(() => {});
    }
    notify("complete", status, { error: safeError(error) });
    throw error;
  }
}

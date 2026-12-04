import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { APP_ROOT, REPO_ROOT, env } from "./lib/env.mjs";
import { normalizeOpenAIConfig, openAIWebSearchAvailable, requestOpenAIWebSearch, streamChat, listProviderModels, requestJson } from "./lib/openai.mjs";
import { calculateModelCost, createBudgetGate, resolveFirecrawlCreditLimit } from "./lib/budget/gate.mjs";
import { DEFAULT_JOB_MODELS } from "./lib/budget/model-prices.mjs";
import { validateStartupInput } from "./lib/brief.mjs";
import { discoverIntake, DISCOVERY_SYSTEM_PROMPT, buildDiscoveryPrompt, DISCOVERY_SCHEMA, htmlToText } from "./lib/discover.mjs";
import { createRunStore } from "./lib/runstore.mjs";
import { migrateSessionsDir } from "./lib/migrate/v1-to-v2.mjs";
import { EXAMPLE_KEYS, EXAMPLE_IDS, EXAMPLES, EXAMPLE_VERSION, buildExampleRun, exampleBrief, exampleFor } from "./lib/fixture-run.mjs";
import { createEngine, runTicks, seedLaunch, summariseSeries } from "./lib/engine/tick.mjs";
import { forkRun, createForkEngine, diffSummaries, differingAgents, alignedSeries } from "./lib/engine/branch.mjs";
import { runEnsemble, pairedDifferences, DEFAULT_REPLICATES, MIN_REPLICATES, MAX_REPLICATES } from "./lib/engine/ensemble.mjs";
import { createRulePolicy } from "./lib/engine/policies/rule.mjs";
import { createModelPolicy } from "./lib/engine/policies/llm.mjs";
import { createHybridPolicy } from "./lib/engine/policies/hybrid.mjs";
import { normalizeSeed } from "./lib/engine/rng.mjs";
import { buildPopulation, buildGraph } from "./lib/world/sample.mjs";
import { neutralSegments, NEUTRAL_CHANNELS } from "./lib/world/segments.mjs";
import { samplingProfileForBrief } from "./lib/world/targeting.mjs";
import { bandsFor } from "./lib/world/baserates.mjs";
import { buildQueryPlan, editQueryPlan } from "./lib/signals/queryplan.mjs";
import { createEvidenceStore } from "./lib/signals/store.mjs";
import { collectForBrief, connectorsForBrief } from "./lib/signals/collect.mjs";
import { makeResearchSnapshot } from "./lib/signals/research-snapshot.mjs";
import { createSearchConnector, meta as webSearchConnectorMeta } from "./lib/signals/connectors/websearch.mjs";
import { createFirecrawlSearchConnector, meta as firecrawlConnectorMeta, requestFirecrawlSearch } from "./lib/signals/connectors/firecrawl.mjs";
import { createConnectorRateGate } from "./lib/signals/connectors/rate-gate.mjs";
import { createTapeFetch, tapeFor, tapes, DEMO_TAPE_NOTE } from "./lib/signals/demo.mjs";
import { actionPlanFor, backfillFindingTicks, detectFindings, FINDINGS_VERSION, humanizeFinding } from "./lib/analyst/findings.mjs";
import { planTriage, triageSentence } from "./lib/analyst/triage.mjs";
import { MAX_FILE_BYTES, parseFounderFile } from "./lib/signals/founderfile.mjs";
import { createGuardedFetch, vetUrl } from "./lib/signals/safety.mjs";
import { safeQuote, scrubText } from "./lib/signals/scrub.mjs";
import { isPolicyRestrictedSourceUrl } from "./lib/signals/source-policy.mjs";
import { createAnalyst, localAnswer } from "./lib/analyst/answer.mjs";
import { runToView, sessionToView } from "./lib/viewmodel.mjs";
import { applyCustomerDataToPopulation, customerDataFields, customerDataSegments, customerFeatureLabels, validateCustomerSummary } from "./public/customer-data.mjs";
import { runSimulation, estimateSimulationCost } from "./lib/simulation/run.mjs";
import { resolveSimulationPreset } from "./lib/simulation/presets.mjs";
import { estimatedFirecrawlCredits } from "./lib/simulation/sources.mjs";
import { reactPersonas, aggregateReplicate } from "./lib/simulation/reactions.mjs";
import { decideVerdict } from "./lib/simulation/verdict.mjs";
import { applyWhatIf, compareWhatIf, validateRealResult, scoreRealResult, updatedWithRealData, answerFromSavedSimulation } from "./lib/simulation/lifecycle.mjs";
import { createValidationStore } from "./lib/simulation/validation-store.mjs";
import { runOfflineDemo } from "./lib/simulation/demo.mjs";

const PUBLIC = path.join(APP_ROOT, "public");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".ico": "image/x-icon", ".json": "application/json", ".csv": "text/csv; charset=utf-8", ".ttf": "font/ttf", ".txt": "text/plain; charset=utf-8" };
const SECURITY = { "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "content-security-policy": "default-src 'self'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline'; font-src 'self'; script-src 'self'; connect-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'" };
const clean = (value, max = 500) => String(value || "").trim().slice(0, max);
const normalizeQuote = (value) => String(value || "").replace(/\s+/g, " ").trim();
function publicPageText(value, contentType = "") {
  let source = String(value || "");
  if (contentType === "text/plain" || contentType === "text/markdown") return source;
  source = source
    .replace(/<(noscript|svg|template)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/&#(x[\da-f]+|\d+);/gi, (_entity, code) => {
      const point = code[0].toLowerCase() === "x" ? Number.parseInt(code.slice(1), 16) : Number.parseInt(code, 10);
      return Number.isInteger(point) && point > 0 && point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff) ? String.fromCodePoint(point) : " ";
    })
    .replace(/&(?:rsquo|lsquo);/gi, "’")
    .replace(/&(?:rdquo|ldquo);/gi, "”")
    .replace(/&ndash;/gi, "–")
    .replace(/&mdash;/gi, "—")
    .replace(/&hellip;/gi, "…");
  return htmlToText(source);
}

/** Integer config with a real floor and ceiling. Zero is a value, not a missing one. */
function boundedInt(value, fallback, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(number)));
}

// Presets. D8 fixes the Standard ceiling at 100 model calls.
export const PRESETS = Object.freeze({
  quick: { agents: 60, ticks: 7, decisionBatch: 30, ceiling: 25 },
  standard: { agents: 100, ticks: 30, decisionBatch: 30, ceiling: 100 },
  deep: { agents: 300, ticks: 60, decisionBatch: 40, ceiling: 300 },
});

const ACTIVATION_SHARE = 0.35;
/** Share of the deciding agents that speak on a given day, for the cost estimate. */
const POST_SHARE = 0.2;

/** Resolves a requested config into a complete, bounded run plan. */
export function resolvePlan({ preset = "standard", policy = "rule", agents, ticks, decisionBatch, ceiling } = {}) {
  const base = PRESETS[preset] || PRESETS.standard;
  const resolved = {
    preset: PRESETS[preset] ? preset : "standard",
    policy: ["rule", "llm", "hybrid"].includes(policy) ? policy : "rule",
    agents: boundedInt(agents, base.agents, 10, 400),
    ticks: boundedInt(ticks, base.ticks, 1, 180),
    decisionBatch: boundedInt(decisionBatch, base.decisionBatch, 5, 60),
    ceiling: boundedInt(ceiling, base.ceiling, 0, 2000),
  };
  const estimate = estimateCalls(resolved);
  const perCall = calculateModelCost(DEFAULT_JOB_MODELS.swarm, { inputTokens: 10_000, outputTokens: 4_000 }) || 0;
  return { ...resolved, ...estimate, estimatedCostUsd: Number((estimate.estimatedCalls * perCall).toFixed(4)) };
}

/**
 * A rough call count, not a measurement: it assumes a share of agents activate
 * each day, that about a third of the active ones speak, and the hybrid only
 * sends its core to the model.
 */
export function estimateCalls({ policy, agents, ticks, decisionBatch, ceiling }) {
  if (policy === "rule") return { estimatedCalls: 0, callsPerTick: 0, callsPerTickPosts: 0, capped: false };
  const judging = policy === "hybrid" ? Math.max(8, Math.round(agents * 0.35)) : agents;
  const perTick = Math.max(1, Math.ceil((judging * ACTIVATION_SHARE) / decisionBatch));
  // Composed posts are a second, smaller call per day, and only the model policy makes it.
  const postCalls = policy === "llm" ? Math.ceil((judging * ACTIVATION_SHARE * POST_SHARE) / decisionBatch) : 0;
  const raw = (perTick + postCalls) * ticks;
  return { estimatedCalls: Math.min(raw, ceiling), callsPerTick: perTick, callsPerTickPosts: postCalls, capped: raw > ceiling };
}

function send(res, status, body, type = "application/json; charset=utf-8") {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  res.writeHead(status, { ...SECURITY, "content-type": type, "cache-control": "no-store", "content-length": Buffer.byteLength(text) });
  res.end(text);
}
function event(res, data) { res.write(`data: ${JSON.stringify(data)}\n\n`); }
function settingsFrom(body = {}) {
  return {
    apiKey: clean(body.settings?.apiKey, 500), model: clean(body.settings?.model, 120),
    fastModel: clean(body.settings?.fastModel, 120), baseUrl: clean(body.settings?.baseUrl, 600),
    models: Object.fromEntries(Object.keys(DEFAULT_JOB_MODELS).map((job) => [job, clean(body.settings?.models?.[job], 120)]).filter(([, model]) => model)),
  };
}
function estimateInputTokens(value) { return Math.ceil(Buffer.byteLength(JSON.stringify(value ?? ""), "utf8") / 2); }
function configuredBudgetLimits() {
  const number = (key, fallback) => {
    const raw = env(key);
    if (!String(raw || "").trim()) return fallback;
    const value = Number(raw);
    return Number.isFinite(value) && value >= 0 ? value : fallback;
  };
  return {
    runUsd: number("RUN_COST_CAP_USD", 2),
    dayUsd: number("OPENAI_DAILY_CAP_USD", 6),
    monthUsd: number("OPENAI_MONTHLY_CAP_USD", 60),
    runTokens: number("OPENAI_RUN_TOKEN_CAP", 5_000_000),
    firecrawlRunCredits: number("FIRECRAWL_RUN_CREDIT_CAP", 10),
    firecrawlDayCredits: resolveFirecrawlCreditLimit(env("FIRECRAWL_DAILY_CREDIT_CAP"), { legacyDefault: 10, cap: 50 }),
    firecrawlMonthCredits: resolveFirecrawlCreditLimit(env("FIRECRAWL_MONTHLY_CREDIT_CAP"), { legacyDefault: 30, cap: 1_000 }),
    requestsPerMinute: number("OPENAI_REQUESTS_PER_MINUTE", 30),
    firecrawlRequestsPerMinute: number("FIRECRAWL_REQUESTS_PER_MINUTE", 10),
    concurrency: number("PROVIDER_CONCURRENCY", 2),
  };
}
async function readJson(req) {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 1_500_000) { const error = new Error("Request body is too large."); error.status = 413; throw error; }
  }
  try { return raw ? JSON.parse(raw) : {}; } catch { const error = new Error("Request body must be valid JSON."); error.status = 400; throw error; }
}
function validId(id) {
  // The regex coerces, and /^[a-zA-Z0-9-]+$/.test(null) is true because null
  // stringifies to "null". An id has to be a string to be one.
  return typeof id === "string" && /^[a-zA-Z0-9-]{1,80}$/.test(id);
}

const activeServerInstances = new Set();

function processIsRunning(pid) {
  if (!Number.isSafeInteger(Number(pid)) || Number(pid) < 1) return false;
  try {
    process.kill(Number(pid), 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
}

/** A path segment, decoded. Malformed encoding returns null, so the caller can 400. */
function segment(value) {
  try {
    return decodeURIComponent(String(value));
  } catch {
    return null;
  }
}

export function createAppServer(options = {}) {
  const sessionsDir = options.sessionsDir || path.join(REPO_ROOT, "data", "sessions");
  const runsDir = options.runsDir || path.join(REPO_ROOT, "data", "runs");
  fs.mkdirSync(sessionsDir, { recursive: true });
  const store = options.store || createRunStore(runsDir);
  const validationStore = options.validationStore || createValidationStore(options.validationDir || path.join(REPO_ROOT, "data", "validation"));
  const evidenceRoot = options.evidenceDir || path.join(REPO_ROOT, "data", "evidence");
  const evidence = createEvidenceStore({ rootDir: evidenceRoot });
  const budgetGate = options.budgetGate || createBudgetGate({
    ledgerPath: options.budgetLedgerPath || path.join(runsDir, "budget-ledger.json"),
    limits: options.budgetLimits || configuredBudgetLimits(),
    // Injected request functions are test doubles; production models without a
    // published price row always fail closed before a network request.
    allowUnpricedModels: Boolean(options.requestJson || options.streamChat || options.webSearchRequest),
  });
  // Injected in tests so a collection pass never touches the network.
  const signalFetch = options.signalFetch || createGuardedFetch();
  const connectorRateGate = options.connectorRateGate || createConnectorRateGate();
  const chatCompletion = options.streamChat || streamChat;
  const intakeDiscovery = options.intakeDiscovery || discoverIntake;
  // Injected so a policy can be exercised without a provider.
  const policyRequest = options.requestJson || requestJson;
  const webSearchRequest = options.webSearchRequest || requestOpenAIWebSearch;
  const firecrawlSearchRequest = options.firecrawlSearchRequest || requestFirecrawlSearch;
  const firecrawlApiKey = options.firecrawlApiKey ?? env("FIRECRAWL_API_KEY");
  // Short-lived proof for founder-added quotes. Only the URL and safe excerpt
  // are held; page text is discarded after the source match is checked.
  const manualQuoteVerifications = new Map();
  const gatedJson = (requestOptions, { runId = `request-${randomUUID()}`, job = "followup" } = {}) => {
    const config = normalizeOpenAIConfig(requestOptions.settings);
    const model = requestOptions.model || config.models[job] || config.model;
    return budgetGate.execute({
      provider: "openai", runId, job, model,
      estimatedInputTokens: estimateInputTokens({ system: requestOptions.system, prompt: requestOptions.prompt, schema: requestOptions.schema }),
      maxOutputTokens: requestOptions.maxTokens ?? 12000,
      request: (hooks) => policyRequest({ ...requestOptions, ...hooks }),
    });
  };
  const gatedChat = (requestOptions, { runId = `chat-${randomUUID()}`, job = "followup" } = {}) => {
    const config = normalizeOpenAIConfig(requestOptions.settings);
    const model = config.models[job] || config.fastModel || config.model;
    return budgetGate.execute({
      provider: "openai", runId, job, model,
      estimatedInputTokens: estimateInputTokens({ system: requestOptions.system, messages: requestOptions.messages }),
      maxOutputTokens: requestOptions.maxTokens ?? 2200,
      request: (hooks) => chatCompletion({ ...requestOptions, ...hooks }),
    });
  };
  const gatedWebSearch = ({ settings, model, query, limit, runId = `research-${randomUUID()}` }) => connectorRateGate.run(webSearchConnectorMeta, () => budgetGate.execute({
    provider: "openai", runId, job: "intake", model,
    estimatedInputTokens: 8_000 + estimateInputTokens(query), maxOutputTokens: 1_200,
    fixedCostUsd: 0.01, // OpenAI web search: US$10 per 1,000 calls, plus tokens.
    request: (hooks) => webSearchRequest({ settings, model, query, limit, ...hooks }),
  }));
  const gatedFirecrawlSearch = ({ apiKey, query, limit, location, country, runId }) => {
    const requestedPages = Math.min(5, Math.max(1, Math.trunc(Number(limit) || 5)));
    const searchCredits = 2 * Math.ceil(requestedPages / 10) + requestedPages;
    return connectorRateGate.run(firecrawlConnectorMeta, () => budgetGate.execute({
      provider: "firecrawl", runId, firecrawlCredits: searchCredits,
      request: (hooks) => firecrawlSearchRequest({ apiKey, query, limit: requestedPages, location, country, ...hooks }),
    }));
  };
  const runs = new Map();
  const v2Runs = new Map();
  const ownerInstanceId = randomUUID();
  activeServerInstances.add(ownerInstanceId);

  const legacySessions = () => fs.readdirSync(sessionsDir)
    .filter((file) => file.endsWith(".json") && !file.endsWith(".partial.json"))
    .map((file) => {
      try {
        const session = JSON.parse(fs.readFileSync(path.join(sessionsDir, file), "utf8"));
        return { id: session.id, startupName: session.input?.startupName || "Untitled simulation", createdAt: session.createdAt, status: "complete", legacy: true, seeded: session.seed ?? null };
      } catch { return null; }
    }).filter(Boolean);
  const readLegacySession = (id) => {
    if (!validId(id)) return null;
    const file = path.join(sessionsDir, `${id}.json`);
    if (!fs.existsSync(file)) return null;
    try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; }
  };

  /**
   * A stored run still marked "running" belongs to a process that is gone. It is
   * settled on disk once, so the next reader sees "interrupted" rather than a
   * run that pretends to be alive. (P0-11)
   */
  const settleStalled = async () => {
    const rows = await store.listRuns().catch(() => []);
    for (const row of rows) {
      if (row.status !== "running" || runs.has(row.id) || v2Runs.has(row.id)) continue;
      const ownerIsAlive = row.ownerPid === process.pid
        ? activeServerInstances.has(row.ownerInstanceId)
        : processIsRunning(row.ownerPid);
      if (ownerIsAlive) continue;
      await store.writeManifest(row.id, { status: "interrupted", error: "The server stopped before this run finished." }).catch(() => {});
    }
  };

  // Two examples and nothing else. Each is a real engine run: a deterministic
  // rule-policy simulation, seeded once and labelled a demo wherever it appears.
  // They are the only runs the studio ships, and both say what they are.
  let examplesReady = null;
  const ensureExamples = () => {
    examplesReady ||= (async () => {
      for (const key of EXAMPLE_KEYS) {
        const example = EXAMPLES[key];
        const existing = await store.readManifest(example.id);
        if (existing && existing.exampleVersion === EXAMPLE_VERSION) continue;
        if (existing) await store.deleteRun(example.id);
        const run = await buildExampleRun(key);
        await store.createRun({ manifest: run.manifest, brief: run.brief });
        await store.writePopulation(example.id, run.population);
        await store.writeGraph(example.id, run.graph);
        await store.writeMetrics(example.id, run.metrics);
        await store.writeEvents(example.id, run.events);
        // Findings are computed once here, so the screen opens on real cards.
        const findings = detectFindings(run).map((finding) => ({ ...finding, ...actionPlanFor(finding) }));
        await store.writeFindings(example.id, { version: FINDINGS_VERSION, computedAt: new Date().toISOString(), count: findings.length, runStatus: "complete", findings });
        for (const snapshot of run.snapshots || []) await store.writeSnapshot(example.id, snapshot.tick, snapshot.state);
      }
    })().catch((error) => { console.error(`Example seed failed: ${error.message}`); });
    return examplesReady;
  };

  const emit = (run, data) => {
    const item = { ...data, at: data.at || new Date().toISOString() };
    run.events.push(item);
    for (const res of run.subscribers) event(res, item);
    if (["complete", "error"].includes(item.phase)) {
      for (const res of run.subscribers) res.end();
      run.subscribers.clear();
    }
  };

  /** One policy factory, so a new run and a fork cannot drift apart. */
  const policyFor = (policyName, { runId, providerSettings, providerConfig, decisionBatch, ceiling, signal }) => {
    const model = providerConfig?.models?.swarm || providerConfig?.fastModel || providerConfig?.model;
    const runRequest = (requestOptions) => gatedJson(requestOptions, { runId, job: "swarm" });
    if (policyName === "hybrid") {
      return createHybridPolicy({ requestJson: runRequest, settings: providerSettings, model, batchSize: decisionBatch, ceiling, signal });
    }
    if (policyName === "llm") {
      return createModelPolicy({ requestJson: runRequest, settings: providerSettings, model, batchSize: decisionBatch, ceiling, composePosts: true, signal });
    }
    return createRulePolicy();
  };

  /** Ends a run that threw, leaving what was already written readable. */
  const failRun = async (run, id, error) => {
    run.abortController?.abort();
    const budget = await budgetGate.summary(id).catch(() => ({ calls: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0, costUsd: 0, estimatedCostUsd: 0, firecrawlCredits: 0, costSource: "none", byModel: {} }));
    const usage = { ...budget, calls: Math.max(run.policy?.calls ?? 0, budget.calls) };
    const savedBudget = { ...(run.budget || {}), finalCostUsd: budget.costUsd, firecrawlCredits: budget.firecrawlCredits };
    const degradedTicks = run.engine?.events?.filter((item) => item.type === "policy.degraded").length ?? 0;
    if (run.cancelled) {
      run.status = "cancelled";
      await store.writeManifest(id, { status: "cancelled", usage, budget: savedBudget, degradedTicks }).catch(() => {});
    } else {
      run.status = "error";
      const message = clean(error.message, 800) || "The run could not finish.";
      emit(run, { phase: "error", error: message });
      await store.writeManifest(id, { status: "error", error: message, usage, budget: savedBudget, degradedTicks }).catch(() => {});
    }
    for (const subscriber of run.subscribers) subscriber.end();
    run.subscribers.clear();
    run.engine = null;
    run.providerSettings = null;
    run.abortController = null;
    run.policy = null;
  };

  /**
   * The one run loop. A new run starts at day 0 with a fresh world; a fork
   * starts at its fork day with its parent's world. Nothing else differs, so
   * there is one place where a day is written, flushed and snapshotted.
   */
  const driveRun = async ({ run, engine, policy, id, ticks, startTick = 0, series = [], agentCount, flushed = 0, snapshotEvery = 1 }) => {
    for (let tick = startTick; tick < ticks; tick += 1) {
      if (run.cancelled) break;
      // Anything queued while the previous day was running lands now.
      for (const queued of run.signals.splice(0, run.signals.length)) engine.injectSignal(queued);
      const [entry] = await runTicks(engine, { fromTick: tick, toTick: tick, policy });
      series.push(entry);
      // Flush this day so the studio can watch the run rather than wait for the
      // whole thing. Cost is one append and one small write.
      const fresh = engine.events.slice(flushed);
      flushed = engine.events.length;
      if (fresh.length) await store.appendEvents(id, fresh);
      await store.writeMetrics(id, { ticks: series, summary: summariseSeries(series, engine.events, agentCount) });
      await store.writeManifest(id, { ticks: { completed: tick + 1, planned: ticks } });
      // By default every day is snapshotted, so any day is a day you can fork
      // at. A run may ask for a coarser grid, and then a fork is refused rather
      // than approximated.
      if (snapshotEvery > 0 && (tick + 1) % snapshotEvery === 0) await store.writeSnapshot(id, tick + 1, engine.snapshot(tick + 1));
      const customerLabel = run.inputMode === "customer-data" ? "simulated customers" : "example customers";
      emit(run, { phase: "tick", tick, completed: tick + 1, total: ticks, label: `Day ${tick + 1} complete · ${Math.round(entry.activeShare * 100)}% of ${customerLabel} are using it` });
    }

    const metrics = { ticks: series, summary: summariseSeries(series, engine.events, agentCount) };
    await store.writeMetrics(id, metrics);
    const costSummary = await budgetGate.summary(id);
    const calls = Math.max(policy.calls ?? 0, costSummary.calls);
    const degradedTicks = engine.events.filter((event) => event.type === "policy.degraded").length;
    const savedBudget = { ...(run.budget || {}), finalCostUsd: costSummary.costUsd, firecrawlCredits: costSummary.firecrawlCredits };
    await store.writeManifest(id, { usage: { ...costSummary, calls }, budget: savedBudget, degradedTicks });

    if (run.cancelled) {
      run.status = "cancelled";
      await store.writeManifest(id, { status: "cancelled", budget: savedBudget, ticks: { completed: series.length, planned: ticks } });
      emit(run, { phase: "error", error: "Cancelled. The days already written stay readable." });
      run.engine = null;
      run.providerSettings = null;
      run.abortController = null;
      run.policy = null;
      return { cancelled: true, series };
    }
    run.status = "complete";
    await store.writeManifest(id, { status: "complete", ticks: { completed: series.length, planned: ticks } });
    emit(run, { phase: "complete", label: "Run complete", completed: ticks, total: ticks });
    for (const subscriber of run.subscribers) subscriber.end();
    run.subscribers.clear();
    run.engine = null;
    run.providerSettings = null;
    run.abortController = null;
    run.policy = null;
    return { cancelled: false, series };
  };

  const safeV2Error = (value) => clean(value, 800)
    .replace(/\bsk-[A-Za-z0-9_-]{12,}\b/g, "[credential redacted]")
    .replace(/(api[_-]?key\s*[=:]\s*)[^\s,;]+/ig, "$1[credential redacted]");
  const v2StateView = (state) => ({
    id: state.id, status: state.status, phases: state.phases, review: state.review,
    error: state.error ? safeV2Error(state.error) : "", updatedAt: state.updatedAt,
    ...(state.comparison ? { comparison: state.comparison } : {}),
  });
  const beginV2Run = ({ id, brief, evidenceItems, evidenceSeries = [], preset, parentRunId = null, versionLabel = "", budgetRunId = id, inputMode = "original" }) => {
    const providerSettings = normalizeOpenAIConfig();
    const state = {
      id, status: "starting", phases: {}, review: null, error: "", comparison: null,
      updatedAt: new Date().toISOString(), controller: new AbortController(), resumeReview: null,
      budgetRunId, inputMode, request: { brief: structuredClone(brief), evidenceItems: structuredClone(evidenceItems), evidenceSeries: structuredClone(evidenceSeries), preset },
    };
    v2Runs.set(id, state);
    const modelIds = { ...DEFAULT_JOB_MODELS, ...(providerSettings.models || {}) };
    state.promise = Promise.resolve().then(() => runSimulation({
      runId: id, brief, preset, parentRunId, store, requestJson: policyRequest,
      settings: providerSettings, budgetGate, signal: state.controller.signal,
      budgetRunId,
      manifestMetadata: {
        ownerPid: process.pid, ownerInstanceId, mode: "evidence-persona-simulation",
        versionLabel, inputMode,
      },
      collectEvidence: async () => ({
        items: evidenceItems,
        series: evidenceSeries,
        sources: [...new Set(evidenceItems.map((item) => {
          try { return new URL(item.sourceUrl || item.url).hostname; } catch { return "user-supplied"; }
        }))].map((host) => ({ id: host, ok: true, fetched: evidenceItems.filter((item) => {
          try { return new URL(item.sourceUrl || item.url).hostname === host; } catch { return host === "user-supplied"; }
        }).length, skipped: 0, note: "Reviewed by the founder before simulation." })),
      }),
      onProgress: (progress) => {
        state.phases = progress.phases;
        state.updatedAt = new Date().toISOString();
        if (progress.phase === "review" && progress.status === "awaiting-review") state.status = "awaiting-review";
        else if (progress.phase !== "complete") state.status = "running";
        if (progress.status === "error" || progress.status === "cancelled") state.error = progress.error || "";
      },
      onReview: async (review) => {
        state.review = review;
        state.status = "awaiting-review";
        state.updatedAt = new Date().toISOString();
        return await new Promise((resolve) => { state.resumeReview = resolve; });
      },
    })).then((simulation) => {
      state.status = "complete";
      state.review = null;
      state.result = simulation;
      state.updatedAt = new Date().toISOString();
      state.phases = simulation.phases;
      return simulation;
    }).catch((error) => {
      state.status = state.controller.signal.aborted || error?.code === "ABORT_ERR" ? "cancelled" : "error";
      state.error = safeV2Error(error.message || "The simulation failed.");
      state.review = null;
      state.updatedAt = new Date().toISOString();
      return null;
    });
    return state;
  };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const route = url.pathname;
    try {
      if (route === "/api/v2/config" && req.method === "GET") {
        const provider = normalizeOpenAIConfig();
        const models = { ...DEFAULT_JOB_MODELS, ...(provider.models || {}) };
        const presets = Object.keys({ quick: 1, standard: 1, deep: 1 }).map((preset) => ({
          preset,
          ...estimateSimulationCost({ budgetGate, models, preset, expectedEvidence: resolveSimulationPreset(preset).evidenceCap, segments: 6 }),
        }));
        return send(res, 200, {
          providerReady: Boolean(provider.apiKey) || Boolean(options.requestJson),
          hasFirecrawlKey: Boolean(firecrawlApiKey),
          firecrawlSearchCredits: estimatedFirecrawlCredits([{ limit: 5 }]),
          models, budgetLimits: budgetGate.limits, presets,
        });
      }
      if (route === "/api/v2/demo" && req.method === "GET") {
        return send(res, 200, await runOfflineDemo());
      }
      if (route === "/api/v2/quality" && req.method === "GET") {
        const file = path.join(REPO_ROOT, "docs", "backtest", "results", "bt-20261204-v2-score.json");
        try {
          const score = JSON.parse(fs.readFileSync(file, "utf8"));
          return send(res, 200, {
            batchId: "bt-20261204-v2", frozenAt: score.frozenAt,
            direction: score.direction, priceCompatibility: score.priceCompatibility,
            limit: "All ten cases had insufficient pre-launch evidence; this score is not predictive validation.",
          });
        } catch {
          return send(res, 200, { direction: null, priceCompatibility: null, limit: "No historical backtest score is available." });
        }
      }
      if (route === "/api/v2/evidence" && req.method === "POST") {
        const body = await readJson(req);
        const brief = validateStartupInput(body.brief);
        const plan = body.plan && typeof body.plan === "object"
          ? editQueryPlan(buildQueryPlan(brief), { search: body.plan.search }, brief)
          : buildQueryPlan(brief);
        if (!plan.search) return send(res, 400, { error: "Add a search phrase before collecting public evidence." });
        const includeWiderSearch = body.includeWiderSearch === true;
        if (includeWiderSearch && !firecrawlApiKey) return send(res, 503, { error: "Wider-web search is unavailable because Firecrawl is not configured on this server." });
        const suppliedScope = clean(body.budgetRunId, 80);
        const budgetRunId = validId(suppliedScope) ? suppliedScope : `research-${randomUUID()}`;
        const firecrawlConnector = includeWiderSearch ? createFirecrawlSearchConnector({
          apiKey: firecrawlApiKey,
          request: async ({ apiKey, query, limit, location, country }) => {
            const cacheKey = `firecrawl-search:v1:${country}:${location}:${query}`;
            const cached = await evidence.cached(cacheKey, () => gatedFirecrawlSearch({ apiKey, query, limit, location, country, runId: budgetRunId }));
            return cached.value;
          },
        }) : null;
        const outcome = await collectForBrief({
          brief, plan, fetch: signalFetch, store: null,
          connectors: connectorsForBrief(brief, { firecrawl: firecrawlConnector }), connectorRateGate,
        });
        return send(res, 200, {
          plan: outcome.plan, sources: outcome.sources, series: outcome.series,
          items: outcome.items.map((item) => ({ ...item, reliability: item.reliability || item.tier || "community" })),
          budgetRunId,
          note: "Public sources only. Review and remove unsupported or off-market results before simulation.",
        });
      }
      if (route === "/api/v2/evidence/verify-quote" && req.method === "POST") {
        const body = await readJson(req);
        const requestedUrl = clean(body.sourceUrl || body.url, 2_000);
        let sourceUrl;
        try { sourceUrl = vetUrl(requestedUrl).toString(); }
        catch (error) { return send(res, 400, { error: error.message || "Enter a valid public http or https URL." }); }
        if (isPolicyRestrictedSourceUrl(sourceUrl)) {
          return send(res, 400, { error: "This source is not enabled for automatic page checks. Choose another public page." });
        }
        const enteredQuote = normalizeQuote(body.quote);
        if (enteredQuote.length < 20) return send(res, 400, { error: "Add an exact quote of at least 20 characters." });
        if (enteredQuote.length > 400) return send(res, 400, { error: "Keep the quote to 400 characters or fewer." });
        let page;
        try { page = await signalFetch(sourceUrl); }
        catch (error) { return send(res, error.status || 422, { error: clean(error.message, 300) || "That public page could not be checked." }); }
        const pageStatus = Number(page?.status);
        if (!page || !Number.isFinite(pageStatus) || pageStatus < 200 || pageStatus >= 300) {
          return send(res, 422, { error: "That page could not be read. Check the public link or choose another source." });
        }
        const contentType = String(page.headers?.["content-type"] || page.headers?.["Content-Type"] || "").split(";")[0].trim().toLowerCase();
        if (contentType && !["text/html", "application/xhtml+xml", "text/plain", "text/markdown"].includes(contentType)) {
          return send(res, 422, { error: "Choose a public web page or plain-text source." });
        }
        const sourceText = scrubText(publicPageText(page.body || "", contentType), { maxLength: 20_000 }).text;
        const quote = safeQuote(enteredQuote, { maxLength: 400 });
        if (quote.length < 20 || quote.includes("[content withheld]")) {
          return send(res, 400, { error: "Use a source excerpt without personal contact details or instructions to an AI system." });
        }
        if (!sourceText.includes(quote)) {
          return send(res, 422, { error: "That exact quote was not found in the page text we could read. Copy a passage from the linked public page and try again." });
        }
        const finalUrl = vetUrl(page.url || sourceUrl).toString();
        if (isPolicyRestrictedSourceUrl(finalUrl)) return send(res, 400, { error: "This source is not enabled for automatic page checks. Choose another public page." });
        const verificationId = randomUUID();
        const now = Date.now();
        for (const [key, record] of manualQuoteVerifications) if (record.expiresAt <= now) manualQuoteVerifications.delete(key);
        while (manualQuoteVerifications.size >= 200) manualQuoteVerifications.delete(manualQuoteVerifications.keys().next().value);
        manualQuoteVerifications.set(verificationId, { sourceUrl: finalUrl, quote, expiresAt: now + 24 * 60 * 60 * 1000 });
        return send(res, 200, {
          verificationId, sourceUrl: finalUrl, quote, verified: true,
          retrievedAt: new Date(now).toISOString(),
          note: "The quote matched text fetched from this public page. Personal contact details were removed before it was kept.",
        });
      }
      if (route === "/api/v2/runs" && req.method === "GET") {
        const rows = await store.listRuns();
        const runsV2 = [];
        for (const row of rows) {
          const simulation = await store.readSimulation(row.id);
          if (simulation?.schemaVersion !== 1 || !simulation?.input) continue;
          runsV2.push({
            id: simulation.id, startupName: simulation.input.startupName, status: v2Runs.get(row.id)?.status || simulation.status,
            createdAt: simulation.createdAt || row.createdAt, version: simulation.version || 1, parentRunId: simulation.parentRunId || null,
            verdict: simulation.verdict?.label || "", costUsd: simulation.budget?.costUsd ?? null,
          });
        }
        return send(res, 200, { runs: runsV2 });
      }
      if (route === "/api/v2/track-record" && req.method === "GET") {
        const [runsRows, results] = await Promise.all([store.listRuns(), validationStore.list()]);
        const runsV2 = [];
        for (const row of runsRows) {
          const simulation = await store.readSimulation(row.id);
          if (simulation?.schemaVersion !== 1 || !simulation?.input || simulation.parentRunId) continue;
          const outcomes = results.filter((entry) => entry.runId === simulation.id);
          runsV2.push({
            id: simulation.id, startupName: simulation.input.startupName, createdAt: simulation.createdAt,
            version: simulation.version || 1, verdict: simulation.verdict?.label || "Not enough signal",
            prediction: outcomes.length ? outcomes[0].score : null,
            outcomes,
          });
        }
        const scored = results.filter((entry) => typeof entry.score?.directionHit === "boolean");
        return send(res, 200, { runs: runsV2, results, summary: { predictions: runsV2.length, loggedTests: results.length, directionHitRate: scored.length ? scored.filter((row) => row.score.directionHit).length / scored.length : null, scoredTests: scored.length } });
      }
      if (route === "/api/v2/runs" && req.method === "POST") {
        const body = await readJson(req);
        const provider = normalizeOpenAIConfig();
        if (!provider.apiKey && !options.requestJson) return send(res, 503, { error: "Set an OpenAI key in this app's server environment before starting a simulation. The mock demo remains available without a key." });
        const retryOf = clean(body.retryOf, 80);
        const retrySource = retryOf ? v2Runs.get(retryOf) : null;
        if (retryOf && (!retrySource || !["error", "cancelled"].includes(retrySource.status) || !retrySource.request)) {
          return send(res, 409, { error: "Retry is available only for a failed or cancelled run in this server session." });
        }
        const brief = validateStartupInput(body.brief || retrySource?.request.brief);
        const submittedEvidence = Array.isArray(body.evidence) ? body.evidence.slice(0, 40) : retrySource?.request.evidenceItems || [];
        const evidenceItems = [];
        for (const raw of submittedEvidence) {
          const sourceType = String(raw?.sourceType || raw?.source || "");
          if (/^founder(?:_|-)/i.test(sourceType)) {
            const verification = manualQuoteVerifications.get(String(raw?.verificationId || ""));
            let submittedUrl = "";
            try { submittedUrl = vetUrl(raw?.sourceUrl || raw?.url).toString(); } catch { /* Rejected below with the same recovery message. */ }
            const submittedQuote = normalizeQuote(raw?.text || raw?.quote || raw?.snippet || raw?.description);
            if (!verification || verification.expiresAt <= Date.now()
              || verification.sourceUrl !== submittedUrl || verification.quote !== submittedQuote) {
              return send(res, 400, { error: "A founder-added quote must still match a recent check of its public source. Add or recheck the source before running." });
            }
            evidenceItems.push({ ...raw, sourceUrl: verification.sourceUrl, text: verification.quote, quoteEligible: true, quoteVerified: true });
          } else evidenceItems.push(raw);
        }
        const preset = ["quick", "standard", "deep"].includes(body.preset) ? body.preset : retrySource?.request.preset || "quick";
        const plan = resolveSimulationPreset(preset);
        const models = { ...DEFAULT_JOB_MODELS, ...(provider.models || {}) };
        const estimate = estimateSimulationCost({ budgetGate, models, preset, expectedEvidence: plan.evidenceCap, segments: 6 });
        if (estimate.estimatedCostUsd === null) return send(res, 400, { error: `No price row exists for ${estimate.unpricedModel}.` });
        const suppliedBudgetRunId = clean(body.budgetRunId, 80);
        const budgetRunId = retrySource?.budgetRunId || (validId(suppliedBudgetRunId) ? suppliedBudgetRunId : `budget-${Date.now()}-${randomUUID().slice(0, 8)}`);
        const priorBudget = retrySource ? await budgetGate.summary(budgetRunId) : null;
        if ((priorBudget?.costUsd || 0) + estimate.estimatedCostUsd > budgetGate.limits.runUsd) return send(res, 429, { error: `The retry plus prior usage is estimated at US$${Number((priorBudget?.costUsd || 0) + estimate.estimatedCostUsd).toFixed(4)}, above the US$${budgetGate.limits.runUsd} run cap.` });
        const id = `sim-${Date.now()}-${randomUUID().slice(0, 8)}`;
        const evidenceSeries = Array.isArray(body.series) ? body.series.slice(0, 100) : retrySource?.request.evidenceSeries || [];
        const state = beginV2Run({ id, brief, evidenceItems, evidenceSeries, preset, budgetRunId });
        return send(res, 202, { id, status: state.status, estimate, costCapUsd: budgetGate.limits.runUsd });
      }
      const v2Match = route.match(/^\/api\/v2\/runs\/([^/]+)(?:\/(status|continue|cancel|analyst|what-if|results|versions))?$/);
      if (v2Match) {
        const id = segment(v2Match[1]);
        if (!validId(id)) return send(res, 400, { error: "Invalid simulation ID." });
        const action = v2Match[2] || "view";
        const active = v2Runs.get(id);
        if (req.method === "GET" && action === "status") {
          const manifest = await store.readManifest(id);
          if (!active && !manifest) return send(res, 404, { error: "Simulation not found." });
          return send(res, 200, active ? v2StateView(active) : { id, status: manifest.status, phases: manifest.phases || {}, error: manifest.error || "", updatedAt: manifest.completedAt || manifest.updatedAt });
        }
        if (req.method === "GET" && action === "results") return send(res, 200, { results: await validationStore.listByRun(id) });
        if (req.method === "GET" && action === "versions") {
          const rows = await store.listRuns();
          return send(res, 200, { versions: rows.filter((row) => row.parentRunId === id).map(({ id: childId, startupName, status, createdAt, branchLabel, version }) => ({ id: childId, startupName, status, createdAt, label: branchLabel || "Version", version })) });
        }
        if (req.method === "GET" && action === "view") {
          const simulation = active?.result || await store.readSimulation(id);
          const manifest = await store.readManifest(id);
          if (!active && !simulation && !manifest) return send(res, 404, { error: "Simulation not found." });
          const rows = await store.listRuns();
          const versions = rows.filter((row) => row.parentRunId === id).map(({ id: childId, startupName, status, createdAt, branchLabel }) => ({ id: childId, startupName, status, createdAt, label: branchLabel || "Version" }));
          return send(res, 200, { ...(active ? v2StateView(active) : {}), simulation: simulation || null, manifest: manifest || null, versions });
        }
        if (req.method === "POST" && action === "continue") {
          if (!active || active.status !== "awaiting-review" || !active.resumeReview) return send(res, 409, { error: "This simulation is not waiting for evidence review." });
          const body = await readJson(req);
          if (active.review?.coverage?.status === "insufficient" && body.override !== true) return send(res, 409, { error: "Coverage is insufficient. Add evidence or explicitly record an override before continuing." });
          const segments = Array.isArray(body.segments) ? body.segments : [];
          active.status = "running";
          active.updatedAt = new Date().toISOString();
          const resume = active.resumeReview;
          active.resumeReview = null;
          resume({ continue: true, override: body.override === true, segments });
          return send(res, 202, { id, status: "running", overrideRecorded: body.override === true });
        }
        if (req.method === "POST" && action === "cancel") {
          if (!active || !["starting", "running", "awaiting-review"].includes(active.status)) return send(res, 409, { error: "This simulation is no longer running." });
          active.controller.abort();
          active.resumeReview?.({ continue: false });
          active.resumeReview = null;
          return send(res, 202, { id, status: "cancelling" });
        }
        if (req.method === "POST" && action === "analyst") {
          const body = await readJson(req);
          const simulation = await store.readSimulation(id);
          if (simulation?.status !== "complete") return send(res, 409, { error: "Follow-up is available only after the full report is saved." });
          return send(res, 200, answerFromSavedSimulation(simulation, body.question));
        }
        if (req.method === "POST" && action === "what-if") {
          const parent = await store.readSimulation(id);
          if (parent?.status !== "complete") return send(res, 409, { error: "Finish the simulation before creating a what-if version." });
          const body = await readJson(req);
          const change = applyWhatIf(parent.input, body.change || body);
          const provider = normalizeOpenAIConfig();
          if (!provider.apiKey && !options.requestJson) return send(res, 503, { error: "Set an OpenAI key before running a what-if. The saved report remains available." });
          const models = { ...DEFAULT_JOB_MODELS, ...(provider.models || {}) };
          const preset = ["quick", "standard", "deep"].includes(parent.preset) ? parent.preset : "quick";
          const estimate = estimateSimulationCost({ budgetGate, models, preset, expectedEvidence: 0, segments: parent.segments?.length || 0 });
          if (estimate.estimatedCostUsd === null || estimate.estimatedCostUsd > budgetGate.limits.runUsd) return send(res, 429, { error: `This what-if is estimated at US$${estimate.estimatedCostUsd}; it exceeds the US$${budgetGate.limits.runUsd} run cap.` });
          const childId = `sim-${Date.now()}-${randomUUID().slice(0, 8)}`;
          const state = { id: childId, status: "starting", phases: { reactions: "pending", verdict: "pending" }, error: "", controller: new AbortController(), updatedAt: new Date().toISOString(), comparison: null };
          v2Runs.set(childId, state);
          state.promise = Promise.resolve().then(async () => {
            await store.createRun({ manifest: {
              id: childId, startupName: change.brief.startupName, status: "running", version: (Number(parent.version) || 1) + 1,
              parentRunId: id, mode: "evidence-persona-simulation", preset, branchLabel: change.label, versionLabel: change.label,
              ownerPid: process.pid, ownerInstanceId, modelIds: models, createdAt: new Date().toISOString(),
            }, brief: change.brief });
            state.status = "running";
            state.phases.reactions = "running";
            const gatedRequest = (requestOptions = {}) => {
              const job = requestOptions.job || "swarm";
              const model = requestOptions.model || models[job];
              return budgetGate.execute({
                provider: "openai", runId: childId, job, model,
                estimatedInputTokens: estimateInputTokens({ system: requestOptions.system, prompt: requestOptions.prompt, schema: requestOptions.schema }),
                maxOutputTokens: requestOptions.maxTokens || 5000,
                request: (hooks) => policyRequest({ ...requestOptions, settings: provider, model, ...hooks, signal: state.controller.signal }),
              });
            };
            const reactionResult = await reactPersonas({
              personas: parent.personas || [], segments: parent.segments || [], findings: parent.findings || [], brief: change.brief,
              requestJson: gatedRequest, settings: provider, model: models.swarm, runId: childId, seeds: parent.seeds || [1, 2, 3],
            });
            if (state.controller.signal.aborted) throw new Error("The what-if was cancelled.");
            state.phases.reactions = "complete";
            state.phases.verdict = "running";
            const aggregates = reactionResult.replicates.map((replicate) => ({
              seed: replicate.seed,
              ...aggregateReplicate({ reactions: replicate.reactions, personas: parent.personas || [], segments: parent.segments || [], features: reactionResult.features, price: reactionResult.price }),
              sourceCount: parent.coverage?.sources || 0,
            }));
            const verdict = decideVerdict({ aggregate: aggregates[0], replicates: aggregates, coverage: parent.coverage?.status || "insufficient" });
            const budget = await budgetGate.summary(childId);
            const result = {
              ...structuredClone(parent), id: childId, version: (Number(parent.version) || 1) + 1, parentRunId: id,
              status: "complete", createdAt: new Date().toISOString(), input: change.brief,
              reactions: reactionResult.replicates, aggregates, verdict,
              budget: { ...budget, costCapUsd: budgetGate.limits.runUsd },
              versionLabel: change.label, whatIf: { kind: body.change?.kind || body.kind, changedField: change.changedField, label: change.label },
            };
            state.comparison = compareWhatIf(parent, result);
            await store.writeSimulation(childId, result);
            await store.writeManifest(childId, { status: "complete", verdict: verdict.label, budget: result.budget, completedAt: result.createdAt, version: result.version });
            state.phases.verdict = "complete";
            state.status = "complete";
            state.result = result;
            state.updatedAt = new Date().toISOString();
            return result;
          }).catch(async (error) => {
            state.status = state.controller.signal.aborted ? "cancelled" : "error";
            state.error = safeV2Error(error.message || "The what-if failed.");
            state.updatedAt = new Date().toISOString();
            await store.writeManifest(childId, { status: state.status, error: state.error, completedAt: state.updatedAt }).catch(() => {});
            return null;
          });
          return send(res, 202, { id: childId, status: state.status, estimate, label: change.label });
        }
        if (req.method === "POST" && action === "results") {
          const simulation = await store.readSimulation(id);
          if (simulation?.status !== "complete") return send(res, 409, { error: "Log real results after the original prediction is complete." });
          const body = await readJson(req);
          const realResult = validateRealResult(body.result || body);
          const record = {
            id: `result-${Date.now()}-${randomUUID().slice(0, 8)}`, runId: id,
            createdAt: new Date().toISOString(), result: realResult, score: scoreRealResult(simulation, realResult),
          };
          await validationStore.add(record);
          const allResults = await validationStore.listByRun(id);
          const updated = updatedWithRealData(simulation, allResults, { id: `sim-${Date.now()}-${randomUUID().slice(0, 8)}`, createdAt: new Date().toISOString() });
          await store.createRun({ manifest: {
            id: updated.id, startupName: simulation.input.startupName, status: "complete", version: updated.version,
            parentRunId: id, mode: "evidence-persona-simulation", branchLabel: "updated with real data",
            versionLabel: "updated with real data", updatedFromRealData: true, createdAt: updated.createdAt,
          }, brief: updated.input });
          await store.writeSimulation(updated.id, updated);
          await store.writeManifest(updated.id, { status: "complete", verdict: updated.verdict?.label, completedAt: updated.createdAt });
          const parentManifest = await store.readManifest(id);
          if (parentManifest) await store.writeManifest(id, { realResultCount: allResults.length, realDataVersionId: updated.id });
          return send(res, 201, { result: record, updatedRunId: updated.id, calibration: updated.limits.realDataCalibration });
        }
      }
      if (route === "/api/config" && req.method === "GET") return send(res, 200, {
        hasServerOpenAIKey: Boolean(env("OPENAI_API_KEY")),
        hasFirecrawlKey: Boolean(firecrawlApiKey),
        defaultModel: normalizeOpenAIConfig().model,
        defaultFastModel: normalizeOpenAIConfig().fastModel,
        models: normalizeOpenAIConfig().models,
        budgetLimits: budgetGate.limits,
      });
      if (route === "/api/intake/discover" && req.method === "POST") {
        const body = await readJson(req);
        const settings = settingsFrom(body);
        const config = normalizeOpenAIConfig(settings);
        const enrich = config.apiKey ? async (text) => {
          try {
            return await gatedJson({
              settings, model: config.fastModel, system: DISCOVERY_SYSTEM_PROMPT,
              prompt: buildDiscoveryPrompt(text), schema: DISCOVERY_SCHEMA,
              schemaName: "startup_discovery", maxTokens: 1800, temperature: 0.2,
            }, { runId: `intake-${randomUUID()}`, job: "intake" });
          } catch (error) { if (error?.code === "BUDGET_EXCEEDED") throw error; return null; }
        } : null;
        const result = await intakeDiscovery({ name: clean(body.name, 100), websiteUrl: clean(body.websiteUrl, 600) }, { enrich });
        return send(res, 200, result);
      }
      // A founder's own file: the only input that replaces a guessed band with
      // a measurement. Kept off the network by design, and never auto-saved into
      // the evidence store unless the caller asks for that.
      if (route === "/api/intake/file" && req.method === "POST") {
        const body = await readJson(req);
        const name = clean(body.name, 200);
        const content = typeof body.content === "string" ? body.content : "";
        if (!content.trim()) return send(res, 400, { error: "Upload a file with something in it." });
        if (Buffer.byteLength(content, "utf8") > MAX_FILE_BYTES) return send(res, 413, { error: "That file is over 512 KB. Split it into the parts that carry the numbers." });
        const parsed = parseFounderFile({ name, text: content });
        if (!parsed.kind) return send(res, 400, { error: parsed.notes[0] || "That file type is not read." });
        let stored = { added: 0, duplicates: [] };
        if (body.save !== false) {
          try { stored = await evidence.addItems(parsed.items); }
          catch (error) { return send(res, 400, { error: clean(error.message, 300) || "That file's evidence could not be stored." }); }
        }
        return send(res, 200, {
          kind: parsed.kind,
          name,
          rates: parsed.rates,
          notes: parsed.notes,
          stored,
          items: parsed.items.map((item) => ({ tier: item.tier, title: item.title, text: item.text.slice(0, 240) })),
          note: parsed.rates && Object.keys(parsed.rates).length
            ? "Your numbers replace the starting estimates for those measures; other measures remain estimates."
            : "We read the notes as background, but they do not include a usable number. The run will use estimates for all starting rates.",
        });
      }
      if (route === "/api/signals/plan" && req.method === "POST") {
        const body = await readJson(req);
        const brief = validateStartupInput(body.brief);
        const plan = buildQueryPlan(brief);
        return send(res, 200, {
          plan,
          webSearchAvailable: Boolean(firecrawlApiKey) || openAIWebSearchAvailable(settingsFrom(body)),
          webSearchProvider: firecrawlApiKey ? "firecrawl" : openAIWebSearchAvailable(settingsFrom(body)) ? "openai" : "",
          note: "Nothing has been fetched. Check the search phrase, then choose which sources to use.",
        });
      }
      if (route === "/api/signals/collect" && req.method === "POST") {
        const body = await readJson(req);
        const brief = validateStartupInput(body.brief);
        // A founder may correct the plan before it is used, and collection uses
        // exactly what was shown.
        const plan = body.plan ? editQueryPlan({ ...buildQueryPlan(brief), ...body.plan }, body.plan, brief) : buildQueryPlan(brief);
        if (!plan.search) return send(res, 400, { error: "Add a search phrase before searching public information." });
        const settings = settingsFrom(body);
        const providerConfig = normalizeOpenAIConfig(settings);
        const includeWebSearch = body.useWebSearch === true;
        const openAIAvailable = openAIWebSearchAvailable(settings);
        if (includeWebSearch && !firecrawlApiKey && !openAIAvailable) {
          return send(res, 503, { error: "Searching the wider web needs a Firecrawl server key or an OpenAI key in Settings. Free public sources still work." });
        }
        const researchScope = `research-${randomUUID()}`;
        const firecrawlConnector = includeWebSearch && firecrawlApiKey ? createFirecrawlSearchConnector({
          apiKey: firecrawlApiKey,
          request: async ({ apiKey, query, limit, location, country }) => {
            const cacheKey = `firecrawl-search:v1:${country}:${location}:${query}`;
            const cached = await evidence.cached(cacheKey, () => gatedFirecrawlSearch({ apiKey, query, limit, location, country, runId: researchScope }));
            return cached.value;
          },
        }) : null;
        const webConnector = includeWebSearch && !firecrawlApiKey ? createSearchConnector({
          provider: "openai-web-search",
          apiKey: providerConfig.apiKey,
          request: async ({ query, limit }) => {
            const cacheKey = `web-search:v1:${providerConfig.fastModel}:${query}`;
            const cached = await evidence.cached(cacheKey, () => gatedWebSearch({ settings, model: providerConfig.models.intake, query, limit, runId: researchScope }));
            return cached.value;
          },
        }) : null;
        try {
          const outcome = await collectForBrief({
            brief,
            plan,
            fetch: signalFetch,
            store: evidence,
            connectors: connectorsForBrief(brief, { webSearch: webConnector, firecrawl: firecrawlConnector }),
            connectorRateGate,
          });
          return send(res, 200, {
            plan: outcome.plan,
            sources: outcome.sources,
            stored: outcome.stored,
            items: outcome.items,
            series: outcome.series,
            brief: outcome.brief,
          });
        } catch (error) {
          return send(res, error.status || 502, { error: clean(error.message, 400) || "The signals could not be collected." });
        }
      }
      if (route === "/api/signals/tapes" && req.method === "GET") {
        return send(res, 200, { tapes: tapes(), note: DEMO_TAPE_NOTE, examples: EXAMPLE_KEYS.map((key) => ({ key, id: EXAMPLES[key].id, label: EXAMPLES[key].brief.startupName })) });
      }
      if (route === "/api/signals/demo" && req.method === "POST") {
        const body = await readJson(req);
        const key = clean(body.example, 40) || "pawsmatch";
        const tape = tapeFor(key);
        if (!tape) return send(res, 400, { error: `Unknown demonstration tape ${key}. Use ${tapes().map((entry) => entry.key).join(", ")}.` });
        const brief = exampleBrief(key);
        // The real pipeline, with the socket replaced by a tape. Nothing is
        // stored: a demonstration must not become an entry in the evidence file.
        try {
          const outcome = await collectForBrief({
            brief,
            plan: buildQueryPlan(brief),
            fetch: createTapeFetch(tape),
            store: null,
            demo: true,
          });
          return send(res, 200, {
            demo: true,
            example: key,
            label: tape.label,
            note: DEMO_TAPE_NOTE,
            plan: outcome.plan,
            sources: outcome.sources,
            stored: { added: 0, duplicates: [] },
            items: outcome.items,
            series: outcome.series,
            brief: outcome.brief,
          });
        } catch (error) {
          return send(res, 500, { error: clean(error.message, 400) || "The demonstration could not be built." });
        }
      }
      if (route === "/api/runs/plan" && req.method === "GET") {
        const plan = resolvePlan({
          preset: clean(url.searchParams.get("preset"), 20) || "standard",
          policy: clean(url.searchParams.get("policy"), 20) || "rule",
          agents: url.searchParams.get("agents") ?? undefined,
          ticks: url.searchParams.get("ticks") ?? undefined,
        });
        return send(res, 200, { ...plan, providerReady: Boolean(normalizeOpenAIConfig().apiKey) });
      }
      if (route === "/api/studio/runs" && req.method === "GET") {
        await ensureExamples();
        await settleStalled();
        const stored = await store.listRuns();
        const legacy = legacySessions().filter((entry) => !stored.some((run) => run.id === entry.id));
        const rows = [
          ...stored.map((run) => {
            const live = runs.get(run.id);
            const { ownerPid: _ownerPid, ownerInstanceId: _ownerInstanceId, ...publicRun } = run;
            return { ...publicRun, ...(live ? { status: live.status } : {}), seeded: null };
          }),
          ...legacy,
        ].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
        return send(res, 200, { runs: rows });
      }
      const viewMatch = route.match(/^\/api\/runs\/([^/]+)\/view$/);
      if (viewMatch && req.method === "GET") {
        const id = segment(viewMatch[1]);
        if (!validId(id)) return send(res, 400, { error: "Invalid run id." });
        if (EXAMPLE_IDS.includes(id)) await ensureExamples();
        const stored = await store.readRun(id).catch(() => null);
        if (stored) {
          const view = runToView(stored, { eventCount: stored.events.length });
          // The timeline draws every finding as a marker, so the view carries the
          // list. A finished run that was never opened on the Findings screen has
          // none on disk yet: one pass over a log already in memory, written once.
          const provisional = Boolean(stored.manifest?.status && stored.manifest.status !== "complete");
          const reusableFindings = stored.findings?.runStatus === "complete" && stored.findings?.version === FINDINGS_VERSION;
          if (provisional) {
            const findings = detectFindings(stored).map((finding) => ({ ...finding, ...actionPlanFor(finding) }));
            view.findings = findings;
            view.findingsProvisional = true;
          } else if (!reusableFindings && stored.events?.length) {
            const findings = detectFindings(stored).map((finding) => ({ ...finding, ...actionPlanFor(finding) }));
            view.findings = findings;
            await store.writeFindings(id, { version: FINDINGS_VERSION, computedAt: new Date().toISOString(), count: findings.length, runStatus: "complete", findings }).catch(() => {});
          } else if (view.findings) {
            view.findings = backfillFindingTicks(view.findings, stored.events)
              .map((finding) => ({ ...finding, ...actionPlanFor(finding) }));
          }
          if (provisional && !stored.events?.length) view.findings = [];
          if (!provisional) view.findingsProvisional = false;
          return send(res, 200, view);
        }
        const legacy = readLegacySession(id);
        if (legacy) {
          try { return send(res, 200, sessionToView(legacy)); }
          catch { return send(res, 500, { error: "That saved run could not be read." }); }
        }
        return send(res, 404, { error: "Run not found." });
      }
      const researchMatch = route.match(/^\/api\/runs\/([^/]+)\/research$/);
      if (researchMatch && req.method === "PUT") {
        const id = segment(researchMatch[1]);
        if (!validId(id)) return send(res, 400, { error: "Invalid run id." });
        if (EXAMPLE_IDS.includes(id)) await ensureExamples();
        const stored = await store.readRun(id).catch(() => null);
        if (!stored) return send(res, 404, { error: "Run not found." });
        if (stored.manifest.demo || stored.manifest.fixture || EXAMPLE_IDS.includes(id)) {
          return send(res, 403, { error: "Example runs cannot save live public sources." });
        }
        if (stored.manifest.status && stored.manifest.status !== "complete") {
          return send(res, 409, { error: "Finish the simulation before adding sources to its report." });
        }
        const body = await readJson(req);
        const snapshot = makeResearchSnapshot(body);
        await store.writePublicResearch(id, snapshot);
        return send(res, 200, { research: snapshot });
      }
      const logMatch = route.match(/^\/api\/runs\/([^/]+)\/log$/);
      if (logMatch && req.method === "GET") {
        const id = segment(logMatch[1]);
        if (!validId(id)) return send(res, 400, { error: "Invalid run id." });
        if (EXAMPLE_IDS.includes(id)) await ensureExamples();
        const events = await store.readEvents(id, {
          from: url.searchParams.has("from") ? Number(url.searchParams.get("from")) : undefined,
          to: url.searchParams.has("to") ? Number(url.searchParams.get("to")) : undefined,
          type: clean(url.searchParams.get("type"), 60) || undefined,
          actor: clean(url.searchParams.get("actor"), 40) || undefined,
        });
        const limit = Math.min(50000, Math.max(1, Number(url.searchParams.get("limit")) || 400));
        const selected = events.length > limit ? events.slice(-limit) : events;
        return send(res, 200, { id, total: events.length, returned: selected.length, truncated: events.length > limit, events: selected });
      }
      if (route === "/api/runs" && req.method === "POST") {
        const body = await readJson(req);
        const brief = validateStartupInput(body.brief);
        const requestedPolicy = clean(body.config?.policy, 20) || "rule";
        const inputMode = clean(body.config?.inputMode, 30) || "synthetic";
        if (!["synthetic", "customer-data"].includes(inputMode)) {
          return send(res, 400, { error: "Choose a supported customer source for this run." });
        }
        if (inputMode === "customer-data" && requestedPolicy !== "rule") {
          return send(res, 400, { error: "Customer-data runs use simple rules and never call an AI provider. Choose the AI-assisted mode separately." });
        }
        if (inputMode !== "customer-data" && (body.customerArchetypes !== undefined || body.customers !== undefined)) {
          return send(res, 400, { error: "Choose the customer-data run mode and provide its grouped summary. Raw customer rows are not accepted." });
        }
        let customerSummary = null;
        if (inputMode === "customer-data") {
          try { customerSummary = validateCustomerSummary(body.customerArchetypes, { currentFeatures: customerFeatureLabels(brief.currentPlan) }); }
          catch (error) { return send(res, 400, { error: error.message || "Customer summary is not valid." }); }
        }
        if (!["rule", "llm", "hybrid"].includes(requestedPolicy)) {
          return send(res, 400, { error: `Unknown policy ${requestedPolicy}. Use rule, llm or hybrid.` });
        }
        const requested = resolvePlan({
          preset: clean(body.config?.preset, 20) || "standard",
          policy: requestedPolicy,
          agents: body.config?.agents,
          ticks: body.config?.ticks,
          decisionBatch: body.config?.decisionBatch,
          ceiling: body.config?.ceiling,
        });
        const ticks = requested.ticks;
        const agentCount = requested.agents;
        const policyName = requested.policy;
        const providerSettings = inputMode === "customer-data" ? {} : settingsFrom(body);
        const providerConfig = normalizeOpenAIConfig(providerSettings);
        if (policyName !== "rule" && !providerConfig.apiKey) {
          return send(res, 503, { error: "This AI-assisted run needs a key from your AI service. Add it under AI settings, or choose the free simple run." });
        }
        const estimateModel = providerConfig.models.swarm;
        const estimatedCostPerCall = policyName === "rule" ? 0 : budgetGate.estimate({ model: estimateModel, inputTokens: 10_000, outputTokens: 4_000 });
        if (policyName !== "rule" && estimatedCostPerCall === null) {
          return send(res, 400, { error: `The selected swarm model “${estimateModel}” has no price row. Add its current rates to app/lib/budget/model-prices.mjs before using it.` });
        }
        const estimatedCostUsd = Number((requested.estimatedCalls * (estimatedCostPerCall || 0)).toFixed(4));
        if (estimatedCostUsd > budgetGate.limits.runUsd) {
          return send(res, 429, { error: `This run is estimated at US$${estimatedCostUsd}, above the US$${budgetGate.limits.runUsd} per-run cap. Choose a smaller preset or a lower-cost model.` });
        }
        const ceiling = requested.ceiling;
        const decisionBatch = requested.decisionBatch;
        const id = randomUUID();
        const createdAt = new Date().toISOString();
        const seed = normalizeSeed(body.seed ?? Date.now());
        // Recorded on the manifest, because a fork at day zero must launch the
        // world the same way the parent did.
        const configuredReach = body.config?.initialReach;
        const numericReach = Number(configuredReach);
        const initialReach = inputMode === "customer-data"
          ? 0
          : configuredReach === undefined || configuredReach === null || !Number.isFinite(numericReach)
            ? 0.14
            : Math.min(0.9, Math.max(0, numericReach));
        const baseSampling = samplingProfileForBrief(brief);
        const sampling = inputMode === "customer-data"
          ? {
              ...baseSampling,
              cities: [],
              audience: { ...baseSampling.audience, mode: "grouped customer profiles" },
              geography: { ...baseSampling.geography, mode: "broad customer regions" },
              disclosure: "Starting profiles use grouped status and recent activity from your uploaded customer data. Age and region only describe groups; they do not teach the simulation local buying habits. Future choices are computer-simulated.",
            }
          : baseSampling;
        const segments = inputMode === "customer-data"
          ? customerDataSegments(customerSummary, { agents: agentCount })
          : neutralSegments().map((segment) => ({ ...segment, occupations: sampling.occupations }));
        let population = buildPopulation({ seed, count: agentCount, segments, cities: sampling.cities, sampling });
        if (inputMode === "customer-data") population = applyCustomerDataToPopulation(population, customerSummary, seed);
        const graph = buildGraph({ seed, agents: population.agents, channels: [...NEUTRAL_CHANNELS] });
        const reference = bandsFor(brief);
        const manifest = {
          schemaVersion: 2, id, startupName: brief.startupName, createdAt,
          status: "running", demo: false, fixture: false, legacy: false,
          ownerPid: process.pid, ownerInstanceId,
          parentRunId: null, forkTick: null, seed,
          ticks: { completed: 0, planned: ticks },
          config: { preset: requested.preset, policy: policyName, inputMode, model: policyName === "rule" ? null : providerConfig.model, fastModel: providerConfig.fastModel, models: providerConfig.models, agentCount, decisionBatch, callCeiling: policyName === "rule" ? 0 : ceiling, initialReach },
          budget: {
            estimatedCostUsd,
            costCapUsd: budgetGate.limits.runUsd,
            firecrawlCreditCap: budgetGate.limits.firecrawlRunCredits,
            firecrawlCredits: 0,
            finalCostUsd: null,
          },
          inputMode,
          ...(customerSummary ? {
            customerData: {
              recordCount: customerSummary.recordCount,
              fields: customerDataFields(customerSummary),
              rulesBased: true,
              ...(customerSummary.featureUsage ? { featureUsage: customerSummary.featureUsage } : {}),
            },
          } : {}),
          usage: { calls: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0, costUsd: 0, estimatedCostUsd: 0, firecrawlCredits: 0, costSource: "none", byModel: {} },
          // The band every day's rates are anchored to, with its own honesty flag.
          referenceClass: { id: reference.id, label: reference.label, assumptionOnly: reference.assumptionOnly, measured: reference.measured || [] },
          evidenceDigest: null, scorecard: null,
        };
        const run = { id, status: "running", input: brief, inputMode, createdAt, result: null, events: [], subscribers: new Set(), cancelled: false, providerSettings, budget: manifest.budget, engine: null, abortController: new AbortController(), policy: null, signals: [] };
        runs.set(id, run);

        // The run is readable the moment the id is returned; only the days are
        // produced asynchronously, so a client can watch from the first second.
        try {
          await store.createRun({ manifest, brief });
          await store.writePopulation(id, population);
          await store.writeGraph(id, graph);
          await store.writeMetrics(id, { ticks: [], summary: {} });
        } catch (error) {
          runs.delete(id);
          return send(res, 500, { error: clean(error.message, 400) || "The run could not be created." });
        }

        setImmediate(async () => {
          try {
            const engine = createEngine({ manifest, brief, population, graph, config: manifest.config, seed });
            run.engine = engine;
            // A signal submitted before the run reached this day is honoured now.
            for (const queued of run.signals.splice(0, run.signals.length)) engine.injectSignal(queued);
            if (inputMode !== "customer-data") seedLaunch(engine, { share: initialReach });
            const policy = policyFor(policyName, { runId: id, providerSettings, providerConfig, decisionBatch, ceiling, signal: run.abortController.signal });
            run.policy = policy;
            const snapshotEvery = boundedInt(body.config?.snapshotEvery, 1, 0, 60);
            await driveRun({ run, engine, policy, id, ticks, startTick: 0, series: [], agentCount, flushed: 0, snapshotEvery });
          } catch (error) {
            await failRun(run, id, error);
          }
        });

        return send(res, 202, { id, status: "running", policy: policyName, ticks, agents: agentCount, calls: 0, budget: { estimatedCostUsd, costCapUsd: budgetGate.limits.runUsd } });
      }

      // ── Phase 5 · branches and ensembles ──────────────────────────────────
      const branchesMatch = route.match(/^\/api\/runs\/([^/]+)\/branches$/);
      if (branchesMatch && req.method === "GET") {
        const parentId = segment(branchesMatch[1]);
        if (!validId(parentId)) return send(res, 400, { error: "Invalid run id." });
        const rows = (await store.listRuns()).filter((row) => row.parentRunId === parentId);
        return send(res, 200, { parentRunId: parentId, branches: rows });
      }

      // Two runs on one screen: the metrics that differ, and who ended up
      // somewhere else. Defaults to this run's parent, because that is the
      // comparison a branch exists to make.
      const compareMatch = route.match(/^\/api\/runs\/([^/]+)\/compare$/);
      if (compareMatch && req.method === "GET") {
        const variantId = segment(compareMatch[1]);
        if (!validId(variantId)) return send(res, 400, { error: "Invalid run id." });
        const variant = await store.readRun(variantId).catch(() => null);
        if (!variant?.manifest) return send(res, 404, { error: "Run not found." });
        const baseId = clean(url.searchParams.get("with"), 80) || variant.manifest.parentRunId;
        if (!baseId) return send(res, 400, { error: "This run has no parent to compare against. Name one with ?with=run-id." });
        if (!validId(baseId)) return send(res, 400, { error: "Invalid comparison run id." });
        const base = await store.readRun(baseId).catch(() => null);
        if (!base?.manifest) return send(res, 404, { error: "The comparison run was not found." });
        const rows = differingAgents(base, variant);
        return send(res, 200, {
          base: { id: base.manifest.id, startupName: base.manifest.startupName, summary: base.metrics?.summary || {}, ticks: base.manifest.ticks || {} },
          variant: { id: variant.manifest.id, startupName: variant.manifest.startupName, summary: variant.metrics?.summary || {}, ticks: variant.manifest.ticks || {} },
          forkTick: variant.manifest.forkTick ?? null,
          metrics: diffSummaries(base.metrics?.summary, variant.metrics?.summary),
          series: alignedSeries({ series: base.metrics?.ticks }, { series: variant.metrics?.ticks }),
          differingAgents: rows.slice(0, 40),
          differingCount: rows.length,
        });
      }

      const forkMatch = route.match(/^\/api\/runs\/([^/]+)\/fork$/);
      if (forkMatch && req.method === "POST") {
        const parentId = segment(forkMatch[1]);
        if (!validId(parentId)) return send(res, 400, { error: "Invalid run id." });
        const body = await readJson(req);
        const parent = await store.readManifest(parentId);
        if (!parent) return send(res, 404, { error: "Run not found." });
        const policyName = ["rule", "llm", "hybrid"].includes(parent.config?.policy) ? parent.config.policy : "rule";
        const providerSettings = settingsFrom(body);
        const providerConfig = normalizeOpenAIConfig(providerSettings);
        if (policyName !== "rule" && !providerConfig.apiKey) {
          return send(res, 503, { error: "Trying a change on this AI-assisted run needs the same AI service key. Add it under AI settings and try again." });
        }

        let fork;
        try {
          fork = await forkRun({
            store,
            parentId,
            tick: Number(body.tick),
            interventions: Array.isArray(body.interventions) ? body.interventions : [],
            label: clean(body.label, 120),
            ownerPid: process.pid,
            ownerInstanceId,
          });
        } catch (error) {
          return send(res, 400, { error: clean(error.message, 400) || "That fork is not possible." });
        }

        const forkPlan = resolvePlan({
          policy: policyName,
          agents: parent.config?.agentCount || 10,
          ticks: Math.max(1, (parent.ticks?.planned ?? 1) - Number(body.tick || 0)),
          decisionBatch: parent.config?.decisionBatch,
          ceiling: parent.config?.callCeiling,
        });
        const forkCostPerCall = policyName === "rule" ? 0 : budgetGate.estimate({ model: providerConfig.models.swarm, inputTokens: 10_000, outputTokens: 4_000 });
        const forkBudget = {
          estimatedCostUsd: forkCostPerCall === null ? null : Number((forkPlan.estimatedCalls * (forkCostPerCall || 0)).toFixed(4)),
          costCapUsd: budgetGate.limits.runUsd,
          firecrawlCreditCap: budgetGate.limits.firecrawlRunCredits,
          firecrawlCredits: 0,
          finalCostUsd: null,
        };
        fork.manifest.budget = forkBudget;
        fork.manifest.usage = { calls: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0, costUsd: 0, estimatedCostUsd: 0, firecrawlCredits: 0, costSource: "none", byModel: {} };
        await store.writeManifest(fork.id, { budget: forkBudget, usage: fork.manifest.usage });
        const run = { id: fork.id, status: "running", input: fork.brief, inputMode: fork.manifest.inputMode || fork.manifest.config?.inputMode || "synthetic", createdAt: fork.manifest.createdAt, result: null, events: [], subscribers: new Set(), cancelled: false, providerSettings, budget: forkBudget, engine: null, abortController: new AbortController(), policy: null, signals: [] };
        runs.set(fork.id, run);
        const ticks = fork.manifest.ticks?.planned ?? fork.manifest.ticks?.completed ?? 0;

        setImmediate(async () => {
          try {
            const engine = createForkEngine(fork);
            run.engine = engine;
            const policy = policyFor(policyName, { runId: fork.id, providerSettings, providerConfig, decisionBatch: parent.config?.decisionBatch, ceiling: parent.config?.callCeiling, signal: run.abortController.signal });
            run.policy = policy;
            await driveRun({
              run, engine, policy, id: fork.id, ticks,
              startTick: fork.manifest.forkTick,
              series: [...fork.prefixSeries],
              agentCount: fork.agentCount,
              // The prefix is already on disk; only the branch's own days are flushed.
              flushed: fork.prefixEvents.length,
              snapshotEvery: 1,
            });
          } catch (error) {
            await failRun(run, fork.id, error);
          }
        });

        return send(res, 202, {
          id: fork.id, parentRunId: parentId, forkTick: fork.manifest.forkTick,
          status: "running", policy: policyName, ticks, agents: fork.agentCount,
          interventions: fork.interventions, budget: { estimatedCostUsd: forkBudget.estimatedCostUsd, costCapUsd: forkBudget.costCapUsd },
        });
      }

      const ensembleMatch = route.match(/^\/api\/runs\/([^/]+)\/ensemble$/);
      if (ensembleMatch && req.method === "POST") {
        const id = segment(ensembleMatch[1]);
        if (!validId(id)) return send(res, 400, { error: "Invalid run id." });
        const body = await readJson(req);
        const parent = await store.readRun(id).catch(() => null);
        if (!parent?.manifest) return send(res, 404, { error: "Run not found." });
        const parentPolicy = parent.manifest.config?.policy || "rule";
        if (parentPolicy !== "rule") {
          return send(res, 503, { error: "Repeating an AI-assisted run is not available here yet. Choose a simple run; repeats are free there." });
        }
        const ticks = parent.manifest.ticks?.planned ?? parent.manifest.ticks?.completed ?? 0;
        const replicates = boundedInt(body.replicates, DEFAULT_REPLICATES, MIN_REPLICATES, MAX_REPLICATES);
        const lineage = [];
        let root = parent;
        while (root.manifest.parentRunId) {
          lineage.unshift(root);
          root = await store.readRun(root.manifest.parentRunId).catch(() => null);
          if (!root?.manifest) {
            return send(res, 409, { error: "The original run for this change is unavailable, so matched repeats cannot be run." });
          }
        }
        const branchScenario = lineage.length
          ? {
            forkTick: lineage[0].manifest.forkTick ?? lineage[0].manifest.branch?.tick ?? 0,
            interventions: lineage.flatMap((branch) => {
              const startTick = branch.manifest.forkTick ?? branch.manifest.branch?.tick ?? 0;
              return (branch.manifest.branch?.interventions || []).map((intervention) => ({
                ...intervention,
                startTick: Number.isInteger(intervention.startTick) ? intervention.startTick : startTick,
              }));
            }),
          }
          : {};
        const canPairWithOriginal = Boolean(
          lineage.length
          && branchScenario.forkTick !== undefined
          && root?.manifest
          && (root.manifest.config?.policy || "rule") === "rule",
        );
        const ensembleInput = canPairWithOriginal ? root : parent;
        const common = {
          brief: ensembleInput.brief || {},
          population: ensembleInput.population,
          graph: ensembleInput.graph,
          config: ensembleInput.manifest.config || {},
          seed: ensembleInput.manifest.seed,
          ticks,
          replicates,
          launchShare: ensembleInput.manifest.config?.initialReach ?? 0.14,
          makePolicy: () => createRulePolicy(),
        };
        let baseline = null;
        if (canPairWithOriginal) baseline = await runEnsemble(common);
        const ensemble = await runEnsemble({ ...common, ...branchScenario });
        const pairedComparison = baseline
          ? pairedDifferences(baseline.runs, ensemble.runs)
          : null;
        const stored = {
          createdAt: new Date().toISOString(),
          horizon: ticks,
          count: ensemble.count,
          seeds: ensemble.seeds,
          headline: ensemble.aggregate.headline,
          ticks: ensemble.aggregate.ticks,
          cohorts: ensemble.aggregate.cohorts,
          cohortTicks: ensemble.aggregate.cohortTicks,
          scenario: ensemble.scenario,
          pairedComparison,
        };
        await store.writeEnsemble(id, stored);
        return send(res, 200, { id, ...stored });
      }

      if (route === "/api/legacy/migrate" && req.method === "POST") {
        const result = await migrateSessionsDir(sessionsDir, store);
        return send(res, 200, result);
      }
      if (route === "/api/runs/v2" && req.method === "GET") {
        return send(res, 200, { runs: await store.listRuns() });
      }
      if (route === "/api/settings/test" && req.method === "POST") {
        const body = await readJson(req);
        const settings = settingsFrom(body);
        const config = normalizeOpenAIConfig(settings);
        const modelLister = options.listProviderModels || listProviderModels;
        const models = await budgetGate.execute({
          provider: "openai", runId: `settings-${randomUUID()}`, model: config.model, job: "followup",
          request: (hooks) => modelLister({ settings, ...hooks }),
        });
        return send(res, 200, { ok: true, models });
      }
      const signalMatch = route.match(/^\/api\/runs\/([^/]+)\/signal$/);
      if (signalMatch && req.method === "POST") {
        const id = segment(signalMatch[1]);
        const run = runs.get(id);
        if (!run) return send(res, 404, { error: "Run not found." });
        if (run.status !== "running") return send(res, 409, { error: "This run has finished. Start a new run to try a signal." });
        const body = await readJson(req);
        const label = clean(body.label, 160);
        if (label.length < 4) return send(res, 400, { error: "Describe the signal in at least 4 characters." });
        const kind = clean(body.kind, 20) || "manual";
        if (!["launch", "price", "competitor", "press", "outage", "manual"].includes(kind)) {
          return send(res, 400, { error: `Unknown signal kind ${kind}.` });
        }
        const signal = {
          label, kind,
          text: clean(body.text, 400),
          channel: clean(body.channel, 120) || null,
          segmentIds: Array.isArray(body.segmentIds) ? body.segmentIds.map((value) => clean(value, 60)).filter(Boolean) : null,
          share: Number(body.share ?? 0.5),
          evidenceIds: Array.isArray(body.evidenceIds) ? body.evidenceIds.map((value) => clean(value, 60)).filter(Boolean) : [],
        };
        run.signals.push(signal);
        emit(run, { phase: "signal", label: `Queued: ${signal.label}` });
        return send(res, 202, { id, queued: run.signals.length, signal });
      }
      const snapshotMatch = route.match(/^\/api\/runs\/([^/]+)\/snapshots$/);
      if (snapshotMatch && req.method === "GET") {
        const id = segment(snapshotMatch[1]);
        if (!validId(id)) return send(res, 400, { error: "Invalid run id." });
        return send(res, 200, { id, ticks: await store.listSnapshots(id) });
      }
      const snapshotOneMatch = route.match(/^\/api\/runs\/([^/]+)\/snapshots\/(\d+)$/);
      if (snapshotOneMatch && req.method === "GET") {
        const id = segment(snapshotOneMatch[1]);
        const tick = Number(snapshotOneMatch[2]);
        if (!validId(id) || !Number.isInteger(tick)) return send(res, 400, { error: "Invalid snapshot request." });
        const snapshot = await store.readSnapshot(id, tick);
        return snapshot ? send(res, 200, snapshot) : send(res, 404, { error: "No snapshot at that day." });
      }
      const cancelMatch = route.match(/^\/api\/runs\/([^/]+)\/cancel$/);
      if (cancelMatch && req.method === "POST") {
        const id = segment(cancelMatch[1]);
        const run = runs.get(id);
        if (!run) return send(res, 404, { error: "Run not found." });
        if (run.status !== "running") return send(res, 200, { id, status: run.status });
        run.cancelled = true;
        run.status = "cancelled";
        run.abortController?.abort();
        emit(run, { phase: "error", error: "Cancelled. The days already written stay readable." });
        return send(res, 200, { id, status: "cancelled", note: "The engine stops between days; finished days are kept." });
      }
      const runMatch = route.match(/^\/api\/runs\/([^/]+)$/);
      if (runMatch && req.method === "GET") {
        const id = segment(runMatch[1]);
        const run = runs.get(id);
        if (!run) return send(res, 404, { error: "Run not found." });
        return send(res, 200, { id, status: run.status, events: run.events });
      }
      const eventsMatch = route.match(/^\/api\/runs\/([^/]+)\/events$/);
      if (eventsMatch && req.method === "GET") {
        const id = segment(eventsMatch[1]);
        const run = runs.get(id);
        if (!run) return send(res, 404, { error: "Run not found." });
        res.writeHead(200, { ...SECURITY, "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", connection: "keep-alive" });
        res.write(": connected\n\n");
        for (const item of run.events) event(res, item);
        if (run.status !== "running") { res.end(); return; }
        run.subscribers.add(res);
        res.on("close", () => run.subscribers.delete(res));
        return;
      }
      const findingsMatch = route.match(/^\/api\/runs\/([^/]+)\/findings$/);
      if (findingsMatch && req.method === "GET") {
        const id = segment(findingsMatch[1]);
        if (!validId(id)) return send(res, 400, { error: "Invalid run id." });
        if (EXAMPLE_IDS.includes(id)) await ensureExamples();
        const run = await store.readRun(id).catch(() => null);
        if (!run?.manifest) return send(res, 404, { error: "Run not found." });

        const stored = run.findings;
        const fresh = url.searchParams.get("recompute") === "1";
        const provisional = Boolean(run.manifest.status && run.manifest.status !== "complete");
        if (stored?.findings && stored.runStatus === "complete" && stored.version === FINDINGS_VERSION && !fresh && !provisional) {
          // Findings written before findings carried a day are dated from their
          // own events, so an older run still marks its timeline.
          const dated = backfillFindingTicks(stored.findings, run.events)
            .map((finding) => ({ ...humanizeFinding(finding), ...actionPlanFor(finding) }));
          if (dated.some((finding, index) => finding.tick !== stored.findings[index]?.tick)) {
            await store.writeFindings(id, { ...stored, findings: dated }).catch(() => {});
          }
          return send(res, 200, {
            id,
            version: stored.version,
            computedAt: stored.computedAt || null,
            count: dated.length,
            findings: dated,
            eventCount: run.events.length,
            cached: true,
            provisional: false,
          });
        }

        // Detectors over the log, and nothing else: a run whose log is flat
        // returns an empty list rather than a plausible story.
        const findings = detectFindings(run).map((finding) => ({ ...humanizeFinding(finding), ...actionPlanFor(finding) }));
        const record = { version: FINDINGS_VERSION, computedAt: new Date().toISOString(), count: findings.length, runStatus: provisional ? "provisional" : "complete", findings };
        if (!provisional) await store.writeFindings(id, record).catch(() => {});
        return send(res, 200, { id, ...record, eventCount: run.events.length, cached: false, provisional });
      }

      // The plan triage: what the run says about the current and future plan the
      // founder supplied. No model, no second run — a reading of this run's log.
      const triageMatch = route.match(/^\/api\/runs\/([^/]+)\/triage$/);
      if (triageMatch && req.method === "GET") {
        const id = segment(triageMatch[1]);
        if (!validId(id)) return send(res, 400, { error: "Invalid run id." });
        if (EXAMPLE_IDS.includes(id)) await ensureExamples();
        const run = await store.readRun(id).catch(() => null);
        if (!run?.manifest) return send(res, 404, { error: "Run not found." });
        // Findings are the "what clicked" half, so they are computed once and
        // stored exactly as the Findings screen would store them.
        const stored = run.findings;
        const provisional = Boolean(run.manifest.status && run.manifest.status !== "complete");
        const reusableFindings = stored?.findings && stored.runStatus === "complete" && stored.version === FINDINGS_VERSION && !provisional;
        const findings = reusableFindings
          ? backfillFindingTicks(stored.findings, run.events).map((finding) => ({ ...humanizeFinding(finding), ...actionPlanFor(finding) }))
          : detectFindings(run).map((finding) => ({ ...humanizeFinding(finding), ...actionPlanFor(finding) }));
        if (!provisional && !reusableFindings) await store.writeFindings(id, { version: FINDINGS_VERSION, computedAt: new Date().toISOString(), count: findings.length, runStatus: "complete", findings }).catch(() => {});
        const triage = planTriage({ run: { ...run, findings }, brief: run.brief || {} });
        triage.sentence = triageSentence(triage);
        triage.provisional = provisional;
        return send(res, 200, triage);
      }

      if (route === "/api/analyst" && req.method === "POST") {
        const body = await readJson(req);
        const id = clean(body.runId, 80);
        const tick = Math.max(0, Number(body.tick) || 0);
        const messages = Array.isArray(body.messages) ? body.messages.slice(-12) : [];
        if (messages.at(-1)?.role !== "user") return send(res, 400, { error: "Ask a question first." });
        if (EXAMPLE_IDS.includes(id)) await ensureExamples();

        const question = String(messages.at(-1)?.content || "").slice(0, 800);
        const stored = id && validId(id) ? await store.readRun(id).catch(() => null) : null;
        const evidenceItems = await evidence.items();
        const config = normalizeOpenAIConfig(settingsFrom(body));

        const stream = (write) => {
          res.writeHead(200, { ...SECURITY, "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", connection: "keep-alive" });
          res.write(": connected\n\n");
          let closed = false;
          res.on("close", () => { closed = true; });
          write((payload) => { if (!closed) event(res, payload); });
          if (!closed) res.end();
        };

        // The analyst answers from the run's own log, through its own tools.
        if (stored) {
          const run = { manifest: stored.manifest, brief: stored.brief, population: stored.population, graph: stored.graph, metrics: stored.metrics, events: stored.events };
          if (!config.apiKey) {
            const answer = localAnswer({ run, question, evidence: evidenceItems });
            return stream((sendEvent) => {
              sendEvent({ t: answer.sentences.map((sentence) => sentence.text).join(" ") });
              sendEvent({ done: true, local: "Answered locally from this run's log (no model configured).", citations: answer.citations });
            });
          }
          const analyst = createAnalyst({ requestJson: (requestOptions) => gatedJson(requestOptions, { runId: id, job: "followup" }), settings: settingsFrom(body), model: config.models.followup || config.fastModel || config.model });
          try {
            const answer = await analyst.answer({ question, run, evidence: evidenceItems, tick });
            return stream((sendEvent) => {
              sendEvent({ t: answer.sentences.map((sentence) => sentence.text).join(" ") });
              sendEvent({ done: true, citations: answer.citations, confidence: answer.confidence, dropped: answer.dropped, uncited: answer.uncited, looked: answer.looked });
            });
          } catch (error) {
            return stream((sendEvent) => sendEvent({ error: clean(error.message, 400) || "The analyst could not answer." }));
          }
        }

        // A converted legacy run has no event log to query, so it is explained
        // from its three checkpoints instead — and says so.
        let view = null;
        if (id && validId(id)) {
          const legacy = readLegacySession(id);
          if (legacy) { try { view = sessionToView(legacy); } catch { view = null; } }
        }
        if (!view) return send(res, 404, { error: "Load a run before asking the analyst." });
        if (!config.apiKey) return send(res, 503, { error: "No model key configured. The dock answers locally from the run's numbers." });

        const counts = Object.fromEntries(["unaware", "aware", "trial", "active", "paying", "lapsed", "churned"].map((stage) => [stage, 0]));
        for (const agent of view.agents) {
          let stage = "unaware";
          for (const change of agent.changes || []) { if (change.tick > tick) break; stage = change.stage; }
          counts[stage] += 1;
        }
        const dayAt = view.series[Math.min(tick, view.series.length - 1)] || {};
        const system = `You are the analyst in CrucibleFish. You explain one converted legacy run, which has three checkpoints and no event log. You are not one of the simulated people and must never claim to be a real person, investor or lawyer.
Answer in first person, terse and specific. Cite numbers from the context below. Never invent a result, a market fact, or a customer quote. If the context cannot answer, say so. Keep answers under 150 words.
RUN CONTEXT (JSON): ${JSON.stringify({
          startup: view.brief.startupName,
          pitch: view.brief.oneLinePitch,
          customer: view.brief.targetCustomer,
          geography: view.brief.targetGeography,
          payer: view.brief.businessModel,
          price: view.brief.proposedPricing,
          legacy: true,
          seed: view.seed,
          totalDays: view.ticks?.planned,
          currentDay: tick,
          stagesToday: counts,
          seriesToday: dayAt,
          caveat: view.summary?.cleanliness?.consistent === false ? view.summary.cleanliness.note : "",
        })}`;

        res.writeHead(200, { ...SECURITY, "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", connection: "keep-alive" });
        res.write(": connected\n\n");
        let closed = false;
        res.on("close", () => { closed = true; });
        try {
          const completion = await gatedChat({ settings: settingsFrom(body), system, messages, onText: (text) => { if (!closed) event(res, { t: text }); } }, { runId: id || `legacy-chat-${randomUUID()}`, job: "followup" });
          if (!closed) event(res, { done: true, truncated: completion.truncated, usage: completion.usage, legacy: true });
        } catch (error) {
          if (!closed) event(res, { error: clean(error.message, 500) || "The analyst could not answer." });
        }
        if (!closed) res.end();
        return;
      }

      if (route.startsWith("/api/")) return send(res, 404, { error: "API route not found." });
      if (!["GET", "HEAD"].includes(req.method)) return send(res, 405, "Method not allowed", "text/plain; charset=utf-8");
      const decodedRoute = segment(route);
      if (decodedRoute === null) return send(res, 404, "Not found", "text/plain; charset=utf-8");
      let file = decodedRoute === "/"
        ? path.join(PUBLIC, "validation.html")
        : ["/studio", "/studio/"].includes(decodedRoute)
          ? path.join(PUBLIC, "index.html")
          : path.resolve(PUBLIC, `.${decodedRoute}`);
      if (file !== PUBLIC && !file.startsWith(PUBLIC + path.sep)) return send(res, 404, "Not found", "text/plain; charset=utf-8");
      if (file === PUBLIC || (fs.existsSync(file) && fs.statSync(file).isDirectory())) file = path.join(file, "index.html");
      if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, "Not found", "text/plain; charset=utf-8");
      res.writeHead(200, { ...SECURITY, "content-type": TYPES[path.extname(file)] || "application/octet-stream", "cache-control": "no-store" });
      if (req.method === "HEAD") return res.end();
      fs.createReadStream(file).pipe(res);
      return;
    } catch (error) {
      if (res.headersSent) { res.end(); return; }
      const validation = /Complete the|Describe the|Add at least|Every .* needs|valid JSON|at least 8 characters|valid website URL|http and https|website URL first|Private network|not reachable|redirected too many times|website returned|readable web page/i.test(error.message);
      return send(res, error.status || (validation ? 400 : 500), { error: clean(error.message, 800) || "Unexpected server error." });
    }
  });
  server.on("close", () => activeServerInstances.delete(ownerInstanceId));
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || env("PORT")) || 4740;
  const server = createAppServer();
  server.listen(port, "127.0.0.1", () => console.log(`CrucibleFish on http://localhost:${port}`));
}

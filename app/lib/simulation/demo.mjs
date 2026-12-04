import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createBudgetGate } from "../budget/gate.mjs";
import { DEFAULT_JOB_MODELS, MODEL_PRICE_TABLE } from "../budget/model-prices.mjs";
import { createRunStore } from "../runstore.mjs";
import { runSimulation } from "./run.mjs";

export function evidenceFixture() {
  return Array.from({ length: 12 }, (_, index) => ({
    id: `e-${index + 1}`,
    url: `https://source-${index % 3 + 1}.example/review/${index + 1}`,
    source: "synthetic-test-review",
    tier: "community",
    publishedAt: "2025-01-01",
    text: `Sample ${index + 1}: customers say weekly meal planning takes too long and they use spreadsheets today. Weekly recommendations are hard to trust. Random recipe ideas ignore household budgets and grocery lists. A competing app costs PHP 49 per month.`,
  }));
}

export function inputFor(kind) {
  const price = kind === "overpriced" ? "PHP 198 per month" : "PHP 99 per month";
  return {
    startupName: kind,
    oneLinePitch: kind === "weak"
      ? "A weekly meal planning app that shuffles random recipes without using your budget or grocery list."
      : "A mobile meal planning app that turns a family's budget into a weekly grocery list.",
    targetCustomer: kind === "audience-shift" ? "College students who do not cook or plan meals at home" : "Philippine households planning weekly meals",
    targetGeography: "Philippines",
    proposedPricing: price,
    currentPlan: kind === "weak"
      ? "Daily recipe shuffle\nAnimated cooking mascot\nShare a recipe"
      : kind === "no-core"
        ? "One-tap grocery list\nShared household list"
        : "Weekly budget-aware meal plan\nOne-tap grocery list\nShared household list",
    currentWorkaround: "Spreadsheets and chat messages",
  };
}

export function mockModel() {
  return async ({ job, schemaName, prompt, onRequestStart, onUsage }) => {
    await onRequestStart?.();
    await onUsage?.({ prompt_tokens: 100, completion_tokens: 100 });
    if (schemaName === "cruciblefish_evidence_extraction") {
      const ids = [...prompt.matchAll(/EVIDENCE_ID: (e-\d+)/g)].map((match) => match[1]);
      const rows = evidenceFixture().filter((item) => ids.includes(item.id));
      return { findings: rows.flatMap((item) => [
        { evidenceId: item.id, kind: "pain", value: "meal planning takes too long", quote: "meal planning takes too long" },
        { evidenceId: item.id, kind: "alternative", value: "spreadsheets", quote: "they use spreadsheets today" },
        { evidenceId: item.id, kind: "objection", value: "setup takes time", quote: "takes too long" },
        { evidenceId: item.id, kind: "objection", value: "weekly recommendations are hard to trust", quote: "Weekly recommendations are hard to trust" },
        { evidenceId: item.id, kind: "objection", value: "random recipe ideas ignore household budgets", quote: "Random recipe ideas ignore household budgets and grocery lists" },
        { evidenceId: item.id, kind: "customerWords", value: "takes too long", quote: "takes too long" },
        { evidenceId: item.id, kind: "pricePaid", value: "PHP 49 per month", quote: "PHP 49 per month" },
      ]) };
    }
    if (schemaName === "cruciblefish_evidence_clusters") {
      const input = JSON.parse(prompt.slice(prompt.indexOf("\n[") + 1));
      return { clusters: [0, 1, 2].map((group) => ({ label: `Need group ${group + 1}`, findingIds: input.filter((_, index) => index % 3 === group).map((field) => field.id) })) };
    }
    if (schemaName === "cruciblefish_synthetic_personas") {
      const requested = Number(prompt.match(/Create exactly (\d+)/)?.[1] || 10);
      const segmentStart = prompt.indexOf("Segment context: ") + "Segment context: ".length;
      const segmentEnd = prompt.indexOf("\nEvidence quotes:", segmentStart);
      const segment = JSON.parse(prompt.slice(segmentStart, segmentEnd));
      return { personas: Array.from({ length: requested }, (_, index) => ({
        id: `mock-${index}`, label: `Persona ${index + 1}`, currentWorkaround: "spreadsheets", monthlyBudget: 250,
        switchingCost: 1, setupEffort: 1, skepticism: 1, problemSeverity: 4, evidenceIds: segment.evidenceIds.slice(0, 2),
      })) };
    }
    if (schemaName === "cruciblefish_persona_reactions") {
      const personas = JSON.parse(prompt.match(/Personas: (\[[^\n]+\])\nEvidence quotes:/)?.[1] || "[]");
      const offerStart = prompt.indexOf("Offer: ") + "Offer: ".length;
      const offerEnd = prompt.indexOf("\nSegment:", offerStart);
      const offer = JSON.parse(prompt.slice(offerStart, offerEnd));
      const overpriced = prompt.includes("PHP 198 per month");
      const audienceMismatch = /college students who do not cook/i.test(offer.audience);
      const weak = prompt.includes("random recipes without using your budget or grocery list") || !offer.features.includes("Weekly budget-aware meal plan") || audienceMismatch;
      return { reactions: personas.map((persona) => ({
        personaId: persona.id,
        comprehension: weak ? "I do not understand it." : "It makes a weekly meal plan and grocery list from a budget.",
        comprehensionScore: 5,
        initialWouldTry: weak ? "no" : "yes",
        wouldTry: weak ? "no" : "yes",
        socialPeerIds: personas.filter((peer) => peer.id !== persona.id).slice(0, 3).map((peer) => peer.id),
        wouldPay: !overpriced && !weak,
        objection: weak ? "Random recipe ideas ignore household budgets and grocery lists." : /p001$/.test(persona.id) ? "Weekly recommendations are hard to trust." : "",
        objectionEvidenceIds: weak || /p001$/.test(persona.id) ? [persona.evidenceIds[0]] : [],
        priceTooCheap: 20,
        priceBargain: 50,
        priceExpensive: 150,
        priceTooExpensive: 300,
        maxDiffChoices: (persona.maxDiffTasks || []).map((task) => {
          const mostValuable = task.features.includes(offer.features[0]) ? offer.features[0] : task.features[0];
          return { taskIndex: task.taskIndex, mostValuable, leastValuable: task.features.find((feature) => feature !== mostValuable) };
        }),
        switchTrigger: "A week of useful recommendations",
      })) };
    }
    if (schemaName === "cruciblefish_report_wording") return { reasonSentence: "A source-backed simulated reaction summary.", whatWouldChange: "A real landing-page test could change the result." };
    throw new Error(`Unexpected mock model request: ${job}/${schemaName}`);
  };
}

export async function runFixture(kind, root) {
  const runId = `sim-${kind}`;
  const store = createRunStore(path.join(root, "runs"));
  const gate = createBudgetGate({
    ledgerPath: path.join(root, `${kind}-ledger.json`),
    prices: { "gpt-6-luna": MODEL_PRICE_TABLE["gpt-6-luna"], "gpt-6.2-sol": MODEL_PRICE_TABLE["gpt-6.2-sol"] },
  });
  return runSimulation({
    runId, preset: "quick", brief: inputFor(kind), store, requestJson: mockModel(), budgetGate: gate,
    settings: { apiKey: "your_api_key_here", models: DEFAULT_JOB_MODELS },
    collectEvidence: async () => ({ items: evidenceFixture(), sources: [1, 2, 3].map((id) => ({ id: `source-${id}`, ok: true, fetched: 4, skipped: 0, note: "synthetic test source" })) }),
  });
}

function summarize(name, simulation) {
  const personasById = new Map(simulation.personas.map((persona) => [persona.id, persona]));
  const customerSample = (simulation.reactions?.[0]?.reactions || []).slice(0, 3).flatMap((reaction) => {
    const persona = personasById.get(reaction.personaId);
    if (!persona) return [];
    const segment = simulation.segments.find((item) => item.id === reaction.segmentId);
    return [{
      label: persona.label,
      segment: segment?.name || "Evidence group",
      currentWorkaround: persona.currentWorkaround,
      comprehension: reaction.comprehension,
      initialWouldTry: reaction.initialWouldTry,
      wouldTry: reaction.wouldTry,
      wouldPay: reaction.wouldPay,
      switchTrigger: reaction.switchTrigger,
    }];
  });
  return {
    name,
    verdict: simulation.verdict.label,
    reason: simulation.verdict.reason,
    coverage: simulation.coverage.status,
    evidenceItems: simulation.evidence.length,
    personas: simulation.personas.length,
    replicates: simulation.reactions.length,
    behaviorAdjustedTryIntent: simulation.aggregates[0]?.behaviorAdjustedTryIntent ?? null,
    behaviorAdjustedPayIntent: simulation.aggregates[0]?.behaviorAdjustedPayIntent ?? null,
    priceFit: simulation.aggregates[0]?.priceFit ?? null,
    sourceDomains: [...new Set(simulation.evidence.map((item) => new URL(item.sourceUrl).hostname))],
    customerSample,
    objections: (simulation.aggregates[0]?.topObjections || []).map((item) => ({
      text: item.text,
      weightedShare: item.weightedShare,
      evidence: item.evidence.map(({ quote, sourceUrl }) => ({ quote, sourceUrl })),
    })),
  };
}

export async function runOfflineDemo() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "cruciblefish-offline-demo-"));
  try {
    const scenarios = [
      ["Strong offer", "strong"],
      ["Weak offer", "weak"],
      ["Overpriced offer", "overpriced"],
      ["Core feature removed", "no-core"],
      ["Audience changed", "audience-shift"],
    ];
    const cases = [];
    for (const [name, kind] of scenarios) cases.push(summarize(name, await runFixture(kind, root)));
    return {
      mode: "offline-mock",
      disclaimer: "Synthetic test evidence from reserved .example domains and a deterministic mock model. These are not market findings. No network or paid provider calls are made.",
      paidCalls: 0,
      networkCalls: 0,
      cases,
    };
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
}

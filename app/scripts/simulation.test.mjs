import "./test-env.mjs";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { createBudgetGate } from "../lib/budget/gate.mjs";
import { DEFAULT_JOB_MODELS, MODEL_PRICE_TABLE } from "../lib/budget/model-prices.mjs";
import { createRunStore } from "../lib/runstore.mjs";
import { evidenceCoverage, extractEvidence, normalizeEvidence } from "../lib/simulation/evidence.mjs";
import { aggregateReplicate, reactPersonas } from "../lib/simulation/reactions.mjs";
import { generatePersonas } from "../lib/simulation/personas.mjs";
import { estimateSimulationCost, runSimulation } from "../lib/simulation/run.mjs";
import { decideVerdict, VERDICT_RULES } from "../lib/simulation/verdict.mjs";
import { planEvidenceSearches, estimatedFirecrawlCredits } from "../lib/simulation/sources.mjs";
import { createFirecrawlSearchConnector } from "../lib/signals/connectors/firecrawl.mjs";
import { createSearchConnector } from "../lib/signals/connectors/websearch.mjs";

function tempDir() { return fs.mkdtemp(path.join(os.tmpdir(), "cf-simulation-")); }

test("Firecrawl allocates broad and alternative-focused searches without restricted domains", () => {
  const plan = planEvidenceSearches("meal planning reviews", 5);
  assert.deepEqual(plan.map((row) => row.limit), [3, 2]);
  assert.match(plan[1].query, /alternatives|pricing/i);
  assert.doesNotMatch(JSON.stringify(plan), /play\.google\.com|reddit\.com|g2\.com|capterra\.com/i);
  assert.ok(estimatedFirecrawlCredits(plan) <= 10);
  assert.equal(estimatedFirecrawlCredits(plan), 9);
  assert.equal(estimatedFirecrawlCredits(planEvidenceSearches("meal planning", 2)), 4);
  assert.equal(estimatedFirecrawlCredits(planEvidenceSearches("meal planning", 0)), 0);
});

test("Firecrawl results retain only permitted generic web sources", async () => {
  const connector = createFirecrawlSearchConnector({
    apiKey: "your_api_key_here",
    request: async () => ({ results: [
      { url: "https://play.google.com/store/apps/details?id=example", markdown: "A published app review quote." },
      { url: "https://www.reddit.com/r/apps/comments/example", markdown: "A forum discussion quote." },
      { url: "https://www.g2.com/products/example/reviews", markdown: "A software review quote." },
    ] }),
  });
  const result = await connector.collect({ search: "product reviews", limit: 3 });
  assert.deepEqual(result.items, []);
  assert.equal(result.status.skipped, 3);
});

test("backtest cutoffs retain provider publication dates and reject undated results", async () => {
  const connector = createFirecrawlSearchConnector({
    apiKey: "your_api_key_here",
    request: async () => ({ results: [
      { url: "https://source.example/old", markdown: "A dated customer discussion about meal planning and grocery shopping.", publishedAt: "2025-04-01" },
      { url: "https://source.example/unknown", markdown: "An undated customer discussion about meal planning and grocery shopping." },
      { url: "https://source.example/new", markdown: "A later customer discussion about meal planning and grocery shopping.", publishedAt: "2025-07-01" },
    ] }),
  });
  const collected = await connector.collect({ search: "meal planning grocery shopping", limit: 3 }, { now: () => Date.parse("2026-12-03T00:00:00.000Z") });
  const normalized = normalizeEvidence(collected.items, { cutoff: "2025-06-01" });
  assert.deepEqual(normalized.items.map((item) => item.sourceUrl), ["https://source.example/old"]);
  assert.equal(normalized.items[0].publishedAt, "2025-04-01");
  assert.equal(normalized.cut, 2);
});

test("OpenAI web search never fetches links from policy-restricted domains", async () => {
  const fetched = [];
  const connector = createSearchConnector({
    provider: "openai-web-search",
    apiKey: "your_api_key_here",
    request: async () => ({ results: [
      { url: "https://www.reddit.com/r/apps/comments/example", title: "Forum result", snippet: "A summary." },
      { url: "https://source.example/allowed", title: "Public article", snippet: "A summary." },
    ] }),
  });
  const result = await connector.collect({ search: "consumer app feedback" }, {
    fetch: async (url) => {
      fetched.push(String(url));
      return { url: String(url), status: 200, headers: {}, body: "<article>A public article with enough readable detail to cite.</article>" };
    },
  });
  assert.deepEqual(fetched, ["https://source.example/allowed"]);
  assert.equal(result.items.length, 1);
});

test("OpenAI search connector passes source dates through to the backtest cutoff", async () => {
  const connector = createSearchConnector({
    provider: "openai-web-search",
    apiKey: "your_api_key_here",
    request: async () => ({ results: [{
      url: "https://source.example/dated",
      title: "Meal planning discussion",
      snippet: "AI summary, not a direct quote: meal planning and grocery shopping.",
      publishedAt: "2025-02-11",
    }] }),
  });
  const collected = await connector.collect({ search: "meal planning grocery shopping", limit: 1 }, {
    fetch: async () => ({
      url: "https://source.example/dated",
      status: 200,
      headers: { "content-type": "text/html" },
      body: '<meta property="article:published_time" content="2025-02-11"><article>Meal planning took too long, so shoppers made grocery lists by hand.</article>',
    }),
  });
  const normalized = normalizeEvidence(collected.items, { cutoff: "2025-06-01" });
  assert.equal(normalized.items.length, 1);
  assert.equal(normalized.items[0].publishedAt, "2025-02-11");
  assert.equal(normalized.items[0].quote, "Meal planning took too long, so shoppers made grocery lists by hand.");
  assert.doesNotMatch(normalized.items[0].quote, /AI summary, not a direct quote/i);
});

test("persona generation varies its framing and temperature across evidence segments", async () => {
  const segments = [1, 2, 3].map((index) => ({ id: `seg-${index}`, name: `Need ${index}`, evidenceIds: [`e-${index}-a`, `e-${index}-b`] }));
  const findings = segments.flatMap((segment) => segment.evidenceIds.map((evidenceId, index) => ({
    id: `${evidenceId}-finding`, kind: index ? "alternative" : "pain", value: "weekly planning", quote: "weekly planning is hard",
    evidenceId, sourceUrl: `https://source-${segment.id}-${index}.example/review`,
  })));
  const requests = [];
  await generatePersonas({
    segments, findings, countPerSegment: 30, model: "test-luna",
    requestJson: async (request) => {
      requests.push(request);
      const count = Number(request.prompt.match(/Create exactly (\d+)/)?.[1]);
      const contextStart = request.prompt.indexOf("Segment context: ") + "Segment context: ".length;
      const contextEnd = request.prompt.indexOf("\nEvidence quotes:", contextStart);
      const segment = JSON.parse(request.prompt.slice(contextStart, contextEnd));
      return { personas: Array.from({ length: count }, (_, index) => ({ id: `m${index}`, currentWorkaround: "manual", switchingCost: 2, setupEffort: 2, skepticism: 2, problemSeverity: 4, evidenceIds: segment.evidenceIds })) };
    },
  });
  assert.deepEqual(requests.map((request) => request.temperature), [0.45, 0.6, 0.75]);
  assert.equal(new Set(requests.map((request) => request.prompt.match(/generation lens: ([^\n]+)/)?.[1])).size, 3);
});

test("evidence requires public URLs, records provenance, applies cutoff, and removes personal data", () => {
  const result = normalizeEvidence([
    { id: "one", url: "https://reviews.example/1", source: "reviews", tier: "community", publishedAt: "2025-01-01", text: "I paid PHP 199 and hate the slow setup. Contact me at jane@example.com." },
    { id: "two", url: "https://reviews.example/2", source: "reviews", tier: "community", at: "2024-01-01", text: "This is old but has no publication date available." },
    { id: "three", url: "file:///private", text: "A local file must never be source evidence." },
  ], { cutoff: "2025-06-01", now: () => "2026-12-03T00:00:00.000Z" });
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].sourceUrl, "https://reviews.example/1");
  assert.equal(result.items[0].publishedAt, "2025-01-01");
  assert.match(result.items[0].quote, /\[email removed\]/);
  assert.equal(result.items[0].quote.includes("jane@example.com"), false);
  assert.equal(result.cut, 2);
});

test("evidence collection drops unrelated results and deduplicates canonical URLs and content", () => {
  const result = normalizeEvidence([
    { id: "relevant", url: "https://reviews.example/meal?utm_source=web", source: "reviews", text: "Meal planning takes too long for weekly grocery lists." },
    { id: "duplicate", url: "https://reviews.example/meal", source: "reviews", text: "Meal planning takes too long for weekly grocery lists." },
    { id: "unrelated", url: "https://news.example/gaming", source: "news", text: "The new console has a very bright display and good speakers." },
  ], { brief: { oneLinePitch: "A meal planning app for households", targetCustomer: "weekly grocery shoppers" } });
  assert.equal(result.items.length, 1);
  assert.equal(result.duplicates, 1);
  assert.equal(result.droppedByRelevance, 1);
  assert.ok(result.items[0].relevanceScore > 0);
});

test("extracted claims are kept only when their exact quotes match their source", async () => {
  const source = normalizeEvidence([{ id: "source-1", url: "https://reviews.example/app", source: "reviews", text: "The weekly meal plan saves me time, but setup is confusing." }]).items;
  const result = await extractEvidence({
    items: source, model: "test-luna", batchSize: 1,
    requestJson: async () => ({ findings: [
      { evidenceId: "source-1", kind: "pain", value: "setup is confusing", quote: "setup is confusing" },
      { evidenceId: "source-1", kind: "objection", value: "the app is free", quote: "the app is free" },
      { evidenceId: "another-source", kind: "pain", value: "saves time", quote: "The weekly meal plan saves me time" },
    ] }),
  });
  assert.equal(result.items[0].extracted.length, 1);
  assert.equal(result.items[0].extracted[0].quote, "setup is confusing");
  assert.equal(result.dropped.unsupportedQuote, 1);
});

test("reaction objections use a quote that supports the objection and drop mismatched evidence", async () => {
  const persona = { id: "p-1", segmentId: "seg-1", evidenceIds: ["e-1"], switchingCost: 1, setupEffort: 1 };
  const segment = { id: "seg-1", name: "Need", evidenceIds: ["e-1"], share: 1 };
  const source = { id: "e-1:1", evidenceId: "e-1", kind: "objection", value: "weekly recommendations are hard to trust", quote: "Weekly recommendations are hard to trust.", sourceUrl: "https://reviews.example/1" };
  const responseFor = (objection) => ({ reactions: [{
    personaId: "p-1", objection, objectionEvidenceIds: ["e-1"], initialWouldTry: "maybe", wouldTry: "maybe",
    socialPeerIds: [], wouldPay: false, priceTooCheap: null, priceBargain: null, priceExpensive: null,
    priceTooExpensive: null, maxDiffChoices: [],
  }] });
  const common = { personas: [persona], segments: [segment], findings: [source], brief: { oneLinePitch: "Weekly recommendations" }, seeds: [1] };
  const supported = await reactPersonas({ ...common, requestJson: async () => responseFor("Weekly recommendations are hard to trust.") });
  assert.equal(supported.replicates[0].reactions[0].objectionEvidence[0].quote, source.quote);
  const mismatched = await reactPersonas({ ...common, findings: [{ ...source, quote: "The recipe list needs more options." }], requestJson: async () => responseFor("The subscription price is too high.") });
  assert.equal(mismatched.replicates[0].reactions[0].objection, "");
  assert.deepEqual(mismatched.replicates[0].reactions[0].objectionEvidence, []);
});

test("the rules table emits only the four fixed verdicts and prevents uncited objections", () => {
  assert.deepEqual(VERDICT_RULES.map((rule) => rule.verdict).filter((value, index, all) => all.indexOf(value) === index), [
    "Not enough signal", "Fix this first", "Change the offer", "Go test it",
  ]);
  const verdict = decideVerdict({ aggregate: { segments: [], topObjections: [], features: [], sourceCount: 0, priceFit: null }, coverage: "insufficient" });
  assert.equal(verdict.label, "Not enough signal");
  assert.equal(verdict.authority, "deterministic-rules-table");
  assert.deepEqual(verdict.metrics.replicateVerdicts, []);
});

function evidenceFixture() {
  return Array.from({ length: 12 }, (_, index) => ({
    id: `e-${index + 1}`,
    url: `https://source-${index % 3 + 1}.example/review/${index + 1}`,
    source: "review",
    tier: "community",
    publishedAt: "2025-01-01",
    text: `Sample ${index + 1}: customers say weekly meal planning takes too long and they use spreadsheets today. A competing app costs PHP 49 per month.`,
  }));
}

function inputFor(kind) {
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

function mockModel() {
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
        objection: weak ? "The value is unclear." : /p001$/.test(persona.id) ? "I would need to trust the weekly recommendations." : "",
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
    assert.fail(`Unexpected model request: ${job}/${schemaName}`);
  };
}

async function runFixture(kind, root, hooks = {}) {
  const runId = `sim-${kind}`;
  const store = createRunStore(path.join(root, "runs"));
  const gate = createBudgetGate({
    ledgerPath: path.join(root, `${kind}-ledger.json`), prices: { "gpt-6-luna": MODEL_PRICE_TABLE["gpt-6-luna"], "gpt-6.2-sol": MODEL_PRICE_TABLE["gpt-6.2-sol"] },
  });
  return runSimulation({
    runId, preset: "quick", brief: inputFor(kind), store, requestJson: mockModel(), budgetGate: gate,
    settings: { apiKey: "your_api_key_here", models: DEFAULT_JOB_MODELS },
    collectEvidence: async () => ({ items: evidenceFixture(), sources: [1, 2, 3].map((id) => ({ id: `source-${id}`, ok: true, fetched: 4, skipped: 0, note: "" })) }),
    ...hooks,
  });
}

test("strong, weak, and overpriced offers produce distinct grounded verdicts and immutable saved runs", async (t) => {
  const root = await tempDir();
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const strong = await runFixture("strong", root);
  const weak = await runFixture("weak", root);
  const overpriced = await runFixture("overpriced", root);
  const noCore = await runFixture("no-core", root);
  assert.deepEqual([strong.verdict.label, weak.verdict.label, overpriced.verdict.label], ["Go test it", "Fix this first", "Change the offer"], JSON.stringify({ coverage: strong.coverage, phases: strong.phases, reason: strong.verdict.reason, metrics: strong.verdict.metrics, segment: strong.aggregates[0]?.segments?.[0] }));
  assert.equal(strong.coverage.status, "enough");
  assert.equal(strong.personas.length, 90);
  assert.equal(strong.reactions.length, 2);
  assert.ok(strong.reactions[0].reactions.some((row) => row.socialPeers.length === 3));
  assert.ok(strong.reactions[0].reactions.every((row) => row.maxDiffChoices.length > 0), "each response records validated MaxDiff choices");
  assert.ok(strong.aggregates[0].segments.every((segment) => segment.featureScoringMethod === "max-diff-best-worst"));
  assert.ok(strong.aggregates[0].segments.every((segment) => segment.behaviorAdjustedPayIntent <= segment.statedPayIntent));
  const calibration = strong.aggregates[0].statedToActualCalibration;
  assert.equal(calibration.factor, null);
  assert.equal(calibration.status, "uncalibrated");
  assert.match(calibration.note, /synthetic LLM personas/i);
  assert.match(calibration.note, /observed real-customer outcomes/i);
  assert.ok(calibration.sources.some((source) => source.includes("10.1016/j.ijforecast.2007.05.015")));
  assert.ok(strong.verdict.metrics.stable);
  assert.ok(strong.verdict.reason);
  assert.ok(strong.aggregates[0].topObjections.every((item) => item.evidence.length > 0 && /^https:\/\//.test(item.evidence[0].sourceUrl)));
  assert.ok(overpriced.aggregates[0].priceFit < strong.aggregates[0].priceFit, "doubling price reduces simulated price fit");
  assert.deepEqual(strong.aggregates[0].priceRange && {
    currency: strong.aggregates[0].priceRange.currency,
    lower: strong.aggregates[0].priceRange.lower,
    upper: strong.aggregates[0].priceRange.upper,
  }, { currency: "PHP", lower: 85, upper: 175 }, "replicates expose one all-persona price interval for frozen backtests");
  assert.equal(strong.aggregates[0].priceRange.cadence, "month");
  assert.ok(noCore.aggregates[0].behaviorAdjustedTryIntent < strong.aggregates[0].behaviorAdjustedTryIntent, "removing the core feature lowers simulated intent");
  assert.ok(overpriced.aggregates[0].segments.every((segment) => segment.priceRange?.method.includes("Van Westendorp") && segment.priceRange.lower < segment.priceRange.upper));
  assert.ok(strong.aggregates[0].segments.every((segment) => segment.observedPriceAnchor?.amount === 49 && segment.offerVsObservedPriceRatio > 2));
  const store = createRunStore(path.join(root, "runs"));
  const saved = await store.readRun("sim-strong");
  assert.equal(saved.simulation.verdict.label, "Go test it");
  assert.equal(saved.manifest.status, "complete");
  assert.equal(saved.simulation.budget.costSource, "provider-usage");
  assert.doesNotMatch(JSON.stringify(saved), /your_api_key_here/);
  assert.equal(saved.simulation.evidence[0].quote, "meal planning takes too long");
  assert.equal(JSON.stringify(saved.simulation).includes("Sample 1:"), false, "saved runs retain selected quotes, not full page text");
});

test("changing only the target audience changes the mocked reaction outcome", async (t) => {
  const root = await tempDir();
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const strong = await runFixture("strong", root);
  const shifted = await runFixture("audience-shift", root);
  assert.notEqual(shifted.input.targetCustomer, strong.input.targetCustomer);
  assert.ok(shifted.aggregates[0].behaviorAdjustedTryIntent < strong.aggregates[0].behaviorAdjustedTryIntent);
});

test("pre-run estimates stop before evidence collection when the run cap is too low", async () => {
  const gate = createBudgetGate({ limits: { runUsd: 0.001 } });
  let collected = false;
  await assert.rejects(() => runSimulation({
    brief: inputFor("strong"), preset: "quick", budgetGate: gate,
    requestJson: async () => assert.fail("Model must not run after a rejected preflight."),
    collectEvidence: async () => { collected = true; return { items: [], sources: [] }; },
  }), /above the US\$0\.001 per-run cap/);
  assert.equal(collected, false);
});

test("simulation pauses for evidence and segment review before persona generation, then resumes with reviewed labels", async (t) => {
  const root = await tempDir();
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const progress = [];
  const result = await runFixture("strong", root, {
    onProgress: (entry) => progress.push(entry),
    onReview: async (review) => {
      assert.equal(review.coverage.status, "enough");
      assert.equal(review.segments.length, 3);
      assert.equal(progress.at(-1).phase, "review");
      return { continue: true, segments: review.segments.map((segment) => ({ id: segment.id, name: `${segment.name} checked` })) };
    },
  });
  assert.ok(result.personas.length > 0);
  assert.ok(result.segments.every((segment) => segment.name.endsWith("checked")));
  assert.ok(progress.findIndex((entry) => entry.phase === "review") < progress.findIndex((entry) => entry.phase === "personas" && entry.status === "running"));
});

test("simulation can be cancelled while waiting at the evidence review gate without a report", async (t) => {
  const root = await tempDir();
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const controller = new AbortController();
  const store = createRunStore(path.join(root, "runs"));
  const gate = createBudgetGate({ ledgerPath: path.join(root, "cancel-ledger.json") });
  await assert.rejects(() => runSimulation({
    runId: "sim-cancel-review", preset: "quick", brief: inputFor("strong"), store,
    requestJson: mockModel(), budgetGate: gate, settings: { apiKey: "your_api_key_here", models: DEFAULT_JOB_MODELS }, signal: controller.signal,
    collectEvidence: async () => ({ items: evidenceFixture(), sources: [] }),
    onReview: async () => { controller.abort(); return { continue: false }; },
  }), /cancel/i);
  assert.equal((await store.readManifest("sim-cancel-review")).status, "cancelled");
  assert.equal((await store.readSimulation("sim-cancel-review")).status, "cancelled");
});

test("pre-run estimate includes optional OpenAI search cost, tokens, and call count", () => {
  const gate = createBudgetGate();
  const base = estimateSimulationCost({ budgetGate: gate, preset: "quick", expectedEvidence: 20, segments: 6 });
  const searchCall = {
    job: "intake", model: DEFAULT_JOB_MODELS.intake,
    estimatedInputTokens: 8_010, maxOutputTokens: 1_200, fixedCostUsd: 0.01,
  };
  const withSearch = estimateSimulationCost({
    budgetGate: gate, preset: "quick", expectedEvidence: 20, segments: 6,
    extraCalls: [searchCall],
  });
  const modelCost = gate.estimate({ model: searchCall.model, inputTokens: searchCall.estimatedInputTokens, outputTokens: searchCall.maxOutputTokens });
  assert.equal(withSearch.estimatedCalls, base.estimatedCalls + 1);
  assert.equal(withSearch.fixedCostUsd, searchCall.fixedCostUsd);
  assert.equal(withSearch.estimatedCostUsd, Number((base.estimatedCostUsd + modelCost + searchCall.fixedCostUsd).toFixed(6)));
});

test("pre-run OpenAI search estimate stops before evidence collection when its fixed fee breaks the cap", async () => {
  const base = estimateSimulationCost({ budgetGate: createBudgetGate(), preset: "quick", expectedEvidence: 20, segments: 6 });
  const gate = createBudgetGate({ limits: { runUsd: base.estimatedCostUsd + 0.005 } });
  let collected = false;
  await assert.rejects(() => runSimulation({
    brief: inputFor("strong"), preset: "quick", budgetGate: gate,
    estimatedAdditionalCalls: [{ job: "intake", model: DEFAULT_JOB_MODELS.intake, estimatedInputTokens: 8_010, maxOutputTokens: 1_200, fixedCostUsd: 0.01 }],
    requestJson: async () => assert.fail("Model must not run after the additional search estimate breaks the cap."),
    collectEvidence: async () => { collected = true; return { items: [], sources: [] }; },
  }), new RegExp(`above the US\\$${(base.estimatedCostUsd + 0.005).toFixed(4)} per-run cap`));
  assert.equal(collected, false);
});

test("pre-run Firecrawl estimate stops before paid collection when its run cap is too low", async () => {
  const gate = createBudgetGate({ limits: { firecrawlRunCredits: 8 } });
  let collected = false;
  await assert.rejects(() => runSimulation({
    brief: inputFor("strong"), preset: "standard", budgetGate: gate,
    requestJson: async () => assert.fail("Model must not run after a rejected preflight."),
    collectEvidence: async () => { collected = true; return { items: [], sources: [] }; },
  }), /estimated at 9 Firecrawl credits, above the 8-credit per-run cap/);
  assert.equal(collected, false);
});

test("saved trend summaries exclude observations after a backtest cutoff", async () => {
  const result = await runSimulation({
    brief: inputFor("strong"), preset: "quick", cutoff: "2025-03-15", budgetGate: createBudgetGate(),
    requestJson: async () => assert.fail("An empty evidence set must not call the model."),
    collectEvidence: async () => ({
      items: [], sources: [], series: [{
        id: "wikimedia:meal-planning", label: "Pageviews · Meal planning", unit: "views",
        source: "wikimedia", url: "https://pageviews.wmcloud.org/example",
        points: [
          { at: "2024-11", value: 10 }, { at: "2024-12", value: 12 },
          { at: "2025-01", value: 14 }, { at: "2025-02", value: 16 },
          { at: "2025-03", value: 18 }, { at: "2025-04", value: 20 },
        ],
      }],
    }),
  });
  assert.equal(result.trends.length, 1);
  assert.equal(result.trends[0].points.length, 4);
  assert.equal(result.trends[0].points.at(-1).at, "2025-02");
  assert.equal(result.trends[0].trend.label, "rising");
  assert.match(result.trends[0].interpretation, /attention to a topic, not demand/i);
});

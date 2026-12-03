import "./test-env.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createRunStore } from "../lib/runstore.mjs";
import { createEngine, runTicks, seedLaunch, summariseSeries } from "../lib/engine/tick.mjs";
import { createRulePolicy } from "../lib/engine/policies/rule.mjs";
import { forkRun, createForkEngine, continueFork, diffSummaries } from "../lib/engine/branch.mjs";
import { modifiersAt, normalizeIntervention, NEUTRAL_MODIFIERS } from "../lib/engine/interventions.mjs";
import { replicateSeeds, aggregateRuns, band, quantile, compareEffect, pairedDifferences, runEnsemble } from "../lib/engine/ensemble.mjs";
import { unjustifiedReturns } from "../lib/engine/eventlog.mjs";
import { createRng } from "../lib/engine/rng.mjs";
import { buildPopulation, buildGraph } from "../lib/world/sample.mjs";
import { neutralSegments } from "../lib/world/segments.mjs";
import { parseCustomerJson, customerDataSegments, applyCustomerDataToPopulation } from "../public/customer-data.mjs";

// ── helpers ──────────────────────────────────────────────────────────────────

async function tempStore() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "cf-branch-"));
  return createRunStore(dir);
}

const CHANNELS = ["community:general", "shortform:general"];
const BRIEF = {
  startupName: "Fork Co",
  oneLinePitch: "A tool that keeps a record of one thing and shows it back.",
  targetCustomer: "small business owners",
  proposedPricing: "PHP 200 per month",
};

/** Writes a complete parent run, with a snapshot at the end of every day. */
async function writeParent(store, { id = "parent", seed = 7, count = 40, days = 14 } = {}) {
  const population = buildPopulation({ seed, count, segments: neutralSegments() });
  const graph = buildGraph({ seed, agents: population.agents, channels: CHANNELS });
  const manifest = {
    id, startupName: BRIEF.startupName, status: "running", seed,
    ticks: { completed: 0, planned: days },
    config: { policy: "rule", agentCount: count, initialReach: 0.14 },
  };
  await store.createRun({ manifest, brief: BRIEF });
  await store.writePopulation(id, population);
  await store.writeGraph(id, graph);

  const engine = createEngine({ manifest, brief: BRIEF, population, graph, config: manifest.config, seed });
  seedLaunch(engine, { share: 0.14 });
  let flushed = 0;
  const series = [];
  for (let tick = 0; tick < days; tick += 1) {
    const [entry] = await runTicks(engine, { fromTick: tick, toTick: tick, policy: createRulePolicy() });
    series.push(entry);
    await store.appendEvents(id, engine.events.slice(flushed));
    flushed = engine.events.length;
    await store.writeSnapshot(id, tick + 1, engine.snapshot(tick + 1));
    await store.writeMetrics(id, { ticks: series, summary: summariseSeries(series, engine.events, count) });
    await store.writeManifest(id, { ticks: { completed: tick + 1, planned: days } });
  }
  await store.writeManifest(id, { status: "complete" });
  return { population, graph, manifest, series, events: engine.events };
}

const comparable = (entry) => ({
  tick: entry.tick,
  activeShare: entry.activeShare,
  payingShare: entry.payingShare,
  stageCounts: entry.stageCounts,
});

// ── P5-01 · a fork is exact when nothing changes ────────────────────────────

test("a fork with no change reproduces its parent from the fork day onward", async () => {
  const store = await tempStore();
  const parent = await writeParent(store, { days: 14 });
  const fork = await forkRun({ store, parentId: "parent", tick: 10 });
  const { series } = await continueFork(fork, { policy: createRulePolicy() });

  assert.deepEqual(
    series.filter((entry) => entry.tick >= 10).map(comparable),
    parent.series.filter((entry) => entry.tick >= 10).map(comparable),
    "days 10 to 13 must match the parent exactly",
  );

  const child = await store.readManifest(fork.id);
  assert.equal(child.parentRunId, "parent");
  assert.equal(child.forkTick, 10);
  assert.equal(child.ticks.completed, 10, "the child starts owing nothing before its fork day");

  const prefix = await store.readEvents(fork.id);
  assert.ok(prefix.every((event) => event.tick < 10), "the child's prefix log stops at the fork day");
  assert.ok(prefix.length > 0, "the prefix log is carried, so causes still resolve");
});

test("a fork at day zero needs no snapshot", async () => {
  const store = await tempStore();
  await writeParent(store, { days: 8 });
  const fork = await forkRun({ store, parentId: "parent", tick: 0 });
  assert.equal(fork.prefixEvents.length, 0);
  const engine = createForkEngine(fork);
  assert.ok(engine.agents.length > 0, "the world was reconstructed from the seed");
  assert.ok(engine.events.some((event) => event.type === "run.forked"));
});

test("a day-zero customer-data fork preserves imported starting statuses without a new launch", async () => {
  const store = await tempStore();
  const sourceRows = [
    ...Array.from({ length: 20 }, (_, index) => ({
      status: "paying", ageBand: "25-34", region: "asia-pacific", activeDaysLast30: 30,
      ...(index < 6 ? { featuresUsed: ["Save pet health records"] } : index < 12 ? { featuresUsed: [] } : {}),
    })),
    ...Array.from({ length: 20 }, () => ({ status: "unaware", ageBand: "45-54", region: "europe", activeDaysLast30: 30 })),
  ];
  const { summary } = parseCustomerJson(JSON.stringify({ schemaVersion: 1, customers: sourceRows }), {
    currentFeatures: ["Save pet health records"],
  });
  const seed = 7;
  const segments = customerDataSegments(summary, { agents: 100 });
  const population = applyCustomerDataToPopulation(
    buildPopulation({ seed, count: 100, segments, cities: [] }), summary, seed,
  );
  const graph = buildGraph({ seed, agents: population.agents, channels: CHANNELS });
  const manifest = {
    id: "imported-parent", startupName: BRIEF.startupName, status: "complete", seed,
    inputMode: "customer-data", ticks: { completed: 0, planned: 1 },
    config: { policy: "rule", inputMode: "customer-data", agentCount: 100, initialReach: 0 },
    customerData: summary,
  };
  await store.createRun({ manifest, brief: BRIEF });
  await store.writePopulation(manifest.id, population);
  await store.writeGraph(manifest.id, graph);

  const fork = await forkRun({ store, parentId: manifest.id, tick: 0 });
  const engine = createForkEngine(fork);
  const stages = engine.agents.map((agent) => agent.state.stage);

  assert.deepEqual(fork.manifest.customerData.featureUsage, summary.featureUsage);
  assert.equal(stages.filter((stage) => stage === "paying").length, 50);
  assert.equal(stages.filter((stage) => stage === "unaware").length, 50);
  assert.equal(engine.events.some((event) => event.payload?.launch), false);
});

test("a fork at a day with no snapshot is refused rather than guessed", async () => {
  const store = await tempStore();
  await writeParent(store, { days: 6 });
  await fs.rm(path.join(store.paths("parent").snapshots, "tick-0004.json"));
  await assert.rejects(
    () => forkRun({ store, parentId: "parent", tick: 4 }),
    /no snapshot|Day 4 has no snapshot/i,
  );
});

// ── P5-02 · interventions are recorded, applied and cited ───────────────────

test("an intervention applies before the fork day is judged and is cited as a cause", async () => {
  const store = await tempStore();
  await writeParent(store, { days: 12 });
  const fork = await forkRun({
    store, parentId: "parent", tick: 6,
    interventions: [{ kind: "price", params: { change: -0.5 }, detail: "Half price for the rest of the month." }],
  });
  const { engine } = await continueFork(fork, { policy: createRulePolicy() });

  const applied = engine.events.filter((event) => event.type === "intervention.applied");
  assert.equal(applied.length, 1);
  assert.equal(applied[0].tick, 6);
  assert.equal(applied[0].payload.kind, "price");

  const decided = engine.events.filter((event) => event.type === "agent.decided" && event.tick >= 6);
  assert.ok(decided.length > 0, "somebody decided something after the fork");
  for (const event of decided) {
    assert.ok(event.cause.includes(applied[0].seq), `decision ${event.seq} must cite the intervention`);
  }
  assert.ok(engine.priceFit > engine.basePriceFit, "a price cut makes paying easier, and the engine says by how much");
  assert.equal(unjustifiedReturns(engine.events).length, 0);
});

test("an intervention with no numeric effect says so instead of inventing one", () => {
  const message = normalizeIntervention({ kind: "message", detail: "New headline about speed." });
  const { mods, active } = modifiersAt([{ ...message, seq: 1 }], 3);
  assert.equal(active.length, 1);
  for (const key of Object.keys(NEUTRAL_MODIFIERS)) {
    assert.equal(mods[key], NEUTRAL_MODIFIERS[key], `${key} must not move for a message change`);
  }
  assert.match(message.detail, /moves no rate/);
});

test("a price cut raises the odds of paying for the same agent", async () => {
  const agent = { id: "a1", state: { stage: "active" }, traits: { skepticism: 0.5, activity: 0.5, priceSensitivity: 0.5 } };
  // The engine combines the brief's price with the intervention's factor before
  // the policy is asked, so the policy reads one number and not a list of causes.
  const odds = async (priceFit) => {
    const policy = createRulePolicy();
    const decisions = await policy.decide({ agents: [agent], feed: new Map(), rng: createRng(4, "policy"), engine: { priceFit, mods: NEUTRAL_MODIFIERS } });
    return decisions[0].propensity;
  };
  const neutral = await odds(1);
  const cheap = await odds(1.35);
  assert.ok(neutral > 0 && neutral < 1);
  assert.ok(cheap > neutral, "a lower price must not make paying less likely");
});

test("an intervention stops applying when its window closes", () => {
  const intervention = { kind: "price", params: { change: -0.5 }, startTick: 4, duration: 3, seq: 9 };
  assert.equal(modifiersAt([intervention], 3).active.length, 0);
  assert.equal(modifiersAt([intervention], 4).active.length, 1);
  assert.equal(modifiersAt([intervention], 6).active.length, 1);
  assert.equal(modifiersAt([intervention], 7).active.length, 0);
});

test("unknown interventions are rejected with the list of what exists", () => {
  assert.throws(() => normalizeIntervention({ kind: "vibes" }), /price, feature, channel, message, shock/);
});

// ── P5-04 / P5-05 · replicates and ranges ───────────────────────────────────

test("replicate seeds are distinct and deterministic", () => {
  const first = replicateSeeds(11, 5);
  assert.deepEqual(first, replicateSeeds(11, 5));
  assert.equal(new Set(first).size, 5);
  assert.ok(first.every((seed) => Number.isInteger(seed) && seed >= 0));
});

test("quantiles and bands are the numbers they claim to be", () => {
  assert.equal(quantile([4, 1, 3, 2], 0.5), 2.5);
  assert.equal(quantile([5], 0.9), 5);
  assert.equal(quantile([], 0.5), null);
  const summary = band([1, 2, 3, 4, 5]);
  assert.equal(summary.n, 5);
  assert.equal(summary.median, 3);
  assert.equal(summary.low, 1 + (2 - 1) * 0.4);
  assert.equal(summary.high, 4 + (5 - 4) * 0.6);
  const ticks = band([0.1, 0.3, 0.2]);
  assert.ok(Math.abs(ticks.low - 0.12) < 1e-9, "the 10th percentile of three points is a fifth of the way up");
});

test("aggregation is a pure function over finished runs", () => {
  const runs = [
    { seed: 1, series: [{ tick: 0, activeShare: 0.1, payingShare: 0.01 }, { tick: 1, activeShare: 0.2, payingShare: 0.02 }], summary: { day30Active: 20, day30Paying: 2 }, stages: { a1: "active", a2: "aware" }, cohorts: [{ id: "s1", name: "Group 1", members: 2, stillUsing: 1, paying: 0 }] },
    { seed: 2, series: [{ tick: 0, activeShare: 0.3, payingShare: 0.03 }, { tick: 1, activeShare: 0.4, payingShare: 0.04 }], summary: { day30Active: 40, day30Paying: 4 }, stages: { a1: "active", a2: "paying" }, cohorts: [{ id: "s1", name: "Group 1", members: 2, stillUsing: 2, paying: 1 }] },
    { seed: 3, series: [{ tick: 0, activeShare: 0.2, payingShare: 0.02 }, { tick: 1, activeShare: 0.3, payingShare: 0.03 }], summary: { day30Active: 30, day30Paying: 3 }, stages: { a1: "paying", a2: "aware" }, cohorts: [{ id: "s1", name: "Group 1", members: 2, stillUsing: 1, paying: 1 }] },
  ];
  const aggregate = aggregateRuns(runs);
  assert.equal(aggregate.count, 3);
  assert.equal(aggregate.ticks.length, 2);
  assert.equal(aggregate.ticks[1].activeShare.median, 0.3);
  assert.ok(Math.abs(aggregate.ticks[0].activeShare.low - 0.12) < 1e-9);
  assert.equal(aggregate.headline.day30Active.median, 30);
  assert.equal(aggregate.headline.day30Paying.n, 3);
  assert.deepEqual(aggregate.stages.a1, { active: 2, paying: 1 });
  assert.deepEqual(aggregate.cohorts, [{
    id: "s1", name: "Group 1", members: 2,
    stillUsing: { n: 3, median: 1, low: 1, high: 2 },
    paying: { n: 3, median: 1, low: 0, high: 1 },
  }], "cohort repeats retain their denominator and the observed model-run range");

  // The same runs in a different order must aggregate to the same numbers.
  assert.deepEqual(aggregateRuns([...runs].reverse()).headline, aggregate.headline);
});

test("an effect inside the replicate spread is reported as no effect", () => {
  const base = { day30Active: { n: 5, median: 20, low: 16, high: 24 } };
  const inside = compareEffect(base, { day30Active: { n: 5, median: 22, low: 18, high: 26 } }, "day30Active");
  assert.equal(inside.delta, 2);
  assert.equal(inside.exceedsSpread, false);
  assert.match(inside.note, /inside the spread/);

  const outside = compareEffect(base, { day30Active: { n: 5, median: 31, low: 27, high: 35 } }, "day30Active");
  assert.equal(outside.delta, 11);
  assert.equal(outside.exceedsSpread, true);
});

test("paired differences use matching seeds and report the observed difference range", () => {
  const baseline = [
    { seed: 11, summary: { day30Active: 20, day30Paying: 4 } },
    { seed: 12, summary: { day30Active: 40, day30Paying: 8 } },
    { seed: 13, summary: { day30Active: 30, day30Paying: 6 } },
  ];
  const variant = [
    { seed: 13, summary: { day30Active: 35, day30Paying: 9 } },
    { seed: 99, summary: { day30Active: 500, day30Paying: 100 } },
    { seed: 11, summary: { day30Active: 25, day30Paying: 3 } },
    { seed: 12, summary: { day30Active: 35, day30Paying: 10 } },
  ];

  const result = pairedDifferences(baseline, variant);
  assert.equal(result.count, 3);
  assert.deepEqual(result.seeds, [11, 12, 13]);
  assert.deepEqual(result.metrics.day30Active, { n: 3, median: 5, low: -5, high: 5 });
  assert.deepEqual(result.metrics.day30Paying, { n: 3, median: 2, low: -1, high: 3 });

  const noPairs = pairedDifferences(baseline, [{ seed: 100, summary: {} }]);
  assert.equal(noPairs.count, 0);
  assert.deepEqual(noPairs.metrics.day30Active, { n: 0, median: null, low: null, high: null });
});

test("five replicates of a free run finish and report a range with its count", async () => {
  const seed = 21;
  const count = 24;
  const population = buildPopulation({ seed, count, segments: neutralSegments() });
  const graph = buildGraph({ seed, agents: population.agents, channels: CHANNELS });
  const ensemble = await runEnsemble({
    brief: BRIEF, population, graph, seed, ticks: 8, replicates: 5,
    makePolicy: () => createRulePolicy(),
  });
  assert.equal(ensemble.count, 5);
  assert.equal(ensemble.aggregate.count, 5);
  assert.equal(ensemble.aggregate.headline.day30Active.n, 5);
  assert.ok(ensemble.aggregate.headline.day30Active.low <= ensemble.aggregate.headline.day30Active.high);
  assert.equal(ensemble.calls, 0, "a rule-policy ensemble costs nothing");
  assert.ok(ensemble.aggregate.ticks.every((entry) => entry.activeShare.n === 5), "every day carries its replicate count");
  assert.equal(ensemble.aggregate.cohorts.find((cohort) => cohort.id === "all").members, count, "the all-customer group keeps the full denominator");
  assert.equal(ensemble.aggregate.cohorts.filter((cohort) => cohort.id !== "all").reduce((sum, cohort) => sum + cohort.members, 0), count, "the demographic groups together account for the full population");
  assert.ok(ensemble.aggregate.cohorts.every((cohort) => cohort.stillUsing.n === 5 && cohort.paying.n === 5), "each group carries its own repeat count");
  assert.equal(ensemble.aggregate.cohortTicks.length, 8, "cohort variation is available at every simulated day");
  assert.ok(ensemble.aggregate.cohortTicks.every((day) => day.cohorts.every((cohort) => cohort.stillUsing.n === 5)), "each day's group ranges use all repeats");
  assert.equal(new Set(ensemble.seeds).size, 5);
});

test("repeating a branch applies its change only from the fork day onward", async () => {
  const seed = 91;
  const population = buildPopulation({ seed, count: 100, segments: neutralSegments() });
  const graph = buildGraph({ seed, agents: population.agents, channels: CHANNELS });
  const shared = {
    brief: BRIEF, population, graph, seed, ticks: 30, replicates: 3,
    makePolicy: () => createRulePolicy(),
  };
  const baseline = await runEnsemble(shared);
  const changed = await runEnsemble({
    ...shared,
    forkTick: 10,
    interventions: [{ kind: "feature", params: { strength: 1 }, detail: "Add the feature." }],
  });

  assert.deepEqual(changed.aggregate.ticks.slice(0, 10), baseline.aggregate.ticks.slice(0, 10), "the change must not affect the days before the fork");
  assert.notDeepEqual(changed.aggregate.ticks.slice(10), baseline.aggregate.ticks.slice(10), "the repeated branch must include the change after the fork");
});

test("a repeated scenario applies each nested change on its saved day", async () => {
  const seed = 92;
  const population = buildPopulation({ seed, count: 80, segments: neutralSegments() });
  const graph = buildGraph({ seed, agents: population.agents, channels: CHANNELS });
  const shared = { brief: BRIEF, population, graph, seed, ticks: 30, replicates: 2, makePolicy: () => createRulePolicy() };
  const firstChange = { kind: "feature", params: { strength: 1 }, detail: "Add the feature.", startTick: 10 };
  const firstOnly = await runEnsemble({ ...shared, forkTick: 10, interventions: [firstChange] });
  const chained = await runEnsemble({
    ...shared,
    forkTick: 10,
    interventions: [firstChange, { kind: "price", params: { change: -0.5 }, detail: "Lower the price.", startTick: 18 }],
  });

  assert.deepEqual(chained.aggregate.ticks.slice(0, 18), firstOnly.aggregate.ticks.slice(0, 18), "a later change leaves earlier days untouched");
  assert.notDeepEqual(chained.aggregate.ticks.slice(18), firstOnly.aggregate.ticks.slice(18), "the later change affects days from its own start");
  assert.deepEqual(chained.scenario.interventions.map((entry) => entry.startTick), [10, 18]);
});

test("branch summaries compare on the metrics a screen would show", () => {
  const rows = diffSummaries({ day30Active: 20, day30Paying: 3 }, { day30Active: 26, day30Paying: 2 });
  assert.deepEqual(rows.map((row) => row.metric), ["day1Adoption", "day14Active", "day30Active", "day30Paying"]);
  assert.equal(rows.find((row) => row.metric === "day30Active").delta, 6);
  assert.equal(rows.find((row) => row.metric === "day30Paying").delta, -1);
});

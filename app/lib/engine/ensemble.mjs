// Ensembles: the same world, several times, reported as a range.
//
// One run is an anecdote with a seed attached. A range needs replicates, and a
// range only means something if the replicates differ in luck and not in the
// world: the population and the graph are identical, the random streams are not.
//
// Everything that decides what a number means is a pure function here, so the
// aggregate can be tested without running an engine.

import { createEngine, runTicks, seedLaunch, summariseRun, summariseSeries } from "./tick.mjs";
import { normalizeSeed } from "./rng.mjs";

export const MIN_REPLICATES = 2;
export const MAX_REPLICATES = 12;
export const DEFAULT_REPLICATES = 5;
export const DEFAULT_LAUNCH_SHARE = 0.14;

/** Distinct, deterministic seeds for `count` replicates of one base seed. */
export function replicateSeeds(seed, count) {
  const total = Math.max(0, Math.round(Number(count) || 0));
  const base = normalizeSeed(seed);
  const seen = new Set();
  const seeds = [];
  for (let index = 0; index < total; index += 1) {
    // The golden-ratio step spreads consecutive replicates across the space
    // instead of climbing by one, so replicate 2 is not a near-copy of replicate 1.
    let candidate = (base + Math.imul(index + 1, 0x9e3779b1)) >>> 0;
    while (seen.has(candidate)) candidate = (candidate + 1) >>> 0;
    seen.add(candidate);
    seeds.push(candidate || 1);
  }
  return seeds;
}

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

/** Linear-interpolated quantile over an ascending-free list. Sorts a copy. */
export function quantile(values, q) {
  const list = (values || []).map(Number).filter(Number.isFinite).sort((a, b) => a - b);
  if (!list.length) return null;
  if (list.length === 1) return list[0];
  const position = clamp(q, 0, 1) * (list.length - 1);
  const low = Math.floor(position);
  const high = Math.ceil(position);
  if (low === high) return list[low];
  return list[low] + (list[high] - list[low]) * (position - low);
}

/** Median, low and high for one sample. `n` travels with it so a range can be trusted. */
export function band(values, { low = 0.1, high = 0.9 } = {}) {
  const list = (values || []).filter((value) => Number.isFinite(Number(value))).map(Number);
  if (!list.length) return { n: 0, median: null, low: null, high: null };
  return {
    n: list.length,
    median: quantile(list, 0.5),
    low: quantile(list, low),
    high: quantile(list, high),
  };
}

const HEADLINE_METRICS = ["day1Adoption", "day14Active", "day30Active", "day30Paying"];

/**
 * Aggregates already-finished replicates.
 *
 * @param {Array<{ seed:number, series:Array, summary:object, stages?:object }>} runs
 */
export function aggregateRuns(runs, options = {}) {
  const list = (runs || []).filter((run) => run && Array.isArray(run.series));
  if (!list.length) return { count: 0, ticks: [], headline: {}, stages: {}, cohorts: [], cohortTicks: [] };

  const length = Math.max(...list.map((run) => run.series.length));
  const ticks = [];
  for (let index = 0; index < length; index += 1) {
    const at = (metric) => list.map((run) => run.series[index]?.[metric]).filter((value) => Number.isFinite(Number(value)));
    const active = at("activeShare");
    const paying = at("payingShare");
    ticks.push({
      tick: list.find((run) => run.series[index])?.series[index]?.tick ?? index,
      replicates: list.filter((run) => run.series[index]).length,
      activeShare: band(active, options),
      payingShare: band(paying, options),
    });
  }

  const headline = {};
  for (const metric of HEADLINE_METRICS) {
    headline[metric] = band(list.map((run) => run.summary?.[metric]), options);
  }

  // How often each agent ended somewhere. A stage that is 5/5 is the run's
  // structure; a stage that is 3/5 is the dice.
  const stages = {};
  for (const run of list) {
    for (const [agentId, stage] of Object.entries(run.stages || {})) {
      stages[agentId] ||= {};
      stages[agentId][stage] = (stages[agentId][stage] || 0) + 1;
    }
  }

  const aggregateCohortRows = (source, property) => {
    const definitions = source.find((run) => Array.isArray(run[property]))?.[property] || [];
    return definitions.map((definition) => {
      const values = (metric) => source
        .map((run) => run[property]?.find((cohort) => cohort.id === definition.id)?.[metric])
        .filter((value) => Number.isFinite(Number(value)))
        .map(Number);
      const range = (samples) => samples.length
        ? { n: samples.length, median: quantile(samples, 0.5), low: Math.min(...samples), high: Math.max(...samples) }
        : { n: 0, median: null, low: null, high: null };
      return {
        id: definition.id,
        name: definition.name,
        members: definition.members,
        stillUsing: range(values("stillUsing")),
        paying: range(values("paying")),
      };
    });
  };
  const cohorts = aggregateCohortRows(list, "cohorts");
  const cohortTickValues = [...new Set(list.flatMap((run) => (run.cohortTicks || []).map((entry) => entry.tick)))].sort((a, b) => a - b);
  const cohortTicks = cohortTickValues.map((tick) => {
    const source = list.map((run) => ({ cohorts: run.cohortTicks?.find((entry) => entry.tick === tick)?.cohorts || [] }));
    return { tick, cohorts: aggregateCohortRows(source, "cohorts") };
  });

  return { count: list.length, seeds: list.map((run) => run.seed), ticks, headline, stages, cohorts, cohortTicks };
}

function snapshotCohorts(population, agents) {
  const definitions = new Map((population?.segments || [])
    .filter((segment) => segment?.id)
    .map((segment) => [segment.id, segment.name || segment.id]));
  for (const agent of agents) {
    if (agent.segmentId && !definitions.has(agent.segmentId)) definitions.set(agent.segmentId, agent.segmentId);
  }
  const groups = [...definitions].map(([id, name]) => ({ id, name, members: [] }));
  const byId = new Map(groups.map((group) => [group.id, group]));
  for (const agent of agents) {
    const group = byId.get(agent.segmentId);
    if (group) group.members.push(agent);
  }
  const summarize = (group) => ({
    id: group.id,
    name: group.name,
    members: group.members.length,
    stillUsing: group.members.filter((agent) => agent.state.stage === "active" || agent.state.stage === "paying").length,
    paying: group.members.filter((agent) => agent.state.stage === "paying").length,
  });
  const populated = groups.filter((group) => group.members.length > 0).map(summarize);
  const all = summarize({ id: "all", name: "All customers", members: agents });
  return [...populated, all];
}

/**
 * Whether a change's effect is bigger than the replicate spread of the baseline.
 * A delta inside the band is not an effect; saying otherwise is how a simulator
 * lies politely.
 */
export function compareEffect(baselineHeadline, variantHeadline, metric) {
  const base = baselineHeadline?.[metric] || {};
  const variant = variantHeadline?.[metric] || {};
  if (!Number.isFinite(base.median) || !Number.isFinite(variant.median)) {
    return { metric, baseline: base, variant, delta: null, spread: null, exceedsSpread: null, note: "Not enough replicates to compare." };
  }
  const delta = variant.median - base.median;
  const spread = (base.high ?? base.median) - (base.low ?? base.median);
  return {
    metric,
    baseline: base,
    variant,
    delta,
    spread,
    exceedsSpread: spread > 0 ? Math.abs(delta) > spread : Math.abs(delta) > 0,
    note: spread > 0 && Math.abs(delta) <= spread ? "The change is inside the spread of the replicates." : "",
  };
}

/**
 * Summarizes changed-minus-original outcomes for replicates with the same seed.
 * The outer bounds are the observed min and max pair differences, not a
 * confidence interval or a claim about real-world customers.
 */
export function pairedDifferences(baselineRuns, variantRuns, metrics = HEADLINE_METRICS) {
  const baselineBySeed = new Map();
  for (const run of baselineRuns || []) {
    if (Number.isFinite(run?.seed) && !baselineBySeed.has(run.seed)) baselineBySeed.set(run.seed, run);
  }
  const variantBySeed = new Map();
  for (const run of variantRuns || []) {
    if (Number.isFinite(run?.seed) && !variantBySeed.has(run.seed)) variantBySeed.set(run.seed, run);
  }

  const pairs = [...baselineBySeed.keys()]
    .filter((seed) => variantBySeed.has(seed));
  const pairedMetrics = {};
  for (const metric of metrics) {
    const differences = pairs
      .map((seed) => Number(variantBySeed.get(seed)?.summary?.[metric]) - Number(baselineBySeed.get(seed)?.summary?.[metric]))
      .filter(Number.isFinite);
    pairedMetrics[metric] = differences.length
      ? { n: differences.length, median: quantile(differences, 0.5), low: Math.min(...differences), high: Math.max(...differences) }
      : { n: 0, median: null, low: null, high: null };
  }

  return { count: pairs.length, seeds: pairs, metrics: pairedMetrics };
}

/**
 * Runs `replicates` worlds in memory and aggregates them. No disk, no provider:
 * the caller supplies the policy factory, so an ensemble test is free.
 */
export async function runEnsemble({
  brief = {}, population, graph = null, config = {}, seed = 1, ticks = 30,
  replicates = DEFAULT_REPLICATES, makePolicy, launchShare = DEFAULT_LAUNCH_SHARE,
  forkTick = null, interventions = [], onReplicate = null,
} = {}) {
  if (!population?.agents?.length) throw new Error("runEnsemble needs a population.");
  if (typeof makePolicy !== "function") throw new Error("runEnsemble needs a makePolicy function.");
  const seeds = replicateSeeds(seed, Math.min(MAX_REPLICATES, Math.max(MIN_REPLICATES, Math.round(replicates))));
  const runs = [];
  let calls = 0;
  const horizon = Math.max(1, Math.round(Number(ticks) || 0));
  const branchTick = Number.isInteger(forkTick) ? clamp(forkTick, 0, horizon) : null;
  const scenarioChanges = Array.isArray(interventions) ? interventions : [];
  let scenario = null;

  for (const replicateSeed of seeds) {
    // The engine writes stage, memory and reflection onto the agents it is given.
    // Each replicate therefore gets its own copy of the world, or replicate two
    // would start where replicate one stopped and cite events that never existed.
    const world = clonePopulation(population);
    const engine = createEngine({ brief, population: world, graph, config, seed: replicateSeed });
    if (config.inputMode !== "customer-data") seedLaunch(engine, { share: launchShare });
    const policy = makePolicy({ seed: replicateSeed });

    // Repeat the branch as a full scenario with fresh random streams. Run the
    // unchanged prefix first, then apply each saved change on its own day. This
    // also keeps a nested branch's earlier changes in the scenario it repeats.
    const splitAt = branchTick ?? 0;
    const series = [];
    const cohortTicks = [];
    const advance = async (fromTick, toTick) => {
      for (let tick = fromTick; tick <= toTick; tick += 1) {
        series.push(...await runTicks(engine, { fromTick: tick, toTick: tick, policy }));
        cohortTicks.push({ tick, cohorts: snapshotCohorts(population, engine.agents) });
      }
    };
    if (splitAt > 0) await advance(0, splitAt - 1);
    const schedules = new Map();
    for (const intervention of scenarioChanges) {
      const startTick = Math.max(splitAt, Number.isInteger(intervention?.startTick) ? intervention.startTick : splitAt);
      schedules.set(startTick, [...(schedules.get(startTick) || []), intervention]);
    }
    let cursor = splitAt;
    for (const [startTick, interventionsAtTick] of [...schedules].sort(([left], [right]) => left - right)) {
      if (startTick >= horizon) continue;
      if (startTick > cursor) {
        await advance(cursor, startTick - 1);
        cursor = startTick;
      }
      engine.applyInterventions(interventionsAtTick, { tick: startTick });
    }
    if (cursor < horizon) {
      await advance(cursor, horizon - 1);
    }

    if (!scenario && (branchTick !== null || scenarioChanges.length)) {
      scenario = {
        forkTick: branchTick,
        interventions: engine.interventions.map(({ seq, ...intervention }) => intervention),
      };
    }
    calls += policy.calls ?? 0;
    const summary = summariseSeries(series, engine.events, world.agents.length);
    const stages = {};
    for (const agent of engine.agents) stages[agent.id] = agent.state.stage;
    const run = { seed: replicateSeed, series, summary, stages, cohorts: cohortTicks.at(-1)?.cohorts || snapshotCohorts(population, engine.agents), cohortTicks };
    runs.push(run);
    if (onReplicate) onReplicate(run);
  }

  return { count: runs.length, seeds, ticks: runs[0]?.series?.length ?? 0, runs, aggregate: aggregateRuns(runs), calls, scenario };
}

/**
 * A clean copy of a population for one replicate.
 *
 * State, memory and reflection are reset for ordinary runs. Customer-data
 * runs keep their imported starting stage, since that is the baseline each
 * repeat is supposed to share. A memory entry carries a sequence number from that run's log, so
 * carrying it forward makes the new log cite events that never happened in it —
 * which the event validator catches, loudly, as it did the first time.
 */
export function clonePopulation(population) {
  const preserveImportedStartingStages = population?.inputMode === "customer-data";
  return {
    ...population,
    segments: (population?.segments || []).map((segment) => ({ ...segment })),
    agents: (population?.agents || []).map((agent) => ({
      ...agent,
      attrs: { ...(agent.attrs || {}) },
      traits: { ...(agent.traits || {}) },
      state: { stage: preserveImportedStartingStages ? (agent.state?.stage || "unaware") : "unaware" },
      memory: [],
      reflection: null,
    })),
  };
}

/** A finished run's own end state, in the shape `aggregateRuns` reads. */
export function runRecord({ seed, series, summary, agents = [] }) {
  const stages = {};
  for (const agent of agents) if (agent?.id) stages[agent.id] = agent.state?.stage ?? "unaware";
  return { seed, series: series || [], summary: summary || {}, stages };
}

export { summariseRun };

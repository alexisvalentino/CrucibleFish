// Branching. Contract: docs/interfaces.md I1 (`parentRunId`, `forkTick`) and Phase 5.
//
// A branch is not a second guess at the brief. It is the parent's world at a
// tick, with one recorded change, continued from exactly that point. That is why
// it can be compared: everything before the fork is identical by construction,
// and the random streams resume where the parent left them, so a difference is
// the change and not the dice.
//
// The prefix log is copied into the child rather than referenced, because every
// reader in this codebase (metrics, cause chains, findings) treats a run's log
// as self-contained. The manifest keeps the lineage; the log keeps the evidence.

import { randomUUID } from "node:crypto";
import { createEngine, restoreEngine, runTicks, seedLaunch, summariseSeries } from "./tick.mjs";
import { applyInterventions, normalizeIntervention } from "./interventions.mjs";

const DEFAULT_REACH = 0.14;

/** Rejects a fork point the parent cannot honour, with the reason in the message. */
function checkTick(parent, tick) {
  const completed = parent.manifest.ticks?.completed ?? 0;
  if (!Number.isInteger(tick) || tick < 0) throw new Error("A fork needs a whole day to fork at.");
  if (tick > completed) throw new Error(`This run has finished ${completed} days; it cannot be forked at day ${tick}.`);
}

/**
 * Prepares a child run from a parent's snapshot.
 *
 * Writes nothing until the caller has decided to start it? It writes the run
 * directory here, because a fork that cannot be read is not a fork. The caller
 * then continues it with `createForkEngine`.
 */
export async function forkRun({
  store, parentId, tick, interventions = [], label = "", id = randomUUID(), createdAt = new Date().toISOString(),
} = {}) {
  if (!store) throw new Error("forkRun needs a run store.");
  if (!store.validId(parentId)) throw new Error(`Invalid parent run id ${parentId}.`);
  const parent = await store.readRun(parentId);
  if (!parent?.manifest) throw new Error(`Run ${parentId} was not found.`);
  checkTick(parent, tick);

  const normalized = (interventions || []).map((raw) => normalizeIntervention(raw, { startTick: tick }));
  const snapshot = await store.readSnapshot(parentId, tick);
  const agentCount = parent.population?.agents?.length ?? 0;
  if (!agentCount) throw new Error("The parent run has no population to fork.");

  let start = snapshot;
  if (!start) {
    if (tick > 0) {
      throw new Error(`Day ${tick} has no snapshot in this run, so it cannot be forked exactly. Fork at a day the run wrote (day 0 always works).`);
    }
    // Day 0 is reconstructible: a fresh world from the same seed, launched the
    // same way. No ancestor's memory or streams exist yet to lose.
    const engine = createEngine({ manifest: parent.manifest, brief: parent.brief, population: parent.population, graph: parent.graph, config: parent.manifest.config, seed: parent.manifest.seed });
    seedLaunch(engine, { share: parent.manifest.config?.initialReach ?? DEFAULT_REACH });
    start = engine.snapshot(0);
  }

  const prefixEvents = await store.readEvents(parentId, { to: tick - 1 });
  const prefixSeries = (parent.metrics?.ticks || []).filter((entry) => entry.tick < tick);
  const planned = parent.manifest.ticks?.planned ?? (parent.manifest.ticks?.completed ?? 0);

  const manifest = {
    ...parent.manifest,
    id,
    createdAt,
    status: "running",
    error: null,
    parentRunId: parentId,
    forkTick: tick,
    seed: parent.manifest.seed,
    ticks: { completed: tick, planned },
    usage: { calls: 0, promptTokens: 0, completionTokens: 0, costUsd: null },
    degradedTicks: 0,
    scorecard: null,
    branch: {
      of: parentId,
      tick,
      label: String(label || "").slice(0, 120) || (normalized.length ? normalized[0].label : "No change"),
      interventions: normalized,
    },
  };

  await store.createRun({ manifest, brief: parent.brief || {} });
  await store.writePopulation(id, parent.population);
  await store.writeGraph(id, parent.graph);
  await store.writeEvents(id, prefixEvents);
  await store.writeMetrics(id, {
    ticks: prefixSeries,
    summary: summariseSeries(prefixSeries, prefixEvents, agentCount),
  });

  return {
    id,
    manifest,
    brief: parent.brief || {},
    population: parent.population,
    graph: parent.graph,
    snapshot: start,
    prefixEvents,
    prefixSeries,
    interventions: normalized,
    agentCount,
  };
}

/**
 * Builds the branch's engine from its parent's snapshot, records the fork and
 * applies the intervention so both are causes before the first day is judged.
 */
export function createForkEngine(fork) {
  if (!fork?.snapshot) throw new Error("createForkEngine needs a prepared fork.");
  const engine = restoreEngine({
    manifest: fork.manifest,
    brief: fork.brief,
    population: fork.population,
    graph: fork.graph,
    config: fork.manifest?.config || {},
    seed: fork.manifest?.seed,
    snapshot: fork.snapshot,
    events: fork.prefixEvents,
  });
  const tick = fork.manifest.forkTick;
  engine.record({
    tick,
    type: "run.forked",
    payload: {
      parentRunId: fork.manifest.parentRunId,
      forkTick: tick,
      label: fork.manifest.branch?.label || "",
    },
  });
  if (fork.interventions?.length) engine.applyInterventions(fork.interventions, { tick });
  return engine;
}

/**
 * Continues a fork to the parent's planned horizon.
 * Kept separate from the HTTP layer so a fork is testable without a server.
 */
export async function continueFork(fork, { policy, onTick = null } = {}) {
  if (!policy) throw new Error("continueFork needs a policy.");
  const engine = createForkEngine(fork);
  const ticks = fork.manifest.ticks?.planned ?? fork.manifest.ticks?.completed ?? 0;
  const series = [...(fork.prefixSeries || [])];
  const produced = await runTicks(engine, { fromTick: fork.manifest.forkTick, toTick: Math.max(fork.manifest.forkTick, ticks - 1), policy, onTick });
  series.push(...produced);
  return { engine, series, summary: summariseSeries(series, engine.events, fork.agentCount) };
}

/** The metrics a branch is compared on. One list, so no screen invents its own. */
export const COMPARED_METRICS = Object.freeze(["day1Adoption", "day14Active", "day30Active", "day30Paying"]);

/**
 * Compares two runs at the same horizon on the summary metrics.
 * Pure over already-loaded runs; it does not read the store.
 */
export function diffSummaries(baseline = {}, variant = {}) {
  return COMPARED_METRICS.map((metric) => {
    const a = Number(baseline?.[metric] ?? 0);
    const b = Number(variant?.[metric] ?? 0);
    return { metric, baseline: a, variant: b, delta: b - a };
  });
}

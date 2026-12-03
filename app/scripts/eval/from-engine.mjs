// Runs a brief on the real engine and shapes the result the validity harness
// reads. Contract: docs/interfaces.md I7.
//
// The harness asks for `{ metrics: { summary }, agents, events, ontology }` and
// calls `runSimulation(brief, { seed, intervention })`. This adapter is that
// seam for v2: the engine produces the run, and an intervention is applied to
// the brief before the world is built, so the same seed stays comparable.

import { createEngine, runTicks, seedLaunch, summariseSeries } from "../../lib/engine/tick.mjs";
import { createRulePolicy } from "../../lib/engine/policies/rule.mjs";
import { buildPopulation, buildGraph } from "../../lib/world/sample.mjs";
import { neutralSegments } from "../../lib/world/segments.mjs";
import { PHILIPPINES_MARKET } from "../../lib/world/markets/philippines.mjs";

/** A brief that differs only where the intervention says it does. */
export function applyIntervention(brief, intervention) {
  if (!intervention) return { ...brief };
  if (intervention.kind === "price") return { ...brief, proposedPricing: intervention.detail };
  // A placebo is a change the world does not read. It must move nothing.
  return { ...brief };
}

/**
 * @param {object} brief
 * @param {object} [options]
 * @param {number} [options.seed]
 * @param {number} [options.ticks]   days to run
 * @param {number} [options.count]   population size
 * @param {object} [options.intervention]
 * @param {object} [options.policy]  injected policy (a paid runner passes a model policy)
 * @param {object} [options.weights] rule-policy overrides, for sensitivity work
 */
export async function runEngineBrief(brief, {
  seed = 1, ticks = 30, count = 100, intervention = null, policy = null, weights = {},
} = {}) {
  const effective = applyIntervention(brief, intervention);
  const population = buildPopulation({
    seed,
    count,
    segments: neutralSegments(),
    cities: PHILIPPINES_MARKET.cities,
    sampling: { marketId: PHILIPPINES_MARKET.id, cities: PHILIPPINES_MARKET.cities },
  });
  const channels = [...new Set(population.agents.flatMap((agent) => agent.channels || []))];
  const graph = buildGraph({ seed, agents: population.agents, channels });
  const manifest = { seed, startupName: effective.startupName, ticks: { completed: 0, planned: ticks }, config: { policy: policy?.name || "rule" } };

  const engine = createEngine({ manifest, brief: effective, population, graph, seed });
  seedLaunch(engine, { share: 0.14 });
  const series = await runTicks(engine, { fromTick: 0, toTick: ticks - 1, policy: policy || createRulePolicy(weights) });

  return {
    brief: effective,
    price: engine.price,
    priceFit: engine.priceFit,
    metrics: { ticks: series, summary: summariseSeries(series, engine.events, count) },
    agents: population.agents.map((agent) => ({
      id: agent.id,
      attrs: agent.attrs,
      state: { ...agent.state },
      traits: { ...agent.traits },
      voice: agent.voice,
      memory: [...(agent.memory || [])],
    })),
    events: engine.events,
    ontology: null,
  };
}

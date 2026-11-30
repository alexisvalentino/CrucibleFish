// The hybrid policy: the model judges the agents who matter most, rules carry the
// rest. This is how a population larger than the call budget stays affordable
// without pretending every agent was thought about individually.
//
// Contract: docs/interfaces.md I5.

import { createRulePolicy } from "./rule.mjs";
import { createModelPolicy } from "./llm.mjs";

/**
 * Picks the "core" agents once per run: the most connected and most active, so
 * the model spends its budget where influence actually propagates.
 */
export function selectCore(agents, share = 0.35, minimum = 8) {
  const size = Math.max(minimum, Math.round(agents.length * Math.min(0.9, Math.max(0, share))));
  return new Set(
    [...agents]
      .sort((a, b) => {
        const score = (agent) => (agent.traits?.influence ?? 0) * 1.5 + (agent.traits?.activity ?? 0);
        return score(b) - score(a) || String(a.id).localeCompare(String(b.id));
      })
      .slice(0, size)
      .map((agent) => agent.id),
  );
}

export function createHybridPolicy({ requestJson, settings = {}, model, batchSize = 25, ceiling = null, coreShare = 0.35, weights = {}, signal } = {}) {
  const rule = createRulePolicy(weights);
  const judged = createModelPolicy({ requestJson, settings, model, batchSize, ceiling, signal });

  let core = null;

  return {
    name: "hybrid",
    get calls() { return judged.calls; },
    get ceiling() { return judged.ceiling; },
    get degraded() { return judged.degraded; },
    get degradedReason() { return judged.degradedReason; },
    get degradedAgents() { return judged.degradedAgents; },
    get coreSize() { return core ? core.size : 0; },
    async decide(ctx) {
      if (!core) core = selectCore(ctx.engine?.agents || ctx.agents, coreShare);
      const coreAgents = ctx.agents.filter((agent) => core.has(agent.id));
      const crowd = ctx.agents.filter((agent) => !core.has(agent.id));

      const decisions = [];
      if (coreAgents.length) decisions.push(...await judged.decide({ ...ctx, agents: coreAgents }));
      if (crowd.length) decisions.push(...await rule.decide({ ...ctx, agents: crowd }));
      return decisions;
    },
  };
}

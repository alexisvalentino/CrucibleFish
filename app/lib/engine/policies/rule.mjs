// The rule policy: a pure function of state and traits, with no model call.
//
// It exists for three reasons: the demo and the fixture must be free, the
// validity harness needs a deterministic engine to compare against, and every
// engine test can run without a provider. Phase 4's model policy follows it.
//
// Contract: docs/interfaces.md I5 — decide() judges, the engine moves.

export const DEFAULT_WEIGHTS = Object.freeze({
  // becoming aware
  awarenessPerTie: 0.2,
  awarenessChannel: 0.25,
  // aware → trial
  trialBase: 0.1,
  trialSkill: 0.28,
  // trial → active
  adoptRate: 0.38,
  adoptSkill: 0.6,
  // active → paying
  payRate: 0.1,
  // active → lapsed
  lapseBase: 0.012,
  lapseSkill: 0.012,
  habitRelief: 0.5,
  // paying → churned
  churnPayBase: 0.02,
  churnPaySkill: 0.03,
  // A price above the reference band makes paying brittle, not just rarer.
  churnPrice: 0.35,
  // lapsed → churned
  lapseChurn: 0.14,
  // trial → lapsed
  trialLapse: 0.1,
  // speaking
  postRate: 0.26,
});

const clamp01 = (value) => Math.min(1, Math.max(0, value));

const PRAISE = [
  "The record is finally in one place.",
  "Check-in took ten seconds and then it was useful.",
  "I showed it to my vet and they could actually read it.",
];
const COMPLAINT = [
  "It wants me to type everything in every day.",
  "Another app asking for the same information again.",
  "I still cannot tell when to actually call the vet.",
];

/**
 * @param {object} [weights] overrides, for the sensitivity sweeps in Phase 5
 */
export function createRulePolicy(weights = {}, phrases = {}) {
  const W = { ...DEFAULT_WEIGHTS, ...weights };
  const praise = Array.isArray(phrases.praise) && phrases.praise.length ? phrases.praise : PRAISE;
  const complaints = Array.isArray(phrases.complaints) && phrases.complaints.length ? phrases.complaints : COMPLAINT;
  return {
    name: "rule",
    weights: W,
    async decide({ agents, feed, rng, engine }) {
      const priceFit = engine?.priceFit ?? 1;
      // Interventions move rates by a factor the engine computed and recorded.
      // The policy does not know what a shock is; it only knows the number.
      const mods = engine?.mods || {};
      const factor = (key) => Number.isFinite(mods[key]) ? mods[key] : 1;
      const decisions = [];
      for (const agent of agents) {
        const stage = agent.state.stage;
        const skepticism = agent.traits?.skepticism ?? 0.5;
        const activity = agent.traits?.activity ?? 0.5;
        const priceSensitivity = agent.traits?.priceSensitivity ?? 0.5;
        const habit = agent.state?.habit ?? 0;
        const roll = rng.next();
        const exposure = (feed?.get(agent.id)?.arrivals?.length || 0) + (feed?.get(agent.id)?.channel ? 1 : 0);
        let action = "ignore";
        let propensity = 0;
        let reason = "";

        if (stage === "unaware") {
          const odds = 1 - (1 - W.awarenessPerTie) ** Math.max(1, exposure);
          propensity = odds;
          if (roll < odds) { action = "engage"; reason = "Heard about it through a tie or a community."; }
          else reason = "Not reached yet.";
        } else if (stage === "aware") {
          const odds = (W.trialBase + W.trialSkill * (1 - skepticism) * activity) * factor("trial");
          propensity = clamp01(odds);
          if (roll < odds) { action = "trial"; reason = "Trying it because the first step was cheap."; }
          else reason = "Interested but not ready to sign up.";
        } else if (stage === "trial") {
          const adopt = Math.min(1, W.adoptRate * (1 - skepticism * W.adoptSkill) * factor("adopt"));
          const abandon = Math.min(1, W.trialLapse * factor("lapse"));
          propensity = clamp01(adopt);
          if (roll < adopt) { action = "adopt"; reason = "It returned something useful before the effort piled up."; }
          else if (roll > 1 - abandon) { action = "lapse"; reason = "I did not get anything useful when I got started."; }
          else reason = "Still evaluating.";
        } else if (stage === "active") {
          const pay = W.payRate * (1 - priceSensitivity) * priceFit;
          const lapse = Math.min(1, (W.lapseBase + skepticism * W.lapseSkill) * (1 - habit * W.habitRelief) * factor("lapse"));
          propensity = clamp01(pay);
          if (roll < pay) { action = "pay"; reason = "Paying because the record is worth keeping."; }
          else if (roll > 1 - lapse) { action = "lapse"; reason = "Stopped using it once the novelty wore off."; }
          else reason = "Active and not asked to pay yet.";
        } else if (stage === "paying") {
          const churn = Math.min(1, (W.churnPayBase + skepticism * W.churnPaySkill + (1 - priceFit) * W.churnPrice) * factor("lapse"));
          propensity = clamp01(churn);
          if (roll < churn) { action = "churn"; reason = "Cancelled: the value did not survive another month."; }
          else reason = "Renewing.";
        } else if (stage === "lapsed") {
          propensity = Math.min(1, W.lapseChurn * factor("lapse"));
          if (roll < propensity) { action = "churn"; reason = "Gone for good; nothing brought me back."; }
          else reason = "Lapsed, not yet decided.";
        } else {
          reason = "Churned.";
        }

        const post = ["active", "paying"].includes(stage) && rng.next() < Math.min(1, W.postRate * activity * factor("post"))
          ? (skepticism > 0.66
            ? { kind: "complaint", text: rng.pick(complaints) }
            : { kind: "praise", text: rng.pick(praise) })
          : null;

        decisions.push({ agentId: agent.id, action, propensity, reason, post, salience: post ? 0.7 : 0.5 });
      }
      return decisions;
    },
  };
}

/** The same policy shape, but nothing ever happens. Used to prove tests can fail. */
export function createInertPolicy() {
  return {
    name: "inert",
    async decide({ agents }) {
      return agents.map((agent) => ({ agentId: agent.id, action: "ignore", propensity: 0, reason: "inert" }));
    },
  };
}

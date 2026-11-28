// The agent state machine. Contract: docs/interfaces.md I3.
//
// One table decides what may follow what. Both the engine and the validator use
// it, so an impossible journey is caught where it happens rather than reported
// later as a suspicious curve.

export const STAGES = ["unaware", "aware", "trial", "active", "paying", "lapsed", "churned"];

export const TRANSITIONS = Object.freeze({
  unaware: ["aware", "churned"],
  aware: ["trial", "lapsed", "churned"],
  trial: ["active", "lapsed", "churned"],
  active: ["paying", "lapsed", "churned"],
  paying: ["lapsed", "churned"],
  lapsed: ["active", "churned"],
  churned: ["trial"],
});

export const ACTIVE_STAGES = Object.freeze(["active", "paying"]);
export const ENGAGED_STAGES = Object.freeze(["trial", "active", "paying"]);

/** Transitions that require a recorded cause (an intervention or an injected signal). */
export const CAUSE_REQUIRED = Object.freeze(new Set(["lapsed->active", "churned->trial"]));

export function transitionKey(from, to) {
  return `${from}->${to}`;
}

export function needsCause(from, to) {
  return CAUSE_REQUIRED.has(transitionKey(from, to));
}

/**
 * Whether `to` may follow `from`. A cause-requiring transition is only allowed
 * when `caused` is true, so a lapsed customer cannot quietly come back.
 */
export function canTransition(from, to, { caused = false } = {}) {
  if (from === to) return false;
  const allowed = TRANSITIONS[from];
  if (!allowed || !allowed.includes(to)) return false;
  if (needsCause(from, to) && !caused) return false;
  return true;
}

export function assertTransition(from, to, options = {}) {
  if (!STAGES.includes(to)) throw new Error(`Unknown stage ${to}.`);
  if (!canTransition(from, to, options)) {
    const cause = needsCause(from, to) ? " (this transition needs a recorded cause)" : "";
    throw new Error(`Illegal stage transition ${transitionKey(from, to)}${cause}.`);
  }
  return to;
}

/** Applies a validated transition in place and returns the previous stage. */
export function applyTransition(agent, to, options = {}) {
  const from = agent.state.stage;
  assertTransition(from, to, options);
  agent.state.stage = to;
  return from;
}

/** Stages a customer can reach from here without an intervention. */
export function reachableStages(from) {
  return (TRANSITIONS[from] || []).filter((to) => !needsCause(from, to));
}

export function isActive(stage) {
  return ACTIVE_STAGES.includes(stage);
}

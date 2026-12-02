// Event log. Contract: docs/interfaces.md I2.
//
// The log is the run's source of truth: metrics, findings and every answer are
// derived from it. Events are append-only and every outcome records its causes.

export const EVENT_TYPES = new Set([
  "tick.started",
  "tick.ended",
  "signal.injected",
  "agent.exposed",
  "agent.decided",
  "agent.state_initialized",
  "agent.state_changed",
  "agent.reflected",
  "post.created",
  "post.reacted",
  "intervention.applied",
  "run.forked",
  "policy.degraded",
]);

export const STAGES = ["unaware", "aware", "trial", "active", "paying", "lapsed", "churned"];

const ACTOR_REQUIRED = /^(?:agent|post)\./;

/**
 * Validates one event against the contract. Returns the event so callers can
 * chain validation, and throws a specific message on the first problem.
 */
export function validateEvent(event, { previousSeq = 0 } = {}) {
  if (!event || typeof event !== "object") throw new Error("Event must be an object.");
  if (!Number.isInteger(event.seq) || event.seq < 1) throw new Error(`Event seq must be a positive integer, received ${event.seq}.`);
  if (event.seq !== previousSeq + 1) throw new Error(`Event seq must follow ${previousSeq}, received ${event.seq}.`);
  if (!EVENT_TYPES.has(event.type)) throw new Error(`Unknown event type ${event.type}.`);
  if (ACTOR_REQUIRED.test(event.type) && (typeof event.actor !== "string" || !event.actor.trim())) throw new Error(`Event ${event.seq} (${event.type}) needs an actor.`);
  if (!Number.isInteger(event.tick) || event.tick < 0) throw new Error(`Event ${event.seq} needs a non-negative integer tick.`);
  if (event.cause !== undefined) {
    if (!Array.isArray(event.cause)) throw new Error(`Event ${event.seq} cause must be an array.`);
    for (const cause of event.cause) {
      if (!Number.isInteger(cause) || cause < 1) throw new Error(`Event ${event.seq} has an invalid cause reference ${cause}.`);
      if (cause >= event.seq) throw new Error(`Event ${event.seq} cites cause ${cause}, which is not earlier than itself.`);
    }
  }
  if (event.evidenceRefs !== undefined && !Array.isArray(event.evidenceRefs)) throw new Error(`Event ${event.seq} evidenceRefs must be an array.`);
  if (event.payload !== undefined && (typeof event.payload !== "object" || event.payload === null)) throw new Error(`Event ${event.seq} payload must be an object.`);
  if (event.type === "agent.state_changed") {
    const { from, to } = event.payload || {};
    if (!STAGES.includes(from) || !STAGES.includes(to)) throw new Error(`Event ${event.seq} state change ${from}->${to} is not a valid stage transition.`);
  }
  if (event.type === "agent.state_initialized" && !STAGES.includes(event.payload?.stage)) {
    throw new Error(`Event ${event.seq} has an invalid initial stage ${event.payload?.stage}.`);
  }
  return event;
}

/** Builds the next event with contract defaults, then validates it. */
export function nextEvent(previousSeq, fields = {}) {
  const event = {
    seq: previousSeq + 1,
    tick: 0,
    type: "tick.started",
    actor: null,
    channel: null,
    payload: {},
    cause: [],
    evidenceRefs: [],
    llmCallId: null,
    ...fields,
  };
  return validateEvent(event, { previousSeq });
}

export function eventsForTick(events, tick) {
  return (events || []).filter((event) => event.tick === tick);
}

export function eventsUpToTick(events, tick) {
  return (events || []).filter((event) => event.tick <= tick);
}

/**
 * Walks an event's causes backwards and returns the chain oldest-first, with the
 * event itself last. Skips references that do not exist and cannot loop.
 */
export function causeChain(events, seq, { maxDepth = 8 } = {}) {
  const bySeq = new Map((events || []).map((event) => [event.seq, event]));
  const seen = new Set();
  const ordered = [];
  let frontier = [seq];
  for (let depth = 0; depth <= maxDepth && frontier.length; depth += 1) {
    const nextFrontier = [];
    for (const current of frontier) {
      if (seen.has(current)) continue;
      seen.add(current);
      const event = bySeq.get(current);
      if (!event) continue;
      ordered.push(event);
      for (const cause of event.cause || []) if (!seen.has(cause)) nextFrontier.push(cause);
    }
    frontier = nextFrontier;
  }
  return ordered.sort((a, b) => a.seq - b.seq);
}

/**
 * Stage of every agent after the given events, plus how many agents never
 * changed state (they are still at their initial stage, which the contract
 * defines as `unaware`).
 */
export function stageCountsAfter(events, agentCount = 0) {
  const current = new Map();
  for (const event of events || []) {
    if (event.type === "agent.state_changed" && event.actor) current.set(event.actor, event.payload?.to);
    if (event.type === "agent.state_initialized" && event.actor) current.set(event.actor, event.payload?.stage);
  }
  const counts = Object.fromEntries(STAGES.map((stage) => [stage, 0]));
  for (const stage of current.values()) if (counts[stage] !== undefined) counts[stage] += 1;
  counts.unaware += Math.max(0, agentCount - current.size);
  return counts;
}

/** Counts of transitions that a run cannot justify from its own record. */
export function unjustifiedReturns(events) {
  const returns = [];
  for (const event of events || []) {
    if (event.type !== "agent.state_changed") continue;
    const { from, to } = event.payload || {};
    if (!["active", "paying", "trial"].includes(to)) continue;
    if (!["lapsed", "churned", "unaware"].includes(from)) continue;
    const justified = (event.cause || []).some((cause) => {
      const source = (events || []).find((candidate) => candidate.seq === cause);
      return source && ["intervention.applied", "signal.injected"].includes(source.type);
    });
    if (!justified) returns.push(event);
  }
  return returns;
}

/** One entry of `metrics.ticks[]` for the events of a single tick. */
export function metricsForTick(events, agentCount) {
  const tickEvents = Array.isArray(events) ? events : [];
  const stages = stageCountsAfter(tickEvents, agentCount);
  const total = Math.max(1, agentCount);
  return {
    tick: tickEvents[0]?.tick ?? 0,
    stageCounts: stages,
    activeShare: (stages.active + stages.paying) / total,
    payingShare: stages.paying / total,
    postsCreated: tickEvents.filter((event) => event.type === "post.created").length,
    exposures: tickEvents.filter((event) => event.type === "agent.exposed").length,
    signals: tickEvents.filter((event) => event.type === "signal.injected").length,
    reflections: tickEvents.filter((event) => event.type === "agent.reflected").length,
    calls: tickEvents.filter((event) => event.llmCallId).length,
  };
}

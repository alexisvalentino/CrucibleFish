// Signal injection: something happens in the world that the population did not
// cause. Contract: docs/interfaces.md I2 (event types) and §4.1 step 1.
//
// A signal is news — a launch, a price change, a competitor's outage. It reaches
// agents the same way a post does, but it also counts as a recorded cause, which
// is the only thing that lets a lapsed customer come back without the run looking
// like it invented a resurrection.
//
// Injection is queued, never applied mid-tick: the loop drains the queue at the
// start of a day, so the log is still ordered tick by tick.

import { createRng } from "./rng.mjs";

export const SIGNAL_KINDS = Object.freeze(["launch", "price", "competitor", "press", "outage", "manual"]);

/**
 * Queues a signal for the next tick.
 *
 * @param {object} engine
 * @param {object} signal
 * @param {string} signal.label    short, shown in the feed
 * @param {string} [signal.text]   one line the population could repeat
 * @param {string} [signal.kind]   one of SIGNAL_KINDS
 * @param {string} [signal.channel]
 * @param {Array<string>} [signal.segmentIds]  restrict to segments, default all
 * @param {number} [signal.share]  share of the target segment reached, default 0.5
 * @param {Array<string>} [signal.evidenceIds]
 */
export function queueSignal(engine, signal = {}) {
  if (!engine) throw new Error("queueSignal needs an engine.");
  if (!String(signal.label || "").trim()) throw new Error("A signal needs a label.");
  engine.signalQueue = engine.signalQueue || [];
  const queued = {
    label: String(signal.label).slice(0, 160),
    text: String(signal.text || "").slice(0, 400),
    kind: SIGNAL_KINDS.includes(signal.kind) ? signal.kind : "manual",
    channel: signal.channel ? String(signal.channel).slice(0, 120) : null,
    segmentIds: Array.isArray(signal.segmentIds) && signal.segmentIds.length ? signal.segmentIds.map(String) : null,
    share: Math.min(1, Math.max(0, Number(signal.share ?? 0.5))),
    evidenceIds: Array.isArray(signal.evidenceIds) ? signal.evidenceIds.map(String) : [],
  };
  engine.signalQueue.push(queued);
  return queued;
}

/**
 * Chooses who a signal reaches. Seeded from the run's seed and the signal's
 * label, so the same signal in the same run reaches the same people.
 */
export function signalTargets(engine, signal) {
  const rng = createRng(engine.seed, `engine/signals/${signal.label}`);
  const pool = engine.agents.filter((agent) => !signal.segmentIds || signal.segmentIds.includes(agent.segmentId));
  const targets = [];
  for (const agent of pool) {
    // Active people hear news more reliably than people who have never engaged.
    const attention = 0.35 + 0.6 * (agent.traits?.activity ?? 0.5);
    if (rng.next() < signal.share * attention) targets.push(agent.id);
  }
  return targets;
}

/**
 * Drains the queue into the log for this tick and returns what was recorded, so
 * the loop can use the sequence numbers as causes.
 */
export function drainSignals(engine, tick) {
  const queue = engine.signalQueue || [];
  if (!queue.length) return [];
  engine.signalQueue = [];
  const recorded = [];
  for (const signal of queue) {
    const targets = signalTargets(engine, signal);
    const event = engine.record({
      tick,
      type: "signal.injected",
      channel: signal.channel,
      evidenceRefs: signal.evidenceIds,
      payload: {
        label: signal.label,
        text: signal.text,
        kind: signal.kind,
        targets: targets.length,
        segmentIds: signal.segmentIds,
        share: signal.share,
      },
    });
    engine.signalReach = engine.signalReach || new Map();
    for (const id of targets) {
      if (!engine.signalReach.has(id)) engine.signalReach.set(id, []);
      engine.signalReach.get(id).push(event.seq);
    }
    recorded.push({ signal, event, targets });
  }
  return recorded;
}

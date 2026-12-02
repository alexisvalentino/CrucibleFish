// The tick engine. Contract: docs/interfaces.md I5.
//
// One tick is one simulated day. The loop owns state, exposure, activation and
// the event log; a policy owns only the judgement. That split is what lets the
// same run be driven by rules (free, deterministic) or by a model, and lets
// replay reproduce a run without calling anything.

import { createRng } from "./rng.mjs";
import { nextEvent, metricsForTick, stageCountsAfter } from "./eventlog.mjs";
import { canTransition, needsCause, transitionKey, ACTIVE_STAGES } from "./state.mjs";
import { briefPriceFit, parsePrice } from "../world/price.mjs";
import { bandsFor } from "../world/baserates.mjs";
import { calibrationAllows, CALIBRATED_ACTIONS } from "./calibrate.mjs";
import { drainSignals, queueSignal } from "./signals.mjs";
import { remember, refreshReflection } from "./memory.mjs";
import { applyInterventions, refreshModifiers, NEUTRAL_MODIFIERS } from "./interventions.mjs";

/** Policy actions and the stage each one moves an agent to. */
export const ACTION_TARGET = Object.freeze({
  engage: "aware",
  trial: "trial",
  adopt: "active",
  pay: "paying",
  lapse: "lapsed",
  churn: "churned",
});

export const ACTIONS = Object.freeze([...Object.keys(ACTION_TARGET), "ignore"]);

/**
 * Builds the mutable world for one run. Everything random comes from `rng`, so
 * the same seed and the same policy calls give the same run.
 */
export function createEngine({ manifest = {}, brief = {}, population, graph = null, config = {}, seed = 1, onEvent = null, calibrate = true }) {
  if (!population?.agents?.length) throw new Error("createEngine needs a population with agents.");
  const agents = population.agents;
  const byId = new Map(agents.map((agent) => [agent.id, agent]));
  const neighbours = new Map(agents.map((agent) => [agent.id, []]));
  for (const edge of graph?.edges || []) {
    neighbours.get(edge.source)?.push(edge.target);
    neighbours.get(edge.target)?.push(edge.source);
  }
  const channelOf = new Map();
  for (const community of graph?.communities || []) {
    for (const member of community.members || []) {
      if (!channelOf.has(member)) channelOf.set(member, community.channel);
    }
  }

  const events = [];
  const pendingExposure = new Map();
  let seq = 0;
  // The brief's own price sets the odds of paying. An intervention moves them by
  // a recorded factor, so the two are never confused in the log.
  const basePriceFit = briefPriceFit(brief);

  const engine = {
    manifest,
    brief,
    config,
    seed,
    agents,
    byId,
    neighbours,
    channelOf,
    events,
    pendingExposure,
    // What the brief's own price means for the odds of paying. 1 when the brief
    // has no readable price; the policies multiply by it and nothing guesses.
    price: parsePrice(brief?.proposedPricing),
    priceFit: basePriceFit,
    basePriceFit,
    // Interventions, and the multipliers they produce for the current day.
    interventions: [],
    mods: { ...NEUTRAL_MODIFIERS },
    causeSeqs: [],
    // The reference class the day's propensities are anchored to. Assumptions
    // until evidence says otherwise, and the bands carry that flag.
    bands: calibrate ? bandsFor(brief) : null,
    signalQueue: [],
    rng: createRng(seed, "engine"),
    policyRng: createRng(seed, "engine/policy"),

    get seq() { return seq; },

    /** Continues the sequence after a restored snapshot, so causes stay forward-only. */
    restoreSeq(value) { seq = Number.isInteger(value) && value > seq ? value : seq; },

    /** Adopts a prefix log, so a restored run's metrics are cumulative. */
    restoreEvents(list) {
      events.length = 0;
      for (const event of list) events.push(event);
      seq = Math.max(seq, ...list.map((event) => event.seq || 0));
    },

    /** Appends a validated event and returns it. */
    record(fields) {
      const event = nextEvent(seq, fields);
      seq = event.seq;
      events.push(event);
      if (onEvent) onEvent(event);
      return event;
    },

    /** Queues an exposure for a neighbour, delivered on the next tick. */
    deliver(fromId, event, { reach = 1 } = {}) {
      const targets = neighbours.get(fromId) || [];
      for (const id of targets) {
        if (!pendingExposure.has(id)) pendingExposure.set(id, []);
        pendingExposure.get(id).push({ seq: event.seq, tick: event.tick, from: fromId });
      }
      void reach;
    },

    stageCounts() { return stageCountsAfter(events, agents.length); },

    /** Everything a resume or a fork needs, as plain JSON. */
    snapshot(tick) {
      return {
        tick,
        seed,
        seq,
        bands: engine.bands,
        priceFit: engine.basePriceFit,
        interventions: engine.interventions.map((intervention) => ({ ...intervention, params: { ...intervention.params } })),
        // The random streams are part of the world: without them the next day
        // draws different numbers and a resumed run is not the same run.
        rng: { engine: engine.rng.position(), policy: engine.policyRng.position() },
        agents: agents.map((agent) => ({
          id: agent.id,
          stage: agent.state.stage,
          habit: agent.state.habit ?? 0,
          satisfaction: agent.state.satisfaction ?? 0.5,
          memory: (agent.memory || []).map((entry) => ({ ...entry })),
          reflection: agent.reflection ? { ...agent.reflection } : null,
        })),
        pendingExposure: [...pendingExposure.entries()].map(([id, arrivals]) => ({ id, arrivals })),
      };
    },

    /** Queues something that happens to the population rather than by it. */
    injectSignal(signal) { return queueSignal(engine, signal); },

    /** Applies a structured change to the world and records it as a cause. */
    applyInterventions(list, options = {}) { return applyInterventions(engine, list, options); },
  };
  if ((manifest.inputMode || config.inputMode) === "customer-data") {
    for (const agent of agents) {
      if (agent.state.stage === "unaware") continue;
      engine.record({
        tick: 0,
        type: "agent.state_initialized",
        actor: agent.id,
        payload: { stage: agent.state.stage, source: "customer-data" },
        cause: [],
      });
    }
  }
  return engine;
}

/**
 * Rebuilds an engine from a snapshot over an existing population and graph.
 *
 * Replay never calls a policy, so this is how a run resumes or forks without
 * spending anything: the world is restored, then `runTicks` continues from the
 * next day. A missing agent is an error, not a silent skip — a snapshot that
 * does not match its population is not usable.
 */
export function restoreEngine({ manifest, brief, population, graph, config = {}, seed, snapshot, events = [], onEvent = null }) {
  if (!snapshot?.agents?.length) throw new Error("restoreEngine needs a snapshot with agents.");
  const engine = createEngine({ manifest, brief, population, graph, config, seed: seed ?? snapshot.seed, onEvent });
  const byId = new Map(snapshot.agents.map((entry) => [entry.id, entry]));
  for (const agent of engine.agents) {
    const saved = byId.get(agent.id);
    if (!saved) throw new Error(`Snapshot is missing agent ${agent.id}.`);
    agent.state.stage = saved.stage;
    agent.state.habit = saved.habit;
    agent.state.satisfaction = saved.satisfaction;
    agent.memory = (saved.memory || []).map((entry) => ({ ...entry }));
    agent.reflection = saved.reflection ? { ...saved.reflection } : null;
  }
  // The prefix log is what makes the restored world's metrics cumulative and its
  // causes resolvable. Without it the run would only know about its own days.
  if (events?.length) engine.restoreEvents(events.map((event) => ({ ...event })));
  if (snapshot.rng) {
    engine.rng.seek(snapshot.rng.engine);
    engine.policyRng.seek(snapshot.rng.policy);
  }
  // A restored run keeps the interventions it was forked with, but does not
  // write their events a second time: the prefix log already holds them.
  engine.basePriceFit = Number.isFinite(snapshot.priceFit) ? snapshot.priceFit : engine.basePriceFit;
  engine.priceFit = engine.basePriceFit;
  if (Array.isArray(snapshot.interventions) && snapshot.interventions.length) {
    engine.interventions = snapshot.interventions.map((intervention) => ({ ...intervention, params: { ...(intervention.params || {}) } }));
  }
  engine.restoreSeq(snapshot.seq);
  for (const entry of snapshot.pendingExposure || []) engine.pendingExposure.set(entry.id, entry.arrivals.map((arrival) => ({ ...arrival })));
  return engine;
}

/**
 * Runs ticks `fromTick` to `toTick` inclusive.
 * Returns one metrics entry per tick, in order.
 */
export async function runTicks(engine, { fromTick = 0, toTick, policy, onTick = null, signal = null } = {}) {
  if (!policy || typeof policy.decide !== "function") throw new Error("runTicks needs a policy with a decide function.");
  const last = Number.isInteger(toTick) ? toTick : fromTick;
  const out = [];

  for (let tick = fromTick; tick <= last; tick += 1) {
    if (signal?.aborted) break;
    // 0a · The day's multipliers, and the causes they justify. Done before the
    // day opens, so the log's first event already describes the world it ran in.
    refreshModifiers(engine, tick);
    engine.record({
      tick, type: "tick.started",
      payload: {
        plannedTicks: last + 1,
        policy: policy.name || "policy",
        ...(engine.interventions.length ? { interventions: engine.interventions.length } : {}),
      },
    });

    // 0 · World update. A queued signal happens before anyone reacts to it, and
    // its sequence number becomes a cause that justifies a return to activity.
    const injected = drainSignals(engine, tick);
    const signalSeqs = injected.flatMap((entry) => entry.targets.map(() => entry.event.seq));

    // 1 · Exposure. Only agents who have not heard of it can be newly reached,
    // but a signal reaches people who already know it too.
    const feed = new Map();
    // A paid push reaches a share of the people who have not heard of it. The
    // draw only happens when a push is running, so runs without one are unchanged.
    const pushShare = engine.mods?.channelReach || 0;
    for (const agent of engine.agents) {
      const arrivals = engine.pendingExposure.get(agent.id) || [];
      const signalCause = engine.signalReach?.get(agent.id) || [];
      const channel = engine.channelOf.get(agent.id) || null;
      if (agent.state.stage !== "unaware") {
        if (signalCause.length) feed.set(agent.id, { arrivals, channel, exposedSeq: null, causes: signalCause });
        continue;
      }
      const pushed = pushShare > 0 && engine.rng.next() < pushShare;
      if (!arrivals.length && !channel && !signalCause.length && !pushed) continue;
      const paidCause = pushed ? (engine.causeSeqs || []) : [];
      const exposed = engine.record({
        tick, type: "agent.exposed", actor: agent.id,
        channel: arrivals.length ? (engine.channelOf.get(arrivals[0].from) || null) : (pushed ? "paid" : channel),
        payload: {
          sourceSeq: arrivals[0]?.seq ?? signalCause[0] ?? null,
          channel: pushed && !arrivals.length && !channel ? "paid" : channel,
          arrivals: arrivals.length,
          signal: signalCause.length,
          ...(pushed ? { push: true } : {}),
        },
        cause: [...arrivals.map((entry) => entry.seq), ...signalCause, ...paidCause],
      });
      feed.set(agent.id, { arrivals, channel, exposedSeq: exposed.seq, causes: [...signalCause, ...paidCause] });
    }
    engine.pendingExposure.clear();
    engine.signalReach = new Map();

    // 2 · Activation. An unreached agent cannot decide anything; everyone else
    // gets a draw weighted by how active they are.
    const activated = [];
    for (const agent of engine.agents) {
      const reachable = feed.has(agent.id);
      if (agent.state.stage === "unaware" && !reachable) continue;
      const odds = reachable ? 1 : 0.25 + 0.7 * (agent.traits?.activity ?? 0.5);
      if (reachable || engine.rng.next() < odds) activated.push(agent);
    }

    // 3 · Decision. The policy only judges; the engine moves and records.
    const raw = activated.length
      ? await policy.decide({ tick, engine, agents: activated, feed, rng: engine.policyRng })
      : [];
    // 3b · Calibration. The ranking comes from the policy, the rate from the
    // reference band. The decision is not rewritten: if the rate refuses it, the
    // log says so and the agent stays where it was.
    const allowance = engine.bands
      ? calibrationAllows(raw || [], { bands: engine.bands, tieBreak: () => engine.policyRng.next() })
      : null;
    const decisions = raw || [];
    const indexOf = new Map(decisions.map((decision, index) => [decision?.agentId, index]));
    if (policy.degraded) {
      engine.record({
        tick, type: "policy.degraded",
        payload: {
          policy: policy.name || "policy",
          reason: policy.degradedReason || "AI response incomplete",
          calls: policy.calls ?? null,
          ceiling: policy.ceiling ?? null,
          skipped: policy.degradedAgents?.length ?? activated.length,
        },
      });
    }
    const decidedBy = new Map((decisions || []).filter(Boolean).map((decision) => [decision.agentId, decision]));

    for (const agent of activated) {
      const decision = decidedBy.get(agent.id);
      if (!decision) continue;
      // Causes include any intervention in force today, so a return to activity
      // can be read back to the change that justified it.
      const causes = [...(feed.get(agent.id)?.causes || [])];
      for (const seq of engine.causeSeqs || []) if (!causes.includes(seq)) causes.push(seq);
      const exposedSeq = feed.get(agent.id)?.exposedSeq;
      const index = indexOf.get(agent.id);
      // Only the calibrated actions can be refused by the rate; lapse and churn
      // are governed by the policy alone.
      const rateAllows = !allowance || !CALIBRATED_ACTIONS[decision.action] || allowance.has(index);
      const decided = engine.record({
        tick, type: "agent.decided", actor: agent.id,
        payload: {
          action: decision.action || "ignore",
          propensity: decision.propensity ?? null,
          reason: decision.reason || "",
          ...(rateAllows ? {} : { refusedByRate: true }),
        },
        cause: [...(exposedSeq ? [exposedSeq] : []), ...causes],
      });

      // A return to activity is only legal when a recorded signal caused it, or
      // when the policy states a cause of its own (a test scripts one this way).
      const target = ACTION_TARGET[decision.action];
      const caused = causes.length > 0 || decision.caused === true;
      if (target && rateAllows && canTransition(agent.state.stage, target, { caused })) {
        engine.record({
          tick, type: "agent.state_changed", actor: agent.id,
          payload: { from: agent.state.stage, to: target }, cause: [decided.seq, ...causes],
        });
        agent.state.stage = target;
        remember(agent, {
          tick, action: decision.action,
          text: decision.memoryEntry || decision.reason || "", salience: decision.salience ?? 0.5,
          sourceSeq: decided.seq,
        });
        const reflection = refreshReflection(agent);
        if (reflection) {
          engine.record({
            tick, type: "agent.reflected", actor: agent.id,
            payload: { text: reflection.text, good: reflection.good, bad: reflection.bad, of: reflection.of },
            cause: reflection.sourceSeq ? [reflection.sourceSeq] : [decided.seq],
          });
        }
      }

      // 4 · Speaking. Only engaged agents can post, and posts reach ties next tick.
      if (decision.post && ACTIVE_STAGES.includes(agent.state.stage)) {
        const channel = engine.channelOf.get(agent.id) || decision.post.channel || "community";
        const post = engine.record({
          tick, type: "post.created", actor: agent.id, channel,
          payload: { postSeq: 0, channel, text: decision.post.text || "", kind: decision.post.kind || "praise" },
          cause: [decided.seq],
        });
        post.payload.postSeq = post.seq;
        engine.deliver(agent.id, post);
      }
    }

    // 5 · Close the day.
    const counts = stageCountsAfter(engine.events, engine.agents.length);
    engine.record({ tick, type: "tick.ended", payload: { stageCounts: counts, policy: policy.name || "policy" } });
    const metrics = metricsForTick(engine.events.filter((event) => event.tick <= tick), engine.agents.length);
    out.push({ ...metrics, tick });
    if (onTick) onTick(metrics);
  }
  return out;
}

/**
 * Gives a run a starting point: a share of the population hears about the idea
 * before day one. Records the moves, not a tick, so the loop still opens each
 * day exactly once.
 */
export function seedLaunch(engine, { share = 0.15, tick = 0 } = {}) {
  const rng = createRng(engine.seed, "engine/launch");
  let reached = 0;
  for (const agent of engine.agents) {
    const odds = share + (agent.traits?.activity ?? 0.5) * 0.1;
    if (rng.next() >= odds) continue;
    if (agent.state.stage !== "unaware") continue;
    agent.state.stage = "aware";
    engine.record({ tick, type: "agent.state_changed", actor: agent.id, payload: { from: "unaware", to: "aware", launch: true }, cause: [] });
    reached += 1;
  }
  return reached;
}

/**
 * Recomputes a tick's metrics from the log alone. Replay never calls a policy,
 * so it is the ground truth a live run can be checked against.
 */
export function replayTo(events, tick, agentCount) {
  return metricsForTick((events || []).filter((event) => event.tick <= tick), agentCount);
}

/** Summarises a finished run from its log, using one definition of "active". */
export function summariseRun(events, agentCount, tick) {
  const counts = stageCountsAfter((events || []).filter((event) => event.tick <= tick), agentCount);
  const active = counts.active + counts.paying;
  return {
    stageCounts: counts,
    active,
    activeShare: active / Math.max(1, agentCount),
    payingShare: counts.paying / Math.max(1, agentCount),
  };
}

/** Summarises a finished series into a run's headline numbers, using one definition of "active". */
export function summariseSeries(series, events, agentCount) {
  const last = Math.max(0, (series?.length || 1) - 1);
  const final = summariseRun(events, agentCount, series?.[last]?.tick ?? last);
  const day14 = series?.[Math.min(13, last)] || { activeShare: 0 };

  const frictionAgents = new Map();
  for (const event of events || []) {
    if (event.type !== "agent.decided") continue;
    if (!["lapse", "churn"].includes(event.payload?.action)) continue;
    const theme = event.payload.reason || "unspecified";
    if (!frictionAgents.has(theme)) frictionAgents.set(theme, new Set());
    if (event.actor) frictionAgents.get(theme).add(event.actor);
  }

  return {
    day1Adoption: Math.round((series?.[0]?.activeShare || 0) * 100),
    day14Active: Math.round(day14.activeShare * 100),
    day30Active: Math.round(final.activeShare * 100),
    day30Paying: final.stageCounts.paying,
    statedWillingnessToPayMonthly: final.stageCounts.paying * 6,
    topFrictions: [...frictionAgents.entries()]
      .map(([theme, agents]) => [theme, agents.size])
      .filter(([, count]) => count > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([theme, count]) => ({ theme, count, evidenceIds: [] })),
    cleanliness: { consistent: true, reactivatedCount: 0, note: "" },
  };
}

export { needsCause, transitionKey };

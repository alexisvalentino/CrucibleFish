// Query tools over a loaded run. Contract: P6-01.
//
// The analyst is not given a summary and asked to be careful; it is given these
// functions and asked to look. Every one is a pure function of a loaded run, so
// it can be tested, and every answer it produces is traceable to event sequence
// numbers that the interface can select.

import { causeChain as chainFromLog } from "../engine/eventlog.mjs";

/**
 * @typedef {object} LoadedRun
 * @property {object} manifest
 * @property {object} population
 * @property {object} graph
 * @property {object} metrics
 * @property {Array}  events
 */

export function stageAt(agent, tick) {
  let stage = agent?.state?.stage || "unaware";
  for (const change of agent?.changes || agent?.history || []) {
    if (change.tick > tick) break;
    stage = change.stage;
  }
  return stage;
}

/** Every change an agent made, rebuilt from the log when the population has no history. */
export function historyOf(run, agentId) {
  return (run?.events || [])
    .filter((event) => event.type === "agent.state_changed" && event.actor === agentId)
    .map((event) => ({ tick: event.tick, stage: event.payload?.to, from: event.payload?.from, seq: event.seq }));
}

export function agentsWhere(run, predicate) {
  const agents = run?.population?.agents || [];
  return agents.filter((agent) => {
    try { return Boolean(predicate(agent)); } catch { return false; }
  });
}

/** Filters by any combination of tick range, type, actor, channel and payload match. */
export function eventsWhere(run, { from = 0, to = Number.MAX_SAFE_INTEGER, type = null, types = null, actor = null, channel = null, payload = null } = {}) {
  const wantedTypes = types ? new Set(types) : null;
  return (run?.events || []).filter((event) => {
    if (event.tick < from || event.tick > to) return false;
    if (type && event.type !== type) return false;
    if (wantedTypes && !wantedTypes.has(event.type)) return false;
    if (actor && event.actor !== actor) return false;
    if (channel && event.channel !== channel) return false;
    if (payload && Object.entries(payload).some(([key, value]) => event.payload?.[key] !== value)) return false;
    return true;
  });
}

/** The chain of causes behind one event, oldest first, ending with the event itself. */
export function causeChain(run, seq, { maxDepth = 8 } = {}) {
  return chainFromLog(run?.events || [], seq, { maxDepth });
}

/** Who heard a post, directly and one hop on. Bounded, because a graph is not a tree. */
export function reachTree(run, postSeq, { depth = 2 } = {}) {
  const events = run?.events || [];
  const post = events.find((event) => event.seq === postSeq);
  if (!post) return null;
  const exposed = events.filter((event) => event.type === "agent.exposed" && (event.cause || []).includes(postSeq));
  const children = exposed.map((event) => {
    const onward = events.filter((later) => later.type === "post.created" && later.actor === event.actor && later.tick >= event.tick);
    return {
      agentId: event.actor,
      tick: event.tick,
      seq: event.seq,
      children: depth > 1 ? onward.map((child) => reachTree(run, child.seq, { depth: depth - 1 })).filter(Boolean) : [],
    };
  });
  return { seq: postSeq, agentId: post.actor, tick: post.tick, text: post.payload?.text || "", children };
}

/** Stage counts per tick for one segment, from the log rather than a precomputed series. */
export function segmentSeries(run, segmentId, metric = "activeShare") {
  const agents = new Set(agentsWhere(run, (agent) => agent.segmentId === segmentId).map((agent) => agent.id));
  const ticks = run?.metrics?.ticks || [];
  const stagesByTick = new Map();
  for (const event of run?.events || []) {
    if (event.type !== "agent.state_changed" || !agents.has(event.actor)) continue;
    if (!stagesByTick.has(event.tick)) stagesByTick.set(event.tick, new Map());
    stagesByTick.get(event.tick).set(event.actor, event.payload?.to);
  }
  const current = new Map();
  const out = [];
  for (const entry of ticks) {
    for (const [agentId, stage] of stagesByTick.get(entry.tick) || []) current.set(agentId, stage);
    const counts = { active: 0, paying: 0, trial: 0, aware: 0, lapsed: 0, churned: 0, unaware: 0 };
    for (const agentId of agents) counts[current.get(agentId) || "unaware"] += 1;
    const total = Math.max(1, agents.size);
    const value = metric === "payingShare" ? counts.paying / total
      : metric === "trialShare" ? counts.trial / total
        : (counts.active + counts.paying) / total;
    out.push({ tick: entry.tick, value, counts });
  }
  return out;
}

/** What differs between two runs of the same seed: which agents ended somewhere else. */
export function compareBranches(runA, runB) {
  const stageOf = (run) => {
    const latest = new Map();
    for (const event of run?.events || []) if (event.type === "agent.state_changed") latest.set(event.actor, event.payload?.to);
    return latest;
  };
  const a = stageOf(runA);
  const b = stageOf(runB);
  const ids = new Set([...a.keys(), ...b.keys()]);
  const differing = [];
  for (const agentId of ids) {
    const left = a.get(agentId) || "unaware";
    const right = b.get(agentId) || "unaware";
    if (left !== right) differing.push({ agentId, a: left, b: right });
  }
  const last = (run) => run?.metrics?.ticks?.at(-1) || {};
  return {
    differingAgents: differing.length,
    differing: differing.slice(0, 200),
    deltas: {
      activeShare: (last(runB).activeShare || 0) - (last(runA).activeShare || 0),
      payingShare: (last(runB).payingShare || 0) - (last(runA).payingShare || 0),
    },
  };
}

/** Search the evidence store by simple term matching. No model, no ranking magic. */
export function evidenceSearch(evidence = [], query = "", { limit = 20 } = {}) {
  const terms = String(query).toLowerCase().split(/\s+/).filter((term) => term.length > 2);
  if (!terms.length) return [];
  return evidence
    .map((item) => {
      const haystack = `${item.title || ""} ${item.text || ""} ${(item.themes || []).join(" ")}`.toLowerCase();
      const hits = terms.filter((term) => haystack.includes(term)).length;
      return { item, hits };
    })
    .filter((entry) => entry.hits > 0)
    .sort((a, b) => b.hits - a.hits)
    .slice(0, limit)
    .map((entry) => entry.item);
}

/** Every ID a citation may legally use in this run. */
export function validIds(run, evidence = []) {
  return {
    agents: new Set((run?.population?.agents || []).map((agent) => agent.id)),
    events: new Set((run?.events || []).map((event) => event.seq)),
    evidence: new Set((evidence || []).map((item) => item.id)),
  };
}

/** The tool table the analyst may call, each entry with a validator for its args. */
export const TOOL_NAMES = Object.freeze([
  "agentsWhere", "eventsWhere", "causeChain", "reachTree", "segmentSeries", "compareBranches", "evidenceSearch",
]);

/**
 * Runs one tool call. Arguments arrive from a model, so every one is checked
 * before use and a bad call returns an error instead of throwing into the loop.
 */
export function runTool(name, args, { run, evidence = [], otherRun = null } = {}) {
  try {
    if (name === "agentsWhere") {
      const stage = args?.stage || null;
      const segmentId = args?.segmentId || null;
      const ids = agentsWhere(run, (agent) => (!stage || (agent.state?.stage || "unaware") === stage) && (!segmentId || agent.segmentId === segmentId));
      return { ok: true, result: ids.slice(0, 100).map((agent) => ({ id: agent.id, name: agent.attrs?.name, segmentId: agent.segmentId, stage: agent.state?.stage })) };
    }
    if (name === "eventsWhere") {
      const events = eventsWhere(run, {
        from: Number(args?.from) || 0,
        to: Number.isFinite(Number(args?.to)) ? Number(args.to) : Number.MAX_SAFE_INTEGER,
        type: args?.type || null,
        actor: args?.actor || null,
      });
      return { ok: true, result: events.slice(0, 120).map(compactEvent) };
    }
    if (name === "causeChain") {
      const chain = causeChain(run, Number(args?.seq), { maxDepth: Math.min(12, Number(args?.maxDepth) || 8) });
      return chain.length ? { ok: true, result: chain.map(compactEvent) } : { ok: false, error: `no event ${args?.seq} in this run` };
    }
    if (name === "reachTree") {
      const tree = reachTree(run, Number(args?.seq), { depth: Math.min(3, Number(args?.depth) || 2) });
      return tree ? { ok: true, result: tree } : { ok: false, error: `no post ${args?.seq} in this run` };
    }
    if (name === "segmentSeries") {
      const series = segmentSeries(run, String(args?.segmentId || ""), String(args?.metric || "activeShare"));
      return { ok: true, result: series.slice(0, 180).map((entry) => ({ tick: entry.tick, value: Number(entry.value.toFixed(3)) })) };
    }
    if (name === "compareBranches") {
      if (!otherRun) return { ok: false, error: "this run has no branch to compare against" };
      return { ok: true, result: compareBranches(run, otherRun) };
    }
    if (name === "evidenceSearch") {
      return { ok: true, result: evidenceSearch(evidence, String(args?.query || "")).map((item) => ({ id: item.id, tier: item.tier, title: item.title, text: String(item.text).slice(0, 200), url: item.url })) };
    }
    return { ok: false, error: `unknown tool ${name}` };
  } catch (error) {
    return { ok: false, error: String(error.message || error) };
  }
}

function compactEvent(event) {
  return {
    seq: event.seq,
    tick: event.tick,
    type: event.type,
    actor: event.actor || null,
    channel: event.channel || null,
    payload: event.payload || {},
    cause: event.cause || [],
  };
}

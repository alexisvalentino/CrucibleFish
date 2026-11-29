// One shape for the interface, whatever produced the run.
//
// The studio reads this and nothing else. A v2 run maps directly; a legacy v1
// session is converted to v2 first, so there is exactly one representation on
// screen. Events are NOT included here — they are paged separately.

import { v1ToV2 } from "./migrate/v1-to-v2.mjs";

const SEGMENT_LABELS = {
  seg_hair_on_fire_power_user: "Power users",
  seg_pragmatic_urban_mainstream: "Mainstream",
  seg_skeptical_incumbent_loyalist: "Incumbent loyalists",
  seg_price_sensitive_free_rider: "Price-sensitive",
  seg_b2b_supply_side_partner: "Supply side",
};

function segmentLabel(id, name) {
  return name || SEGMENT_LABELS[id] || String(id || "segment").replace(/^seg_/, "").replaceAll("_", " ");
}

function channelMembers(graph) {
  if (!graph?.communities) return [];
  return graph.communities.map((entry) => ({ id: entry.channel, label: String(entry.channel).replace(/^[a-z]+:/, "").replaceAll("-", " "), members: entry.members?.length ?? 0 }));
}

/** Stage counts per tick, from the metrics series rather than recomputed. */
function stageSeries(metrics) {
  return (metrics?.ticks || []).map((entry) => ({
    tick: entry.tick,
    counts: entry.stageCounts || {},
    activeShare: entry.activeShare ?? 0,
    payingShare: entry.payingShare ?? 0,
    posts: entry.postsCreated ?? 0,
    exposures: entry.exposures ?? 0,
    calls: entry.calls ?? 0,
  }));
}

function capabilitiesFor({ graph, ticks, events }) {
  return {
    network: Boolean(graph?.edges?.length),
    playback: (ticks?.completed || 0) > 3 || (events?.length || 0) > 0,
    scrub: (ticks?.completed || 0) > 1,
    chat: true,
  };
}

function build({ manifest, brief, population, graph, metrics, findings, threads, critique, eventCount, events, ensemble }) {
  const histories = new Map();
  for (const event of events || []) {
    if (event.type !== "agent.state_changed" || !event.actor) continue;
    if (!histories.has(event.actor)) histories.set(event.actor, []);
    histories.get(event.actor).push({ tick: event.tick, stage: event.payload?.to || "aware" });
  }
  const agents = (population?.agents || []).map((agent) => ({
    id: agent.id,
    name: agent.attrs?.name || agent.id,
    segmentId: agent.segmentId,
    segmentName: segmentLabel(agent.segmentId, population?.segments?.find((segment) => segment.id === agent.segmentId)?.name),
    stage: agent.state?.stage || "unaware",
    changes: histories.get(agent.id) || [],
    city: agent.attrs?.city || "",
    occupation: agent.attrs?.occupation || "",
    budgetBand: agent.attrs?.budgetBand || "",
    incumbents: agent.attrs?.incumbents || [],
    voice: agent.voice || "",
    traits: agent.traits || {},
    memory: (agent.memory || []).length,
  }));
  const segments = (population?.segments?.length ? population.segments : []).map((segment) => ({
    id: segment.id,
    name: segmentLabel(segment.id, segment.name),
    share: segment.share,
    pains: segment.pains || [],
    incumbents: segment.incumbents || [],
    evidenceIds: segment.evidenceIds || [],
    assumption: Boolean(segment.assumption),
    members: agents.filter((agent) => agent.segmentId === segment.id).length,
  }));
  return {
    id: manifest.id,
    startupName: manifest.startupName || brief?.startupName || "Untitled run",
    createdAt: manifest.createdAt,
    status: manifest.status || "complete",
    error: manifest.error || null,
    degradedTicks: manifest.degradedTicks ?? 0,
    demo: Boolean(manifest.demo),
    fixture: Boolean(manifest.fixture),
    legacy: Boolean(manifest.legacy),
    seed: manifest.seed ?? null,
    ticks: manifest.ticks || { completed: 0, planned: 0 },
    config: manifest.config || {},
    usage: manifest.usage || {},
    brief: {
      startupName: brief?.startupName || "",
      oneLinePitch: brief?.oneLinePitch || "",
      targetCustomer: brief?.targetCustomer || "",
      targetGeography: brief?.targetGeography || "",
      businessModel: brief?.businessModel || "",
      proposedPricing: brief?.proposedPricing || "",
    },
    agents,
    segments,
    graph: graph?.edges?.length ? { edgeCount: graph.edges.length, edges: graph.edges, channels: channelMembers(graph) } : null,
    assumptionOnly: segments.length > 0 && segments.every((segment) => segment.assumption && !(segment.evidenceIds || []).length),
    channels: channelMembers(graph),
    series: stageSeries(metrics),
    summary: metrics?.summary || {},
    findings: findings || null,
    // A branch names its parent; a run with an ensemble carries its range.
    branch: manifest.parentRunId
      ? { parentRunId: manifest.parentRunId, forkTick: manifest.forkTick ?? null, label: manifest.branch?.label || "", interventions: manifest.branch?.interventions || [] }
      : null,
    ensemble: ensemble
      ? { count: ensemble.count, horizon: ensemble.horizon, createdAt: ensemble.createdAt, headline: ensemble.headline || {}, ticks: ensemble.ticks || [] }
      : null,
    threads: threads || [],
    critique: critique || null,
    eventCount: eventCount ?? 0,
    capabilities: capabilitiesFor({ graph, ticks: manifest.ticks, events: { length: eventCount } }),
  };
}

export function runToView(run, { eventCount = 0, events } = {}) {
  if (!run?.manifest) throw new Error("runToView needs a stored run.");
  return build({ ...run, eventCount, events: events ?? run.events });
}

/** Converts a legacy session through the v2 migration so there is one code path. */
export function sessionToView(session, { eventCount = 0 } = {}) {
  const converted = v1ToV2(session);
  return build({
    manifest: converted.manifest,
    brief: converted.brief,
    population: converted.population,
    graph: null,
    metrics: converted.metrics,
    findings: null,
    threads: session?.ontology?.socialThreads || [],
    critique: session?.ventureCritic || null,
    eventCount: eventCount || converted.events.length,
    events: converted.events,
  });
}

export { SEGMENT_LABELS };

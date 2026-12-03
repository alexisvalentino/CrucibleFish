// One shape for the interface, whatever produced the run.
//
// The studio reads this and nothing else. A v2 run maps directly; a legacy v1
// session is converted to v2 first, so there is exactly one representation on
// screen. Events are NOT included here — they are paged separately.

import { v1ToV2 } from "./migrate/v1-to-v2.mjs";
import { humanizeFinding } from "./analyst/findings.mjs";
import { segmentLabel, SEGMENT_LABELS } from "./world/labels.mjs";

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

function build({ manifest, brief, population, graph, metrics, findings, threads, critique, eventCount, events, ensemble, publicResearch, decisionReview }) {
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
    initialStage: agent.state?.stage || "unaware",
    changes: histories.get(agent.id) || [],
    city: agent.attrs?.city || "",
    region: agent.attrs?.region || "",
    occupation: agent.attrs?.occupation || "",
    customerType: agent.attrs?.occupation || "",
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
    inputMode: manifest.inputMode || manifest.config?.inputMode || "synthetic",
    customerData: manifest.customerData || null,
    startupName: manifest.startupName || brief?.startupName || "Untitled run",
    createdAt: manifest.createdAt,
    status: manifest.status || "complete",
    error: manifest.error || null,
    degradedTicks: manifest.degradedTicks ?? 0,
    demo: Boolean(manifest.demo),
    fixture: Boolean(manifest.fixture),
    demoKind: manifest.demoKind || null,
    demoNote: manifest.demoNote || null,
    legacy: Boolean(manifest.legacy),
    seed: manifest.seed ?? null,
    ticks: manifest.ticks || { completed: 0, planned: 0 },
    config: manifest.config || {},
    usage: manifest.usage || {},
    brief: {
      startupName: brief?.startupName || "",
      decisionFocus: brief?.decisionFocus || "idea",
      oneLinePitch: brief?.oneLinePitch || "",
      targetCustomer: brief?.targetCustomer || "",
      firstUsefulTask: brief?.firstUsefulTask || "",
      buyerRole: brief?.buyerRole || "",
      currentWorkaround: brief?.currentWorkaround || "",
      targetGeography: brief?.targetGeography || "",
      businessModel: brief?.businessModel || "",
      proposedPricing: brief?.proposedPricing || "",
      currentPlan: brief?.currentPlan || "",
      futurePlan: brief?.futurePlan || "",
      realWorldTestRule: brief?.realWorldTestRule || "",
    },
    agents,
    segments,
    graph: graph?.edges?.length ? { edgeCount: graph.edges.length, edges: graph.edges, channels: channelMembers(graph) } : null,
    assumptionOnly: segments.length > 0 && segments.every((segment) => segment.assumption && !(segment.evidenceIds || []).length),
    sampling: population?.sampling || manifest.sampling || null,
    // A run with no current and future plan has no pivot to test, and the
    // screens must not offer one.
    hasPivot: Boolean(brief?.currentPlan || brief?.futurePlan),
    // The reference class every day's rates were anchored to, and which of its
    // bands a founder file measured rather than assumed.
    referenceClass: manifest.referenceClass || null,
    founderRates: brief?.founderRates || null,
    channels: channelMembers(graph),
    series: stageSeries(metrics),
    summary: metrics?.summary || {},
    // An array, not the stored record: every reader that wants findings wants
    // the list. The record's own metadata stays on disk where it was written.
    findings: Array.isArray(findings)
      ? findings.map(humanizeFinding)
      : (Array.isArray(findings?.findings) ? findings.findings.map(humanizeFinding) : null),
    // A branch names its parent; a run with an ensemble carries its range.
    branch: manifest.parentRunId
      ? { parentRunId: manifest.parentRunId, forkTick: manifest.forkTick ?? null, label: manifest.branch?.label || "", interventions: manifest.branch?.interventions || [] }
      : null,
    ensemble: ensemble
      ? { count: ensemble.count, horizon: ensemble.horizon, createdAt: ensemble.createdAt, headline: ensemble.headline || {}, ticks: ensemble.ticks || [], cohorts: ensemble.cohorts || [], cohortTicks: ensemble.cohortTicks || [], scenario: ensemble.scenario || null, pairedComparison: ensemble.pairedComparison || null }
      : null,
    // Public web context is included only when a founder saved a citation
    // snapshot. It is separate from agent events and never changes the verdict.
    publicResearch: publicResearch || null,
    decisionReview: decisionReview || null,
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

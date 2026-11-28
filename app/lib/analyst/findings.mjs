// Finding detectors. Contract: P6-02.
//
// A finding is a pattern in the log with the events that support it and the
// evidence against it. No model call: if a detector cannot point at sequence
// numbers, it did not find anything and says nothing. That restraint is the
// whole point — the old critique invented plausible reasons, and a detector that
// fires on a flat log is the same failure in code.

import { eventsWhere } from "./tools.mjs";

const round = (value) => Number(Number(value || 0).toFixed(3));

/** A state change of this kind, per tick, for one segment. */
function changesByTick(events, { segmentAgents = null } = {}) {
  const byTick = new Map();
  for (const event of events) {
    if (event.type !== "agent.state_changed") continue;
    if (segmentAgents && !segmentAgents.has(event.actor)) continue;
    if (!byTick.has(event.tick)) byTick.set(event.tick, []);
    byTick.get(event.tick).push(event);
  }
  return byTick;
}

/**
 * Cascades: one post, several agents exposed over the following days, and an
 * adoption among them. Reports the post and the agents it moved.
 */
export function detectCascades(run, { minReached = 4, limit = 5 } = {}) {
  const events = run?.events || [];
  const posts = events.filter((event) => event.type === "post.created");
  const findings = [];
  for (const post of posts) {
    const exposed = events.filter((event) => event.type === "agent.exposed" && (event.cause || []).includes(post.seq));
    if (exposed.length < minReached) continue;
    const actors = new Set(exposed.map((event) => event.actor));
    const moved = events.filter((event) => event.type === "agent.state_changed" && actors.has(event.actor) && event.tick > post.tick);
    const adopters = moved.filter((event) => ["active", "paying"].includes(event.payload?.to));
    if (!adopters.length) continue;
    findings.push({
      kind: "cascade",
      title: `One post by ${post.actor} reached ${exposed.length} people and moved ${adopters.length} into real use`,
      detail: `On day ${post.tick} an agent posted${post.payload?.text ? `: “${String(post.payload.text).slice(0, 120)}”` : "."} ${exposed.length} of its ties saw it over the following days, and ${adopters.length} of them reached ${adopters[0].payload.to}.`,
      eventSeqs: [post.seq, ...exposed.map((event) => event.seq), ...adopters.map((event) => event.seq)],
      agentIds: [post.actor, ...adopters.map((event) => event.actor)],
      evidenceIds: [],
      weight: exposed.length + adopters.length * 2,
    });
  }
  return findings.sort((a, b) => b.weight - a.weight).slice(0, limit);
}

/**
 * A tipping point: the day the paying or active count stepped up, with the named
 * trigger that caused it. Without a trigger there is no finding.
 */
export function detectTippingPoints(run, { minJump = 3, limit = 3 } = {}) {
  const ticks = run?.metrics?.ticks || [];
  const findings = [];
  for (let index = 1; index < ticks.length; index += 1) {
    const before = ticks[index - 1];
    const now = ticks[index];
    const jump = (now.stageCounts?.paying || 0) - (before.stageCounts?.paying || 0);
    const activeJump = (now.stageCounts?.active || 0) - (before.stageCounts?.active || 0);
    if (jump < minJump && activeJump < minJump * 2) continue;

    const causes = eventsWhere(run, { from: now.tick, to: now.tick, types: ["signal.injected", "intervention.applied"] });
    const triggers = causes.length
      ? causes
      : eventsWhere(run, { from: now.tick, to: now.tick, type: "post.created" }).slice(0, 3);
    if (!triggers.length) continue;

    findings.push({
      kind: "tipping-point",
      title: `Day ${now.tick}: ${jump >= activeJump ? `${jump} more paying` : `${activeJump} more active`} in one day`,
      detail: `${triggers[0].type === "signal.injected" ? `An injected signal (“${triggers[0].payload?.label}”)` : triggers[0].type === "intervention.applied" ? `An intervention (“${triggers[0].payload?.detail}”)` : `Posts that day, led by ${triggers[0].actor}`} preceded the jump from ${before.stageCounts?.paying ?? 0} to ${now.stageCounts?.paying ?? 0} paying.`,
      eventSeqs: [...triggers.map((event) => event.seq)],
      agentIds: triggers.map((event) => event.actor).filter(Boolean),
      evidenceIds: triggers.flatMap((event) => event.evidenceRefs || []),
      weight: Math.abs(jump) + Math.abs(activeJump),
    });
  }
  return findings.sort((a, b) => b.weight - a.weight).slice(0, limit);
}

/** Segments whose end state differs from the population's, beyond a threshold. */
export function detectSegmentDivergence(run, { minGap = 0.15, limit = 3 } = {}) {
  const agents = run?.population?.agents || [];
  if (!agents.length) return [];
  const stageOf = new Map();
  for (const event of run?.events || []) if (event.type === "agent.state_changed") stageOf.set(event.actor, event.payload?.to);

  const segmentOf = new Map(agents.map((agent) => [agent.id, agent.segmentId]));
  const bySegment = new Map();
  for (const agent of agents) {
    if (!bySegment.has(agent.segmentId)) bySegment.set(agent.segmentId, { total: 0, active: 0, paying: 0, churned: 0, ids: [] });
    const entry = bySegment.get(agent.segmentId);
    entry.total += 1;
    entry.ids.push(agent.id);
    const stage = stageOf.get(agent.id) || "unaware";
    if (["active", "paying"].includes(stage)) entry.active += 1;
    if (stage === "paying") entry.paying += 1;
    if (["churned", "lapsed"].includes(stage)) entry.churned += 1;
  }
  const overall = [...bySegment.values()].reduce((sum, entry) => sum + entry.active, 0) / Math.max(1, agents.length);
  const findings = [];
  for (const [segmentId, entry] of bySegment) {
    const share = entry.active / Math.max(1, entry.total);
    const gap = share - overall;
    if (Math.abs(gap) < minGap || entry.total < 5) continue;
    const sample = entry.ids.slice(0, 6);
    findings.push({
      kind: "segment-divergence",
      title: `${segmentId} ended ${gap > 0 ? "well above" : "well below"} the population`,
      detail: `${Math.round(share * 100)}% of this segment was active against ${Math.round(overall * 100)}% overall (${entry.total} people, ${entry.churned} lapsed or churned).`,
      eventSeqs: (run?.events || []).filter((event) => event.type === "agent.state_changed" && sample.includes(event.actor)).slice(-8).map((event) => event.seq),
      agentIds: sample,
      evidenceIds: [],
      weight: Math.abs(gap) * 10 + entry.total / 10,
    });
  }
  return findings.sort((a, b) => b.weight - a.weight).slice(0, limit);
}

/** The reasons agents gave for leaving, counted by their own words. */
export function detectFrictions(run, { limit = 5 } = {}) {
  const counts = new Map();
  for (const event of run?.events || []) {
    if (event.type !== "agent.decided") continue;
    if (!["lapse", "churn"].includes(event.payload?.action)) continue;
    const theme = String(event.payload?.reason || "unspecified").trim();
    if (!counts.has(theme)) counts.set(theme, { theme, count: 0, seqs: [], agents: [] });
    const entry = counts.get(theme);
    entry.count += 1;
    entry.seqs.push(event.seq);
    entry.agents.push(event.actor);
  }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, limit)
    .filter((entry) => entry.count >= 2)
    .map((entry) => ({
      kind: "friction",
      title: `${entry.count} people left for the same stated reason`,
      detail: `“${entry.theme}” — ${entry.count} of the agents who lapsed or churned gave this reason.`,
      eventSeqs: entry.seqs.slice(0, 10),
      agentIds: entry.agents.slice(0, 10),
      evidenceIds: [],
      weight: entry.count,
    }));
}

/** Quiet means quiet: a flat log produces no findings at all. */
export function detectFindings(run, options = {}) {
  const findings = [
    ...detectTippingPoints(run, options),
    ...detectCascades(run, options),
    ...detectSegmentDivergence(run, options),
    ...detectFrictions(run, options),
  ]
    .map((finding) => ({
      ...finding,
      eventSeqs: [...new Set(finding.eventSeqs.filter((seq) => Number.isInteger(seq)))],
      agentIds: [...new Set(finding.agentIds.filter(Boolean))],
      evidenceIds: [...new Set(finding.evidenceIds.filter(Boolean))],
    }))
    // A finding without a single event behind it is not a finding.
    .filter((finding) => finding.eventSeqs.length > 0);
  return findings.sort((a, b) => b.weight - a.weight);
}

/** The one test that would settle a finding. A finding is a hypothesis, not a conclusion. */
export function nextTestFor(finding) {
  const kind = finding?.kind;
  if (kind === "cascade") return "Interview the people who adopted after that post, and ask what they actually did next. A cascade in the model is a hypothesis about word of mouth, not evidence of it.";
  if (kind === "tipping-point") return "Repeat the same intervention on a second seed. If the jump does not survive, it was noise in one run.";
  if (kind === "segment-divergence") return "Recruit five people from that segment for a short interview. If they do not recognise the behaviour, the segment definition is wrong.";
  if (kind === "friction") return "Put the stated friction in front of five real people who stopped using comparable products, and ask whether they would have said the same.";
  return "Run the same brief on three seeds and check the pattern survives.";
}

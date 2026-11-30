// Finding detectors. Contract: P6-02.
//
// A finding is a pattern in the log with the events that support it and the
// evidence against it. No model call: if a detector cannot point at sequence
// numbers, it did not find anything and says nothing. That restraint is the
// whole point — the old critique invented plausible reasons, and a detector that
// fires on a flat log is the same failure in code.

import { eventsWhere } from "./tools.mjs";
import { segmentLabel } from "../world/labels.mjs";

/** Plain-language copy for stored findings made by older versions too. */
export function humanizeFinding(finding = {}) {
  let title = String(finding.title || "");
  let detail = String(finding.detail || "");

  if (finding.kind === "cascade") {
    const titleMatch = title.match(/^One post by a\d+ reached (\d+) people and moved (\d+) into real use$/i);
    if (titleMatch) title = `One post reached ${titleMatch[1]} people; ${titleMatch[2]} later started using the idea`;

    const detailMatch = detail.match(/^On day (\d+) an agent posted(?:: “([\s\S]*?)”|\.) (\d+) of its ties saw it over the following days, and (\d+) of them reached (active|paying)\.$/i);
    if (detailMatch) {
      const [, day, postText, reached, changed, stage] = detailMatch;
      const share = postText ? `shared: “${postText}”.` : "shared a post.";
      const outcome = stage.toLowerCase() === "paying" ? "later started paying" : "later started using the idea";
      detail = `On day ${day}, a computer-made customer ${share} ${reached} people connected to them saw it over the next few days; ${changed} ${outcome}.`;
    }
  }

  if (finding.kind === "tipping-point") {
    title = title
      .replace(/^(Day \d+: \d+) more active in one day$/i, "$1 more people using it")
      .replace(/^(Day \d+: \d+) more paying in one day$/i, "$1 more people paying");

    const detailMatch = detail.match(/^Posts that day, led by a\d+ preceded the jump from (\d+) to (\d+) (active|paying)\.$/i);
    if (detailMatch) {
      const [, from, to, metric] = detailMatch;
      const count = metric.toLowerCase() === "paying" ? "people paying" : "people using it";
      detail = `Posts were shared before the number of ${count} rose from ${from} to ${to}. Timing alone does not show what caused the rise.`;
    }
  }

  if (finding.kind === "segment-divergence") {
    const titleMatch = title.match(/^(seg_[a-z0-9_]+) ended (well above|well below) the population$/i);
    const detailMatch = detail.match(/^(\d+)% of this segment was active against (\d+)% overall \((\d+) people, (\d+) lapsed or churned\)\.?$/i);
    if (titleMatch && detailMatch) {
      const [, id, position] = titleMatch;
      const [, share, overall, total, stopped] = detailMatch;
      const group = segmentLabel(id).toLowerCase();
      title = `${position === "well above" ? "More" : "Fewer"} ${group} were still using it`;
      detail = `${share}% of the ${total} ${group} in this example were still using it, compared with ${overall}% overall. ${stopped} had stopped for now or left for good.`;
    }
  }

  // Older stored cards may include agent IDs in text. They are useful for
  // citations, but look like jargon when printed in the explanation.
  title = title.replace(/\ba\d+\b/g, "a customer");
  detail = detail.replace(/\ba\d+\b/g, "a customer");
  return { ...finding, title, detail };
}

/**
 * The day a finding happened, for the timeline's marker. Every finding carries
 * one, because a marker that cannot be placed is a marker the studio would have
 * to invent a place for.
 */
const lastTickOf = (events, fallback) => {
  const ticks = (events || []).map((event) => event?.tick).filter(Number.isInteger);
  return ticks.length ? Math.max(...ticks) : fallback;
};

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
 * Cascades: one post, several people see it over the following days, and some
 * later start using the idea. The copy describes sequence without claiming the
 * post caused it.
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
      tick: post.tick,
      title: `One post reached ${exposed.length} people; ${adopters.length} later started using the idea`,
      detail: `On day ${post.tick}, a computer-made customer ${post.payload?.text ? `shared: “${String(post.payload.text).slice(0, 120)}”.` : "shared a post."} ${exposed.length} people connected to them saw it over the next few days; ${adopters.length} later started using the idea.`,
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

    // Which count actually stepped, so the detail describes the same movement
    // the title does. Naming paying for an active jump reads as a contradiction.
    const metric = jump >= activeJump ? "paying" : "active";
    const moved = metric === "paying" ? jump : activeJump;
    const from = before.stageCounts?.[metric] ?? 0;
    const to = now.stageCounts?.[metric] ?? 0;

    const causes = eventsWhere(run, { from: now.tick, to: now.tick, types: ["signal.injected", "intervention.applied"] });
    const triggers = causes.length
      ? causes
      : eventsWhere(run, { from: now.tick, to: now.tick, type: "post.created" }).slice(0, 3);
    if (!triggers.length) continue;

    findings.push({
      kind: "tipping-point",
      tick: now.tick,
      title: `Day ${now.tick}: ${moved} more ${metric === "active" ? "people using it" : "people paying"}`,
      detail: `${triggers[0].type === "signal.injected" ? `A new event (“${triggers[0].payload?.label}”) happened` : triggers[0].type === "intervention.applied" ? `The change (“${triggers[0].payload?.detail}”) was made` : "Posts were shared"} before the number of ${metric === "active" ? "people using it" : "people paying"} rose from ${from} to ${to}. Timing alone does not show what caused the rise.`,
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
    // The day the divergence is visible is the last day one of these agents
    // moved, not the day the run ended.
    const moves = (run?.events || []).filter((event) => event.type === "agent.state_changed" && sample.includes(event.actor)).slice(-8);
    findings.push({
      kind: "segment-divergence",
      tick: lastTickOf(moves, run?.metrics?.ticks?.at(-1)?.tick ?? 0),
      title: `${segmentId} ended ${gap > 0 ? "well above" : "well below"} the population`,
      detail: `${Math.round(share * 100)}% of this segment was active against ${Math.round(overall * 100)}% overall (${entry.total} people, ${entry.churned} lapsed or churned).`,
      eventSeqs: moves.map((event) => event.seq),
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
    if (!counts.has(theme)) counts.set(theme, { theme, count: 0, seqs: [], agents: [], ticks: [] });
    const entry = counts.get(theme);
    entry.count += 1;
    entry.seqs.push(event.seq);
    entry.agents.push(event.actor);
    entry.ticks.push(event.tick);
  }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, limit)
    .filter((entry) => entry.count >= 2)
    .map((entry) => {
      const quotedTheme = entry.theme.replace(/[.!?]+$/, "");
      return {
        kind: "friction",
        tick: Math.max(...entry.ticks.filter(Number.isInteger), 0),
        title: `${entry.count} example customers stopped with the same simulated reason`,
        detail: `The simulation assigned this reason to ${entry.count} example customers who stopped or left: “${quotedTheme}”. It is not real customer feedback.`,
        eventSeqs: entry.seqs.slice(0, 10),
        agentIds: entry.agents.slice(0, 10),
        evidenceIds: [],
        weight: entry.count,
      };
    });
}

/**
 * Dates findings that were stored before findings carried a day. A run saved by
 * an earlier version keeps working, and the timeline gets a marker in the right
 * place rather than none. A finding whose events are gone stays undated, and is
 * therefore not drawn.
 */
export function backfillFindingTicks(findings, events) {
  const tickBySeq = new Map((events || []).map((event) => [event.seq, event.tick]));
  return (findings || []).map((finding) => {
    if (Number.isInteger(finding?.tick) && finding.tick >= 0) return finding;
    const ticks = (finding?.eventSeqs || []).map((seq) => tickBySeq.get(seq)).filter(Number.isInteger);
    return { ...finding, tick: ticks.length ? Math.max(...ticks) : null };
  });
}

/** Quiet means quiet: a flat log produces no findings at all. */
export function detectFindings(run, options = {}) {
  // A detector says which day it saw the pattern; this is the fallback for any
  // that could not, derived from its own cited events so a marker is never guessed.
  const tickBySeq = new Map((run?.events || []).map((event) => [event.seq, event.tick]));
  const findings = [
    ...detectTippingPoints(run, options),
    ...detectCascades(run, options),
    ...detectSegmentDivergence(run, options),
    ...detectFrictions(run, options),
  ]
    .map((finding) => {
      const eventSeqs = [...new Set(finding.eventSeqs.filter((seq) => Number.isInteger(seq)))];
      const ticks = eventSeqs.map((seq) => tickBySeq.get(seq)).filter(Number.isInteger);
      const tick = Number.isInteger(finding.tick) && finding.tick >= 0
        ? finding.tick
        : (ticks.length ? Math.max(...ticks) : 0);
      return {
        ...humanizeFinding(finding),
        tick,
        eventSeqs,
        agentIds: [...new Set(finding.agentIds.filter(Boolean))],
        evidenceIds: [...new Set(finding.evidenceIds.filter(Boolean))],
      };
    })
    // A finding without a single event behind it is not a finding.
    .filter((finding) => finding.eventSeqs.length > 0);
  return findings.sort((a, b) => b.weight - a.weight);
}

/** The one test that would settle a finding. A finding is a hypothesis, not a conclusion. */
export function nextTestFor(finding) {
  const kind = finding?.kind;
  if (kind === "cascade") return "Try the same message with five real target customers. Watch whether they share it or take the next step; simulated word of mouth is only a hypothesis.";
  if (kind === "tipping-point") return "Repeat the run with a different random starting point, then test the same change with five real target customers. See whether both checks point the same way.";
  if (kind === "segment-divergence") return "Recruit five real people who match this group description. Ask how they solve the problem now and whether the description fits.";
  if (kind === "friction") return "Show the problem to five real target customers. Ask how they solve it today; do not present the simulation's wording as something a customer said.";
  return "Repeat the practice run with one change, then test the strongest result with five real target customers.";
}

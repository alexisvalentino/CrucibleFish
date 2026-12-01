// Finding detectors. Contract: P6-02.
//
// A finding is a pattern in the log with the events that support it and the
// evidence against it. No model call: if a detector cannot point at sequence
// numbers, it did not find anything and says nothing. That restraint is the
// whole point — the old critique invented plausible reasons, and a detector that
// fires on a flat log is the same failure in code.

import { eventsWhere } from "./tools.mjs";
import { segmentLabel } from "../world/labels.mjs";

// Bump when finding semantics change so saved results are refreshed.
export const FINDINGS_VERSION = 5;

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
  const candidates = [];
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

    const trigger = triggers[0];
    const triggerText = trigger.type === "signal.injected"
      ? `A new event (“${trigger.payload?.label}”) happened`
      : trigger.type === "intervention.applied"
        ? `The change (“${trigger.payload?.detail}”) was made`
        : "Posts were shared";
    candidates.push({
      metric,
      tick: now.tick,
      day: now.tick + 1,
      moved,
      from,
      to,
      triggerText,
      eventSeqs: [...triggers.map((event) => event.seq)],
      agentIds: triggers.map((event) => event.actor).filter(Boolean),
      evidenceIds: triggers.flatMap((event) => event.evidenceRefs || []),
      weight: Math.abs(jump) + Math.abs(activeJump),
    });
  }

  const byMetric = new Map();
  for (const candidate of candidates) {
    if (!byMetric.has(candidate.metric)) byMetric.set(candidate.metric, []);
    byMetric.get(candidate.metric).push(candidate);
  }

  const findings = [...byMetric.entries()].map(([metric, entries]) => {
    entries.sort((a, b) => a.tick - b.tick);
    const label = metric === "active" ? "people using it" : "people paying";
    if (entries.length === 1) {
      const [entry] = entries;
      return {
        kind: "tipping-point",
        tick: entry.tick,
        title: `Day ${entry.day}: ${entry.moved} more ${label}`,
        detail: `${entry.triggerText} before the number of ${label} rose from ${entry.from} to ${entry.to}. Timing alone does not show what caused the rise.`,
        eventSeqs: entry.eventSeqs,
        agentIds: entry.agentIds,
        evidenceIds: entry.evidenceIds,
        weight: entry.weight,
      };
    }

    const days = entries.map((entry) => `day ${entry.day}: ${entry.triggerText} before the number of ${label} rose from ${entry.from} to ${entry.to}`).join("; ");
    return {
      kind: "tipping-point",
      tick: entries[0].tick,
      title: `The number of ${label} rose on ${entries.length} different days`,
      detail: `${days}. Timing alone does not show what caused the rises.`,
      eventSeqs: [...new Set(entries.flatMap((entry) => entry.eventSeqs))],
      agentIds: [...new Set(entries.flatMap((entry) => entry.agentIds))],
      evidenceIds: [...new Set(entries.flatMap((entry) => entry.evidenceIds))],
      weight: entries.reduce((sum, entry) => sum + entry.weight, 0),
    };
  });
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
    if (!counts.has(theme)) counts.set(theme, { theme, agents: new Set(), seqs: [], ticks: [] });
    const entry = counts.get(theme);
    entry.seqs.push(event.seq);
    if (event.actor) entry.agents.add(event.actor);
    entry.ticks.push(event.tick);
  }
  return [...counts.values()]
    .map((entry) => ({ ...entry, count: entry.agents.size, agents: [...entry.agents] }))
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

/** A small, observable next check for a simulated clue. It is a first signal,
 * not statistical proof or a forecast. */
export function actionPlanFor(finding = {}) {
  const kind = finding?.kind;
  if (kind === "cascade") return {
    nextTest: "Show the exact message in this finding to five real people who fit your target group. Ask each to explain it and what they would do next; do not coach them.",
    measure: "For each person, note whether they can explain the benefit and choose the next step without help.",
    decisionRule: "If at least 4 of 5 do both, keep testing this message. If fewer do, rewrite it and try again. This is an early check, not proof of demand.",
  };
  if (kind === "tipping-point") return {
    nextTest: "Repeat the same simulation three times with different starting points. Then try the message or change above with five real customers who fit your target group.",
    measure: "Choose one customer action before testing, such as trying the main task. Count completed actions for the current version and the changed version.",
    decisionRule: "If the jump does not repeat, or real customers do not take the target action more often with the change, do not scale it from this clue alone.",
  };
  if (kind === "segment-divergence") return {
    nextTest: "Find five real people from the customer group named above. Give each the same first task, without helping them through it.",
    measure: "Record who finishes, where anyone gets stuck, and how each person solves the problem today.",
    decisionRule: "If two or more people hit the same real barrier, fix that step and test again. Do not remove a feature based on a simulated group difference alone.",
  };
  if (kind === "friction") return {
    nextTest: "Ask five real people who fit your target group how they solve this problem today. Then watch each try the main task without help. Do not read them the simulation's reason.",
    measure: "Write down each person's own words, whether they finish, and the exact step where they pause or leave.",
    decisionRule: "If two or more people hit the same barrier on their own, fix that step before adding another feature. If not, this reason is not confirmed by real customers.",
  };
  return {
    nextTest: "Ask five real people who fit your target group to try the main task in your current version without help.",
    measure: "Record who finishes, where anyone gets stuck, and what each person does next.",
    decisionRule: "Before testing, write down what result would make you keep, change, or pause this idea. Five checks are an early signal, not proof of demand.",
  };
}

/** Backwards-compatible helper for callers that only need the action sentence. */
export function nextTestFor(finding) {
  return actionPlanFor(finding).nextTest;
}

// Convert a v1 session (one file in data/sessions/) into a v2 run.
//
// Files in data/sessions/ are never modified. A converted run is marked
// `legacy: true` and its synthesised events say so, because a single-pass run
// never actually observed a day.
// Contract: docs/interfaces.md I1–I3.

import fs from "node:fs/promises";
import path from "node:path";
import { createRng } from "../engine/rng.mjs";
import { nextEvent, metricsForTick, stageCountsAfter, unjustifiedReturns } from "../engine/eventlog.mjs";

const ACTIVE_ACTIONS = new Set(["ADOPT_AND_EVANGELIZE", "ADOPT_PASSIVELY", "CONVERT_TO_PAID"]);
const TICKS = [0, 13, 29];
const STAGE_AT = { 0: "Day 1", 13: "Day 14", 29: "Day 30" };

export function segmentIdFor(archetype) {
  return `seg_${String(archetype || "unknown").toLowerCase()}`;
}

/** Stage after each of the three historical checkpoints. */
export function stageTimeline(persona) {
  const day1 = persona.round1Day1Action;
  const day14 = persona.round2Day14ActionRawIdea;
  const final = persona.finalLifecycleStatus;
  const first = day1 === "BOUNCE_IMMEDIATELY" ? "churned"
    : day1 === "CONVERT_TO_PAID" ? "paying"
      : day1 === "ADOPT_AND_EVANGELIZE" || day1 === "ADOPT_PASSIVELY" ? "trial"
        : "aware";
  const second = day14 === "CONVERT_TO_PAID" ? "paying"
    : ACTIVE_ACTIONS.has(day14) ? "active"
      : "lapsed";
  const third = final === "PAYING_CHAMPION" ? "paying"
    : final === "CHURNED_PERMANENTLY" ? "churned"
      : "active";
  return [first, second, third];
}

const DEFAULT_PRICE_SENSITIVITY = {
  PRICE_SENSITIVE_FREE_RIDER: 0.85,
  B2B_SUPPLY_SIDE_PARTNER: 0.2,
  HAIR_ON_FIRE_POWER_USER: 0.4,
  PRAGMATIC_URBAN_MAINSTREAM: 0.6,
  SKEPTICAL_INCUMBENT_LOYALIST: 0.55,
};
const DEFAULT_SKEPTICISM = {
  SKEPTICAL_INCUMBENT_LOYALIST: 0.85,
  PRICE_SENSITIVE_FREE_RIDER: 0.6,
  PRAGMATIC_URBAN_MAINSTREAM: 0.5,
  HAIR_ON_FIRE_POWER_USER: 0.3,
  B2B_SUPPLY_SIDE_PARTNER: 0.4,
};

function traitsFor(persona) {
  const rng = createRng(persona.id, "migrate/traits");
  const archetype = persona.archetype;
  const jitter = () => rng.gaussian(0, 0.08);
  const clamp = (value) => Math.min(1, Math.max(0, Math.round(value * 100) / 100));
  return {
    activity: clamp(0.45 + jitter()),
    influence: clamp((persona.socialInfluenceRole === "VOCAL_KOL" ? 0.8 : persona.socialInfluenceRole === "ACTIVE_COMMENTER" ? 0.45 : 0.15) + jitter()),
    priceSensitivity: clamp((DEFAULT_PRICE_SENSITIVITY[archetype] ?? 0.5) + jitter()),
    skepticism: clamp((DEFAULT_SKEPTICISM[archetype] ?? 0.5) + jitter()),
  };
}

export function v1ToV2(session) {
  if (!session || typeof session !== "object") throw new Error("v1ToV2 needs a parsed session object.");
  const personas = Array.isArray(session.personas) ? session.personas : [];
  if (!personas.length) throw new Error("v1ToV2 needs a session with personas.");
  const agentCount = personas.length;

  const agents = personas.map((persona) => ({
    id: `a${String(persona.id).padStart(3, "0")}`,
    segmentId: segmentIdFor(persona.archetype),
    attrs: {
      name: persona.name,
      ageBand: Number.isFinite(persona.age) ? `${Math.floor(persona.age / 10) * 10}s` : "unknown",
      city: persona.locationCity || "",
      occupation: persona.occupation || "",
      budgetBand: persona.monthlyDisposableBudgetLocal || "",
      incumbents: Array.isArray(persona.incumbentToolsUsed) ? [...persona.incumbentToolsUsed] : [],
    },
    voice: String(persona.specificIdentityContext || "").slice(0, 600),
    traits: traitsFor(persona),
    state: { stage: "unaware", satisfaction: 0.5, trust: 0.5, habit: 0 },
    memory: (persona.episodicMemoryLog || []).slice(0, 3).map((text, index) => ({ tick: TICKS[index] ?? index, text: String(text).slice(0, 1200), salience: 0.6, sourceSeq: null })),
  }));

  const events = [];
  let seq = 0;
  const push = (fields) => { const event = nextEvent(seq, fields); seq = event.seq; events.push(event); return event; };

  const threads = Array.isArray(session.ontology?.socialThreads) ? session.ontology.socialThreads : [];

  for (const [index, tick] of TICKS.entries()) {
    push({ tick, type: "tick.started", payload: { plannedTicks: TICKS.length, synthesised: true } });
    for (const persona of personas) {
      const actor = `a${String(persona.id).padStart(3, "0")}`;
      const action = index === 0 ? persona.round1Day1Action : index === 1 ? persona.round2Day14ActionRawIdea : persona.round3Day30Action;
      const decided = push({
        tick, type: "agent.decided", actor,
        payload: { action: action || "ADOPT_PASSIVELY", propensity: null, reason: STAGE_AT[tick], synthesised: true },
      });
      const [first, second, third] = stageTimeline(persona);
      const from = index === 0 ? "unaware" : [first, second, third][index - 1];
      const to = [first, second, third][index];
      if (from !== to) push({ tick, type: "agent.state_changed", actor, payload: { from, to, synthesised: true }, cause: [decided.seq] });
    }
    for (const thread of threads.filter((entry) => Number(entry.round) === index + 1)) {
      push({
        tick, type: "post.created", actor: `a${String(thread.authorPersonaId).padStart(3, "0")}`,
        channel: thread.channel || null,
        payload: { postSeq: 0, channel: thread.channel || null, text: `${thread.postTitleOrHook || ""} ${thread.postBody || ""}`.trim().slice(0, 1200), synthesised: true },
      });
    }
    push({ tick, type: "tick.ended", payload: { stageCounts: stageCountsAfter(events, agentCount), synthesised: true } });
  }

  const ticks = TICKS.map((tick) => {
    const upTo = events.filter((event) => event.tick <= tick);
    return { ...metricsForTick(upTo, agentCount), tick };
  });

  const countsAt = (tick) => stageCountsAfter(events.filter((event) => event.tick <= tick), agentCount);
  const pct = (count) => Math.round((count / Math.max(1, agentCount)) * 100);
  const day1 = countsAt(0);
  const day14 = countsAt(13);
  const day30 = countsAt(29);
  const returns = unjustifiedReturns(events);

  const frictionCounts = new Map();
  for (const persona of personas) {
    const theme = String(persona.mostHatedFeature || "").trim();
    if (!theme || /^(n\/?a|none|unspecified)$/i.test(theme)) continue;
    frictionCounts.set(theme, (frictionCounts.get(theme) || 0) + 1);
  }

  const summary = {
    day1Adoption: pct(day1.trial + day1.active + day1.paying),
    day14Active: pct(day14.active + day14.paying),
    day30Active: pct(day30.active + day30.paying),
    day30Paying: day30.paying,
    statedWillingnessToPayMonthly: Math.round(personas.reduce((sum, persona) => sum + (Number(persona.willingnessToPayMonthlyUsdDay30) || 0), 0)),
    topFrictions: [...frictionCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([theme, count]) => ({ theme, count, evidenceIds: [] })),
    cleanliness: {
      consistent: returns.length === 0,
      reactivatedCount: returns.length,
      note: returns.length ? `${returns.length} customers return to activity across the three checkpoints with no recorded cause; this run was written in a single pass.` : "",
    },
  };

  const manifest = {
    schemaVersion: 2,
    id: String(session.id || `legacy-${Date.now()}`),
    startupName: session.input?.startupName || "Legacy run",
    createdAt: session.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    status: "complete",
    demo: false,
    legacy: true,
    parentRunId: null,
    forkTick: null,
    seed: 0,
    ticks: { completed: TICKS.length, planned: TICKS.length },
    config: { preset: "standard", policy: "rule", model: null, fastModel: null, agentCount, decisionBatch: 20, callCeiling: 0 },
    usage: { calls: 0, promptTokens: 0, completionTokens: 0, costUsd: null },
    evidenceDigest: null,
    scorecard: null,
  };

  const brief = { ...(session.input || {}), launchChannels: [], initialReach: 1 };

  return {
    manifest,
    brief,
    population: { seed: 0, segments: [], agents },
    graph: null,
    metrics: { ticks, summary },
    events,
  };
}

/** Converts every session in a directory into the store. Never throws on one bad file. */
export async function migrateSessionsDir(sessionsDir, store) {
  const directory = await fs.readdir(sessionsDir);
  const files = directory.filter((name) => String(name).endsWith(".json")).sort();
  const existing = new Set((await store.listRuns()).map((run) => run.id));
  const result = { migrated: [], skipped: [], failed: [] };
  for (const file of files) {
    const full = path.join(sessionsDir, file);
    try {
      const session = JSON.parse(await fs.readFile(full, "utf8"));
      if (existing.has(String(session.id))) { result.skipped.push(String(session.id)); continue; }
      const converted = v1ToV2(session);
      await store.createRun({ manifest: converted.manifest, brief: converted.brief });
      await store.writePopulation(converted.manifest.id, converted.population);
      await store.writeMetrics(converted.manifest.id, converted.metrics);
      for (const event of converted.events) await store.appendEvent(converted.manifest.id, event);
      existing.add(converted.manifest.id);
      result.migrated.push(converted.manifest.id);
    } catch (error) {
      result.failed.push({ file, error: error.message });
    }
  }
  return result;
}

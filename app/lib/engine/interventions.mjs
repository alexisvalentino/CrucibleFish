// Interventions: a structured change to the world, applied at a tick.
// Contract: docs/interfaces.md I2 (`intervention.applied`) and Phase 5.
//
// An intervention is not free text with a vibe. It is one of five kinds with
// bounded parameters, so the effect on a run is arithmetic that can be read,
// tested and shown. Free text is parsed into one of these before it is used.
//
// Two rules hold here:
//   1. Every intervention is recorded as an event, so it can be a cause.
//   2. An intervention with no numeric effect says so rather than pretending.

export const INTERVENTION_KINDS = Object.freeze(["price", "feature", "channel", "message", "shock"]);

/** What "nothing has changed" looks like. Multipliers are 1, the push is 0. */
export const NEUTRAL_MODIFIERS = Object.freeze({
  priceFit: 1,
  trial: 1,
  adopt: 1,
  lapse: 1,
  post: 1,
  channelReach: 0,
});

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

function finite(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

/**
 * Validates one intervention and fills in its defaults.
 *
 * @param {object} input
 * @param {string} input.kind      price | feature | channel | message | shock
 * @param {string} [input.label]   short, shown in the feed and on the marker
 * @param {string} [input.detail]  one line of what changed, in the founder's words
 * @param {object} [input.params]  kind-specific, see below
 * @param {number} [input.startTick]  first day it applies; defaults to the fork day
 * @param {number} [input.duration]   days it applies; null means the rest of the run
 */
export function normalizeIntervention(input = {}, { startTick = 0 } = {}) {
  const kind = String(input.kind || "").toLowerCase().trim();
  if (!INTERVENTION_KINDS.includes(kind)) {
    throw new Error(`Unknown intervention kind "${input.kind || "(none)"}". Use ${INTERVENTION_KINDS.join(", ")}.`);
  }
  const raw = input.params && typeof input.params === "object" ? input.params : {};
  let params;
  let label = String(input.label || "").slice(0, 160);
  let detail = String(input.detail || "").slice(0, 400);

  if (kind === "price") {
    // change is relative: -0.2 is a fifth cheaper, 0.5 is half again as dear.
    params = { change: clamp(finite(raw.change, -0.1), -0.9, 2) };
    label ||= params.change < 0 ? `Price cut ${Math.round(-params.change * 100)}%` : `Price rise ${Math.round(params.change * 100)}%`;
    detail ||= `The price moved by ${Math.round(params.change * 100)}%.`;
  } else if (kind === "feature") {
    params = { strength: clamp(finite(raw.strength, 0.3), 0, 1), removed: raw.removed === true };
    label ||= params.removed ? "Feature removed" : "Feature added";
    detail ||= params.removed ? "Something the product did stopped working." : "The product does something new.";
  } else if (kind === "channel") {
    params = { share: clamp(finite(raw.share, 0.15), 0, 0.6) };
    label ||= `Paid channel ${Math.round(params.share * 100)}% reach`;
    detail ||= `A paid push reaches about ${Math.round(params.share * 100)}% of the people who have not heard of it each day.`;
  } else if (kind === "message") {
    params = {};
    label ||= "Message changed";
    // The rule policy reads traits, not words. Saying so is the honest option,
    // and it is said even when the founder supplied their own wording.
    detail = detail
      ? `${detail} Recorded and shown, but it moves no rate under the rule policy.`
      : "The words changed. Recorded and shown, but it moves no rate under the rule policy.";
  } else {
    params = { impact: clamp(finite(raw.impact, -0.3), -1, 1) };
    label ||= "External shock";
    detail ||= `Something outside the product moved demand by ${Math.round(params.impact * 100)}%.`;
  }

  return {
    kind,
    label,
    detail,
    params,
    startTick: Number.isInteger(input.startTick) ? input.startTick : startTick,
    duration: Number.isInteger(input.duration) && input.duration > 0 ? input.duration : null,
  };
}

/** The rate multipliers one intervention contributes while it is in effect. */
export function modifiersFor(intervention) {
  const params = intervention.params || {};
  switch (intervention.kind) {
    case "price": {
      // Cheaper is easier to pay for and easier to keep paying for.
      return { priceFit: clamp(1 - 0.7 * params.change, 0.25, 2.5) };
    }
    case "feature": {
      const strength = params.removed ? -params.strength : params.strength;
      return {
        trial: clamp(1 + 0.2 * strength, 0.4, 1.6),
        adopt: clamp(1 + 0.6 * strength, 0.4, 1.8),
        lapse: clamp(1 - 0.35 * strength, 0.4, 1.6),
        post: clamp(1 + 0.2 * strength, 0.5, 1.5),
      };
    }
    case "channel":
      return { channelReach: params.share, trial: 1.15 };
    case "message":
      return {};
    case "shock": {
      const impact = params.impact;
      return {
        trial: clamp(1 + 0.5 * impact, 0.2, 1.5),
        adopt: clamp(1 + 0.4 * impact, 0.2, 1.5),
        lapse: clamp(1 - 1.2 * impact, 0.5, 3),
        post: clamp(1 + 0.5 * impact, 0.2, 1.5),
      };
    }
    default:
      return {};
  }
}

/** Whether an intervention is in effect on `tick`. `duration: null` runs to the end. */
export function isActiveOn(intervention, tick) {
  const start = intervention.startTick ?? 0;
  if (tick < start) return false;
  if (intervention.duration === null || intervention.duration === undefined) return true;
  return tick < start + intervention.duration;
}

/**
 * The combined modifier for a tick, plus which interventions produced it.
 * Pure: same list and tick, same answer, no engine required.
 */
export function modifiersAt(interventions, tick) {
  const mods = { ...NEUTRAL_MODIFIERS };
  const active = [];
  for (const intervention of interventions || []) {
    if (!intervention || !isActiveOn(intervention, tick)) continue;
    active.push(intervention);
    const effect = modifiersFor(intervention);
    for (const [key, value] of Object.entries(effect)) {
      if (key === "channelReach") mods.channelReach = clamp(mods.channelReach + value, 0, 0.6);
      else mods[key] = clamp((mods[key] ?? 1) * value, 0.1, 4);
    }
  }
  return { mods, active };
}

/**
 * Records and stores interventions on an engine.
 *
 * `record: false` is how a restored snapshot re-adopts its interventions
 * without writing the same event twice.
 */
export function applyInterventions(engine, list, { tick = 0, record = true } = {}) {
  if (!engine) throw new Error("applyInterventions needs an engine.");
  engine.interventions = engine.interventions || [];
  const applied = [];
  const today = Number.isInteger(tick) ? tick : 0;
  for (const raw of list || []) {
    const intervention = normalizeIntervention(raw, { startTick: Number.isInteger(raw?.startTick) ? raw.startTick : today });
    const event = record
      ? engine.record({
        tick: Math.max(today, intervention.startTick),
        type: "intervention.applied",
        payload: {
          kind: intervention.kind,
          label: intervention.label,
          detail: intervention.detail,
          params: intervention.params,
          startTick: intervention.startTick,
          duration: intervention.duration,
        },
      })
      : null;
    const entry = { ...intervention, seq: event?.seq ?? null };
    engine.interventions.push(entry);
    applied.push(entry);
  }
  return applied;
}

/**
 * Recomputes the engine's modifiers for a tick and the sequence numbers that
 * justify a change today, so every affected agent's chain can cite them.
 */
export function refreshModifiers(engine, tick) {
  const { mods, active } = modifiersAt(engine.interventions, tick);
  engine.mods = mods;
  engine.priceFit = (engine.basePriceFit ?? 1) * mods.priceFit;
  engine.causeSeqs = active.map((intervention) => intervention.seq).filter((seq) => Number.isInteger(seq));
  return mods;
}

// Segments.
//
// Until the signal layer (Phase 2) and segment derivation (Phase 3) exist, every
// run uses a neutral four-way split. It is an assumption, not evidence, and every
// segment says so: `assumption: true` and an empty `evidenceIds`. The UI and the
// report are required to show that flag.

export const NEUTRAL_SEGMENTS = Object.freeze([
  {
    id: "seg_early",
    name: "Early adopters",
    share: 0.15,
    pains: ["wants the problem solved before anyone else does"],
    incumbents: [],
    channels: ["community:general"],
    budgetBand: "mid",
    assumption: true,
    traits: { activity: 0.78, influence: 0.5, priceSensitivity: 0.4, skepticism: 0.3 },
  },
  {
    id: "seg_mainstream",
    name: "Mainstream",
    share: 0.4,
    pains: ["adopts only what fits an existing routine"],
    incumbents: [],
    channels: ["community:general", "shortform:general"],
    budgetBand: "mid",
    assumption: true,
    traits: { activity: 0.5, influence: 0.3, priceSensitivity: 0.6, skepticism: 0.5 },
  },
  {
    id: "seg_skeptic",
    name: "Incumbent loyalists",
    share: 0.25,
    pains: ["already has a way of doing this and resists switching"],
    incumbents: [],
    channels: ["community:general"],
    budgetBand: "mid",
    assumption: true,
    traits: { activity: 0.42, influence: 0.35, priceSensitivity: 0.5, skepticism: 0.85 },
  },
  {
    id: "seg_price",
    name: "Price-sensitive",
    share: 0.2,
    pains: ["wants the value but avoids paying"],
    incumbents: [],
    channels: ["community:general", "shortform:general"],
    budgetBand: "low",
    assumption: true,
    traits: { activity: 0.55, influence: 0.2, priceSensitivity: 0.9, skepticism: 0.6 },
  },
]);

export const NEUTRAL_CHANNELS = Object.freeze(["community:general", "shortform:general"]);

/** A fresh, mutable copy. Segments are edited by the founder in Phase 3. */
export function neutralSegments() {
  return NEUTRAL_SEGMENTS.map((segment) => ({
    ...segment,
    pains: [...segment.pains],
    incumbents: [...segment.incumbents],
    channels: [...segment.channels],
    traits: { ...segment.traits },
    evidenceIds: [],
  }));
}

/** True when every segment is a bare assumption, which the UI must disclose. */
export function isAssumptionOnly(segments) {
  return (segments || []).every((segment) => segment.assumption === true && !(segment.evidenceIds || []).length);
}

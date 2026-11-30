// Base rates: the reference class a run is measured against.
//
// Design rule from docs/01-target-design.md §4.5: every band carries a citation
// or is explicitly marked an assumption. Nothing here is invented and presented
// as fact. Until Phase 2/3 attach real evidence, every band says `assumption`.
//
// The numbers themselves are deliberately wide. A wide band that admits it is a
// guess is more honest than a narrow one with a confident label.

export const BAND_KEYS = Object.freeze(["awareness", "trial", "retention", "paid"]);

const band = ({ low, high, assumption = true, source = null, note }) => {
  if (!(low >= 0 && high <= 1 && low <= high)) throw new Error(`Base-rate band ${note} must satisfy 0 <= low <= high <= 1.`);
  return { low, high, assumption: Boolean(assumption), source, note };
};

/**
 * One reference class: what fraction of a reached population does each thing.
 * `source` is `{ url, date, publisher }` or null with `assumption: true`.
 */
export const REFERENCE_CLASSES = Object.freeze({
  "consumer-app": Object.freeze({
    id: "consumer-app",
    label: "Consumer app with a free entry point",
    awareness: band({ low: 0.15, high: 0.55, note: "share of the reachable population that ever hears of it" }),
    trial: band({ low: 0.18, high: 0.45, note: "share of those aware who try it" }),
    retention: band({ low: 0.25, high: 0.55, note: "share of triers still active after four weeks" }),
    paid: band({ low: 0.02, high: 0.12, note: "share of actives who start paying" }),
  }),
  "b2b-tool": Object.freeze({
    id: "b2b-tool",
    label: "Software sold to a small business",
    awareness: band({ low: 0.1, high: 0.4, note: "share of the addressable businesses that hear of it in a month" }),
    trial: band({ low: 0.2, high: 0.5, note: "share of aware buyers who take a trial" }),
    retention: band({ low: 0.4, high: 0.7, note: "share of trials that become routine use" }),
    paid: band({ low: 0.15, high: 0.45, note: "share of routine users who convert to a paid contract" }),
  }),
  "marketplace": Object.freeze({
    id: "marketplace",
    label: "Two-sided marketplace",
    awareness: band({ low: 0.12, high: 0.45, note: "share of one side that hears of it" }),
    trial: band({ low: 0.15, high: 0.4, note: "share of aware participants who complete one transaction" }),
    retention: band({ low: 0.2, high: 0.5, note: "share who transact again within four weeks" }),
    paid: band({ low: 0.03, high: 0.15, note: "share of repeat participants who pay a fee" }),
  }),
});

/** The class a brief belongs to. A guess when the brief is ambiguous, and it says so. */
export function referenceClassFor(brief = {}) {
  const text = [brief.businessModel, brief.oneLinePitch, brief.targetCustomer, brief.proposedPricing].filter(Boolean).join(" ").toLowerCase();
  if (/\b(b2b|business|clinic|firm|company|companies|per seat|per branch|licen[cs]e|restaurants? pay|sellers? pay)\b/.test(text)) return "b2b-tool";
  if (/\b(marketplace|two-sided|buyers? and sellers?|commission per|book(?:ing)? platform|supply)\b/.test(text)) return "marketplace";
  return "consumer-app";
}

/**
 * Validates a reference class. Throws on the first band that is neither cited
 * nor flagged, so an unsourced number cannot enter a run quietly.
 */
export function validateReferenceClass(referenceClass) {
  if (!referenceClass?.id) throw new Error("A reference class needs an id.");
  for (const key of BAND_KEYS) {
    const entry = referenceClass[key];
    if (!entry || typeof entry !== "object") throw new Error(`Reference class ${referenceClass.id} is missing the ${key} band.`);
    if (!(entry.low >= 0 && entry.high <= 1 && entry.low <= entry.high)) throw new Error(`${referenceClass.id}.${key} must satisfy 0 <= low <= high <= 1.`);
    const cited = entry.source && (
      (typeof entry.source.url === "string" && /^https?:\/\//.test(entry.source.url) && typeof entry.source.date === "string")
      || (entry.source.kind === "founder" && typeof entry.source.date === "string")
    );
    if (!cited && entry.assumption !== true) throw new Error(`${referenceClass.id}.${key} must carry a source URL and date, or be marked an assumption.`);
  }
  return referenceClass;
}

/**
 * The bands for a brief, with the reason the class was chosen.
 *
 * A founder rate in the brief replaces one band outright: it is the only input
 * that turns an assumption into a measurement, so it is honoured here rather
 * than in whichever caller remembered to ask. A rate outside [0, 1] is not a
 * rate, and is left alone.
 */
export function bandsFor(brief = {}) {
  const id = referenceClassFor(brief);
  const referenceClass = REFERENCE_CLASSES[id];
  validateReferenceClass(referenceClass);

  const founder = {};
  for (const key of BAND_KEYS) {
    const rate = Number(brief?.founderRates?.[key]);
    if (Number.isFinite(rate) && rate >= 0 && rate <= 1) founder[key] = rate;
  }
  const bands = Object.fromEntries(BAND_KEYS.map((key) => [key, { ...referenceClass[key] }]));
  for (const [key, rate] of Object.entries(founder)) {
    bands[key] = {
      low: rate,
      high: rate,
      assumption: false,
      source: { kind: "founder", date: String(brief?.founderRates?.at || "").slice(0, 10) || null },
      note: "founder data",
    };
  }
  const allAssumption = BAND_KEYS.every((key) => bands[key].assumption && !bands[key].source);
  return {
    id,
    label: referenceClass.label,
    assumptionOnly: allAssumption,
    bands,
    // Which bands a file measured, so a report can say so instead of implying
    // that every rate was assumed.
    measured: Object.keys(founder),
  };
}

/** A band's midpoint, which is what a calibration anchor uses when nothing overrides it. */
export function midpoint(bandValue) {
  if (!bandValue) return 0;
  return (bandValue.low + bandValue.high) / 2;
}

/** A founder-supplied rate replaces a band only when it is a real number in [0, 1]. */
export function withFounderRate(bands, key, value) {
  const rate = Number(value);
  if (!Number.isFinite(rate) || rate < 0 || rate > 1) return bands;
  return { ...bands, bands: { ...bands.bands, [key]: { low: rate, high: rate, assumption: false, source: { kind: "founder", date: new Date().toISOString().slice(0, 10) }, note: "founder data" } } };
}

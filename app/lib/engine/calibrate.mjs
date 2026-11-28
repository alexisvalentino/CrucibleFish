// Calibration: propensities in, actions out, anchored to a reference band.
//
// Design rule from docs/01-target-design.md §4.5. A policy is good at saying who
// is more likely than whom and bad at saying what fraction of a population does
// something. So the engine takes the ranking from the policy and the rate from
// the band: it works out how many agents may take an action today, then lets the
// top of the ranking act. A model that returns "everyone pays" therefore cannot
// produce a run where everyone pays.
//
// Nothing here is random beyond an injected seeded tie-break, so a replay of the
// same decisions reproduces the same allowances.

const clamp01 = (value) => Math.min(1, Math.max(0, Number(value) || 0));

/**
 * How many of a population should do something, given a band and the mean
 * propensity of the agents who *could* do it. A mean of 0.5 sits at the band
 * midpoint; a mean of 1 sits at its ceiling; 0 sits at its floor.
 */
export function targetCount(propensities, band, { count = propensities.length } = {}) {
  if (!band || !count) return 0;
  const mean = propensities.length ? propensities.reduce((sum, value) => sum + clamp01(value), 0) / propensities.length : 0;
  const anchored = band.low + (band.high - band.low) * clamp01(mean);
  return Math.min(count, Math.max(0, Math.floor(anchored * count + 0.5)));
}

/**
 * Works out which rows may take `action` today.
 *
 * @param {Array} rows  [{ key, action, propensity, eligible }]
 * @param {object} options
 * @param {string} options.action
 * @param {object} options.band
 * @param {Function} [options.tieBreak] (row) -> [0,1), seeded, for equal propensities
 * @returns {Set<number>} the keys allowed to act
 */
export function calibratedSet(rows, { action, band, tieBreak = () => 0 } = {}) {
  const eligible = (rows || []).filter((row) => row.eligible !== false);
  if (!eligible.length) return new Set();
  // Non-choosers count as zero propensity: the band is a rate over everyone who
  // could have acted, not over the subset that already wanted to.
  const propensities = eligible.map((row) => (row.action === action ? clamp01(row.propensity) : 0));
  const allowance = targetCount(propensities, band, { count: eligible.length });
  const ranked = eligible
    .filter((row) => row.action === action)
    .sort((a, b) => (clamp01(b.propensity) - clamp01(a.propensity)) || (tieBreak(b) - tieBreak(a)));
  return new Set(ranked.slice(0, allowance).map((row) => row.key));
}

/** Actions whose rate is calibrated, and the band that anchors each one. */
export const CALIBRATED_ACTIONS = Object.freeze({ engage: "awareness", trial: "trial", adopt: "retention", pay: "paid" });

/**
 * Works out which decisions may move an agent today.
 *
 * The decision itself is never rewritten: the log keeps what the policy asked
 * for, and the engine records that the rate refused it. That is the difference
 * between "the model was wrong" and "the model was overridden", and the run has
 * to be able to tell them apart.
 *
 * @param {Array} decisions  policy decisions, in order
 * @param {object} options
 * @param {object} options.bands   from `bandsFor(brief)`
 * @param {Function} [options.tieBreak]
 * @returns {Set<number>|null} allowed indexes, or null when nothing is calibrated
 */
export function calibrationAllows(decisions, { bands, tieBreak = () => 0 } = {}) {
  if (!bands?.bands || !decisions?.length) return null;
  const rows = decisions.map((decision, index) => ({
    key: index,
    action: decision.action,
    propensity: decision.propensity ?? 0,
  }));
  const allowed = new Set();
  for (const [action, bandKey] of Object.entries(CALIBRATED_ACTIONS)) {
    const band = bands.bands[bandKey];
    if (!band) continue;
    for (const key of calibratedSet(rows, { action, band, tieBreak })) allowed.add(key);
  }
  return allowed;
}

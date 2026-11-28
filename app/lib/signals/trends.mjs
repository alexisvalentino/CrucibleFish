// Trend detection. Contract: docs/phases/phase-2-signal-layer.md P2-11.
//
// Every function here is pure and takes numbers, so the whole module is testable
// without a network and without a model. The output always carries a confidence:
// a label with no confidence invites a founder to trust a slope drawn from four
// points, and that is the failure this module exists to avoid.

export const MIN_POINTS = 4;
export const MIN_COVERAGE = 0.75;

const round = (value, places = 3) => Number(Number(value || 0).toFixed(places));

/** Median, so one wild point cannot move the centre of a series. */
export function median(values) {
  const sorted = (values || []).filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return 0;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** Median absolute deviation, scaled so it estimates a standard deviation. */
export function robustSpread(values) {
  const list = (values || []).filter(Number.isFinite);
  if (list.length < 2) return 0;
  const centre = median(list);
  return 1.4826 * median(list.map((value) => Math.abs(value - centre)));
}

export function mean(values) {
  const list = (values || []).filter(Number.isFinite);
  return list.length ? list.reduce((sum, value) => sum + value, 0) / list.length : 0;
}

export function sd(values) {
  const list = (values || []).filter(Number.isFinite);
  if (list.length < 2) return 0;
  const average = mean(list);
  return Math.sqrt(list.reduce((sum, value) => sum + (value - average) ** 2, 0) / (list.length - 1));
}

/**
 * Theil–Sen slope: the median of all pairwise slopes. Resistant to a single
 * spike in a way least squares is not, which is why it is used here.
 */
export function theilSen(points) {
  const usable = (points || []).filter((point) => Number.isFinite(point.value) && Number.isFinite(point.x));
  const slopes = [];
  for (let i = 0; i < usable.length; i += 1) {
    for (let j = i + 1; j < usable.length; j += 1) {
      const dx = usable[j].x - usable[i].x;
      if (dx !== 0) slopes.push((usable[j].value - usable[i].value) / dx);
    }
  }
  return slopes.length ? median(slopes) : 0;
}

/** A series with a regular step, normalised so x is the index. */
function normalise(points) {
  const usable = (points || []).filter((point) => Number.isFinite(point.value));
  return usable.map((point, index) => ({ x: index, value: point.value, at: point.at ?? null }));
}

/**
 * The largest single jump, as a multiple of the series' own typical step.
 * Used for a spike label and for the change-point test.
 */
export function biggestStep(values) {
  if ((values?.length || 0) < 3) return { index: 0, multiple: 0, delta: 0 };
  const steps = values.slice(1).map((value, index) => value - values[index]);
  const typical = median(steps.map((step) => Math.abs(step))) || 0;
  let best = { index: 1, multiple: 0, delta: 0 };
  for (let index = 0; index < steps.length; index += 1) {
    const multiple = typical ? Math.abs(steps[index]) / typical : 0;
    if (multiple > best.multiple) best = { index: index + 1, multiple, delta: steps[index] };
  }
  return best;
}

/**
 * Finds the best level shift *that a straight line cannot explain*.
 *
 * A steady climb moves every split's medians apart, so testing raw levels would
 * call every trend a change point. The series is detrended first, and what is
 * left is searched for a step. The strength is measured against the series' own
 * spread, so a step in a quiet series is not diluted by a step in a noisy one.
 */
/**
 * Finds a break in a series: the point where two straight lines, fitted to the
 * parts either side, do not meet.
 *
 * This is deliberately not "where do the two halves' averages differ most" —
 * a steady climb separates its halves too, and would be labelled a break on
 * every reading. Fitting a line to each side and measuring the jump at the seam
 * is the only version that answers "did something change", rather than "did
 * time pass". The strength is that jump in units of the two fits' own noise.
 */
export function changePoint(values) {
  const list = (values || []).filter(Number.isFinite);
  if (list.length < MIN_POINTS + 2) return { index: null, before: 0, after: 0, strength: 0 };

  const levelAndNoise = (slice, offset) => {
    const points = slice.map((value, index) => ({ x: offset + index, value }));
    const slope = theilSen(points);
    const centreX = offset + (slice.length - 1) / 2;
    const centreY = median(slice);
    const residual = slice.map((value, index) => value - (centreY + slope * (offset + index - centreX)));
    const variance = residual.reduce((sum, value) => sum + value ** 2, 0) / Math.max(1, residual.length - 1);
    return { slope, level: (x) => centreY + slope * (x - centreX), noise: Math.sqrt(variance) };
  };

  let best = { index: null, before: 0, after: 0, strength: 0 };
  for (let split = MIN_POINTS - 1; split <= list.length - (MIN_POINTS - 1); split += 1) {
    const left = levelAndNoise(list.slice(0, split), 0);
    const right = levelAndNoise(list.slice(split), split);
    const gap = Math.abs(right.level(split) - left.level(split));
    const noise = Math.max(1e-6, Math.sqrt((left.noise ** 2 + right.noise ** 2) / 2));
    const strength = gap / noise;
    if (strength > best.strength + 1e-9) {
      best = {
        index: split,
        before: median(list.slice(0, split)),
        after: median(list.slice(split)),
        strength,
      };
    }
  }
  return { ...best, strength: round(best.strength) };
}

/** The most recent point's distance from the series median, in robust deviations. */
export function latestZ(values) {
  const list = (values || []).filter(Number.isFinite);
  if (list.length < MIN_POINTS) return 0;
  const spread = robustSpread(list);
  if (!spread) return 0;
  return (list[list.length - 1] - median(list)) / spread;
}

/**
 * Labels a series.
 *
 * @param {Array<{at: string, value: number}>} points
 * @param {object} [options]
 * @param {number} [options.minPoints]
 * @param {number} [options.spikeZ]   a single point at least this many sd out is a spike
 * @param {number} [options.changeStrength] a break at least this strong wins
 * @returns {{ label, slope, confidence, points, coverage, note }}
 */
export function detectTrend(points, { minPoints = MIN_POINTS, spikeZ = 3, changeStrength = 3 } = {}) {
  const series = normalise(points);
  const values = series.map((point) => point.value);
  const coverage = points?.length ? series.length / points.length : 0;

  if (series.length < minPoints || coverage < MIN_COVERAGE) {
    return {
      label: "insufficient",
      slope: 0,
      confidence: 0,
      points: series.length,
      coverage: round(coverage, 2),
      note: `needs ${minPoints} points with full coverage; had ${series.length} of ${points?.length || 0}`,
    };
  }

  const slope = theilSen(series);
  // Slope is per point; expressed against the series' own scale so a "quiet"
  // series and a "busy" one are comparable.
  const scale = Math.max(1, Math.abs(median(values)));
  const relative = slope / scale;

  const z = latestZ(values);
  const step = changePoint(values);
  const total = values[values.length - 1] - values[0];
  const totalRelative = total / scale;

  // A single extreme latest point is a spike, not a trend, and must say so.
  if (Math.abs(z) >= spikeZ) {
    return {
      label: "spike",
      slope: round(relative),
      confidence: round(Math.min(0.95, 0.5 + Math.abs(z) / 10), 2),
      points: series.length,
      coverage: 1,
      note: `latest point is ${round(z, 1)} robust deviations from the median`,
    };
  }

  if (step.index !== null && Math.abs(step.strength) >= changeStrength) {
    return {
      label: "change-point",
      slope: round(relative),
      confidence: round(Math.min(0.9, 0.4 + Math.abs(step.strength) / 3), 2),
      points: series.length,
      coverage: 1,
      note: `level moved from about ${round(step.before)} to ${round(step.after)} at point ${step.index}`,
    };
  }

  // Confidence grows with how much the movement exceeds the series' own noise.
  const noise = sd(values.map((value, index) => value - (values[0] + slope * index)));
  const signal = Math.abs(slope) * series.length;
  const confidence = round(Math.min(0.95, signal / Math.max(1e-9, noise * 2 + scale * 0.02)), 2);

  let label = "flat";
  if (relative > 0.01 || totalRelative > 0.2) label = "rising";
  else if (relative < -0.01 || totalRelative < -0.2) label = "falling";

  return {
    label,
    slope: round(relative),
    confidence: label === "flat" ? round(Math.min(0.9, Math.max(0.2, 1 - confidence)), 2) : confidence,
    points: series.length,
    coverage: 1,
    note: label === "flat"
      ? `no direction beyond noise (${round(noise, 1)} around the line)`
      : `${round(totalRelative * 100, 1)}% over ${series.length} points`,
  };
}

/** One line a founder can read without opening the chart. */
export function trendSentence(trend, { unit = "views" } = {}) {
  if (!trend || trend.label === "insufficient") return `Not enough data to describe a trend (${trend?.note || "no series"}).`;
  const move = `${Math.abs(trend.slope * 100).toFixed(1)}% per point`;
  if (trend.label === "spike") return `A spike, not a trend: ${trend.note}.`;
  if (trend.label === "change-point") return `The trend changed direction part-way through: ${trend.note}.`;
  if (trend.label === "flat") return `Flat ${unit}: ${trend.note}.`;
  return `${trend.label === "rising" ? "Rising" : "Falling"} ${unit}, about ${move} (confidence ${trend.confidence}).`;
}

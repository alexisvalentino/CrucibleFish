import "./test-env.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { biggestStep, changePoint, detectTrend, median, theilSen, trendSentence } from "../lib/signals/trends.mjs";

const series = (values) => values.map((value, index) => ({ at: `2026-01-${String(index + 1).padStart(2, "0")}`, value }));

test("rising, falling and flat series are labelled with a confidence", () => {
  const rising = detectTrend(series([10, 12, 14, 16, 18, 20]));
  assert.equal(rising.label, "rising");
  assert.ok(rising.confidence > 0.5);
  assert.ok(rising.slope > 0);

  const falling = detectTrend(series([50, 45, 40, 35, 30, 26]));
  assert.equal(falling.label, "falling");
  assert.ok(falling.slope < 0);

  const flat = detectTrend(series([20, 21, 19, 20, 21, 20]));
  assert.equal(flat.label, "flat");
});

test("a single wild point is a spike, and says so instead of claiming a trend", () => {
  const spiky = detectTrend(series([20, 21, 20, 19, 21, 80]));
  assert.equal(spiky.label, "spike");
  assert.match(spiky.note, /robust deviations/);

  // The same spike in the middle is not the latest point, so it is not a spike
  // label — and it must not be sold as a strong trend either.
  const middle = detectTrend(series([20, 21, 20, 90, 21, 20]));
  assert.ok(["flat", "change-point"].includes(middle.label), `a mid-series outlier gave ${middle.label}`);
  assert.ok(middle.confidence < 1);
});

test("a step change is found as a change point rather than a steep slope", () => {
  const step = detectTrend(series([10, 10, 11, 10, 40, 41, 42, 40]));
  assert.equal(step.label, "change-point");
  const split = changePoint([10, 10, 11, 10, 40, 41, 42, 40]);
  assert.ok(split.index >= 4 && split.index <= 5, `expected the break near point 4-5, got ${split.index}`);
  assert.ok(split.after > split.before);
});

test("a short or gappy series refuses to have an opinion", () => {
  assert.equal(detectTrend(series([1, 2, 3])).label, "insufficient");
  const gappy = [{ at: "a", value: 1 }, { at: "b", value: null }, { at: "c", value: 3 }, { at: "d", value: 4 }, { at: "e", value: 5 }, { at: "f", value: null }];
  assert.equal(detectTrend(gappy).label, "insufficient");
  assert.equal(detectTrend([]).label, "insufficient");
  assert.equal(detectTrend(null).label, "insufficient");
});

test("theil-sen resists a single outlier, which is the point of using it", () => {
  const clean = theilSen([{ x: 0, value: 10 }, { x: 1, value: 12 }, { x: 2, value: 14 }, { x: 3, value: 16 }]);
  const outlier = theilSen([{ x: 0, value: 10 }, { x: 1, value: 12 }, { x: 2, value: 400 }, { x: 3, value: 16 }]);
  assert.equal(clean, 2);
  assert.equal(outlier, 2, "one wild point cannot move the median slope");

  assert.equal(median([5, 1, 9, 3]), 4);
  assert.equal(median([]), 0);
});

test("a sentence explains the card without the chart", () => {
  const rising = detectTrend(series([10, 12, 14, 16, 18, 20]));
  assert.match(trendSentence(rising), /Rising views/);
  assert.match(trendSentence({ label: "insufficient", note: "only 2 points" }), /Not enough data/);
  assert.match(trendSentence({ label: "flat", note: "no direction beyond noise" }), /Flat views/);
});

test("the biggest step is measured against the series' own typical step", () => {
  const { index, multiple } = biggestStep([10, 10, 11, 10, 40, 41]);
  assert.equal(index, 4);
  assert.ok(multiple > 2);
  assert.equal(biggestStep([5]).multiple, 0, "one point has no step");
});

import "./test-env.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { MEMORY_LIMIT, REFLECT_EVERY, recentMemory, refreshReflection, reflect, remember } from "../lib/engine/memory.mjs";
import { calibrationAllows, calibratedSet, targetCount } from "../lib/engine/calibrate.mjs";
import { BAND_KEYS, REFERENCE_CLASSES, bandsFor, referenceClassFor, validateReferenceClass, withFounderRate } from "../lib/world/baserates.mjs";
import { parsePrice, priceFit, briefPriceFit, monthlyEquivalent, REFERENCE_MONTHLY } from "../lib/world/price.mjs";
import { signalTargets } from "../lib/engine/signals.mjs";

// ── P4-08 · base rates and calibration ───────────────────────────────────────

test("every reference band is either cited or openly an assumption", () => {
  for (const referenceClass of Object.values(REFERENCE_CLASSES)) {
    validateReferenceClass(referenceClass);
    for (const key of BAND_KEYS) {
      const band = referenceClass[key];
      assert.ok(band.low <= band.high, `${referenceClass.id}.${key} has a real order`);
      if (!band.assumption) {
        assert.ok(band.source, `${referenceClass.id}.${key} claims to be measured, so it owes a source`);
      }
    }
  }
  // The validator is what makes the rule real, not the current data.
  assert.throws(() => validateReferenceClass({
    id: "broken", awareness: { low: 0, high: 1, assumption: false, source: null },
    trial: { low: 0, high: 1, assumption: true }, retention: { low: 0, high: 1, assumption: true }, paid: { low: 0, high: 1, assumption: true },
  }), /source URL and date, or be marked an assumption/);
  assert.throws(() => validateReferenceClass({
    id: "backwards", awareness: { low: 0.9, high: 0.1, assumption: true },
    trial: { low: 0, high: 1, assumption: true }, retention: { low: 0, high: 1, assumption: true }, paid: { low: 0, high: 1, assumption: true },
  }), /0 <= low <= high <= 1/);
});

test("a brief is sorted into a reference class, and says when it guessed", () => {
  assert.equal(referenceClassFor({ businessModel: "Restaurants pay a monthly fee per branch." }), "b2b-tool");
  assert.equal(referenceClassFor({ oneLinePitch: "A two-sided marketplace where buyers and sellers meet." }), "marketplace");
  assert.equal(referenceClassFor({ oneLinePitch: "An app for diners." }), "consumer-app");

  const bands = bandsFor({ oneLinePitch: "An app for diners." });
  assert.equal(bands.id, "consumer-app");
  assert.equal(bands.assumptionOnly, true, "nothing is measured yet, and the run says so");
  assert.deepEqual(Object.keys(bands.bands).sort(), [...BAND_KEYS].sort());
});

test("founder numbers replace an assumption, but a nonsense number is ignored", () => {
  const bands = bandsFor({ oneLinePitch: "An app for diners." });
  const replaced = withFounderRate(bands, "paid", 0.04);
  assert.equal(replaced.bands.paid.low, 0.04);
  assert.equal(replaced.bands.paid.assumption, false);
  assert.equal(replaced.bands.paid.source.kind, "founder");
  validateReferenceClass({ id: "founder", ...replaced.bands });

  const unchanged = withFounderRate(bands, "paid", "most of them");
  assert.equal(unchanged.bands.paid.low, bands.bands.paid.low);
  assert.equal(withFounderRate(bands, "paid", 7).bands.paid.low, bands.bands.paid.low);
});

test("the target count anchors to the band and moves with the population's propensity", () => {
  const band = { low: 0.1, high: 0.5, assumption: true };
  assert.equal(targetCount([0.5, 0.5, 0.5, 0.5], band, { count: 4 }), 1, "a mean at the midpoint takes the middle of the band");
  assert.equal(targetCount([1, 1, 1, 1], band, { count: 4 }), 2, "a sure population sits at the ceiling");
  assert.equal(targetCount([0, 0, 0, 0], band, { count: 4 }), 0, "an unwilling one sits at the floor");
  assert.equal(targetCount([], band, { count: 0 }), 0);
  assert.equal(targetCount([1], null, { count: 1 }), 0, "no band, no anchor");
});

test("calibration keeps the ranking and drops the overflow, never rewriting the decision", () => {
  const rows = [
    { key: 0, action: "pay", propensity: 0.9 },
    { key: 1, action: "pay", propensity: 0.1 },
    { key: 2, action: "pay", propensity: 0.5 },
    { key: 3, action: "ignore", propensity: 0 },
  ];
  const allowed = calibratedSet(rows, { action: "pay", band: { low: 0.25, high: 0.25, assumption: true } });
  // 25% of four eligible rows is one agent, and it is the most willing one.
  assert.deepEqual([...allowed], [0]);
});

test("a policy that says everyone pays cannot make everyone pay", () => {
  const decisions = Array.from({ length: 40 }, (_, index) => ({ agentId: `a${index}`, action: "pay", propensity: 0.95 }));
  const bands = bandsFor({ oneLinePitch: "An app for diners." });
  const allowed = calibrationAllows(decisions, { bands });
  assert.ok(allowed.size <= 5, `the paid band is 2-12%, so at most a handful may convert, got ${allowed.size}`);
  assert.equal(decisions.every((decision) => decision.action === "pay"), true, "the decisions themselves are untouched");
});

test("nothing is calibrated when a run turns calibration off", () => {
  const decisions = [{ agentId: "a", action: "pay", propensity: 1 }];
  assert.equal(calibrationAllows(decisions, { bands: null }), null);
  assert.equal(calibrationAllows([], { bands: bandsFor({}) }), null);
});

// ── P4-08 · price ───────────────────────────────────────────────────────────—

test("a price is read out of ordinary text, or honestly absent", () => {
  assert.deepEqual(parsePrice("PHP 299 one-time vet e-consult"), { amount: 299, currency: "PHP", cadence: "one-time" });
  assert.deepEqual(parsePrice("$12 per month"), { amount: 12, currency: "USD", cadence: "month" });
  assert.deepEqual(parsePrice("PHP 900 per month per branch"), { amount: 900, currency: "PHP", cadence: "month" });
  assert.deepEqual(parsePrice("1,200 SGD/month"), { amount: 1200, currency: "SGD", cadence: "month" });
  assert.equal(parsePrice("TBD"), null);
  assert.equal(parsePrice(""), null);
  assert.equal(parsePrice("free for owners"), null);
});

test("a price above the reference band lowers the odds of paying, and never to zero", () => {
  const cheap = priceFit({ amount: 100, currency: "PHP", cadence: "month" });
  const fair = priceFit({ amount: REFERENCE_MONTHLY.PHP, currency: "PHP", cadence: "month" });
  const dear = priceFit({ amount: 5000, currency: "PHP", cadence: "month" });
  assert.ok(cheap > fair && fair > dear, `expected cheap > fair > dear, got ${cheap}, ${fair}, ${dear}`);
  assert.equal(fair, 1);
  assert.ok(dear >= 0.25, "a brutal price is still not a dead market");
  assert.ok(cheap <= 1.1, "a cheap price does not promise a market");
  assert.equal(priceFit(null), 1, "no price means no information, not a free product");
  assert.equal(briefPriceFit({ proposedPricing: "TBD" }), 1);
});

test("a one-time fee is amortised rather than compared to a monthly price", () => {
  assert.equal(monthlyEquivalent({ amount: 600, cadence: "one-time" }), 100);
  assert.equal(monthlyEquivalent({ amount: 1200, cadence: "year" }), 100);
  assert.equal(monthlyEquivalent({ amount: 100, cadence: "month" }), 100);
});

// ── P4-07 · memory and reflection ───────────────────────────────────────────

test("memory keeps the newest entries and forgets the oldest", () => {
  const agent = { memory: [] };
  for (let index = 0; index < MEMORY_LIMIT + 4; index += 1) {
    remember(agent, { tick: index, action: "engage", text: `day ${index}`, sourceSeq: index + 1 });
  }
  assert.equal(agent.memory.length, MEMORY_LIMIT);
  assert.equal(agent.memory.at(-1).tick, MEMORY_LIMIT + 3, "the newest memory survives");
  assert.equal(agent.memory[0].tick, 4, "the oldest is gone");
});

test("a reflection is derived from the record, so it cannot contradict it", () => {
  const good = { memory: [] };
  for (let index = 0; index < REFLECT_EVERY; index += 1) remember(good, { tick: index, action: "adopt", text: "useful", sourceSeq: index + 1 });
  const happy = refreshReflection(good);
  assert.match(happy.text, /working for me/);
  assert.equal(happy.good, REFLECT_EVERY);
  assert.equal(happy.bad, 0);

  const bad = { memory: [] };
  for (let index = 0; index < REFLECT_EVERY; index += 1) remember(bad, { tick: index, action: "churn", text: "gave up", sourceSeq: index + 1 });
  assert.match(refreshReflection(bad).text, /not working for me/);

  const early = { memory: [] };
  remember(early, { tick: 0, action: "adopt", text: "one thing", sourceSeq: 1 });
  assert.equal(reflect(early), null, "one memory is not a conclusion");
  assert.equal(refreshReflection(early), null);
});

test("the two most salient memories are the ones a prompt carries", () => {
  const agent = { memory: [] };
  remember(agent, { tick: 0, action: "engage", salience: 0.2, sourceSeq: 1 });
  remember(agent, { tick: 1, action: "adopt", salience: 0.9, sourceSeq: 2 });
  remember(agent, { tick: 2, action: "lapse", salience: 0.5, sourceSeq: 3 });
  const recent = recentMemory(agent);
  assert.equal(recent.length, 2);
  assert.equal(recent[0].salience, 0.9);
});

// ── P4-09 · signal targeting ────────────────────────────────────────────────

test("a signal reaches the people it is aimed at, reproducibly", () => {
  const agents = Array.from({ length: 50 }, (_, index) => ({
    id: `a${String(index + 1).padStart(3, "0")}`,
    segmentId: index < 25 ? "seg_early" : "seg_mainstream",
    traits: { activity: 0.5 },
  }));
  const engine = { seed: 7, agents };
  const signal = { label: "a competitor closed", segmentIds: ["seg_early"], share: 0.5 };
  const first = signalTargets(engine, signal);
  const second = signalTargets(engine, signal);
  assert.deepEqual(first, second, "the same signal in the same run reaches the same people");
  assert.ok(first.length > 0 && first.length <= 25, "only the targeted segment, and only the reached share");
  assert.ok(first.every((id) => agents.find((agent) => agent.id === id).segmentId === "seg_early"));

  const everywhere = signalTargets(engine, { label: "a competitor closed", share: 1 });
  assert.ok(everywhere.length > first.length);
});

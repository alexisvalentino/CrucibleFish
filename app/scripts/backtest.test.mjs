import "./test-env.mjs";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { validateStartupInput } from "../lib/brief.mjs";
import { scoreBacktest } from "../lib/simulation/backtest.mjs";
import { parsePrice } from "../lib/world/price.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const readJson = async (relative) => JSON.parse(await fs.readFile(path.join(ROOT, relative), "utf8"));

test("the historical challenge set has ten balanced cases and a separate outcome key", async () => {
  const cases = await readJson("docs/backtest/cases.json");
  const outcomes = await readJson("docs/backtest/outcomes.json");
  assert.equal(cases.schemaVersion, 1);
  assert.equal(outcomes.notPredictionInput, true);
  assert.equal(cases.cases.length, 10);
  assert.equal(outcomes.outcomes.length, cases.cases.length);
  assert.equal(new Set(cases.cases.map((item) => item.id)).size, cases.cases.length);
  assert.deepEqual(new Set(outcomes.outcomes.map((item) => item.caseId)), new Set(cases.cases.map((item) => item.id)));
  assert.equal(outcomes.outcomes.filter((item) => item.direction === "positive").length, 5);
  assert.equal(outcomes.outcomes.filter((item) => item.direction === "negative").length, 5);
  const grab = outcomes.outcomes.find((item) => item.caseId === "grab_mytaksi");
  assert.match(grab.summary, /45 million app downloads/i);
  assert.match(grab.summary, /2\.5 million daily rides/i);
  assert.doesNotMatch(grab.summary, /45 million bookings/i);
  const viu = outcomes.outcomes.find((item) => item.caseId === "viu_my");
  assert.match(viu.summary, /15\.5 million/i);
  assert.match(viu.source.url, /e01_PCCW%202024%20annual%20results%20announcement/i);
  for (const item of outcomes.outcomes) {
    assert.match(item.source.url, /^https:\/\//);
    assert.match(item.source.publishedAt, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(item.summary.length > 20);
  }
});

test("backtest inputs validate, stay outcome-free, and use cutoffs before launch", async () => {
  const cases = await readJson("docs/backtest/cases.json");
  const outcomes = await readJson("docs/backtest/outcomes.json");
  const outcomeIds = new Set(outcomes.outcomes.map((item) => item.caseId));
  for (const item of cases.cases) {
    const brief = validateStartupInput(await readJson(item.input));
    assert.ok(!JSON.stringify(brief).includes(item.id));
    assert.equal(brief.currentTraction, "");
    assert.equal(outcomeIds.has(item.id), true);
    const launchStart = item.launchWindow.match(/^\d{4}(?:-\d{2})?(?:-\d{2})?/)[0];
    const launchDate = new Date(`${launchStart.padEnd(10, "-01")}T00:00:00.000Z`);
    assert.ok(Date.parse(`${item.cutoff}T00:00:00.000Z`) < launchDate.getTime(), `${item.id} cutoff must precede launch`);
    assert.ok(item.launchSources.length > 0);
    for (const source of item.launchSources) assert.match(source.url, /^https:\/\//);
  }
});

test("only comparable monthly subscription launch prices enter the price proxy", async () => {
  const cases = await readJson("docs/backtest/cases.json");
  const eligible = cases.cases.filter((item) => item.priceBenchmark);
  assert.deepEqual(eligible.map((item) => item.id).sort(), ["hooq_ph", "viu_my"]);
  for (const item of eligible) {
    const brief = await readJson(item.input);
    const price = parsePrice(brief.proposedPricing);
    assert.ok(price);
    assert.equal(price.amount, item.priceBenchmark.amount);
    assert.equal(price.currency, item.priceBenchmark.currency);
    assert.equal(price.cadence, item.priceBenchmark.cadence);
    assert.match(item.priceBenchmark.sourceUrl, /^https:\/\//);
  }
});

test("backtest scoring reports every directional result, baseline, and price proxy coverage", () => {
  const result = scoreBacktest({
    cases: [
      { id: "subscription", priceBenchmark: { amount: 199, currency: "PHP", cadence: "month" } },
      { id: "closed-app", priceBenchmark: null },
    ],
    outcomes: [
      { caseId: "subscription", direction: "positive" },
      { caseId: "closed-app", direction: "negative" },
    ],
    predictions: [
      { caseId: "subscription", runId: "run-a", verdict: "Go test it", priceRange: { lower: 190, upper: 210, currency: "PHP", cadence: "month" } },
      { caseId: "closed-app", runId: "run-b", verdict: "Not enough signal", priceRange: null },
    ],
  });
  assert.equal(result.direction.accuracy, 1);
  assert.equal(result.direction.baselineAccuracy, 0.5);
  assert.equal(result.direction.beatsBaseline, true);
  assert.deepEqual(result.direction.misses, []);
  assert.equal(result.priceCompatibility.hits, 1);
  assert.equal(result.priceCompatibility.scored, 1);
  assert.equal(result.priceCompatibility.eligible, 1);
  assert.equal(result.priceCompatibility.coverage, 1);
  assert.equal(result.cases.find((item) => item.caseId === "subscription").priceHit, true);
  assert.equal(result.cases.find((item) => item.caseId === "closed-app").priceHit, null);
  assert.throws(() => scoreBacktest({ cases: [{ id: "a" }], outcomes: [{ caseId: "a", direction: "positive" }], predictions: [] }), /missing prediction/i);
  assert.throws(() => scoreBacktest({
    cases: [{ id: "a" }],
    outcomes: [{ caseId: "a", direction: "positive" }],
    predictions: [{ caseId: "a", runId: "run-a", verdict: "Go test it" }, { caseId: "a", runId: "run-b", verdict: "Go test it" }],
  }), /duplicate ID/i);
});

test("backtest scoring treats incompatible price currency as a miss and missing range as uncovered", () => {
  const result = scoreBacktest({
    cases: [
      { id: "wrong-currency", priceBenchmark: { amount: 199, currency: "PHP", cadence: "month" } },
      { id: "no-range", priceBenchmark: { amount: 10, currency: "MYR", cadence: "month" } },
    ],
    outcomes: [
      { caseId: "wrong-currency", direction: "positive" },
      { caseId: "no-range", direction: "positive" },
    ],
    predictions: [
      { caseId: "wrong-currency", runId: "run-a", verdict: "Go test it", priceRange: { lower: 100, upper: 300, currency: "USD", cadence: "month" } },
      { caseId: "no-range", runId: "run-b", verdict: "Go test it", priceRange: null },
    ],
  });
  assert.equal(result.priceCompatibility.eligible, 2);
  assert.equal(result.priceCompatibility.scored, 1);
  assert.equal(result.priceCompatibility.coverage, 0.5);
  assert.equal(result.priceCompatibility.hits, 0);
  assert.deepEqual(result.priceCompatibility.misses.map((item) => item.caseId), ["wrong-currency"]);
  assert.equal(result.cases.find((item) => item.caseId === "no-range").priceHit, null);
});

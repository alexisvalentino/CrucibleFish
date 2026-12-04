import test from "node:test";
import assert from "node:assert/strict";
import {
  applyWhatIf,
  validateRealResult,
  scoreRealResult,
  calibrationFromResults,
  updatedWithRealData,
  answerFromSavedSimulation,
  buildRealWorldTestPlan,
} from "../lib/simulation/lifecycle.mjs";

const brief = {
  startupName: "Meal Map",
  targetCustomer: "Philippine households",
  oneLinePitch: "A weekly budget meal planner",
  currentWorkaround: "Spreadsheets",
  proposedPricing: "PHP 99 per month",
  currentPlan: "Weekly budget plan\nGrocery list",
};

const simulation = {
  id: "sim-original", version: 1, status: "complete", input: brief,
  coverage: { status: "enough" },
  evidence: [{ id: "e-1", quote: "Meal planning takes too long.", sourceUrl: "https://example.test/review" }],
  findings: [{ evidenceId: "e-1", quote: "Meal planning takes too long.", sourceUrl: "https://example.test/review" }],
  personas: [{ id: "p-1", label: "Busy parent", evidenceIds: ["e-1"] }],
  aggregates: [{ behaviorAdjustedTryIntent: 0.5, priceFit: 0.7, priceRange: { lower: 50, upper: 150, currency: "PHP" }, topObjections: [{ text: "Setup takes time.", evidence: [{ evidenceId: "e-1", quote: "Meal planning takes too long.", sourceUrl: "https://example.test/review" }] }], segments: [] }],
  reactions: [{ reactions: [{ personaId: "p-1" }] }],
  verdict: { label: "Go test it", reason: "Source-backed simulated signal.", metrics: { stabilityThreshold: 0.08 } },
  limits: {},
};

test("what-if edits exactly one permitted input and leaves the original intact", () => {
  const result = applyWhatIf(brief, { kind: "price", value: "PHP 199 per month" });
  assert.equal(result.brief.proposedPricing, "PHP 199 per month");
  assert.equal(result.brief.targetCustomer, brief.targetCustomer);
  assert.equal(brief.proposedPricing, "PHP 99 per month");
  assert.throws(() => applyWhatIf(brief, { kind: "price", value: "" }), /price/i);
});

test("real-result validation stores aggregate counts only and enforces dates and denominators", () => {
  const result = validateRealResult({
    testType: "landing-page", sampleSize: 50, startDate: "2026-11-01", endDate: "2026-11-07",
    source: "https://example.test/experiment", exposed: 50, signups: 10, payments: 2,
    contactName: "must be dropped",
  });
  assert.equal(result.signups, 10);
  assert.equal("contactName" in result, false);
  assert.throws(() => validateRealResult({ testType: "interview", sampleSize: 5, startDate: "2026-11-07", endDate: "2026-11-01", source: "notes" }), /date/i);
  assert.throws(() => validateRealResult({ testType: "landing-page", sampleSize: 10, startDate: "2026-11-01", endDate: "2026-11-02", source: "notes", exposed: 5, signups: 6 }), /cannot exceed/i);
});

test("real-result score reports direction and price hit against the frozen prediction", () => {
  const result = validateRealResult({ testType: "landing-page", sampleSize: 100, startDate: "2026-11-01", endDate: "2026-11-07", source: "experiment log", exposed: 100, signups: 15, payments: 3, actualPrice: 99, currency: "PHP" });
  const score = scoreRealResult(simulation, result);
  assert.equal(score.observedRate, 0.15);
  assert.equal(score.directionHit, false);
  assert.equal(score.priceRangeHit, true);
});

test("calibration remains unknown before five usable real tests", () => {
  const rows = Array.from({ length: 4 }, (_, index) => ({ id: `r-${index}`, score: { observedRate: 0.2, predictedIntent: 0.5 } }));
  assert.deepEqual(calibrationFromResults(rows), { status: "insufficient-data", factor: null, points: 4, minimum: 5 });
});

test("real-data update is a separate version and applies only supported calibration", () => {
  const rows = Array.from({ length: 5 }, (_, index) => ({ id: `r-${index}`, score: { observedRate: 0.25, predictedIntent: 0.5 } }));
  const updated = updatedWithRealData(simulation, rows, { id: "sim-updated", createdAt: "2026-12-04T00:00:00.000Z" });
  assert.equal(updated.parentRunId, simulation.id);
  assert.equal(updated.version, 2);
  assert.equal(updated.limits.realDataCalibration.factor, 0.5);
  assert.equal(updated.aggregates[0].behaviorAdjustedTryIntent, 0.25);
  assert.equal(simulation.aggregates[0].behaviorAdjustedTryIntent, 0.5);
});

test("follow-up answers resolve only saved evidence/personas and offer a version for changed inputs", () => {
  const grounded = answerFromSavedSimulation(simulation, "Why is setup a concern?");
  assert.ok(grounded.citations.evidence.includes("e-1"));
  assert.match(grounded.text, /Meal planning takes too long/);
  const changedInput = answerFromSavedSimulation(simulation, "What if the price were PHP 199?");
  assert.equal(changedInput.suggestWhatIf, true);
});

test("synthetic persona follow-up returns only the saved reaction and its source-backed quote", () => {
  const withResponse = {
    ...simulation,
    reactions: [{ reactions: [{
      personaId: "p-1", comprehension: "It helps me organize meal planning.", wouldTry: "maybe",
      objection: "Setup takes time.", switchTrigger: "A faster way to enter meals.",
      objectionEvidence: [{ evidenceId: "e-1", quote: "Meal planning takes too long.", sourceUrl: "https://example.test/review" }],
    }] }],
  };
  const response = answerFromSavedSimulation(withResponse, "Interview Busy parent: what would make you try it?");
  assert.match(response.text, /synthetic/i);
  assert.match(response.text, /organize meal planning/);
  assert.match(response.text, /maybe/i);
  assert.match(response.text, /Meal planning takes too long/);
  assert.deepEqual(response.citations.personas, ["p-1"]);
  assert.deepEqual(response.citations.evidence, ["e-1"]);
});

test("test plan uses founder language and keeps an omitted pass rule unknown", () => {
  const plan = buildRealWorldTestPlan(brief);
  assert.match(plan.landingPageCopy, /Philippine households/);
  assert.equal(plan.passRule, "Unknown. Set a measurable pass threshold before collecting results.");
  assert.match(plan.prototypeDisclosure, /prototype/i);
});

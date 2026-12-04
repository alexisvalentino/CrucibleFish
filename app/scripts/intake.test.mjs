import "./test-env.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { INTAKE_QUESTIONS, intakeQuestionsForBrief } from "../lib/intake.mjs";

test("consumer intake skips the separate buyer question and stays within seven prompts", () => {
  const questions = intakeQuestionsForBrief({
    oneLinePitch: "A mobile app that helps parents plan toddler meals.",
    targetCustomer: "Parents of toddlers in Manila",
  });
  assert.equal(questions.length, 7);
  assert.equal(questions.some((question) => question.key === "buyerRole"), false);
  assert.deepEqual(questions.map((question) => question.key), [
    "startupName", "oneLinePitch", "targetCustomer", "currentWorkaround",
    "proposedPricing", "currentPlan", "decisionQuestion",
  ]);
});

test("business intake asks who approves payment, with a hard ceiling of eight prompts", () => {
  const questions = intakeQuestionsForBrief({
    oneLinePitch: "Scheduling software for small clinics.",
    targetCustomer: "Independent clinics in Manila",
  });
  assert.equal(questions.length, INTAKE_QUESTIONS.length);
  assert.ok(questions.length <= 8);
  assert.equal(questions[4].key, "buyerRole");
});

import "./test-env.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { validateStartupInput } from "../lib/brief.mjs";

const CORE = {
  startupName: "SplitBook",
  oneLinePitch: "Splits a shared restaurant bill without anyone doing arithmetic at the table.",
  targetCustomer: "Diners in groups of four or more",
};

test("a brief needs only a name, a customer and a pitch long enough to be an idea", () => {
  const minimal = validateStartupInput(CORE);
  assert.equal(minimal.decisionFocus, "idea", "older clients default to the quick idea check");
  assert.equal(minimal.businessModel, "");
  assert.equal(minimal.targetGeography, "");
  assert.equal(minimal.currentWorkaround, "");
  assert.equal(minimal.firstUsefulTask, "", "a whole-idea check keeps the task optional");
  assert.equal(minimal.buyerRole, "", "a separate buyer role is optional");
  assert.equal(minimal.websiteUrl, "");
  assert.deepEqual(minimal.currentFeatures, []);
  assert.deepEqual(minimal.plannedRoadmapFeatures, []);
  assert.deepEqual(minimal.launchChannels, []);
  assert.equal(minimal.initialReach, null);

  assert.throws(() => validateStartupInput({ ...CORE, startupName: "" }), /Startup name/i);
  assert.throws(() => validateStartupInput({ ...CORE, targetCustomer: "x" }), /Target customer/i);
  assert.throws(() => validateStartupInput({ ...CORE, oneLinePitch: "Too short." }), /at least 20 characters/i);
});

test("the selected founder decision requires only the plan inputs it needs", () => {
  assert.throws(() => validateStartupInput({ ...CORE, decisionFocus: "something else" }), /choose a valid decision focus/i);
  assert.throws(() => validateStartupInput({ ...CORE, decisionFocus: "features" }), /at least one current feature/i);
  assert.throws(() => validateStartupInput({ ...CORE, decisionFocus: "features", currentPlan: "Split by item" }), /first useful customer task/i);
  assert.equal(validateStartupInput({ ...CORE, decisionFocus: "features", currentPlan: "Split by item", firstUsefulTask: "Split one bill and confirm each person's share" }).decisionFocus, "features");
  assert.throws(() => validateStartupInput({ ...CORE, decisionFocus: "pivot", currentPlan: "Split by item" }), /at least one new idea/i);
  assert.throws(() => validateStartupInput({ ...CORE, decisionFocus: "pivot", futurePlan: "Tip split" }), /current feature/i);
  assert.equal(validateStartupInput({ ...CORE, decisionFocus: "pivot", currentPlan: "Split by item", futurePlan: "Tip split", firstUsefulTask: "Split one bill and confirm each person's share" }).decisionFocus, "pivot");
});

test("feature and pivot reviews need a concrete first customer task", () => {
  const task = "Match one bank line to its receipt and finish the month-end review.";
  assert.throws(() => validateStartupInput({ ...CORE, decisionFocus: "features", currentPlan: "Bank match" }), /first useful customer task/i);
  assert.throws(() => validateStartupInput({ ...CORE, decisionFocus: "pivot", currentPlan: "Bank match", futurePlan: "Automatic match" }), /first useful customer task/i);
  const accepted = validateStartupInput({ ...CORE, decisionFocus: "features", currentPlan: "Bank match", firstUsefulTask: ` ${task} ` });
  assert.equal(accepted.firstUsefulTask, task);
  assert.throws(() => validateStartupInput({ ...CORE, firstUsefulTask: "x".repeat(241) }), /first useful task.*240/i);
  assert.throws(() => validateStartupInput({ ...CORE, firstUsefulTask: 42 }), /must be text/i);
});

test("buyer roles are kept separate from the business model and price", () => {
  const input = validateStartupInput({
    ...CORE,
    businessModel: "The firm pays per seat.",
    proposedPricing: "PHP 2,400 per seat each month",
    buyerRole: " Engagement partner who approves the workpaper and software budget ",
  });
  assert.equal(input.businessModel, "The firm pays per seat.");
  assert.equal(input.proposedPricing, "PHP 2,400 per seat each month");
  assert.equal(input.buyerRole, "Engagement partner who approves the workpaper and software budget");
  assert.throws(() => validateStartupInput({ ...CORE, buyerRole: "x".repeat(201) }), /buyer role.*200/i);
  assert.throws(() => validateStartupInput({ ...CORE, buyerRole: 42 }), /must be text/i);
});

test("a current workaround is optional, trimmed, and bounded", () => {
  const workaround = " Customers keep paper records and call the clinic for openings. ";
  const accepted = validateStartupInput({ ...CORE, currentWorkaround: workaround });
  assert.equal(accepted.currentWorkaround, workaround.trim());
  assert.throws(() => validateStartupInput({ ...CORE, currentWorkaround: "x".repeat(501) }), /current workaround.*500/i);
  assert.throws(() => validateStartupInput({ ...CORE, currentWorkaround: 12 }), /must be text/i);
});

test("an untested price and free-text context are accepted, not guessed at", () => {
  const accepted = validateStartupInput({
    ...CORE,
    businessModel: "B2C freemium: diners use it free; restaurants pay for the printed receipt link.",
    proposedPricing: "TBD",
    seedMaterial: "Interview notes from 12 diners.",
  });
  assert.equal(accepted.proposedPricing, "TBD");
  assert.match(accepted.seedMaterial, /Interview notes/);
  assert.throws(() => validateStartupInput({ ...CORE, seedMaterial: "x".repeat(20001) }), /seed material/i);
  assert.throws(() => validateStartupInput({ ...CORE, targetGeography: 42 }), /must be text/i);
});

test("a real-customer decision rule is optional, preserved and bounded", () => {
  const minimal = validateStartupInput(CORE);
  assert.equal(minimal.realWorldTestRule, "");

  const rule = "Review after five customer tests; keep improving if people finish the first task without help.";
  const accepted = validateStartupInput({ ...CORE, realWorldTestRule: ` ${rule} ` });
  assert.equal(accepted.realWorldTestRule, rule);
  assert.throws(() => validateStartupInput({ ...CORE, realWorldTestRule: "x".repeat(1001) }), /decision rule.*1,000/i);
  assert.throws(() => validateStartupInput({ ...CORE, realWorldTestRule: 42 }), /must be text/i);
});

test("the founder's decision question is preserved as a bounded field", () => {
  const question = "Should we keep building this before hiring the first engineer?";
  assert.equal(validateStartupInput({ ...CORE, decisionQuestion: ` ${question} ` }).decisionQuestion, question);
  assert.throws(() => validateStartupInput({ ...CORE, decisionQuestion: "x".repeat(501) }), /decision question.*500/i);
});

test("feature lists are validated item by item and bounded", () => {
  const feature = { name: "Split by item", description: "Each diner taps what they ordered." };
  const ok = validateStartupInput({ ...CORE, currentFeatures: [feature], plannedRoadmapFeatures: [{ name: "Tip split", description: "Tip goes where the diner says." }] });
  assert.equal(ok.currentFeatures.length, 1);

  assert.throws(() => validateStartupInput({ ...CORE, currentFeatures: [{ name: "", description: "x" }] }), /needs a name and description/i);
  assert.throws(() => validateStartupInput({ ...CORE, currentFeatures: Array.from({ length: 31 }, () => feature) }), /limited to 30/i);
  assert.throws(() => validateStartupInput({ ...CORE, currentFeatures: "not a list" }), /must be a list/i);
  assert.throws(() => validateStartupInput({ ...CORE, launchChannels: "x" }), /launchChannels must be a list/i);
});

test("current and future plans are optional, and their absence is a complete answer", () => {
  const minimal = validateStartupInput(CORE);
  assert.equal(minimal.currentPlan, "", "no plan is not an error");
  assert.equal(minimal.futurePlan, "");

  const pivot = validateStartupInput({ ...CORE, currentPlan: "Pricing\nOffline mode", futurePlan: "Tip split" });
  assert.equal(pivot.currentPlan, "Pricing\nOffline mode");
  assert.equal(pivot.futurePlan, "Tip split");

  assert.throws(() => validateStartupInput({ ...CORE, currentPlan: "x".repeat(4001) }), /current plan under 4,000/);
  assert.throws(() => validateStartupInput({ ...CORE, currentPlan: Array.from({ length: 6 }, (_, index) => `Feature ${index + 1}`).join("\n") }), /up to 5/i);
  assert.throws(() => validateStartupInput({ ...CORE, futurePlan: Array.from({ length: 3 }, (_, index) => `Idea ${index + 1}`).join("\n") }), /up to 2/i);
  assert.throws(() => validateStartupInput({ ...CORE, futurePlan: "x".repeat(201) }), /to 200 characters or fewer/i);
  assert.throws(() => validateStartupInput({ ...CORE, futurePlan: 12 }), /must be text/i);
});

test("validation works on a copy, never on the caller's object", () => {
  const input = { ...CORE };
  const normalized = validateStartupInput(input);
  normalized.startupName = "Changed";
  assert.equal(input.startupName, "SplitBook");
  assert.equal(Object.hasOwn(input, "businessModel"), false, "defaults are added to the copy only");
});

test("a bad request carries status 400 so the server can map it", () => {
  try {
    validateStartupInput({});
    assert.fail("should have thrown");
  } catch (error) {
    assert.equal(error.status, 400);
  }
});

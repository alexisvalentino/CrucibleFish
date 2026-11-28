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
  assert.equal(minimal.businessModel, "");
  assert.equal(minimal.targetGeography, "");
  assert.equal(minimal.websiteUrl, "");
  assert.deepEqual(minimal.currentFeatures, []);
  assert.deepEqual(minimal.plannedRoadmapFeatures, []);
  assert.deepEqual(minimal.launchChannels, []);
  assert.equal(minimal.initialReach, null);

  assert.throws(() => validateStartupInput({ ...CORE, startupName: "" }), /Startup name/i);
  assert.throws(() => validateStartupInput({ ...CORE, targetCustomer: "x" }), /Target customer/i);
  assert.throws(() => validateStartupInput({ ...CORE, oneLinePitch: "Too short." }), /at least 20 characters/i);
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

test("feature lists are validated item by item and bounded", () => {
  const feature = { name: "Split by item", description: "Each diner taps what they ordered." };
  const ok = validateStartupInput({ ...CORE, currentFeatures: [feature], plannedRoadmapFeatures: [{ name: "Tip split", description: "Tip goes where the diner says." }] });
  assert.equal(ok.currentFeatures.length, 1);

  assert.throws(() => validateStartupInput({ ...CORE, currentFeatures: [{ name: "", description: "x" }] }), /needs a name and description/i);
  assert.throws(() => validateStartupInput({ ...CORE, currentFeatures: Array.from({ length: 31 }, () => feature) }), /limited to 30/i);
  assert.throws(() => validateStartupInput({ ...CORE, currentFeatures: "not a list" }), /must be a list/i);
  assert.throws(() => validateStartupInput({ ...CORE, launchChannels: "x" }), /launchChannels must be a list/i);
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

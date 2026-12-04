// Brief validation. One place decides what a run may be started from, whatever
// policy or engine reads it afterwards.

const FIELD_LABELS = {
  startupName: "Startup name",
  oneLinePitch: "One-line pitch",
  targetCustomer: "Target customer",
  firstUsefulTask: "First useful customer task",
  buyerRole: "Buyer or approver",
};

const TEXT_FIELDS = ["websiteUrl", "businessModel", "targetGeography", "currentTraction", "unfairAdvantages", "proposedPricing", "seedMaterial", "currentPlan", "futurePlan", "realWorldTestRule", "currentWorkaround", "firstUsefulTask", "buyerRole", "decisionQuestion"];
const LIST_FIELDS = ["currentFeatures", "plannedRoadmapFeatures"];
const PLAN_FIELDS = ["currentPlan", "futurePlan"];
const DECISION_FOCUSES = new Set(["idea", "features", "pivot"]);
export const MAX_CURRENT_PLAN_ITEMS = 5;
export const MAX_FUTURE_PLAN_ITEMS = 2;
const MAX_PLAN_ITEM_LENGTH = 200;
const RATE_KEYS = ["awareness", "trial", "retention", "paid"];

export function badRequest(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

/**
 * Normalises a founder's brief, rejecting only what a run genuinely cannot do
 * without: a name, a customer, and a pitch long enough to be an idea.
 */
export function validateStartupInput(input = {}) {
  const normalized = input && typeof input === "object" ? structuredClone(input) : {};
  normalized.decisionFocus = normalized.decisionFocus ?? "idea";
  if (typeof normalized.decisionFocus !== "string" || !DECISION_FOCUSES.has(normalized.decisionFocus)) {
    throw badRequest("Choose a valid decision focus before running the simulation.");
  }

  for (const key of ["startupName", "oneLinePitch", "targetCustomer"]) {
    if (typeof normalized[key] !== "string" || normalized[key].trim().length < 2) {
      throw badRequest(`Complete the ${FIELD_LABELS[key] || key} field before running the simulation.`);
    }
  }
  if (normalized.oneLinePitch.trim().length < 20) {
    throw badRequest("Describe the startup idea and its customer in at least 20 characters.");
  }

  for (const key of TEXT_FIELDS) {
    if (normalized[key] === undefined || normalized[key] === null) normalized[key] = "";
    if (typeof normalized[key] !== "string") throw badRequest(`The ${key} field must be text.`);
  }
  normalized.realWorldTestRule = normalized.realWorldTestRule.trim();
  if (normalized.realWorldTestRule.length > 1000) throw badRequest("Keep the real-customer decision rule under 1,000 characters.");
  normalized.currentWorkaround = normalized.currentWorkaround.trim();
  if (normalized.currentWorkaround.length > 500) throw badRequest("Keep the current workaround under 500 characters.");
  normalized.firstUsefulTask = normalized.firstUsefulTask.trim();
  if (normalized.firstUsefulTask.length > 240) throw badRequest("Keep the first useful task under 240 characters.");
  normalized.buyerRole = normalized.buyerRole.trim();
  if (normalized.buyerRole.length > 200) throw badRequest("Keep the buyer role under 200 characters.");
  normalized.decisionQuestion = normalized.decisionQuestion.trim();
  if (normalized.decisionQuestion.length > 500) throw badRequest("Keep the decision question under 500 characters.");
  if (normalized.seedMaterial.length > 20000) throw badRequest("Describe the seed material in under 20,000 characters.");
  for (const key of PLAN_FIELDS) {
    if (normalized[key].length > 4000) throw badRequest(`Keep the ${key === "currentPlan" ? "current plan" : "future plan"} under 4,000 characters.`);
    const items = normalized[key]
      .split(/\r?\n|;|\u2022/)
      .map((part) => part.replace(/^\s*(?:[-*+\u2022]|\d+[.)])\s*/, "").trim())
      .filter((part) => part.length >= 3);
    const maxItems = key === "currentPlan" ? MAX_CURRENT_PLAN_ITEMS : MAX_FUTURE_PLAN_ITEMS;
    if (items.length > maxItems) throw badRequest(`List up to ${maxItems} ${key === "currentPlan" ? "current features" : "possible changes"}.`);
    if (items.some((item) => item.length > MAX_PLAN_ITEM_LENGTH)) {
      throw badRequest(`Keep each ${key === "currentPlan" ? "feature" : "possible change"} to ${MAX_PLAN_ITEM_LENGTH} characters or fewer.`);
    }
  }

  const planItemCount = (value) => value
    .split(/\r?\n|;|\u2022/)
    .map((part) => part.replace(/^\s*(?:[-*+\u2022]|\d+[.)])\s*/, "").trim())
    .filter((part) => part.length >= 3).length;
  if (["features", "pivot"].includes(normalized.decisionFocus) && !planItemCount(normalized.currentPlan)) {
    throw badRequest("Add at least one current feature for the decision you selected.");
  }
  if (normalized.decisionFocus === "pivot" && !planItemCount(normalized.futurePlan)) {
    throw badRequest("Add at least one new idea to compare with the current version.");
  }
  if (["features", "pivot"].includes(normalized.decisionFocus) && !normalized.firstUsefulTask) {
    throw badRequest("Add the first useful customer task so the feature review can give a specific real-customer test.");
  }

  for (const key of LIST_FIELDS) {
    if (normalized[key] === undefined || normalized[key] === null) normalized[key] = [];
    if (!Array.isArray(normalized[key])) throw badRequest(`${key} must be a list.`);
    if (normalized[key].length > 30) throw badRequest(`${key} is limited to 30 items per run.`);
    for (const feature of normalized[key]) {
      if (!feature || typeof feature.name !== "string" || !feature.name.trim() || typeof feature.description !== "string" || !feature.description.trim()) {
        throw badRequest(`Every ${key} item needs a name and description.`);
      }
    }
  }

  if (normalized.launchChannels === undefined || normalized.launchChannels === null) normalized.launchChannels = [];
  if (!Array.isArray(normalized.launchChannels)) throw badRequest("launchChannels must be a list.");
  if (normalized.initialReach === undefined) normalized.initialReach = null;

  // A founder rate replaces a guessed band, so it has to be a real share. An
  // unreadable one is refused rather than dropped: silently ignoring the only
  // measurement in the brief would hide it behind an assumption.
  if (normalized.founderRates === undefined || normalized.founderRates === null) normalized.founderRates = {};
  if (typeof normalized.founderRates !== "object" || Array.isArray(normalized.founderRates)) throw badRequest("founderRates must be an object of rates.");
  const rates = {};
  for (const [key, value] of Object.entries(normalized.founderRates)) {
    if (key === "at") { rates.at = String(value).slice(0, 40); continue; }
    if (!RATE_KEYS.includes(key)) throw badRequest(`founderRates.${key} is not one of ${RATE_KEYS.join(", ")}.`);
    const rate = Number(value);
    if (!Number.isFinite(rate) || rate < 0 || rate > 1) throw badRequest(`founderRates.${key} must be a share between 0 and 1, not "${value}".`);
    rates[key] = rate;
  }
  normalized.founderRates = rates;

  return normalized;
}

export { FIELD_LABELS, RATE_KEYS };

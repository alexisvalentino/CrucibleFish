// Brief validation. One place decides what a run may be started from, whatever
// policy or engine reads it afterwards.

const FIELD_LABELS = {
  startupName: "Startup name",
  oneLinePitch: "One-line pitch",
  targetCustomer: "Target customer",
};

const TEXT_FIELDS = ["websiteUrl", "businessModel", "targetGeography", "currentTraction", "unfairAdvantages", "proposedPricing", "seedMaterial"];
const LIST_FIELDS = ["currentFeatures", "plannedRoadmapFeatures"];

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
  if (normalized.seedMaterial.length > 20000) throw badRequest("Describe the seed material in under 20,000 characters.");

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

  return normalized;
}

export { FIELD_LABELS };

// Customer uploads are parsed in the browser and reduced to bounded counts.
// This module is shared with the server so both sides enforce the same schema.

export const CUSTOMER_DATA_MAX_BYTES = 1_000_000;
export const CUSTOMER_DATA_MAX_RECORDS = 10_000;
export const CUSTOMER_DATA_MIN_RECORDS = 10;

const AGE_BANDS = new Set(["under-18", "18-24", "25-34", "35-44", "45-54", "55-plus", "unknown", "other"]);
const REGIONS = new Set(["north-america", "latin-america", "europe", "asia-pacific", "middle-east-africa", "unknown", "other"]);
const INPUT_STATUS = Object.freeze({
  unaware: "unaware",
  heard: "aware",
  trying: "trial",
  using: "active",
  paying: "paying",
  stopped: "lapsed",
  left: "churned",
});
const STAGES = Object.freeze(["unaware", "aware", "trial", "active", "paying", "lapsed", "churned"]);
const AGGREGATE_KEYS = new Set(["schemaVersion", "recordCount", "groups"]);
const GROUP_KEYS = new Set(["ageBand", "region", "count", "stageCounts", "averageActiveDays", "activeDaysRecordCount"]);

function fail(message) { throw new Error(message); }
function record(value, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail(`${label} must be an object.`);
  return value;
}

function onlyKeys(value, allowed, label) {
  const extra = Object.keys(value).find((key) => !allowed.has(key));
  if (extra) fail(`${label} has an unsupported field “${extra}”. Remove names, contact details, IDs, notes, and other fields before using this file.`);
}

function boundedCount(value, label, min = 0, max = CUSTOMER_DATA_MAX_RECORDS) {
  if (!Number.isInteger(value) || value < min || value > max) fail(`${label} must be a whole number between ${min} and ${max}.`);
  return value;
}

function cleanCategory(value, allowed, fallback, label) {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value !== "string" || !allowed.has(value)) fail(`${label} must use one of the choices in the example JSON file.`);
  return value;
}

function newStageCounts() {
  return Object.fromEntries(STAGES.map((stage) => [stage, 0]));
}

function createLocalRng(seed) {
  let state = (Number(seed) >>> 0) || 0x9e3779b9;
  const next = () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0x1_0000_0000;
  };
  return {
    next,
    shuffle(items) {
      const copy = [...items];
      for (let index = copy.length - 1; index > 0; index -= 1) {
        const target = Math.floor(next() * (index + 1));
        [copy[index], copy[target]] = [copy[target], copy[index]];
      }
      return copy;
    },
    gaussian() {
      const u = Math.max(Number.EPSILON, next());
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * next());
    },
  };
}

function summarizeRows(rows) {
  const groups = new Map();
  let hasActivity = false;
  let hasAge = false;
  let hasRegion = false;
  for (const row of rows) {
    record(row, "Each customer row");
    onlyKeys(row, new Set(["status", "ageBand", "region", "activeDaysLast30"]), "A customer row");
    if (typeof row.status !== "string" || !Object.hasOwn(INPUT_STATUS, row.status)) {
      fail("Each customer needs a status: unaware, heard, trying, using, paying, stopped, or left.");
    }
    const ageBand = cleanCategory(row.ageBand, AGE_BANDS, "unknown", "ageBand");
    const region = cleanCategory(row.region, REGIONS, "unknown", "region");
    const activeDays = row.activeDaysLast30 === undefined || row.activeDaysLast30 === null || row.activeDaysLast30 === ""
      ? null
      : boundedCount(row.activeDaysLast30, "activeDaysLast30", 0, 30);
    hasActivity ||= activeDays !== null;
    hasAge ||= ageBand !== "unknown";
    hasRegion ||= region !== "unknown";
    const key = `${ageBand}\u0000${region}`;
    if (!groups.has(key)) groups.set(key, { ageBand, region, count: 0, stageCounts: newStageCounts(), activeDaysTotal: 0, activeDaysRecordCount: 0 });
    const group = groups.get(key);
    group.count += 1;
    group.stageCounts[INPUT_STATUS[row.status]] += 1;
    if (activeDays !== null) {
      group.activeDaysTotal += activeDays;
      group.activeDaysRecordCount += 1;
    }
  }

  // Never preserve a rare demographic combination as a distinct archetype.
  const folded = new Map();
  let combinedSmallGroups = false;
  for (const group of groups.values()) {
    const small = group.count < 5;
    combinedSmallGroups ||= small;
    const ageBand = small ? "other" : group.ageBand;
    const region = small ? "other" : group.region;
    const key = `${ageBand}\u0000${region}`;
    if (!folded.has(key)) folded.set(key, { ageBand, region, count: 0, stageCounts: newStageCounts(), activeDaysTotal: 0, activeDaysRecordCount: 0 });
    const target = folded.get(key);
    target.count += group.count;
    for (const stage of STAGES) target.stageCounts[stage] += group.stageCounts[stage];
    target.activeDaysTotal += group.activeDaysTotal;
    target.activeDaysRecordCount += group.activeDaysRecordCount;
  }

  const summary = {
    schemaVersion: 1,
    recordCount: rows.length,
    groups: [...folded.values()].map((group) => ({
      ageBand: group.ageBand,
      region: group.region,
      count: group.count,
      stageCounts: group.stageCounts,
      averageActiveDays: group.activeDaysRecordCount
        ? Math.round((group.activeDaysTotal / group.activeDaysRecordCount) * 10) / 10
        : null,
      activeDaysRecordCount: group.activeDaysRecordCount,
    })),
  };
  return {
    summary,
    fieldsUsed: ["customer status", ...(hasActivity ? ["recent activity"] : []), ...(hasAge ? ["age band"] : []), ...(hasRegion ? ["broad region"] : [])],
    warnings: combinedSmallGroups ? ["Groups with fewer than 5 people were combined as Other."] : [],
  };
}

/** Parse and reduce the local JSON file. No source rows or arbitrary labels leave this function. */
export function parseCustomerJson(text) {
  const source = String(text ?? "");
  if (!source.trim()) fail("This file is empty. Choose a JSON file with customer rows.");
  if (new TextEncoder().encode(source).byteLength > CUSTOMER_DATA_MAX_BYTES) fail("Choose a JSON file smaller than 1 MB.");
  let parsed;
  try { parsed = JSON.parse(source); } catch { fail("This file is not valid JSON. Download the example file to see the required format."); }
  record(parsed, "The JSON file");
  onlyKeys(parsed, new Set(["schemaVersion", "customers"]), "The JSON file");
  if (parsed.schemaVersion !== 1) fail("This file needs schemaVersion 1. Download the example JSON file for the current format.");
  if (!Array.isArray(parsed.customers)) fail("The JSON file needs a customers list.");
  if (parsed.customers.length < CUSTOMER_DATA_MIN_RECORDS) fail(`Add at least ${CUSTOMER_DATA_MIN_RECORDS} customer rows to use this mode.`);
  if (parsed.customers.length > CUSTOMER_DATA_MAX_RECORDS) fail(`This file can include up to ${CUSTOMER_DATA_MAX_RECORDS} customer rows.`);
  return summarizeRows(parsed.customers);
}

/** Validate the untrusted, already-aggregated request on the server. */
export function validateCustomerSummary(value) {
  record(value, "Customer summary");
  onlyKeys(value, AGGREGATE_KEYS, "Customer summary");
  if (value.schemaVersion !== 1) fail("Customer summary version is not supported.");
  const recordCount = boundedCount(value.recordCount, "Customer record count", CUSTOMER_DATA_MIN_RECORDS, CUSTOMER_DATA_MAX_RECORDS);
  if (!Array.isArray(value.groups) || value.groups.length < 1 || value.groups.length > 49) fail("Customer summary needs between 1 and 49 groups.");
  const seen = new Set();
  let total = 0;
  const groups = value.groups.map((item) => {
    record(item, "A customer group");
    onlyKeys(item, GROUP_KEYS, "A customer group");
    const ageBand = cleanCategory(item.ageBand, AGE_BANDS, null, "Customer age band");
    const region = cleanCategory(item.region, REGIONS, null, "Customer region");
    const key = `${ageBand}\u0000${region}`;
    if (seen.has(key)) fail("Customer summary contains a duplicate group.");
    seen.add(key);
    const count = boundedCount(item.count, "Customer group count", 1, recordCount);
    record(item.stageCounts, "Customer group stages");
    onlyKeys(item.stageCounts, new Set(STAGES), "Customer group stages");
    const stageCounts = Object.fromEntries(STAGES.map((stage) => [stage, boundedCount(item.stageCounts[stage], `Count for ${stage}`, 0, count)]));
    if (Object.values(stageCounts).reduce((sum, n) => sum + n, 0) !== count) fail("Customer stage counts must add up to each group total.");
    const activeDaysRecordCount = boundedCount(item.activeDaysRecordCount, "Activity record count", 0, count);
    const averageActiveDays = item.averageActiveDays;
    if (activeDaysRecordCount === 0 ? averageActiveDays !== null : !(typeof averageActiveDays === "number" && Number.isFinite(averageActiveDays) && averageActiveDays >= 0 && averageActiveDays <= 30)) {
      fail("Average activity must be between 0 and 30 days and match the number of activity records.");
    }
    total += count;
    return { ageBand, region, count, stageCounts, averageActiveDays, activeDaysRecordCount };
  });
  if (total !== recordCount) fail("Customer group counts must add up to the imported record total.");
  return { schemaVersion: 1, recordCount, groups };
}

export function customerDataFields(summary) {
  const safe = validateCustomerSummary(summary);
  return [
    "customer status",
    ...(safe.groups.some((group) => group.activeDaysRecordCount > 0) ? ["recent activity"] : []),
    ...(safe.groups.some((group) => group.ageBand !== "unknown") ? ["age band"] : []),
    ...(safe.groups.some((group) => group.region !== "unknown") ? ["broad region"] : []),
  ];
}

function categoryName(value, label) {
  if (value === "unknown") return `${label} not provided`;
  if (value === "other") return label === "Age" ? "Other age bands" : "Other regions";
  return value.replaceAll("-", "–").replace(/^./, (letter) => letter.toUpperCase());
}

export function customerDataSegments(summary, { agents = 100 } = {}) {
  const safe = validateCustomerSummary(summary);
  const sizes = safe.groups.map((group) => {
    const exact = (group.count / safe.recordCount) * agents;
    return { size: Math.floor(exact), fraction: exact - Math.floor(exact) };
  });
  let remaining = agents - sizes.reduce((sum, entry) => sum + entry.size, 0);
  const order = sizes.map((entry, index) => ({ ...entry, index }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  for (let index = 0; index < remaining; index += 1) sizes[order[index % order.length].index].size += 1;
  return safe.groups.map((group, index) => ({
    id: `customer_group_${String(index + 1).padStart(2, "0")}`,
    name: `${categoryName(group.ageBand, "Age")} · ${categoryName(group.region, "Region")}`,
    share: group.count / safe.recordCount,
    samplingShare: sizes[index].size / agents,
    pains: [],
    incumbents: [],
    channels: ["community:general", "shortform:general"],
    budgetBand: "mid",
    assumption: false,
    evidenceIds: [],
    traits: {
      activity: group.averageActiveDays === null ? 0.5 : group.averageActiveDays / 30,
      influence: 0.3,
      priceSensitivity: 0.5,
      skepticism: 0.5,
    },
  }));
}

/** Shape fictional agents from aggregate starting profiles; never attach source rows. */
export function applyCustomerDataToPopulation(population, summary, seed = 1) {
  const safe = validateCustomerSummary(summary);
  const byId = new Map(population.segments.map((segment, index) => [segment.id, safe.groups[index]]));
  const rng = createLocalRng(seed);
  const agents = population.agents.map((agent) => {
    const group = byId.get(agent.segmentId);
    if (!group) fail("Customer group could not be matched to the starting population.");
    return {
      ...agent,
      attrs: {
        ...agent.attrs,
        ageBand: group.ageBand,
        region: group.region,
        city: "",
      },
      traits: {
        ...agent.traits,
        activity: group.averageActiveDays === null
          ? agent.traits.activity
          : Math.min(1, Math.max(0, group.averageActiveDays / 30 + rng.gaussian() * 0.035)),
      },
      state: { ...agent.state },
      memory: [...(agent.memory || [])],
    };
  });

  for (const segment of population.segments) {
    const group = byId.get(segment.id);
    const members = rng.shuffle(agents.filter((agent) => agent.segmentId === segment.id));
    const exact = STAGES.map((stage) => ({ stage, count: members.length * group.stageCounts[stage] / group.count }));
    const allocation = exact.map((entry) => ({ ...entry, assigned: Math.floor(entry.count), fraction: entry.count - Math.floor(entry.count) }));
    let remaining = members.length - allocation.reduce((sum, entry) => sum + entry.assigned, 0);
    allocation.sort((a, b) => b.fraction - a.fraction || STAGES.indexOf(a.stage) - STAGES.indexOf(b.stage));
    for (let index = 0; index < remaining; index += 1) allocation[index % allocation.length].assigned += 1;
    const stageQueue = allocation.flatMap((entry) => Array(entry.assigned).fill(entry.stage));
    members.forEach((agent, index) => { agent.state.stage = stageQueue[index] || "unaware"; });
  }
  return { ...population, inputMode: "customer-data", agents };
}

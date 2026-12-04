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
const AGGREGATE_KEYS = new Set(["schemaVersion", "recordCount", "groups", "featureUsage"]);
const GROUP_KEYS = new Set(["ageBand", "region", "count", "stageCounts", "averageActiveDays", "activeDaysRecordCount"]);
const FEATURE_USAGE_KEYS = new Set(["observedRecordCount", "features"]);
const FEATURE_USAGE_ITEM_KEYS = new Set(["feature", "status", "usedCount", "notUsedCount"]);
const MIN_FEATURE_USE_GROUP = 5;

export function customerFeatureLabels(currentPlan) {
  return String(currentPlan || "")
    .split(/\r?\n|;|\u2022/)
    .map((part) => part.replace(/^\s*(?:[-*+\u2022]|\d+[.)])\s*/, "").trim())
    .filter((part) => part.length >= 3)
    .slice(0, 5)
    .map((part) => part.slice(0, 200));
}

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

function summarizeRows(rows, currentFeatures) {
  const groups = new Map();
  let hasActivity = false;
  let hasAge = false;
  let hasRegion = false;
  let observedFeatureUseRows = 0;
  const usedFeatureCounts = new Map(currentFeatures.map((feature) => [feature, 0]));
  const uniqueFeatureNames = new Set(currentFeatures.map((feature) => feature.toLowerCase()));
  for (const row of rows) {
    record(row, "Each customer row");
    onlyKeys(row, new Set(["status", "ageBand", "region", "activeDaysLast30", "featuresUsed"]), "A customer row");
    if (typeof row.status !== "string" || !Object.hasOwn(INPUT_STATUS, row.status)) {
      fail("Each customer needs a status: unaware, heard, trying, using, paying, stopped, or left.");
    }
    const ageBand = cleanCategory(row.ageBand, AGE_BANDS, "unknown", "ageBand");
    const region = cleanCategory(row.region, REGIONS, "unknown", "region");
    const activeDays = row.activeDaysLast30 === undefined || row.activeDaysLast30 === null || row.activeDaysLast30 === ""
      ? null
      : boundedCount(row.activeDaysLast30, "activeDaysLast30", 0, 30);
    if (Object.hasOwn(row, "featuresUsed")) {
      if (!Array.isArray(row.featuresUsed)) fail("featuresUsed must be a list of current feature names, or be left out when unknown.");
      if (!currentFeatures.length) fail("Add current features first, then match featuresUsed to those exact names.");
      if (uniqueFeatureNames.size !== currentFeatures.length) fail("Current feature names must be unique before using feature-use data.");
      if (row.featuresUsed.length > currentFeatures.length) fail("A customer can list each current feature no more than once.");
      const seenFeatures = new Set();
      for (const value of row.featuresUsed) {
        if (typeof value !== "string") fail("Each featuresUsed item must match a current feature name.");
        const match = currentFeatures.find((feature) => feature.toLowerCase() === value.trim().toLowerCase());
        if (!match) fail("Each featuresUsed item must match a current feature name exactly.");
        if (seenFeatures.has(match)) fail("A customer can list each current feature no more than once.");
        seenFeatures.add(match);
      }
      observedFeatureUseRows += 1;
      for (const feature of seenFeatures) usedFeatureCounts.set(feature, usedFeatureCounts.get(feature) + 1);
    }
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
  if (observedFeatureUseRows) {
    const enoughOverall = observedFeatureUseRows >= MIN_FEATURE_USE_GROUP * 2;
    summary.featureUsage = {
      observedRecordCount: enoughOverall ? observedFeatureUseRows : null,
      features: currentFeatures.map((feature) => {
        const usedCount = usedFeatureCounts.get(feature) || 0;
        const notUsedCount = observedFeatureUseRows - usedCount;
        return enoughOverall && usedCount >= MIN_FEATURE_USE_GROUP && notUsedCount >= MIN_FEATURE_USE_GROUP
          ? { feature, status: "available", usedCount, notUsedCount }
          : { feature, status: "suppressed" };
      }),
    };
  }
  return {
    summary,
    fieldsUsed: ["customer status", ...(hasActivity ? ["recent activity"] : []), ...(hasAge ? ["age band"] : []), ...(hasRegion ? ["broad region"] : []), ...(summary.featureUsage ? ["feature use"] : [])],
    warnings: combinedSmallGroups ? ["Groups with fewer than 5 people were combined as Other."] : [],
  };
}

/** Parse and reduce the local JSON file. No source rows or arbitrary labels leave this function. */
export function parseCustomerJson(text, { currentFeatures = [] } = {}) {
  const source = String(text ?? "");
  if (!source.trim()) fail("This file is empty. Choose a JSON file with customer rows.");
  if (new TextEncoder().encode(source).byteLength > CUSTOMER_DATA_MAX_BYTES) fail("Choose a JSON file smaller than 1 MB.");
  let parsed;
  try { parsed = JSON.parse(source); } catch { fail("This file is not valid JSON. Download the example file to see the required format."); }
  record(parsed, "The JSON file");
  onlyKeys(parsed, new Set(["schemaVersion", "customers"]), "The JSON file");
  if (parsed.schemaVersion !== 1) fail("This customer data format is not supported. Download the example JSON file and use its format.");
  if (!Array.isArray(parsed.customers)) fail("The JSON file needs a customers list.");
  if (parsed.customers.length < CUSTOMER_DATA_MIN_RECORDS) fail(`Add at least ${CUSTOMER_DATA_MIN_RECORDS} customer rows to use this mode.`);
  if (parsed.customers.length > CUSTOMER_DATA_MAX_RECORDS) fail(`This file can include up to ${CUSTOMER_DATA_MAX_RECORDS} customer rows.`);
  const features = Array.isArray(currentFeatures)
    ? currentFeatures.map((feature) => String(feature || "").trim()).filter((feature) => feature.length >= 3).slice(0, 5)
    : [];
  return summarizeRows(parsed.customers, features);
}

function parseCsvRows(source) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  let closedQuote = false;
  const finishField = () => { row.push(field); field = ""; closedQuote = false; };
  const finishRow = () => {
    finishField();
    if (row.some((value) => value.trim())) rows.push(row);
    row = [];
  };

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (quoted) {
      if (character === '"' && source[index + 1] === '"') { field += '"'; index += 1; }
      else if (character === '"') { quoted = false; closedQuote = true; }
      else field += character;
      continue;
    }
    if (closedQuote && character !== "," && character !== "\r" && character !== "\n" && !/[\t ]/.test(character)) {
      fail("This CSV has text after a closing quote. Download the template and check the row formatting.");
    }
    if (character === '"') {
      if (field.length || closedQuote) fail("This CSV has a quote in the middle of a field. Use two quotes (\"\") inside a quoted value.");
      quoted = true;
    } else if (character === ",") finishField();
    else if (character === "\r" || character === "\n") {
      if (character === "\r" && source[index + 1] === "\n") index += 1;
      finishRow();
    } else if (!closedQuote) field += character;
  }
  if (quoted) fail("This CSV has a field without a closing quote.");
  if (row.length || field || closedQuote) finishRow();
  return rows;
}

/** Parse the spreadsheet-friendly customer template on this device. */
export function parseCustomerCsv(text, { currentFeatures = [] } = {}) {
  const source = String(text ?? "").replace(/^\uFEFF/, "");
  if (!source.trim()) fail("This file is empty. Choose a CSV file with customer rows.");
  if (new TextEncoder().encode(source).byteLength > CUSTOMER_DATA_MAX_BYTES) fail("Choose a CSV file smaller than 1 MB.");
  const rows = parseCsvRows(source);
  if (!rows.length) fail("This CSV has no column headings. Download the template to see the required format.");
  const headers = rows[0].map((value) => value.trim().toLowerCase());
  const allowed = new Set(["status", "ageband", "region", "activedayslast30", "featuresused"]);
  if (headers.some((header) => !header)) fail("Every CSV column needs a heading.");
  if (new Set(headers).size !== headers.length) fail("This CSV has a duplicate column heading.");
  const unsupported = headers.find((header) => !allowed.has(header));
  if (unsupported) fail(`This CSV has an unsupported field “${unsupported}”. Remove names, contact details, IDs, notes, and other fields before using this file.`);
  if (!headers.includes("status")) fail("The CSV needs a status column. Download the template to see the required format.");

  const customers = rows.slice(1).map((values, index) => {
    if (values.length > headers.length) fail(`CSV row ${index + 2} has more values than headings.`);
    const padded = [...values, ...Array(Math.max(0, headers.length - values.length)).fill("")];
    const row = {};
    headers.forEach((header, column) => {
      const value = String(padded[column] ?? "").trim();
      if (!value) return;
      if (header === "status" || header === "ageband" || header === "region") {
        row[header === "ageband" ? "ageBand" : header] = value.toLowerCase();
      } else if (header === "activedayslast30") {
        if (!/^\d+$/.test(value)) fail(`activeDaysLast30 on CSV row ${index + 2} must be a whole number from 0 to 30.`);
        row.activeDaysLast30 = Number(value);
      } else if (header === "featuresused") {
        if (/^\(none\)$/i.test(value)) row.featuresUsed = [];
        else {
          row.featuresUsed = value.split(";").map((feature) => feature.trim());
          if (row.featuresUsed.some((feature) => !feature)) fail(`featuresUsed on CSV row ${index + 2} has an empty feature name. Separate exact feature names with semicolons.`);
        }
      }
    });
    return row;
  });
  if (customers.length < CUSTOMER_DATA_MIN_RECORDS) fail(`Add at least ${CUSTOMER_DATA_MIN_RECORDS} customer rows to use this mode.`);
  if (customers.length > CUSTOMER_DATA_MAX_RECORDS) fail(`This file can include up to ${CUSTOMER_DATA_MAX_RECORDS} customer rows.`);
  const features = Array.isArray(currentFeatures)
    ? currentFeatures.map((feature) => String(feature || "").trim()).filter((feature) => feature.length >= 3).slice(0, 5)
    : [];
  return summarizeRows(customers, features);
}

/** Validate the untrusted, already-aggregated request on the server. */
export function validateCustomerSummary(value, { currentFeatures = null } = {}) {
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
  let featureUsage;
  if (value.featureUsage !== undefined) {
    record(value.featureUsage, "Feature-use summary");
    onlyKeys(value.featureUsage, FEATURE_USAGE_KEYS, "Feature-use summary");
    if (!Array.isArray(value.featureUsage.features) || value.featureUsage.features.length < 1 || value.featureUsage.features.length > 5) {
      fail("Feature-use summary needs between 1 and 5 current features.");
    }
    const observedRecordCount = value.featureUsage.observedRecordCount;
    if (observedRecordCount !== null && (!Number.isInteger(observedRecordCount) || observedRecordCount < MIN_FEATURE_USE_GROUP * 2 || observedRecordCount > recordCount)) {
      fail("Feature-use record count must be at least 10 and no greater than the imported total.");
    }
    const allowedFeatures = currentFeatures === null ? null : new Set(currentFeatures.map((feature) => String(feature).trim().toLowerCase()));
    const seenFeatures = new Set();
    const features = value.featureUsage.features.map((item) => {
      record(item, "A feature-use count");
      onlyKeys(item, FEATURE_USAGE_ITEM_KEYS, "A feature-use count");
      if (typeof item.feature !== "string" || item.feature.trim().length < 3 || item.feature.length > 200) fail("Each feature-use count needs a current feature name.");
      const feature = item.feature.trim();
      const key = feature.toLowerCase();
      if (seenFeatures.has(key)) fail("Feature-use summary contains a duplicate feature.");
      seenFeatures.add(key);
      if (allowedFeatures && !allowedFeatures.has(key)) fail("Feature-use names must match a current feature in this run.");
      if (item.status === "suppressed") {
        if (Object.keys(item).some((field) => field !== "feature" && field !== "status")) fail("Small feature-use counts must not include hidden group totals.");
        if (observedRecordCount !== null && item.usedCount !== undefined) fail("Suppressed feature-use counts cannot include usage totals.");
        return { feature, status: "suppressed" };
      }
      if (item.status !== "available" || observedRecordCount === null) fail("Feature-use counts need a valid privacy status.");
      const usedCount = boundedCount(item.usedCount, "Feature used count", MIN_FEATURE_USE_GROUP, observedRecordCount - MIN_FEATURE_USE_GROUP);
      const notUsedCount = boundedCount(item.notUsedCount, "Feature not-used count", MIN_FEATURE_USE_GROUP, observedRecordCount - MIN_FEATURE_USE_GROUP);
      if (usedCount + notUsedCount !== observedRecordCount) fail("Feature used and not-used counts must add up to the observed total.");
      return { feature, status: "available", usedCount, notUsedCount };
    });
    if (currentFeatures !== null) {
      const expected = currentFeatures.map((feature) => String(feature).trim().toLowerCase());
      if (expected.length !== features.length || expected.some((feature) => !seenFeatures.has(feature))) {
        fail("Feature-use names must match every current feature in this run.");
      }
    }
    featureUsage = { observedRecordCount, features };
  }
  return { schemaVersion: 1, recordCount, groups, ...(featureUsage ? { featureUsage } : {}) };
}

export function customerDataFields(summary) {
  const safe = validateCustomerSummary(summary);
  return [
    "customer status",
    ...(safe.groups.some((group) => group.activeDaysRecordCount > 0) ? ["recent activity"] : []),
    ...(safe.groups.some((group) => group.ageBand !== "unknown") ? ["age band"] : []),
    ...(safe.groups.some((group) => group.region !== "unknown") ? ["broad region"] : []),
    ...(safe.featureUsage ? ["feature use"] : []),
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

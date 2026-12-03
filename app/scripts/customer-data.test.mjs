import "./test-env.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  parseCustomerJson,
  validateCustomerSummary,
  customerDataSegments,
  applyCustomerDataToPopulation,
} from "../public/customer-data.mjs";
import { buildPopulation } from "../lib/world/sample.mjs";
import { clonePopulation, runEnsemble } from "../lib/engine/ensemble.mjs";
import { customerDataDisclosure } from "../public/report.mjs";
import { looksLikeCustomerRows } from "../public/setup.mjs";
import { planTriage } from "../lib/analyst/triage.mjs";
import {
  CUSTOMER_JSON_DEMO_NOTE,
  PAWSMATCH_CUSTOMER_JSON_DEMO,
  PAWSMATCH_DEMO_BRIEF,
  TALLYLINE_AI_DEMO_BRIEF,
} from "../public/demo-samples.mjs";

const makeJson = (customers) => JSON.stringify({ schemaVersion: 1, customers });

test("an unsupported customer file version gives a plain-language recovery step", () => {
  assert.throws(
    () => parseCustomerJson(JSON.stringify({ schemaVersion: 2, customers: [] })),
    /This customer data format is not supported.*Download the example JSON file/i,
  );
});

test("the customer-data demo is safe fictional JSON with visible feature-use counts", () => {
  const demoRows = PAWSMATCH_CUSTOMER_JSON_DEMO.customers;
  assert.equal(demoRows.length, 20);
  assert.ok(demoRows.every((row) => row.region === "asia-pacific"), "all example customers fit the stated Metro Manila geography");
  assert.ok(demoRows
    .filter((row) => ["heard", "unaware"].includes(row.status))
    .every((row) => row.featuresUsed.length === 0), "customers who have not tried the product cannot have used its features");
  const parsed = parseCustomerJson(
    JSON.stringify(PAWSMATCH_CUSTOMER_JSON_DEMO),
    { currentFeatures: PAWSMATCH_DEMO_BRIEF.currentPlan.split("\n") },
  );
  assert.equal(parsed.summary.recordCount, 20);
  assert.deepEqual(parsed.summary.featureUsage.features.map(({ feature, status, usedCount, notUsedCount }) => ({ feature, status, usedCount, notUsedCount })), [
    { feature: "Community posts", status: "available", usedCount: 8, notUsedCount: 12 },
    { feature: "Getting started", status: "available", usedCount: 8, notUsedCount: 12 },
    { feature: "Vet guidance", status: "available", usedCount: 7, notUsedCount: 13 },
    { feature: "Digital pet health records", status: "available", usedCount: 9, notUsedCount: 11 },
  ]);
  assert.match(CUSTOMER_JSON_DEMO_NOTE, /20 made-up customer rows/i);
  assert.doesNotMatch(JSON.stringify(parsed.summary), /customer-|email|name|featuresUsed/i);
});

test("the AI-assisted demo brief is complete enough to run without storing a key", () => {
  assert.equal(TALLYLINE_AI_DEMO_BRIEF.startupName, "Tallyline");
  assert.ok(TALLYLINE_AI_DEMO_BRIEF.oneLinePitch.length >= 20);
  assert.ok(TALLYLINE_AI_DEMO_BRIEF.targetCustomer);
  assert.match(TALLYLINE_AI_DEMO_BRIEF.currentPlan, /Bank feed reconciliation/);
  assert.match(TALLYLINE_AI_DEMO_BRIEF.futurePlan, /Automatic receipt matching/);
  assert.equal(Object.hasOwn(TALLYLINE_AI_DEMO_BRIEF, "apiKey"), false);
});

test("customer import becomes safe demographic, status, and activity counts", () => {
  const rows = Array.from({ length: 12 }, (_, index) => ({
    status: index < 4 ? "paying" : index < 8 ? "using" : "trying",
    ageBand: index < 6 ? "25-34" : "35-44",
    region: index < 6 ? "asia-pacific" : "europe",
    activeDaysLast30: index + 1,
  }));
  const result = parseCustomerJson(makeJson(rows));

  assert.equal(result.summary.recordCount, 12);
  assert.equal(result.summary.groups.length, 2);
  assert.ok(result.summary.groups.every((group) => group.count === 6));
  assert.deepEqual(result.summary.groups[0].stageCounts, {
    unaware: 0, aware: 0, trial: 0, active: 2, paying: 4, lapsed: 0, churned: 0,
  });
  assert.equal(result.summary.groups[0].averageActiveDays, 3.5);
  assert.deepEqual(result.fieldsUsed, ["customer status", "recent activity", "age band", "broad region"]);
  assert.doesNotMatch(JSON.stringify(result.summary), /customer-|email|name/i);
});

test("optional feature-use lists are matched to the current plan and reduced to safe aggregate counts", () => {
  const rows = Array.from({ length: 12 }, (_, index) => ({
    status: "using",
    featuresUsed: index < 6 ? ["Save pet health records"] : [],
  }));
  const parsed = parseCustomerJson(makeJson(rows), { currentFeatures: ["Save pet health records", "Find nearby vets"] });

  assert.deepEqual(parsed.summary.featureUsage, {
    observedRecordCount: 12,
    features: [
      { feature: "Save pet health records", status: "available", usedCount: 6, notUsedCount: 6 },
      { feature: "Find nearby vets", status: "suppressed" },
    ],
  });
  assert.ok(parsed.fieldsUsed.includes("feature use"));
  assert.doesNotMatch(JSON.stringify(parsed.summary), /featuresUsed|customer-\d/i);
});

test("feature-use counts stay hidden unless at least five records are in each group", () => {
  const rows = Array.from({ length: 12 }, (_, index) => ({ status: "using", featuresUsed: index < 4 ? ["Save pet health records"] : [] }));
  const parsed = parseCustomerJson(makeJson(rows), { currentFeatures: ["Save pet health records"] });
  assert.deepEqual(parsed.summary.featureUsage.features[0], { feature: "Save pet health records", status: "suppressed" });
  assert.doesNotMatch(JSON.stringify(parsed.summary.featureUsage), /usedCount|notUsedCount/);
});

test("feature-use import rejects names that do not match a listed current feature", () => {
  const rows = Array.from({ length: 10 }, () => ({ status: "using", featuresUsed: ["Collect email addresses"] }));
  assert.throws(
    () => parseCustomerJson(makeJson(rows), { currentFeatures: ["Save pet health records"] }),
    /match a current feature/i,
  );
  assert.throws(() => parseCustomerJson(makeJson(rows)), /Add current features/i);
  assert.throws(
    () => parseCustomerJson(
      makeJson(rows.map((row) => ({ ...row, featuresUsed: ["Save pet health records"] }))),
      { currentFeatures: ["Save pet health records", "save pet health records"] },
    ),
    /current feature names must be unique/i,
  );
});

test("server validation checks optional feature-use aggregates against the current feature list", () => {
  const rows = Array.from({ length: 12 }, (_, index) => ({ status: "using", featuresUsed: index < 6 ? ["Save pet health records"] : [] }));
  const { summary } = parseCustomerJson(makeJson(rows), { currentFeatures: ["Save pet health records"] });
  assert.deepEqual(validateCustomerSummary(summary, { currentFeatures: ["Save pet health records"] }), summary);
  assert.throws(() => validateCustomerSummary(summary, { currentFeatures: ["Find nearby vets"] }), /match a current feature/i);
});

test("small demographic groups are folded into a broad other group", () => {
  const rows = [
    ...Array.from({ length: 6 }, () => ({ status: "using", ageBand: "25-34", region: "asia-pacific" })),
    ...Array.from({ length: 4 }, () => ({ status: "heard", ageBand: "55-plus", region: "europe" })),
  ];
  const { summary, warnings } = parseCustomerJson(makeJson(rows));

  assert.equal(summary.groups.length, 2);
  assert.ok(summary.groups.some((group) => group.ageBand === "other" && group.region === "other" && group.count === 4));
  assert.match(warnings.join(" "), /fewer than 5/i);
});

test("customer import rejects personal identifiers and unsupported fields", () => {
  const rows = (row) => makeJson(Array.from({ length: 10 }, () => row));
  assert.throws(
    () => parseCustomerJson(rows({ id: "c-1", status: "paying" })),
    /unsupported field.*id/i,
  );
  assert.throws(
    () => parseCustomerJson(rows({ email: "person@example.test", status: "paying" })),
    /unsupported field.*email/i,
  );
});

test("the separate rates upload catches obvious row-based customer files before sending them", () => {
  assert.equal(looksLikeCustomerRows({ name: "customers.json" }, JSON.stringify({ customers: [{ status: "paying" }] })), true);
  assert.equal(looksLikeCustomerRows({ name: "customers.csv" }, "customer_id,email,status\n1,a@example.test,paying"), true);
  assert.equal(looksLikeCustomerRows({ name: "rates.json" }, JSON.stringify({ rates: { awareness: 0.3, paid: 0.1 } })), false);
  assert.equal(looksLikeCustomerRows({ name: "rates.csv" }, "metric,value\nawareness,0.3"), false);
});

test("customer import validates size, row count, status, and activity bounds", () => {
  assert.throws(() => parseCustomerJson(" "), /empty/i);
  assert.throws(() => parseCustomerJson(makeJson([{ status: "using" }])), /at least 10/i);
  assert.throws(() => parseCustomerJson(makeJson(Array.from({ length: 10 }, () => ({ status: "maybe" })))), /status/i);
  assert.throws(() => parseCustomerJson(makeJson(Array.from({ length: 10 }, () => ({ status: "using", activeDaysLast30: 31 })))), /0 and 30/i);
  assert.throws(() => parseCustomerJson("x".repeat(1_000_001)), /1 MB/i);
});

test("server accepts only bounded aggregate summaries and rejects raw customer rows", () => {
  const { summary } = parseCustomerJson(makeJson(Array.from({ length: 10 }, () => ({ status: "using" }))));
  assert.deepEqual(validateCustomerSummary(summary), summary);
  assert.throws(() => validateCustomerSummary({ ...summary, customers: [{ status: "paying" }] }), /unsupported field/i);
  assert.throws(() => validateCustomerSummary({ ...summary, recordCount: 0 }), /between 10 and 10000/i);
});

test("customer archetypes set starting stages and activity without preserving source rows", () => {
  const { summary } = parseCustomerJson(makeJson([
    ...Array.from({ length: 10 }, () => ({ status: "paying", ageBand: "25-34", region: "asia-pacific", activeDaysLast30: 30 })),
    ...Array.from({ length: 10 }, () => ({ status: "unaware", ageBand: "35-44", region: "europe", activeDaysLast30: 0 })),
  ]));
  const segments = customerDataSegments(summary);
  const population = buildPopulation({ seed: 7, count: 100, segments, cities: [] });
  const shaped = applyCustomerDataToPopulation(population, summary, 7);
  const payingGroup = shaped.agents.filter((agent) => agent.segmentId === segments[0].id);
  const unawareGroup = shaped.agents.filter((agent) => agent.segmentId === segments[1].id);

  assert.ok(payingGroup.every((agent) => agent.state.stage === "paying"));
  assert.ok(unawareGroup.every((agent) => agent.state.stage === "unaware"));
  assert.ok(payingGroup.every((agent) => agent.attrs.ageBand === "25-34" && agent.attrs.region === "asia-pacific"));
  assert.ok(payingGroup.every((agent) => agent.traits.activity > 0.8));
  assert.ok(unawareGroup.every((agent) => agent.traits.activity < 0.2));
  assert.equal(JSON.stringify(shaped).includes("customers"), false, "row-level source data is not retained");
});

test("repeated runs keep imported starting stages, while ordinary repeats still start fresh", () => {
  const { summary } = parseCustomerJson(makeJson([
    ...Array.from({ length: 6 }, () => ({ status: "paying", ageBand: "25-34", region: "asia-pacific" })),
    ...Array.from({ length: 6 }, () => ({ status: "using", ageBand: "25-34", region: "asia-pacific" })),
  ]));
  const segments = customerDataSegments(summary);
  const customerPopulation = applyCustomerDataToPopulation(
    buildPopulation({ seed: 3, count: 100, segments, cities: [] }), summary, 3,
  );
  const repeat = clonePopulation(customerPopulation);
  const ordinary = clonePopulation(buildPopulation({ seed: 3, count: 100, segments }));
  const countStage = (agents, stage) => agents.filter((agent) => agent.state.stage === stage).length;

  assert.equal(countStage(repeat.agents, "paying"), 50);
  assert.equal(countStage(repeat.agents, "active"), 50);
  assert.equal(countStage(ordinary.agents, "paying"), 0);
  assert.equal(countStage(ordinary.agents, "unaware"), 100);
});

test("customer-data repeats report the imported starting status mix in their first day", async () => {
  const { summary } = parseCustomerJson(makeJson([
    ...Array.from({ length: 6 }, () => ({ status: "paying", ageBand: "25-34", region: "asia-pacific" })),
    ...Array.from({ length: 6 }, () => ({ status: "using", ageBand: "25-34", region: "asia-pacific" })),
  ]));
  const segments = customerDataSegments(summary);
  const population = applyCustomerDataToPopulation(
    buildPopulation({ seed: 4, count: 100, segments, cities: [] }), summary, 4,
  );
  const ensemble = await runEnsemble({
    population,
    graph: { edges: [], communities: [] },
    config: { inputMode: "customer-data" },
    ticks: 1,
    replicates: 2,
    launchShare: 0,
    makePolicy: () => ({ name: "hold", decide: async () => [] }),
  });

  assert.equal(ensemble.count, 2);
  assert.ok(ensemble.runs.every((run) => run.series[0].payingShare === 0.5));
  assert.ok(ensemble.runs.every((run) => run.series[0].activeShare === 1));
});

test("the imported age and region groups are balanced across a 100-profile sample", () => {
  const ageBands = ["under-18", "18-24", "25-34", "35-44", "45-54", "55-plus", "unknown"];
  const regions = ["north-america", "latin-america", "europe", "asia-pacific", "middle-east-africa", "unknown"];
  const combinations = ageBands.flatMap((ageBand) => regions.map((region) => ({ ageBand, region })));
  const rows = combinations.slice(0, 34).flatMap(({ ageBand, region }) =>
    Array.from({ length: 5 }, () => ({ status: "using", ageBand, region })));
  const { summary } = parseCustomerJson(makeJson(rows));
  const segments = customerDataSegments(summary, { agents: 100 });
  const population = buildPopulation({ seed: 9, count: 100, segments, cities: [] });
  const counts = new Map(segments.map((segment) => [segment.id, 0]));
  for (const agent of population.agents) counts.set(agent.segmentId, counts.get(agent.segmentId) + 1);

  assert.equal(population.agents.length, 100);
  assert.equal([...counts.values()].reduce((sum, value) => sum + value, 0), 100);
  assert.ok([...counts.values()].every((value) => value >= 2 && value <= 3));
});

test("the report explains the imported starting data and keeps later behavior labeled as simulated", () => {
  const copy = customerDataDisclosure({
    recordCount: 42,
    fields: ["customer status", "recent activity", "age band", "broad region"],
  });
  assert.match(copy, /42 customer records/);
  assert.match(copy, /original rows were not kept/i);
  assert.match(copy, /later customer choices are simulated/i);
  assert.match(copy, /including feature feedback/i);
  assert.match(copy, /did not include feature-by-feature use/i);
  assert.match(copy, /do not predict how those groups buy/i);
  assert.equal(customerDataDisclosure(null), "");
});

test("the report separates observed feature use from simulated outcomes", () => {
  const copy = customerDataDisclosure({
    recordCount: 12,
    fields: ["customer status", "recent activity", "feature use"],
    featureUsage: { observedRecordCount: 12, features: [{ feature: "Save pet health records", status: "available", usedCount: 6, notUsedCount: 6 }] },
  });
  assert.match(copy, /feature-use counts come from the uploaded records/i);
  assert.match(copy, /not whether they liked it/i);
  assert.doesNotMatch(copy, /did not include feature-by-feature use/i);
  assert.doesNotMatch(copy, /feature use from 12 customer records/i, "feature use is not described as shaping starting profiles");
});

test("the feature review can show observed usage without turning it into a simulation verdict", () => {
  const triage = planTriage({
    run: {
      population: { agents: [], segments: [] },
      events: [],
      findings: [],
      manifest: { customerData: { featureUsage: {
        observedRecordCount: 12,
        features: [{ feature: "Save pet health records", status: "available", usedCount: 6, notUsedCount: 6 }],
      } } },
    },
    brief: { currentPlan: "Save pet health records" },
  });
  const review = triage.planReview.current[0];
  assert.equal(review.observedUse.usedCount, 6);
  assert.equal(review.observedUse.observedRecordCount, 12);
  assert.match(review.observedUse.note, /does not show.*cause/i);
  assert.equal(review.verdict, "TEST BEFORE CUTTING", "observed use supplements but does not replace the simulation verdict");
  const actions = new Map(triage.actions.map((action) => [action.label, action]));
  assert.match(actions.get("KEEP TESTING").title, /Save pet health records/);
  assert.match(actions.get("KEEP TESTING").why, /uploaded records.*6 of 12 people used it/i);
  assert.match(actions.get("KEEP TESTING").next, /five real customers/i);
  assert.match(actions.get("DON'T CUT YET").why, /used each feature.*removed/i);
});

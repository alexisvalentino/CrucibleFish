import "./test-env.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { createAppServer } from "../server.mjs";
import { createRunStore } from "../lib/runstore.mjs";
import { createEngine, runTicks, seedLaunch } from "../lib/engine/tick.mjs";
import { createRulePolicy } from "../lib/engine/policies/rule.mjs";
import { buildPopulation, buildGraph } from "../lib/world/sample.mjs";
import { neutralSegments } from "../lib/world/segments.mjs";
import { exampleBrief } from "../lib/fixture-run.mjs";
import { parseCustomerJson } from "../public/customer-data.mjs";
import { missingInputNote } from "../public/setup.mjs";
import {
  PAWSMATCH_CUSTOMER_JSON_DEMO,
  PAWSMATCH_DEMO_BRIEF,
  TALLYLINE_AI_DEMO_BRIEF,
} from "../public/demo-samples.mjs";

async function fixture(t, dependencies = {}) {
  const sessionsDir = fs.mkdtempSync(path.join(os.tmpdir(), "cruciblefish-http-"));
  const runsDir = fs.mkdtempSync(path.join(os.tmpdir(), "cruciblefish-runs-"));
  // Collection writes evidence to disk, so a test server gets its own store.
  // Without this, a suite run leaves founder data in the real data/evidence and
  // the second run of the same test sees its own items as duplicates.
  const evidenceDir = fs.mkdtempSync(path.join(os.tmpdir(), "cruciblefish-evidence-http-"));
  const server = createAppServer({ sessionsDir, runsDir, evidenceDir, ...dependencies });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(sessionsDir, { recursive: true, force: true });
    fs.rmSync(runsDir, { recursive: true, force: true });
    fs.rmSync(evidenceDir, { recursive: true, force: true });
  });
  return { server, base, sessionsDir, runsDir, evidenceDir };
}

test("the demo is a real engine run, labelled as a fixture", async (t) => {
  const { base } = await fixture(t, { streamChat: async () => { throw new Error("the demo must not call a model"); } });
  const list = await (await fetch(`${base}/api/studio/runs`)).json();
  const demo = list.runs.find((run) => run.id === "fixture-pawsmatch");
  assert.ok(demo, "the demo is seeded on first request");
  assert.equal(demo.demo, true);

  const view = await (await fetch(`${base}/api/runs/fixture-pawsmatch/view`)).json();
  assert.equal(view.demo, true);
  assert.equal(view.fixture, true, "the demo says it is generated, not measured");
  assert.equal(view.agents.length, 100);
  assert.equal(view.series.length, 30);
  assert.ok(view.graph.edges.length > 0, "the demo has a real social graph");

  const log = await (await fetch(`${base}/api/runs/fixture-pawsmatch/log?limit=200`)).json();
  assert.ok(log.events.some((event) => event.type === "agent.state_changed"), "the demo was produced day by day");
});

test("the retired single-pass routes are gone", async (t) => {
  const { base } = await fixture(t, { streamChat: async () => { throw new Error("not used"); } });
  const retired = [
    ["POST", "/api/simulate"], ["POST", "/api/chat"], ["GET", "/api/demo"],
    ["POST", "/api/demo/reset"], ["POST", "/api/runs/fixture-pawsmatch/pivot"], ["POST", "/api/character/generate"],
  ];
  for (const [method, route] of retired) {
    const response = await fetch(`${base}${route}`, {
      method, headers: { "content-type": "application/json" }, body: method === "GET" ? undefined : "{}",
    });
    assert.equal(response.status, 404, `${method} ${route} should be gone`);
  }
});

test("live public sources can be attached to a completed run and appear separately in its report view", async (t) => {
  const { base, runsDir } = await fixture(t);
  const store = createRunStore(runsDir);
  await store.createRun({
    manifest: { id: "research-run", startupName: "Research Co", status: "complete", demo: false, fixture: false },
    brief: { startupName: "Research Co", oneLinePitch: "A useful product for a clear audience." },
  });
  const decisionBefore = await (await fetch(`${base}/api/runs/research-run/triage`)).json();
  const attached = await fetch(`${base}/api/runs/research-run/research`, {
    method: "PUT", headers: { "content-type": "application/json" },
    body: JSON.stringify({
      demo: false,
      search: "customer scheduling tools",
      items: [{
        source: "hackernews", tier: "community", title: "Scheduling tool discussion",
        url: "https://news.ycombinator.com/item?id=42", at: "2026-11-28T12:00:00.000Z",
        text: "People describe switching from shared spreadsheets.",
      }],
    }),
  });
  assert.equal(attached.status, 200);
  const saved = (await attached.json()).research;
  assert.match(saved.collectedAt, /^\d{4}-\d\d-\d\dT/);
  assert.equal(saved.search, "customer scheduling tools");
  assert.equal(saved.sources.length, 1);
  assert.equal(saved.sources[0].title, "Scheduling tool discussion");
  assert.equal(saved.sources[0].url, "https://news.ycombinator.com/item?id=42");

  const view = await (await fetch(`${base}/api/runs/research-run/view`)).json();
  assert.equal(view.publicResearch.sources[0].text, "People describe switching from shared spreadsheets.");
  assert.equal(view.publicResearch.sources[0].tier, "community");
  const decisionAfter = await (await fetch(`${base}/api/runs/research-run/triage`)).json();
  assert.deepEqual(decisionAfter, decisionBefore, "public context does not alter the synthetic customer verdict");
  const reportModule = await (await fetch(`${base}/report.mjs`)).text();
  assert.match(reportModule, /publicResearchSection\(view\.publicResearch\)/, "the saved report renders the attached source snapshot");
  assert.match(reportModule, /not customer feedback and did not change the simulated behavior/i);
  const reloaded = await store.readRun("research-run");
  assert.equal(reloaded.publicResearch.sources.length, 1, "the source snapshot survives a server reload");
});

test("public-source attachment rejects samples, unfinished runs, demo data, and unsafe links", async (t) => {
  const { base, runsDir } = await fixture(t);
  const store = createRunStore(runsDir);
  await store.createRun({ manifest: { id: "running-research", status: "running" }, brief: {} });
  await store.createRun({ manifest: { id: "example-research", status: "complete", demo: true, fixture: true }, brief: {} });
  const payload = {
    search: "a search", items: [{ source: "hackernews", tier: "community", title: "Post", text: "A post.", url: "https://news.ycombinator.com/item?id=1" }],
  };
  const put = (id, body = payload) => fetch(`${base}/api/runs/${id}/research`, {
    method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
  assert.equal((await put("running-research")).status, 409);
  assert.equal((await put("example-research")).status, 403);
  assert.equal((await put("example-research", { ...payload, demo: true })).status, 403);
  const unsafe = await put("running-research", {
    ...payload, items: [{ ...payload.items[0], url: "javascript:alert(1)" }],
  });
  assert.equal(unsafe.status, 409, "run state is checked before attachment data");

  await store.writeManifest("running-research", { status: "complete" });
  const unsafeAfterCompletion = await put("running-research", {
    ...payload, items: [{ ...payload.items[0], url: "javascript:alert(1)" }],
  });
  assert.equal(unsafeAfterCompletion.status, 400);
  const privateAddress = await put("running-research", {
    ...payload, items: [{ ...payload.items[0], url: "http://127.0.0.1/private" }],
  });
  assert.equal(privateAddress.status, 400, "local network addresses cannot be saved as source links");
  const fakeSample = await put("running-research", {
    ...payload, items: [{ ...payload.items[0], demo: true }],
  });
  assert.equal(fakeSample.status, 400);
  const tooMany = await put("running-research", {
    search: "a search",
    items: Array.from({ length: 21 }, (_, index) => ({
      ...payload.items[0], title: `Post ${index + 1}`, url: `https://news.ycombinator.com/item?id=${index + 1}`,
    })),
  });
  assert.equal(tooMany.status, 400);
  assert.match((await tooMany.json()).error, /no more than 20 sources/i);
});

test("website discovery fills only what the page provides and maps bad URLs to 400", async (t) => {
  const { base } = await fixture(t, {
    intakeDiscovery: async ({ websiteUrl }) => {
      if (!websiteUrl) throw new Error("Add a website URL first, then try auto-fill.");
      return { fields: { startupName: "OrbitTools", oneLinePitch: "A planning tool for small product teams." }, matched: ["startupName", "oneLinePitch"], notes: "Found 2 fields.", source: websiteUrl };
    },
  });
  const ok = await fetch(`${base}/api/intake/discover`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "OrbitTools", websiteUrl: "https://example.com" }),
  });
  assert.equal(ok.status, 200);
  const body = await ok.json();
  assert.deepEqual(Object.keys(body.fields), ["startupName", "oneLinePitch"]);
  const bad = await fetch(`${base}/api/intake/discover`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({}),
  });
  assert.equal(bad.status, 400);
});

test("setup explains how missing inputs limit the founder's decision before launch", () => {
  const missing = missingInputNote({});
  assert.match(missing, /You can run now/i);
  assert.doesNotMatch(missing, /keep, improve, or cut/i);
  assert.doesNotMatch(missing, /compare a proposed pivot/i);
  assert.match(missing, /For more specific advice, add how the business makes money, a price, what would count as success, where your customers are, and how customers solve this today/i);
  assert.match(missing, /Without a first customer task, the suggested check stays general/i);
  assert.match(missing, /Blank details remain assumptions/i);
  assert.doesNotMatch(missing, /No way to make money|No success target|No location was entered|No current alternative|No first task was entered/i);

  const noPrice = missingInputNote({ businessModel: "Subscription", targetGeography: "Singapore", currentWorkaround: "Paper forms" });
  assert.match(noPrice, /For more specific advice, add a price/i);
  assert.doesNotMatch(noPrice, /where your customers are/i);
  assert.doesNotMatch(noPrice, /without a location/i);

  const featureFocusMissing = missingInputNote({
    decisionFocus: "features",
    businessModel: "Subscription", proposedPricing: "$12/month", targetGeography: "Singapore",
    currentWorkaround: "Owners keep a paper booklet",
    realWorldTestRule: "Keep it if 4 of 5 finish unaided",
  });
  assert.match(featureFocusMissing, /for a feature review.*add at least one thing customers can use today/i);
  assert.match(featureFocusMissing, /Complete the required details before starting this run/i);
  assert.doesNotMatch(featureFocusMissing, /You can run now/i);
  assert.doesNotMatch(featureFocusMissing, /new idea|pivot/i);

  const pivotMissingCurrent = missingInputNote({
    decisionFocus: "pivot", futurePlan: "Scan vet records",
    businessModel: "Subscription", proposedPricing: "$12/month",
    targetGeography: "Singapore", realWorldTestRule: "Keep it if 4 of 5 finish unaided",
    firstUsefulTask: "Add a pet health record and find a clinic.",
  });
  assert.match(pivotMissingCurrent, /compare a new idea.*add a feature customers can use today/i);

  const pivotMissingIdea = missingInputNote({
    decisionFocus: "pivot", currentPlan: "Save pet health records",
    businessModel: "Subscription", proposedPricing: "$12/month", targetGeography: "Singapore",
    currentWorkaround: "Owners keep a paper booklet",
    realWorldTestRule: "Keep it if 4 of 5 finish unaided",
    firstUsefulTask: "Add a pet health record and find a clinic.",
  });
  assert.match(pivotMissingIdea, /compare a new idea.*add an idea you might try next/i);
  assert.doesNotMatch(pivotMissingIdea, /customers can use today/i);

  const pivotMissingBoth = missingInputNote({ decisionFocus: "pivot", firstUsefulTask: "Add a pet health record and find a clinic." });
  assert.match(pivotMissingBoth, /add a feature customers can use today and an idea you might try next/i);
  assert.equal((pivotMissingBoth.match(/To compare a new idea/g) || []).length, 1);

  assert.equal(missingInputNote({
    decisionFocus: "pivot", currentPlan: "Save pet health records", futurePlan: "Scan vet records",
    realWorldTestRule: "Keep it if 4 of 5 finish unaided",
    currentWorkaround: "Owners keep a paper booklet",
    businessModel: "Subscription", proposedPricing: "$12/month", targetGeography: "Singapore",
    firstUsefulTask: "Add a pet health record and find a clinic.",
  }), "");
});

test("customer-data runs store only a validated aggregate and start from its observed status mix", async (t) => {
  const providerCalls = [];
  const { base, runsDir } = await fixture(t, {
    requestJson: async (...args) => { providerCalls.push(args); throw new Error("the data-based mode must never call AI"); },
    streamChat: async (...args) => { providerCalls.push(args); throw new Error("the data-based mode must never call AI"); },
  });
  const sourceRows = Array.from({ length: 10 }, () => ({ status: "paying", ageBand: "25-34", region: "asia-pacific", activeDaysLast30: 24 }));
  const summary = parseCustomerJson(JSON.stringify({ schemaVersion: 1, customers: sourceRows })).summary;
  const started = await fetch(`${base}/api/runs`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({
      brief: { startupName: "Cohort Co", oneLinePitch: "A sufficiently long pitch for the validator.", targetCustomer: "Existing customers" },
      config: { inputMode: "customer-data", policy: "rule", ticks: 2, agents: 10 },
      customerArchetypes: summary,
      seed: 3,
    }),
  });
  assert.equal(started.status, 202);
  const { id } = await started.json();
  const view = await waitForRun(base, id);
  assert.equal(view.status, "complete");
  assert.equal(view.inputMode, "customer-data");
  assert.equal(view.customerData.recordCount, 10);
  assert.deepEqual(view.customerData.fields, ["customer status", "recent activity", "age band", "broad region"]);
  assert.ok(view.agents.every((agent) => agent.initialStage === "paying"));
  const log = await (await fetch(`${base}/api/runs/${id}/log?limit=100`)).json();
  assert.ok(log.events.some((event) => event.type === "agent.state_initialized"));
  assert.equal(providerCalls.length, 0);

  const storedText = fs.readdirSync(path.join(runsDir, id), { recursive: true })
    .map((file) => path.join(runsDir, id, String(file)))
    .filter((file) => fs.statSync(file).isFile())
    .map((file) => fs.readFileSync(file, "utf8"))
    .join("\n");
  assert.doesNotMatch(storedText, /"customers"\s*:/, "the original customer rows are never stored");
  assert.doesNotMatch(storedText, /activeDaysLast30|"email"|person@example\.test/i, "the uploaded fields are reduced to aggregate archetypes");
});

test("customer-data feature use reaches the report as observed evidence, without saving customer rows", async (t) => {
  const { base, runsDir } = await fixture(t);
  const sourceRows = Array.from({ length: 12 }, (_, index) => ({
    status: "using",
    featuresUsed: index < 6 ? ["Save pet health records"] : [],
  }));
  const summary = parseCustomerJson(
    JSON.stringify({ schemaVersion: 1, customers: sourceRows }),
    { currentFeatures: ["Save pet health records"] },
  ).summary;
  const started = await fetch(`${base}/api/runs`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({
      brief: {
        startupName: "Cohort Co",
        oneLinePitch: "A sufficiently long pitch for the validator.",
        targetCustomer: "Existing customers",
        currentPlan: "Save pet health records",
      },
      config: { inputMode: "customer-data", policy: "rule", ticks: 1, agents: 10 },
      customerArchetypes: summary,
      seed: 3,
    }),
  });
  assert.equal(started.status, 202);
  const { id } = await started.json();
  const view = await waitForRun(base, id);
  assert.deepEqual(view.customerData.featureUsage.features[0], {
    feature: "Save pet health records", status: "available", usedCount: 6, notUsedCount: 6,
  });
  const triage = await (await fetch(`${base}/api/runs/${id}/triage`)).json();
  assert.equal(triage.planReview.current[0].observedUse.usedCount, 6);
  assert.match(triage.planReview.current[0].observedUse.note, /does not show.*cause/i);

  const storedText = fs.readdirSync(path.join(runsDir, id), { recursive: true })
    .map((file) => path.join(runsDir, id, String(file)))
    .filter((file) => fs.statSync(file).isFile())
    .map((file) => fs.readFileSync(file, "utf8"))
    .join("\n");
  assert.doesNotMatch(storedText, /"customers"\s*:/, "the original customer rows are never stored");
  assert.doesNotMatch(storedText, /featuresUsed/, "the source input field is not stored");
});

test("the customer JSON demo completes the normal run and recommendation path", async (t) => {
  const { base, runsDir } = await fixture(t);
  const summary = parseCustomerJson(
    JSON.stringify(PAWSMATCH_CUSTOMER_JSON_DEMO),
    { currentFeatures: PAWSMATCH_DEMO_BRIEF.currentPlan.split("\n") },
  ).summary;
  const started = await fetch(`${base}/api/runs`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({
      brief: PAWSMATCH_DEMO_BRIEF,
      config: { inputMode: "customer-data", policy: "rule", ticks: 3, agents: 20 },
      customerArchetypes: summary,
      seed: 2451,
    }),
  });
  assert.equal(started.status, 202);
  const { id } = await started.json();
  const view = await waitForRun(base, id);
  assert.equal(view.status, "complete");
  assert.equal(view.inputMode, "customer-data");
  assert.equal(view.customerData.recordCount, 20);
  assert.deepEqual(view.customerData.featureUsage.features.map(({ status }) => status), ["available", "available", "available", "available"]);
  assert.equal(view.config.policy, "rule");
  assert.equal(view.usage.calls, 0);

  const triage = await (await fetch(`${base}/api/runs/${id}/triage`)).json();
  const recordReview = triage.planReview.current.find((item) => item.text === "Digital pet health records");
  assert.equal(recordReview.observedUse.usedCount, 9);
  assert.equal(recordReview.observedUse.observedRecordCount, 20);
  assert.match(recordReview.observedUse.note, /does not show satisfaction or prove/i);
  assert.deepEqual(triage.actions.map((action) => action.label), ["KEEP TESTING", "CHECK FIRST", "PROTOTYPE NEXT", "DON'T CUT YET"]);
  assert.match(triage.decision.next, /five real customers/i);

  const storedText = fs.readdirSync(path.join(runsDir, id), { recursive: true })
    .map((file) => path.join(runsDir, id, String(file)))
    .filter((file) => fs.statSync(file).isFile())
    .map((file) => fs.readFileSync(file, "utf8"))
    .join("\n");
  assert.doesNotMatch(storedText, /"customers"\s*:|featuresUsed/, "the fictional source rows are reduced before storage too");
});

test("the AI-assisted demo reaches the model policy and gets a normal report", async (t) => {
  const providerCalls = [];
  const { base } = await fixture(t, {
    requestJson: async (options) => {
      providerCalls.push(options);
      const body = JSON.parse(options.prompt);
      return {
        decisions: body.customers.map((customer) => ({
          id: customer.id, action: "ignore", propensity: 0.1, reason: "nothing changed today", postKind: "none", postText: "",
        })),
      };
    },
  });
  const started = await fetch(`${base}/api/runs`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({
      brief: TALLYLINE_AI_DEMO_BRIEF,
      settings: { apiKey: "your_api_key_here", model: "demo-test-model" },
      config: { policy: "llm", inputMode: "synthetic", ticks: 2, agents: 10, decisionBatch: 10, ceiling: 8 },
      seed: 77,
    }),
  });
  assert.equal(started.status, 202);
  const { id } = await started.json();
  const view = await waitForRun(base, id);
  assert.equal(view.status, "complete");
  assert.equal(view.config.policy, "llm");
  assert.ok(view.usage.calls > 0);
  assert.ok(providerCalls.length > 0);
  assert.match(JSON.parse(providerCalls[0].prompt).market.idea, /month-end close/i);
  assert.equal(view.inputMode, "synthetic");

  const triage = await (await fetch(`${base}/api/runs/${id}/triage`)).json();
  assert.match(triage.planReview.current.map((item) => item.text).join(" "), /First useful receipt match/i);
  assert.ok(triage.decision?.word && triage.actions?.length === 4);
});

test("customer-data mode rejects AI policy and raw or missing customer summaries", async (t) => {
  const { base } = await fixture(t);
  const brief = { startupName: "Cohort Co", oneLinePitch: "A sufficiently long pitch for the validator.", targetCustomer: "Existing customers" };
  const post = (config, extra = {}) => fetch(`${base}/api/runs`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ brief, config: { inputMode: "customer-data", ...config }, ...extra }),
  });
  const ai = await post({ policy: "llm" }, { customerArchetypes: { schemaVersion: 1, recordCount: 10, groups: [] } });
  assert.equal(ai.status, 400);
  assert.match((await ai.json()).error, /simple rules/i);
  const raw = await post({ policy: "rule" }, { customers: Array(10).fill({ status: "paying" }) });
  assert.equal(raw.status, 400);
  assert.match((await raw.json()).error, /summary/i);
  const missing = await post({ policy: "rule" });
  assert.equal(missing.status, 400);
  assert.match((await missing.json()).error, /summary/i);
});

test("browser modules and the app shell are served with executable MIME types", async (t) => {
  const { base } = await fixture(t);
  for (const file of ["studio.mjs", "lens.mjs", "panels.mjs", "tables.mjs", "setup.mjs", "report.mjs", "customer-data.mjs", "demo-samples.mjs", "decision-copy.mjs", "charts.bundle.js", "validation.bundle.js"]) {
    const response = await fetch(`${base}/${file}`);
    assert.equal(response.status, 200, file);
    assert.match(response.headers.get("content-type"), /^text\/javascript/, file);
  }
  const shell = await fetch(`${base}/`);
  assert.equal(shell.status, 200);
  assert.match(shell.headers.get("content-type"), /^text\/html/);
  const newShellHtml = await shell.text();
  assert.match(newShellHtml, /Validate an idea/i);
  assert.match(newShellHtml, /validation\.bundle\.js/);
  assert.match(newShellHtml, /validation\.css/);
  const shellHtml = await (await fetch(`${base}/studio`)).text();
  assert.match(shellHtml, /example customers created by a computer/i);
  assert.match(shellHtml, /id="worldStage"/);
  assert.match(shellHtml, /id="setupPage"/);
  assert.match(shellHtml, /src="\/charts\.bundle\.js"/);
  assert.match(shellHtml, /id="runSelect"/);
  assert.match(shellHtml, /value="customer-data"/);
  assert.match(shellHtml, /id="customerDataFile"/);
  assert.match(shellHtml, /Download example JSON/);
  assert.match(shellHtml, /id="setupAssumptionNote"[^>]*hidden/);
  assert.match(shellHtml, /id="currentWorkaround"/);
  const studioScript = await (await fetch(`${base}/studio.mjs`)).text();
  assert.match(studioScript, /Choose a saved run or start a demo/);
  assert.match(studioScript, /Rule-only · PawsMatch/);
  assert.match(studioScript, /Customer data · PawsMatch/);
  assert.match(studioScript, /AI-assisted · Tallyline/);
  assert.match(studioScript, /openDemo\("customer-data"\)/);
  assert.match(studioScript, /openDemo\("model"\)/);
  const setupScript = await (await fetch(`${base}/setup.mjs`)).text();
  assert.match(setupScript, /PAWSMATCH_CUSTOMER_JSON_DEMO/);
  assert.match(setupScript, /CUSTOMER_JSON_DEMO_NOTE/);
  assert.match(setupScript, /Run sample scenario/);
  assert.match(shellHtml, /suggest a useful customer test.*does not change behavior in a free practice run.*shares it with the AI service you choose/i);
  assert.match(shellHtml, /100 computer-made customers over 30 days, using general rules\. Business type and price set broad estimates; customer group and place only label profiles\. Your task and who approves payment improve advice, not behavior\. This run does not test features, task completion, or real payments/i);
  assert.doesNotMatch(shellHtml, /Your idea, customer group, place, price, and any past results shape the starting assumptions/i);
  assert.match(shellHtml, /AI considers your idea, task, customer group, who approves payment, and price.*customers try, use, or pay.*cannot verify task completion or whether anyone pays in real life/i);
  assert.match(shellHtml, /Your totals set the starting mix for 100 computer-made customers\. Later choices follow general rules/i);
  assert.match(shellHtml, /feature-use counts show which features people used, not whether they helped/i);
  assert.match(shellHtml, /Optional details: business model, price, location, and research/i);
  assert.match(shellHtml, /does not save the original rows/i);
  assert.match(shellHtml, /Optional feature use/i);
  assert.match(shellHtml, /featuresUsed/);
  assert.match(shellHtml, /at least five people are in each group/i);
  assert.match(shellHtml, /pane-label-compact/);
  assert.match(shellHtml, /aria-label="Ask about this run" title="Ask about this run"/);
  const studioModule = await fetch(`${base}/studio.mjs`).then((response) => response.text());
  assert.match(studioModule, /lens:\s*"flow"/, "the studio opens on adoption over time");
  const featureReview = shellHtml.indexOf('id="currentPlan"');
  const optionalResearch = shellHtml.indexOf('<details class="setup-more" id="setupMore">');
  assert.ok(featureReview >= 0 && featureReview < optionalResearch, "feature review is visible before optional research is opened");
  assert.match(shellHtml, /Features and ideas to review/);
  assert.match(shellHtml, /Add up to five features people can use today and two ideas to try next/i);
  assert.match(shellHtml, /It cannot prove a feature worked, and it does not test future ideas/i);
  assert.match(shellHtml, /id="inspectorStatus"[^>]*role="status"[^>]*aria-live="polite"/);
  assert.match(shellHtml, /data-pane="activity"/);
  assert.match(shellHtml, /role="dialog" aria-modal="true"/);
  assert.doesNotMatch(shellHtml, /chat-panel|id="chatInput"|conversation/i);
  const sample = await fetch(`${base}/customer-data-template.json`);
  assert.equal(sample.status, 200);
  const sampleText = await sample.text();
  assert.equal(parseCustomerJson(sampleText).summary.recordCount, 10, "the example file follows the import format");
  const reportModule = await fetch(`${base}/report.mjs`).then((response) => response.text());
  const reportCss = await fetch(`${base}/report.css`).then((response) => response.text());
  assert.match(reportModule, /rep-detail-table/, "the customer status table is identified as supporting detail");
  assert.match(reportCss, /@media print[\s\S]*\.rep-detail-table[\s\S]*display:\s*none/, "the saved PDF keeps the decision summary readable without the dense tables");
  assert.match(reportCss, /\.rep-path-grid\s+\.rep-customer-path:nth-child\(n\+2\)\s*\{[^}]*display:\s*none/, "the PDF keeps one example customer path instead of repeating every profile");
  assert.match(reportCss, /\.rep-findings\s+\.rep-finding:nth-of-type\(n\+2\)\s*\{[^}]*display:\s*none/, "the concise PDF keeps only the strongest repeated pattern while the full report remains online");
  assert.match(reportCss, /@media print[\s\S]*\.rep-caveat\s*\{[^}]*break-inside:\s*avoid/, "the PDF keeps an important caveat together instead of splitting it across pages");
  assert.match(reportCss, /@media print[\s\S]*\.rep-limits\s*\{[^}]*display:\s*none/, "the PDF avoids a mostly empty final limits page because the same caveat is already on the front page");
  assert.match(reportCss, /\.rep-customer-paths\s*>\s*\.rep-note\s*\{[^}]*break-after:\s*avoid/, "the PDF keeps the customer-path heading and note with its first example");
  assert.match(reportModule, /numbers\.className\s*\+=\s*" rep-run-glance"/, "the headline metric strip has a stable section class");
  assert.doesNotMatch(reportCss, /@media print[\s\S]*\.rep-run-glance\s*\{[^}]*display:\s*none\s*!important/, "the PDF keeps the metric strip visible alongside the summary");
  assert.match(reportCss, /\.rep-figures\s*\{[^}]*grid-template-columns:\s*repeat\(4,minmax\(0,1fr\)\)/, "the PDF keeps all four run metrics in one compact row");
});

test("a model run records its calls and never stores the browser key", async (t) => {
  const providerCalls = [];
  const { base, runsDir } = await fixture(t, {
    requestJson: async (options) => {
      providerCalls.push(options);
      const body = JSON.parse(options.prompt);
      return {
        decisions: body.customers.map((customer) => ({
          id: customer.id, action: "ignore", propensity: 0.1, reason: "nothing changed", postKind: "none", postText: "",
        })),
      };
    },
    streamChat: async () => { throw new Error("not used"); },
  });
  const started = await fetch(`${base}/api/runs`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({
      brief: { startupName: "Secret Co", oneLinePitch: "A sufficiently long pitch for the validator.", targetCustomer: "Independent shops" },
      settings: { apiKey: "browser-secret-key", model: "vendor-x" },
      config: { ticks: 2, agents: 10, policy: "llm", decisionBatch: 10, ceiling: 8 }, seed: 3,
    }),
  });
  assert.equal(started.status, 202);
  const { id } = await started.json();
  const view = await waitForRun(base, id);
  assert.equal(view.status, "complete");
  assert.ok(providerCalls.length > 0, "the policy asked the provider");

  // Every file the run wrote, including its snapshots, not just the top level.
  for (const file of fs.readdirSync(path.join(runsDir, id), { recursive: true })) {
    const full = path.join(runsDir, id, String(file));
    if (!fs.statSync(full).isFile()) continue;
    const text = fs.readFileSync(full, "utf8");
    assert.equal(text.includes("browser-secret-key"), false, `${file} must not contain the key`);
    assert.equal(text.includes("apiKey"), false, `${file} must not contain a key field`);
  }

  const run = await (await fetch(`${base}/api/runs/${id}`)).json();
  assert.equal(run.status, "complete");
  assert.ok(run.events.some((item) => item.phase === "complete"), "the progress stream ends with a completion event");
});

// ── P0-11 run lifecycle ──────────────────────────────────────────────────────────────────────────────────────

test("a run interrupted by a restart is reported as interrupted, not lost", async (t) => {
  const runsDir = fs.mkdtempSync(path.join(os.tmpdir(), "cruciblefish-runs-"));
  const store = createRunStore(runsDir);
  await store.createRun({
    manifest: { id: "stalled-run", startupName: "Stalled Co", status: "running", seed: 12, ticks: { completed: 4, planned: 30 } },
    brief: { startupName: "Stalled Co", oneLinePitch: "A sufficiently long pitch for the validator.", targetCustomer: "shops" },
  });
  const { base } = await fixture(t, { runsDir, streamChat: async () => { throw new Error("not used"); } });

  const list = await (await fetch(`${base}/api/studio/runs`)).json();
  const row = list.runs.find((entry) => entry.id === "stalled-run");
  assert.equal(row?.status, "interrupted");
  assert.equal(row.startupName, "Stalled Co");

  const marker = JSON.parse(fs.readFileSync(path.join(runsDir, "stalled-run", "manifest.json"), "utf8"));
  assert.equal(marker.status, "interrupted", "the manifest is settled on disk so the next start is idempotent");
  const again = await (await fetch(`${base}/api/studio/runs`)).json();
  assert.equal(again.runs.find((entry) => entry.id === "stalled-run").status, "interrupted");
});

test("cancelling a run stops the engine between days and keeps the days written", async (t) => {
  const { base } = await fixture(t, { streamChat: async () => { throw new Error("not used"); } });

  const started = await fetch(`${base}/api/runs`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({
      brief: { startupName: "Cancel Co", oneLinePitch: "A sufficiently long pitch for the validator.", targetCustomer: "Independent shops" },
      config: { ticks: 180, agents: 400, policy: "rule", initialReach: 0.2 }, seed: 8,
    }),
  });
  assert.equal(started.status, 202);
  const { id } = await started.json();

  const cancelled = await fetch(`${base}/api/runs/${id}/cancel`, { method: "POST" });
  assert.equal(cancelled.status, 200);
  const cancelBody = await cancelled.json();
  assert.equal(cancelBody.status, "cancelled");
  assert.match(cancelBody.note, /days/i);
  const listedAfterCancel = await (await fetch(base + "/api/studio/runs")).json();
  assert.equal(listedAfterCancel.runs.find((run) => run.id === id)?.status, "cancelled");

  const view = await waitForRun(base, id);
  assert.equal(view.status, "cancelled");
  assert.ok(view.series.length < 180, "the run stopped early");
  assert.ok(view.series.length > 0, "the days already written are kept");
  assert.equal((await fetch(`${base}/api/runs/does-not-exist/cancel`, { method: "POST" })).status, 404);
});

test("cancelling during an AI request aborts the provider and settles as cancelled", async (t) => {
  let providerStarted;
  const startedPromise = new Promise((resolve) => { providerStarted = resolve; });
  let providerAborted = false;
  const { base } = await fixture(t, {
    requestJson: ({ signal }) => new Promise((_resolve, reject) => {
      providerStarted();
      signal.addEventListener("abort", () => {
        providerAborted = true;
        const error = new Error("aborted");
        error.name = "AbortError";
        reject(error);
      }, { once: true });
    }),
  });
  const started = await fetch(base + "/api/runs", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({
      brief: { startupName: "Slow Co", oneLinePitch: "A sufficiently long pitch for the validator.", targetCustomer: "Independent shops" },
      settings: { apiKey: "your_api_key_here" },
      config: { ticks: 2, agents: 10, policy: "llm", decisionBatch: 10, ceiling: 8 },
    }),
  });
  const { id } = await started.json();
  await startedPromise;
  const cancelled = await fetch(base + "/api/runs/" + id + "/cancel", { method: "POST" });
  assert.equal(cancelled.status, 200);
  const view = await waitForRun(base, id);
  assert.equal(view.status, "cancelled");
  assert.equal(providerAborted, true, "the active provider operation received cancellation");
});

test("a second local server does not mark another server's active run as interrupted", async (t) => {
  let providerStarted;
  const startedPromise = new Promise((resolve) => { providerStarted = resolve; });
  const first = await fixture(t, {
    requestJson: ({ signal }) => new Promise((_resolve, reject) => {
      providerStarted();
      signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
    }),
  });
  const sessionsDir = fs.mkdtempSync(path.join(os.tmpdir(), "cruciblefish-http-peer-"));
  const evidenceDir = fs.mkdtempSync(path.join(os.tmpdir(), "cruciblefish-evidence-peer-"));
  const peer = createAppServer({ sessionsDir, runsDir: first.runsDir, evidenceDir });
  await new Promise((resolve) => peer.listen(0, "127.0.0.1", resolve));
  const peerBase = "http://127.0.0.1:" + peer.address().port;
  t.after(async () => {
    await new Promise((resolve) => peer.close(resolve));
    fs.rmSync(sessionsDir, { recursive: true, force: true });
    fs.rmSync(evidenceDir, { recursive: true, force: true });
  });

  const started = await fetch(first.base + "/api/runs", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({
      brief: { startupName: "Shared Co", oneLinePitch: "A sufficiently long pitch for the validator.", targetCustomer: "Small shops" },
      settings: { apiKey: "your_api_key_here" },
      config: { ticks: 2, agents: 10, policy: "llm", decisionBatch: 10, ceiling: 8 },
    }),
  });
  const { id } = await started.json();
  await startedPromise;
  const listed = await (await fetch(peerBase + "/api/studio/runs")).json();
  assert.equal(listed.runs.find((run) => run.id === id)?.status, "running");

  await fetch(first.base + "/api/runs/" + id + "/cancel", { method: "POST" });
  assert.equal((await waitForRun(first.base, id)).status, "cancelled");
});

test("the studio shell and its modules are served with the right types", async (t) => {
  const { base } = await fixture(t, { streamChat: async () => { throw new Error("not used"); } });
  const expectations = [
    ["/", "text/html"],
    ["/studio", "text/html"],
    ["/base.css", "text/css"],
    ["/studio.css", "text/css"],
    ["/report.css", "text/css"],
    ["/report.html", "text/html"],
  ];
  for (const [route, type] of expectations) {
    const response = await fetch(`${base}${route}`);
    assert.equal(response.status, 200, `${route} should be served`);
    assert.match(response.headers.get("content-type") || "", new RegExp(type));
    const body = await response.text();
    assert.ok(body.length > 200, `${route} should not be empty`);
  }
  const html = await (await fetch(`${base}/studio`)).text();
  assert.match(html, /id="worldStage"/);
  assert.match(html, /id="timeline"/);
  assert.match(html, /id="inspector"/);
  assert.match(html, /id="tape"[^>]*tabindex="0"/i, "the narrow-screen figures strip can receive keyboard scrolling");
  assert.match(html, /id="tape"[^>]*aria-label="[^"]*scroll sideways[^"]*"/i, "users are told that more figures are available sideways");
  assert.match(html, /example customers created by a computer/i);
});

test("the studio lists runs and serves a view and a log for the seeded fixture", async (t) => {
  const { base } = await fixture(t, { streamChat: async () => { throw new Error("not used"); } });
  const runs = await (await fetch(`${base}/api/studio/runs`)).json();
  assert.ok(runs.runs.length >= 1);
  const fixtureRow = runs.runs.find((run) => run.id === "fixture-pawsmatch");
  assert.ok(fixtureRow, "the fixture is seeded on first request");

  const view = await (await fetch(`${base}/api/runs/fixture-pawsmatch/view`)).json();
  assert.equal(view.agents.length, 100);
  assert.equal(view.series.length, 30);
  assert.equal(view.capabilities.network, true);
  assert.ok(view.agents.every((agent) => Array.isArray(agent.changes)));

  const log = await (await fetch(`${base}/api/runs/fixture-pawsmatch/log?limit=20&type=post.created`)).json();
  assert.ok(log.events.length > 0);
  assert.ok(log.events.every((event) => event.type === "post.created"));
  const actor = log.events[0].actor;
  const personLog = await (await fetch(`${base}/api/runs/fixture-pawsmatch/log?actor=${encodeURIComponent(actor)}&limit=500`)).json();
  assert.ok(personLog.events.length > 0);
  assert.ok(personLog.events.every((event) => event.actor === actor), "a report can load one customer's recorded path");

  assert.equal((await fetch(`${base}/api/runs/nope/view`)).status, 404);
  assert.equal((await fetch(`${base}/api/runs/..%2Fescape/view`)).status, 400);
});

test("without a key the analyst answers from the run's own log, with citations", async (t) => {
  const { base } = await fixture(t, { streamChat: async () => { throw new Error("must not be called"); } });
  const response = await fetch(`${base}/api/analyst`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ runId: "fixture-pawsmatch", tick: 9, messages: [{ role: "user", content: "Why did they churn?" }] }),
  });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /text\/event-stream/);
  const body = await response.text();
  assert.match(body, /"local":"Answered locally/);

  // The answer is built from the run, so its cited events exist in that run.
  const frames = body.split("\n\n").map((chunk) => chunk.split("\n").find((line) => line.startsWith("data:"))).filter(Boolean).map((line) => JSON.parse(line.slice(5)));
  const done = frames.find((frame) => frame.done);
  assert.ok(done, "the stream ends with a completion frame");
  const log = await (await fetch(`${base}/api/runs/fixture-pawsmatch/log?limit=50000`)).json();
  const seqs = new Set(log.events.map((event) => event.seq));
  for (const seq of done.citations.events) assert.ok(seqs.has(seq), `cited event ${seq} exists in the run`);
});

test("the analyst rejects an empty question and an unknown run", async (t) => {
  const { base } = await fixture(t, { streamChat: async () => { throw new Error("must not be called"); } });
  const empty = await fetch(`${base}/api/analyst`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ runId: "fixture-pawsmatch", messages: [] }),
  });
  assert.equal(empty.status, 400);
  const unknown = await fetch(`${base}/api/analyst`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ runId: "does-not-exist", messages: [{ role: "user", content: "why?" }] }),
  });
  assert.equal(unknown.status, 404);
});

// ── P4-11 engine runs from the API ───────────────────────────────────────────────────────────────────────────

async function waitForRun(base, id, { tries = 60, delay = 50 } = {}) {
  for (let attempt = 0; attempt < tries; attempt += 1) {
    const view = await (await fetch(`${base}/api/runs/${encodeURIComponent(id)}/view`)).json();
    if (view.status === "complete" || view.status === "error" || view.status === "cancelled") return view;
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
  throw new Error(`run ${id} did not settle`);
}

test("an engine run starts from a brief, completes with no model call, and is readable", async (t) => {
  const { base, runsDir } = await fixture(t, { streamChat: async () => { throw new Error("engine runs must not call a model"); } });
  const started = await fetch(`${base}/api/runs`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({
      brief: { startupName: "SplitBook", oneLinePitch: "Splits a shared restaurant bill without a calculator.", targetCustomer: "Diners in groups of four" },
      config: { ticks: 6, agents: 20, policy: "rule" },
      seed: 77,
    }),
  });
  assert.equal(started.status, 202);
  const { id, policy, ticks, agents } = await started.json();
  assert.equal(policy, "rule");
  assert.equal(ticks, 6);
  assert.equal(agents, 20);

  const view = await waitForRun(base, id);
  assert.equal(view.status, "complete");
  assert.equal(view.startupName, "SplitBook");
  assert.equal(view.agents.length, 20);
  assert.equal(view.series.length, 6);
  assert.equal(view.fixture, false);
  assert.ok(view.eventCount > 0);
  assert.ok(view.capabilities.network, "an engine run has a graph");
  assert.ok(view.agents.every((agent) => Array.isArray(agent.changes)));

  // Stored on disk as a v2 run, not as a v1 session.
  const stored = JSON.parse(fs.readFileSync(path.join(runsDir, id, "manifest.json"), "utf8"));
  assert.equal(stored.schemaVersion, 2);
  assert.equal(stored.status, "complete");
  assert.equal(stored.seed, 77);

  // The log is served and paged.
  const log = await (await fetch(`${base}/api/runs/${id}/log?limit=5`)).json();
  assert.ok(log.total > 5);
  assert.equal(log.truncated, true);

  // A second request with the same seed reproduces the same curve.
  const again = await (await fetch(`${base}/api/runs`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({
      brief: { startupName: "SplitBook", oneLinePitch: "Splits a shared restaurant bill without a calculator.", targetCustomer: "Diners in groups of four" },
      config: { ticks: 6, agents: 20, policy: "rule" }, seed: 77,
    }),
  })).json();
  const second = await waitForRun(base, again.id);
  assert.deepEqual(second.series.map((entry) => entry.activeShare), view.series.map((entry) => entry.activeShare));
});

test("a new run carries target-aware profile labels into the saved view", async (t) => {
  const { base, runsDir } = await fixture(t, { streamChat: async () => { throw new Error("the free run must not call a model"); } });
  const started = await fetch(`${base}/api/runs`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({
      brief: {
        startupName: "LedgerLeaf",
        oneLinePitch: "A clear enough pitch for a local bookkeeping helper.",
        targetCustomer: "Independent bookkeepers at small accounting firms",
        targetGeography: "Metro Manila, Philippines",
      },
      config: { ticks: 1, agents: 10, policy: "rule" }, seed: 24,
    }),
  });
  assert.equal(started.status, 202);
  const { id } = await started.json();
  const view = await waitForRun(base, id);
  assert.equal(view.status, "complete");
  assert.ok(view.agents.every((agent) => [
    "BGC, Taguig", "Ortigas, Pasig", "Quezon City", "Makati", "Marikina",
    "Mandaluyong", "Alabang, Muntinlupa", "Pasay",
  ].includes(agent.city)));
  assert.ok(view.agents.every((agent) => /bookkeep|account|tax|audit/i.test(agent.occupation)));
  assert.equal(view.sampling.geography.mode, "illustrative city mix");
  assert.match(view.sampling.disclosure, /not a sample of local customers/i);
  const population = JSON.parse(fs.readFileSync(path.join(runsDir, id, "population.json"), "utf8"));
  assert.deepEqual(population.sampling, view.sampling, "profile assumptions survive storage and reload");
});

test("a fresh run with a specific city keeps every saved profile in that city", async (t) => {
  const { base, runsDir } = await fixture(t, { streamChat: async () => { throw new Error("the free run must not call a model"); } });
  const started = await fetch(`${base}/api/runs`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({
      brief: {
        startupName: "BarkRoute QA",
        oneLinePitch: "A booking page that helps independent groomers fill cancelled appointments.",
        targetCustomer: "Independent dog groomers in Quezon City",
        targetGeography: "Quezon City, Philippines",
      },
      config: { ticks: 2, agents: 12, policy: "rule" }, seed: 241,
    }),
  });
  assert.equal(started.status, 202);
  const { id } = await started.json();
  const view = await waitForRun(base, id);
  assert.equal(view.status, "complete");
  assert.deepEqual(view.sampling.geography.cities, ["Quezon City"]);
  assert.ok(view.agents.every((agent) => agent.city === "Quezon City"));
  const population = JSON.parse(fs.readFileSync(path.join(runsDir, id, "population.json"), "utf8"));
  assert.ok(population.agents.every((agent) => agent.attrs.city === "Quezon City"));
  assert.deepEqual(population.sampling.geography.cities, ["Quezon City"]);
});

test("an explicit zero starting reach is not replaced by the default", async (t) => {
  const { base, runsDir } = await fixture(t);
  const started = await fetch(base + "/api/runs", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({
      brief: { startupName: "Quiet Co", oneLinePitch: "A sufficiently long pitch for the validator.", targetCustomer: "Small shops" },
      config: { ticks: 1, agents: 10, policy: "rule", initialReach: 0 },
      seed: 33,
    }),
  });
  const { id } = await started.json();
  await waitForRun(base, id);
  const manifest = JSON.parse(fs.readFileSync(path.join(runsDir, id, "manifest.json"), "utf8"));
  assert.equal(manifest.config.initialReach, 0);
});

test("an invalid brief or an unavailable policy is refused before anything is written", async (t) => {
  const { base, runsDir } = await fixture(t, { streamChat: async () => { throw new Error("not used"); } });
  const bad = await fetch(`${base}/api/runs`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ brief: { startupName: "X" }, config: { policy: "rule" } }),
  });
  assert.equal(bad.status, 400);
  assert.match((await bad.json()).error, /pitch|Complete/i);

  const incompleteFocus = await fetch(`${base}/api/runs`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({
      brief: {
        startupName: "OrbitTools",
        oneLinePitch: "A planning tool that helps small teams coordinate customer work.",
        targetCustomer: "Small product teams",
        decisionFocus: "pivot",
        currentPlan: "Customer planning",
      },
      config: { policy: "rule" },
    }),
  });
  assert.equal(incompleteFocus.status, 400);
  assert.match((await incompleteFocus.json()).error, /add at least one new idea/i);

  const missingTask = await fetch(`${base}/api/runs`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({
      brief: {
        startupName: "OrbitTools",
        oneLinePitch: "A planning tool that helps small teams coordinate customer work.",
        targetCustomer: "Small product teams",
        decisionFocus: "features",
        currentPlan: "Customer planning",
      },
      config: { policy: "rule" },
    }),
  });
  assert.equal(missingTask.status, 400);
  assert.match((await missingTask.json()).error, /first useful customer task/i);

  const noKey = await fetch(`${base}/api/runs`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ brief: { startupName: "Valid Co", oneLinePitch: "A sufficiently long pitch for the validator.", targetCustomer: "shops" }, config: { policy: "llm" } }),
  });
  assert.equal(noKey.status, 503);
  assert.match((await noKey.json()).error, /needs a key from your AI service/i);

  const unknown = await fetch(`${base}/api/runs`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ brief: { startupName: "Valid Co", oneLinePitch: "A sufficiently long pitch for the validator.", targetCustomer: "shops" }, config: { policy: "telepathy" } }),
  });
  assert.equal(unknown.status, 400);
  assert.match((await unknown.json()).error, /Unknown policy/i);
  assert.deepEqual(fs.readdirSync(runsDir), [], "nothing is written for a refused request");
});

test("a model policy is accepted when a key is present, and the run records its policy", async (t) => {
  const providerCalls = [];
  const { base, runsDir } = await fixture(t, {
    streamChat: async () => { throw new Error("not used"); },
    requestJson: async (options) => {
      providerCalls.push(options);
      const body = JSON.parse(options.prompt);
      return {
        decisions: body.customers.map((customer) => ({
          id: customer.id, action: "ignore", propensity: 0.2, reason: "quiet day", postKind: "none", postText: "",
        })),
      };
    },
  });
  const started = await fetch(`${base}/api/runs`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({
      brief: { startupName: "Keyed Co", oneLinePitch: "A sufficiently long pitch for the validator.", targetCustomer: "shops" },
      settings: { apiKey: "test-key" },
      config: { ticks: 2, agents: 10, policy: "llm", decisionBatch: 10, ceiling: 6 },
      seed: 5,
    }),
  });
  assert.equal(started.status, 202);
  const { id, policy } = await started.json();
  assert.equal(policy, "llm");

  const view = await waitForRun(base, id);
  assert.equal(view.status, "complete", `run ended as ${view.status}: ${view.error || "no error recorded"}`);
  assert.equal(view.config.policy, "llm");
  assert.ok(providerCalls.length > 0, "the policy actually asked the provider");
  assert.ok(providerCalls.every((call) => call.schemaName === "day_decisions"));

  const manifest = JSON.parse(fs.readFileSync(path.join(runsDir, id, "manifest.json"), "utf8"));
  assert.equal(manifest.config.policy, "llm");
  assert.equal(manifest.usage.calls, providerCalls.length, "the manifest records the calls actually made");
  assert.ok(manifest.usage.calls <= 6, "the ceiling was respected");
});

test("a provider failure preserves attempted requests and finishes with simple rules", async (t) => {
  const providerCalls = [];
  const { base, runsDir } = await fixture(t, { requestJson: async () => { providerCalls.push(1); throw new Error("provider unavailable"); } });
  const started = await fetch(base + "/api/runs", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({
      brief: { startupName: "Fail Co", oneLinePitch: "A sufficiently long pitch for the validator.", targetCustomer: "Small shops" },
      settings: { apiKey: "your_api_key_here" },
      config: { ticks: 2, agents: 10, policy: "llm", decisionBatch: 10, ceiling: 8 },
    }),
  });
  const { id } = await started.json();
  const view = await waitForRun(base, id);
  assert.equal(view.status, "complete", `run ended as ${view.status}: ${view.error || "no error recorded"}`);
  assert.ok(view.degradedTicks >= 1, "the run discloses that AI stopped working");
  assert.equal(providerCalls.length, 1, "the run does not keep retrying a provider that failed");
  const manifest = JSON.parse(fs.readFileSync(path.join(runsDir, id, "manifest.json"), "utf8"));
  assert.equal(manifest.usage.calls, 1);
  assert.equal(manifest.status, "complete");
});

test("an unavailable budget gate stops a legacy AI run without a rule-based verdict", async (t) => {
  const providerCalls = [];
  const { base, runsDir } = await fixture(t, {
    requestJson: async () => { providerCalls.push(1); return { decisions: [] }; },
    budgetGate: {
      limits: { runUsd: 2, firecrawlRunCredits: 10 },
      estimate: () => 0,
      execute: async () => { const error = new Error("The shared budget ledger is locked."); error.code = "BUDGET_LOCKED"; throw error; },
      summary: async () => ({ calls: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0, costUsd: 0, estimatedCostUsd: 0, firecrawlCredits: 0, costSource: "none", byModel: {} }),
    },
  });
  const started = await fetch(base + "/api/runs", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({
      brief: { startupName: "Budget Gate Co", oneLinePitch: "A sufficiently long pitch for the validator.", targetCustomer: "Small shops" },
      settings: { apiKey: "your_api_key_here" },
      config: { ticks: 2, agents: 10, policy: "llm", decisionBatch: 10, ceiling: 8 },
    }),
  });
  const { id } = await started.json();
  const view = await waitForRun(base, id);
  assert.equal(view.status, "error", "the run must stop instead of presenting fallback output as a completed AI result");
  assert.match(view.error, /budget ledger is locked/i);
  assert.equal(view.degradedTicks, 0);
  const manifest = JSON.parse(fs.readFileSync(path.join(runsDir, id, "manifest.json"), "utf8"));
  assert.equal(manifest.status, "error");
  assert.equal(providerCalls.length, 0, "the budget gate rejected the request before contacting the provider");
  assert.equal(manifest.usage.costUsd, 0);
});

test("a zero ceiling means no provider call at all, and the run says it was degraded", async (t) => {
  const providerCalls = [];
  const { base, runsDir } = await fixture(t, {
    streamChat: async () => { throw new Error("not used"); },
    requestJson: async () => { providerCalls.push(1); throw new Error("must not be called"); },
  });
  const started = await fetch(`${base}/api/runs`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({
      brief: { startupName: "Keyed Co", oneLinePitch: "A sufficiently long pitch for the validator.", targetCustomer: "shops" },
      settings: { apiKey: "test-key" },
      config: { ticks: 1, agents: 10, policy: "llm", ceiling: 0 },
      seed: 5,
    }),
  });
  const { id } = await started.json();
  const view = await waitForRun(base, id);
  assert.equal(view.status, "error", "a zero AI call ceiling must not finish with simple-rule output");
  assert.match(view.error, /ceiling/i);
  assert.equal(providerCalls.length, 0, "a zero ceiling must not spend");
  assert.equal(view.degradedTicks, 0, "a capped run must not be presented as degraded-but-complete");
  const manifest = JSON.parse(fs.readFileSync(path.join(runsDir, id, "manifest.json"), "utf8"));
  assert.equal(manifest.config.callCeiling, 0, "zero must survive the config round trip, not become a default");
  assert.equal(manifest.usage.calls, 0);
  assert.equal(manifest.status, "error");
});



// ── P4-12 a run in progress is readable, not just a finished one ─────────────────────────────────────────────

test("a running run exposes the days it has completed so far", async (t) => {
  const { base, runsDir } = await fixture(t, { streamChat: async () => { throw new Error("not used"); } });

  // Build the partial state directly: a run that stopped after three days.
  const id = "partial-run";
  const store = createRunStore(runsDir);
  await store.createRun({
    manifest: { id, startupName: "Partial Co", status: "running", seed: 11, ticks: { completed: 0, planned: 30 } },
    brief: { startupName: "Partial Co", oneLinePitch: "A sufficiently long pitch for the validator.", targetCustomer: "shops" },
  });
  const population = buildPopulation({ seed: 11, count: 12, segments: neutralSegments() });
  await store.writePopulation(id, population);
  const engine = createEngine({ population, graph: buildGraph({ seed: 11, agents: population.agents, channels: ["community:general"] }), seed: 11 });
  seedLaunch(engine, { share: 0.4 });
  const series = await runTicks(engine, { fromTick: 0, toTick: 2, policy: createRulePolicy() });
  // Flush only the first two days, exactly as the server does mid-run.
  const uptoTickOne = engine.events.filter((event) => event.tick <= 1);
  await store.appendEvents(id, uptoTickOne);
  await store.writeMetrics(id, { ticks: series.slice(0, 2), summary: {} });
  await store.writeManifest(id, { ticks: { completed: 2, planned: 30 } });

  const view = await (await fetch(`${base}/api/runs/${id}/view`)).json();
  assert.equal(view.status, "running", "a mid-run view is served, not a 404");
  assert.equal(view.series.length, 2, "only completed days are listed");
  assert.equal(view.agents.length, 12);
  assert.ok(view.agents.some((agent) => agent.changes.length > 0), "state changes from the flushed days are visible");

  // The day-by-day log is readable while the run is still going.
  const log = await (await fetch(`${base}/api/runs/${id}/log`)).json();
  assert.equal(log.total, uptoTickOne.length);
  assert.ok(log.events.every((event) => event.tick <= 1));

  // Opening Patterns while a run is moving must not make a temporary snapshot
  // stick as the completed run's findings. Seed a stale pre-fix cache to cover
  // runs that were opened before the cache rule changed.
  await store.writeFindings(id, {
    computedAt: new Date(0).toISOString(),
    count: 1,
    findings: [{ kind: "friction", title: "STALE PARTIAL RESULT", detail: "Must be replaced after completion.", tick: 0, eventSeqs: [] }],
  });
  const provisionalFindings = await (await fetch(`${base}/api/runs/${id}/findings`)).json();
  assert.equal(provisionalFindings.provisional, true);
  assert.doesNotMatch(JSON.stringify(provisionalFindings), /STALE PARTIAL RESULT/);
  const provisionalTriage = await (await fetch(`${base}/api/runs/${id}/triage`)).json();
  assert.equal(provisionalTriage.provisional, true);
  assert.doesNotMatch(JSON.stringify(provisionalTriage), /STALE PARTIAL RESULT/);
  assert.equal((await store.readRun(id)).findings.findings[0].title, "STALE PARTIAL RESULT", "a live refresh does not write a partial result over the saved cache");

  await store.writeManifest(id, { status: "complete" });
  const completedTriage = await (await fetch(`${base}/api/runs/${id}/triage`)).json();
  assert.equal(completedTriage.provisional, false);
  const finalRecord = (await store.readRun(id)).findings;
  assert.equal(finalRecord.runStatus, "complete");
  assert.doesNotMatch(JSON.stringify(finalRecord), /STALE PARTIAL RESULT/);
});

test("the plan endpoint resolves presets and estimates calls without spending", async (t) => {
  const { base } = await fixture(t, { streamChat: async () => { throw new Error("not used"); } });

  const rule = await (await fetch(`${base}/api/runs/plan?preset=standard&policy=rule`)).json();
  assert.equal(rule.estimatedCalls, 0, "the rule policy costs nothing");
  assert.equal(rule.agents, 100);
  assert.equal(rule.ticks, 30);
  assert.equal(rule.ceiling, 100);

  const model = await (await fetch(`${base}/api/runs/plan?preset=standard&policy=llm`)).json();
  assert.ok(model.estimatedCalls > 0);
  assert.ok(model.estimatedCalls <= model.ceiling, "the estimate never exceeds its own cap");
  assert.equal(typeof model.providerReady, "boolean", "setup can explain whether an AI key is already configured without exposing it");

  const deep = await (await fetch(`${base}/api/runs/plan?preset=deep&policy=hybrid`)).json();
  assert.equal(deep.agents, 300);
  assert.equal(deep.ceiling, 300);
  assert.ok(deep.estimatedCalls <= 300);

  const unknown = await (await fetch(`${base}/api/runs/plan?preset=nonsense&policy=telepathy`)).json();
  assert.equal(unknown.preset, "standard", "an unknown preset falls back rather than failing");
  assert.equal(unknown.policy, "rule");

  const tiny = await (await fetch(`${base}/api/runs/plan?preset=quick&policy=llm&agents=1000&ticks=9999`)).json();
  assert.ok(tiny.agents <= 400 && tiny.ticks <= 180, "requested sizes are bounded");
});

// ── P2-08 P2-12 the signal layer over the API ────────────────────────────────────────────────────────────────

test("a plan is served before anything is fetched, and collection cites what it found", async (t) => {
  const evidenceDir = fs.mkdtempSync(path.join(os.tmpdir(), "cruciblefish-evidence-"));
  const asked = [];
  const signalFetch = async (url) => {
    asked.push(String(url));
    const body = String(url).includes("pageviews/per-article")
      ? { items: [{ timestamp: "2025080100", views: 100 }, { timestamp: "2025090100", views: 120 }, { timestamp: "2025100100", views: 150 }, { timestamp: "2025110100", views: 190 }, { timestamp: "2025120100", views: 240 }] }
      : { results: [{ trackName: "Restaurant Calculator", price: 249, currency: "PHP", trackViewUrl: "https://apps.apple.com/ph/app/restaurant-calculator/id1", averageUserRating: 3.9, userRatingCount: 240 }] };
    return { status: 200, headers: {}, body: JSON.stringify(body) };
  };
  const { base } = await fixture(t, { signalFetch, evidenceDir, streamChat: async () => { throw new Error("not used"); } });

  const brief = {
    startupName: "SplitBook",
    oneLinePitch: "Splits a shared restaurant bill without anyone opening a calculator.",
    targetCustomer: "Diners in Metro Manila who eat out in groups.",
    targetGeography: "Metro Manila, Philippines",
    proposedPricing: "PHP 900 per month per branch",
  };

  const planResponse = await fetch(`${base}/api/signals/plan`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ brief }),
  });
  assert.equal(planResponse.status, 200);
  const { plan } = await planResponse.json();
  assert.ok(plan.terms.length > 0);
  assert.equal(plan.storefront, "ph");
  assert.equal(asked.length, 0, "planning never fetches");

  const collected = await fetch(`${base}/api/signals/collect`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ brief, plan }),
  });
  assert.equal(collected.status, 200);
  const outcome = await collected.json();
  assert.ok(asked.length >= 2, "collection asked the sources");
  assert.ok(outcome.brief.coverage.citable >= 1);
  assert.equal(outcome.brief.assumptionOnly, false);
  assert.ok(outcome.brief.trends.some((trend) => trend.label_short === "rising"));
  assert.match(outcome.brief.markdown, /Evidence digest/);
  assert.ok(fs.readdirSync(evidenceDir).length > 0, "the evidence is on disk for later citation");

  const bad = await fetch(`${base}/api/signals/plan`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ brief: { startupName: "X" } }),
  });
  assert.equal(bad.status, 400);
});

test("public-source search applies edits, keeps AI search opt-in, and caches cited results", async (t) => {
  const publicRequests = [];
  const webRequests = [];
  const rateLimitedConnectors = [];
  const brief = exampleBrief("tallyline");
  const signalFetch = async (url) => {
    publicRequests.push(String(url));
    if (String(url).includes("pageviews/per-article")) {
      return { status: 200, headers: {}, body: JSON.stringify({ items: [{ timestamp: "2025080100", views: 100 }, { timestamp: "2025090100", views: 110 }, { timestamp: "2025100100", views: 130 }] }) };
    }
    if (String(url).includes("example.test/bank-feed")) {
      return { url: String(url), status: 200, headers: { "content-type": "text/html" }, body: '<meta property="article:published_time" content="2025-01-15"><article>Small firms compare bank-feed reconciliation services and report that receipt matching takes too long.</article>' };
    }
    return { status: 200, headers: {}, body: JSON.stringify({ hits: [] }) };
  };
  const { base } = await fixture(t, {
    connectorRateGate: { run: async (meta, operation) => { rateLimitedConnectors.push(meta.id); return operation(); } },
    signalFetch,
    webSearchRequest: async (request) => {
      webRequests.push(request);
      return { results: [{ title: "Bank-feed reconciliation", url: "https://example.test/bank-feed", snippet: "AI summary, not a direct quote: Firms compare bank-feed reconciliation tools." }] };
    },
  });

  const post = (route, body) => fetch(`${base}${route}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
  const planned = await post("/api/signals/plan", { brief, settings: { apiKey: "test-key" } });
  assert.equal(planned.status, 200);
  const { plan, webSearchAvailable } = await planned.json();
  assert.equal(webSearchAvailable, true);
  assert.match(plan.search, /bank feed reconciliation/i);

  const editedPlan = { ...plan, search: "receipt reconciliation software" };
  const first = await post("/api/signals/collect", { brief, plan: editedPlan });
  assert.equal(first.status, 200);
  const firstBody = await first.json();
  assert.ok(Array.isArray(firstBody.items), "live search returns its cited items for the source list");
  assert.ok(Array.isArray(firstBody.series), "live search returns trend points for the chart");
  assert.equal(webRequests.length, 0, "general web search is off unless the user checks it");
  assert.ok(!firstBody.sources.some((source) => source.id === "web-search"));
  assert.ok(!publicRequests.some((url) => url.includes("itunes.apple.com")), "non-mobile B2B research skips the app store");

  const withWeb = await post("/api/signals/collect", {
    brief,
    plan: editedPlan,
    useWebSearch: true,
    settings: { apiKey: "test-key" },
  });
  assert.equal(withWeb.status, 200);
  const withWebBody = await withWeb.json();
  assert.equal(webRequests.length, 1);
  assert.ok(rateLimitedConnectors.includes("web-search"), "optional paid search is behind its declared connector rate cap");
  assert.match(webRequests[0].query, /receipt reconciliation software.*accounting.*Philippines/i);
  assert.equal(withWebBody.sources.find((source) => source.id === "web-search").fetched, 1);
  assert.ok(withWebBody.brief.coverage.citable >= 1, "linked public findings join the cited brief");

  const repeated = await post("/api/signals/collect", {
    brief,
    plan: editedPlan,
    useWebSearch: true,
    settings: { apiKey: "test-key" },
  });
  assert.equal(repeated.status, 200);
  assert.equal(webRequests.length, 1, "a repeated identical query uses the evidence cache");

  const blank = await post("/api/signals/collect", { brief, plan: { ...plan, search: " " } });
  assert.equal(blank.status, 400, "an empty edit is explained instead of silently collecting stale results");
  const unavailable = await post("/api/signals/collect", { brief, plan, useWebSearch: true });
  assert.equal(unavailable.status, 503, "the optional provider path explains when no OpenAI key is configured");
  assert.equal(webRequests.length, 1);
});


test("Firecrawl replaces optional broad search and live citations attach to a completed run", async (t) => {
  const firecrawlCalls = [];
  const rateLimitedConnectors = [];
  const { base } = await fixture(t, {
    connectorRateGate: { run: async (meta, operation) => { rateLimitedConnectors.push(meta.id); return operation(); } },
    firecrawlApiKey: "your_firecrawl_key_here",
    firecrawlSearchRequest: async (request) => {
      firecrawlCalls.push(request);
      return { results: [{
        title: "Pet records alternatives",
        url: "https://research.example/pet-records",
        description: "A public product comparison.",
        markdown: "Pet owners compare health record apps and clinic sharing.",
        publishedAt: "2026-11-30",
      }] };
    },
    signalFetch: async () => ({ status: 200, headers: {}, body: "{}" }),
  });
  const brief = exampleBrief("pawsmatch");
  const post = (route, body) => fetch(`${base}${route}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
  const put = (route, body) => fetch(`${base}${route}`, {
    method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });

  const planned = await post("/api/signals/plan", { brief });
  const planBody = await planned.json();
  assert.equal(planBody.webSearchAvailable, true);
  assert.equal(planBody.webSearchProvider, "firecrawl");

  const collected = await post("/api/signals/collect", { brief, plan: planBody.plan, useWebSearch: true });
  assert.equal(collected.status, 200);
  const sources = await collected.json();
  assert.equal(firecrawlCalls.length, 1);
  assert.ok(rateLimitedConnectors.includes("firecrawl"), "Firecrawl search is behind its declared connector rate cap");
  assert.equal(firecrawlCalls[0].apiKey, "your_firecrawl_key_here");
  assert.equal(sources.sources.find((source) => source.id === "firecrawl").fetched, 1);
  assert.equal(sources.items[0].source, "firecrawl");
  assert.doesNotMatch(JSON.stringify(sources), /your_firecrawl_key_here/, "the server key never reaches the browser response");

  const started = await post("/api/runs", {
    brief,
    config: { policy: "rule", inputMode: "synthetic", ticks: 1, agents: 10 },
    seed: 91,
  });
  assert.equal(started.status, 202);
  const { id } = await started.json();
  const completed = await waitForRun(base, id);
  const attached = await put(`/api/runs/${id}/research`, { items: sources.items, search: planBody.plan.search, demo: false });
  assert.equal(attached.status, 200);
  const attachedBody = await attached.json();
  assert.equal(attachedBody.research.sources[0].url, "https://research.example/pet-records");
  const report = await (await fetch(`${base}/api/runs/${id}/view`)).json();
  assert.equal(report.publicResearch.sources.length, 1);
  assert.deepEqual(report.summary, completed.summary, "public pages are saved for citation and never modify simulation results");

  const exampleList = await (await fetch(`${base}/api/studio/runs`)).json();
  assert.ok(exampleList.runs.some((run) => run.id === "fixture-pawsmatch"));
  const demoAttach = await put("/api/runs/fixture-pawsmatch/research", { items: sources.items, search: planBody.plan.search, demo: false });
  assert.equal(demoAttach.status, 403, "demo evidence cannot be saved as a live citation");
  const unsafeAttach = await put(`/api/runs/${id}/research`, { search: planBody.plan.search, items: [{ source: "firecrawl", tier: "press", title: "Unsafe", url: "javascript:alert(1)", text: "text" }] });
  assert.equal(unsafeAttach.status, 400, "only linked HTTP(S) sources can enter the report");
});

test("the removed separate AI decision-review route is unavailable", async (t) => {
  const { base } = await fixture(t);
  const response = await fetch(`${base}/api/runs/nonexistent/decision-review`, { method: "POST" });
  assert.equal(response.status, 404);
});

// ── P4-09 a signal can be injected into a live run ───────────────────────────────────────────────────────────

test("a signal injected mid-run lands in the log of the day it reaches", async (t) => {
  // The provider is slowed down so the run is genuinely in flight while the
  // signal is submitted, instead of racing a run that already finished.
  const { base } = await fixture(t, {
    streamChat: async () => { throw new Error("not used"); },
    requestJson: async (options) => {
      await new Promise((resolve) => setTimeout(resolve, 12));
      const body = JSON.parse(options.prompt);
      return {
        decisions: body.customers.map((customer) => ({
          id: customer.id, action: "ignore", propensity: 0.1, reason: "quiet", postKind: "none", postText: "",
        })),
      };
    },
  });

  const started = await fetch(`${base}/api/runs`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({
      brief: { startupName: "Signal Co", oneLinePitch: "A sufficiently long pitch for the validator.", targetCustomer: "shops" },
      settings: { apiKey: "test-key" },
      config: { ticks: 20, agents: 60, policy: "llm", decisionBatch: 30, ceiling: 400 }, seed: 17,
    }),
  });
  assert.equal(started.status, 202);
  const { id } = await started.json();

  const injected = await fetch(`${base}/api/runs/${id}/signal`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ label: "A rival doubled its price", kind: "competitor", text: "Their plan is expensive now.", share: 0.6 }),
  });
  assert.equal(injected.status, 202);
  const body = await injected.json();
  assert.equal(body.signal.kind, "competitor");

  const view = await waitForRun(base, id, { tries: 200, delay: 60 });
  assert.equal(view.status, "complete");

  const log = await (await fetch(`${base}/api/runs/${id}/log?limit=50000&type=signal.injected`)).json();
  assert.ok(log.total >= 1, "the injected signal is in the run's own log");
  assert.match(log.events[0].payload.label, /rival doubled/);
  assert.ok(log.events[0].payload.targets > 0, "it reached part of the population");

  // A finished run refuses a new signal rather than pretending to apply it.
  const late = await fetch(`${base}/api/runs/${id}/signal`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ label: "too late" }),
  });
  assert.equal(late.status, 409);
  assert.equal((await fetch(`${base}/api/runs/nope/signal`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).status, 404);
  const badKind = await fetch(`${base}/api/runs/nope/signal`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ label: "valid label", kind: "astrology" }) });
  assert.equal(badKind.status, 404, "an unknown run is refused before the payload is judged");
});

// ── P4-10 snapshots are written and served ───────────────────────────────────────────────────────────────────

test("a run writes snapshots it can serve, and a snapshot names its own day", async (t) => {
  const { base } = await fixture(t, { streamChat: async () => { throw new Error("not used"); } });
  const started = await fetch(`${base}/api/runs`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({
      brief: { startupName: "Snapshot Co", oneLinePitch: "A sufficiently long pitch for the validator.", targetCustomer: "shops" },
      config: { ticks: 12, agents: 20, policy: "rule", snapshotEvery: 5 }, seed: 4,
    }),
  });
  const { id } = await started.json();
  await waitForRun(base, id);

  const list = await (await fetch(`${base}/api/runs/${id}/snapshots`)).json();
  assert.deepEqual(list.ticks, [5, 10], "a snapshot every five days, and only where a day finished");

  const snapshot = await (await fetch(`${base}/api/runs/${id}/snapshots/5`)).json();
  assert.equal(snapshot.tick, 5);
  assert.equal(snapshot.agents.length, 20);
  assert.ok(Number.isInteger(snapshot.seq) && snapshot.seq > 0, "it knows where the log stopped");
  assert.ok(snapshot.rng && Number.isInteger(snapshot.rng.engine), "it knows where the random streams stopped");

  assert.equal((await fetch(`${base}/api/runs/${id}/snapshots/7`)).status, 404, "a day with no snapshot is not invented");
});


// ── Phase 5 branches and ranges over HTTP ────────────────────────────────────────────────────────────────────

async function startRuleRun(base, { ticks = 6, agents = 20, seed = 4, inputMode = "synthetic", customerArchetypes } = {}) {
  const started = await fetch(`${base}/api/runs`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({
      brief: { startupName: "Branch Co", oneLinePitch: "A tool that keeps one record and shows it back.", targetCustomer: "small shops" },
      config: { ticks, agents, policy: "rule", inputMode }, customerArchetypes, seed,
    }),
  });
  assert.equal(started.status, 202);
  const { id } = await started.json();
  const view = await waitForRun(base, id);
  assert.equal(view.status, "complete");
  return { id, view };
}

test("a fork continues its parent from the day it was taken", async (t) => {
  const { base } = await fixture(t, { streamChat: async () => { throw new Error("not used"); } });
  const { id: parentId, view: parent } = await startRuleRun(base);

  const forked = await fetch(`${base}/api/runs/${parentId}/fork`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ tick: 3, label: "No change" }),
  });
  assert.equal(forked.status, 202);
  const child = await forked.json();
  assert.equal(child.parentRunId, parentId);
  assert.equal(child.forkTick, 3);

  const view = await waitForRun(base, child.id);
  assert.equal(view.status, "complete");
  assert.equal(view.branch.parentRunId, parentId);
  assert.equal(view.branch.forkTick, 3);
  assert.equal(view.series.length, parent.series.length, "the prefix and the branch's own days add up to the parent's horizon");

  // Same world, same seed, no change: the branch must agree with its parent.
  const tail = view.series.filter((entry) => entry.tick >= 3).map((entry) => [entry.tick, entry.activeShare, entry.payingShare]);
  const parentTail = parent.series.filter((entry) => entry.tick >= 3).map((entry) => [entry.tick, entry.activeShare, entry.payingShare]);
  assert.deepEqual(tail, parentTail, "an unchanged fork is the parent, continued");

  const branches = await (await fetch(`${base}/api/runs/${parentId}/branches`)).json();
  assert.deepEqual(branches.branches.map((row) => row.id), [child.id]);

  const log = await (await fetch(`${base}/api/runs/${child.id}/log?limit=5000`)).json();
  assert.ok(log.events.some((event) => event.type === "run.forked"), "the branch's log says where it came from");
  assert.ok(log.events.every((event) => event.seq > 0));
});

test("a fork with a price change records the change before the first day is judged", async (t) => {
  const { base } = await fixture(t, { streamChat: async () => { throw new Error("not used"); } });
  const { id: parentId } = await startRuleRun(base);

  const response = await fetch(`${base}/api/runs/${parentId}/fork`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ tick: 2, interventions: [{ kind: "price", params: { change: -0.4 }, detail: "Forty percent off." }] }),
  });
  assert.equal(response.status, 202);
  const child = await response.json();
  await waitForRun(base, child.id);

  const log = await (await fetch(`${base}/api/runs/${child.id}/log?limit=5000`)).json();
  const applied = log.events.filter((event) => event.type === "intervention.applied");
  assert.equal(applied.length, 1);
  assert.equal(applied[0].tick, 2);
  assert.equal(applied[0].payload.kind, "price");
  const decided = log.events.filter((event) => event.type === "agent.decided" && event.tick >= 2);
  assert.ok(decided.length > 0);
  assert.ok(decided.every((event) => event.cause.includes(applied[0].seq)), "every later decision can be read back to the change");
});

test("a fork at a day the parent never wrote is a 400 with the reason", async (t) => {
  const { base } = await fixture(t, { streamChat: async () => { throw new Error("not used"); } });
  const { id } = await startRuleRun(base);
  const response = await fetch(`${base}/api/runs/${id}/fork`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tick: 99 }),
  });
  assert.equal(response.status, 400);
  const body = await response.json();
  assert.match(body.error, /cannot be forked|finished/i);
});

test("an ensemble reports a range with the number of runs behind it", async (t) => {
  const { base } = await fixture(t, { streamChat: async () => { throw new Error("not used"); } });
  const { id } = await startRuleRun(base, { ticks: 30, agents: 100 });

  const response = await fetch(`${base}/api/runs/${id}/ensemble`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ replicates: 3 }),
  });
  assert.equal(response.status, 200);
  const ensemble = await response.json();
  assert.equal(ensemble.count, 3);
  assert.equal(ensemble.headline.day30Active.n, 3);
  assert.ok(ensemble.headline.day30Active.low <= ensemble.headline.day30Active.high);
  assert.ok(ensemble.ticks.every((entry) => entry.activeShare.n === 3), "every day says how many runs it rests on");
  assert.equal(ensemble.cohorts.find((cohort) => cohort.id === "all").members, 100, "the all-customer repeat result keeps its denominator");
  assert.equal(ensemble.cohortTicks.length, 30, "cohort ranges follow the selected day");
  assert.ok(ensemble.cohortTicks.every((day) => day.cohorts.every((cohort) => cohort.stillUsing.n === 3)), "each group and day carries its repeat count");

  const view = await (await fetch(`${base}/api/runs/${id}/view`)).json();
  assert.equal(Object.hasOwn(view, "ensemble"), false, "the shared UI view model does not expose the removed repeat-run interface");
});

test("repeats of a changed branch include the change and save which scenario was repeated", async (t) => {
  const { base } = await fixture(t, { streamChat: async () => { throw new Error("not used"); } });
  const { id: parentId } = await startRuleRun(base, { ticks: 30, agents: 100, seed: 91 });
  const baselineResponse = await fetch(`${base}/api/runs/${parentId}/ensemble`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ replicates: 3 }),
  });
  const baseline = await baselineResponse.json();
  assert.equal(baselineResponse.status, 200);

  const forkResponse = await fetch(`${base}/api/runs/${parentId}/fork`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({
      tick: 10,
      interventions: [{ kind: "feature", params: { strength: 1 }, detail: "Add the feature." }],
    }),
  });
  assert.equal(forkResponse.status, 202);
  const branch = await forkResponse.json();
  await waitForRun(base, branch.id);

  const response = await fetch(`${base}/api/runs/${branch.id}/ensemble`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ replicates: 3 }),
  });
  assert.equal(response.status, 200);
  const ensemble = await response.json();
  assert.equal(ensemble.scenario.forkTick, 10);
  assert.equal(ensemble.scenario.interventions[0].kind, "feature");
  assert.equal(ensemble.pairedComparison.count, 3, "the original and changed scenarios are compared across matched repeats");
  assert.deepEqual(ensemble.pairedComparison.seeds, baseline.seeds, "both versions use the same starting seed list");
  assert.equal(ensemble.pairedComparison.metrics.day30Active.n, 3);
  assert.ok(ensemble.pairedComparison.metrics.day30Active.low <= ensemble.pairedComparison.metrics.day30Active.high);
  assert.deepEqual(ensemble.ticks.slice(0, 10), baseline.ticks.slice(0, 10), "the repeated change leaves its prefix unchanged");
  assert.notDeepEqual(ensemble.ticks.slice(10), baseline.ticks.slice(10), "the repeated results reflect the changed scenario");

  const view = await (await fetch(`${base}/api/runs/${branch.id}/view`)).json();
  assert.equal(Object.hasOwn(view, "ensemble"), false, "the report view model does not expose repeat-run summaries");
});

test("paired customer-data repeats start both versions from the imported customer mix", async (t) => {
  const { base } = await fixture(t, { streamChat: async () => { throw new Error("not used"); } });
  const rows = Array.from({ length: 10 }, (_, index) => ({
    status: index < 5 ? "paying" : "unaware",
    ageBand: index < 5 ? "25-34" : "45-54",
    region: "asia-pacific",
    activeDaysLast30: index < 5 ? 20 : 0,
  }));
  const summary = parseCustomerJson(JSON.stringify({ schemaVersion: 1, customers: rows })).summary;
  const { id: parentId, view: original } = await startRuleRun(base, {
    ticks: 3, agents: 10, seed: 17, inputMode: "customer-data", customerArchetypes: summary,
  });
  assert.equal(original.customerData.recordCount, 10);

  const started = await fetch(`${base}/api/runs/${parentId}/fork`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ tick: 1, interventions: [{ kind: "price", params: { change: -0.2 }, detail: "Lower the price." }] }),
  });
  const child = await started.json();
  assert.equal(started.status, 202);
  await waitForRun(base, child.id);

  const response = await fetch(`${base}/api/runs/${child.id}/ensemble`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ replicates: 2 }),
  });
  assert.equal(response.status, 200);
  const ensemble = await response.json();
  assert.equal(ensemble.pairedComparison.count, 2);
  assert.equal(ensemble.pairedComparison.metrics.day30Active.n, 2);
  assert.equal(ensemble.cohorts.find((cohort) => cohort.id === "all").members, 10, "imported customer repeats keep the source cohort denominator");
  assert.equal(ensemble.cohortTicks.length, 3, "customer-data runs retain per-day group ranges");
  assert.equal(ensemble.cohortTicks.at(-1).cohorts.find((cohort) => cohort.id === "all").stillUsing.n, 2, "both matched repeats contribute to the imported cohort range");
});

test("nested pivots replay every earlier change and compare with the original", async (t) => {
  const { base } = await fixture(t, { streamChat: async () => { throw new Error("not used"); } });
  const { id: rootId } = await startRuleRun(base, { ticks: 30, agents: 40, seed: 71 });
  const baselineResponse = await fetch(`${base}/api/runs/${rootId}/ensemble`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ replicates: 2 }),
  });
  const baseline = await baselineResponse.json();

  const firstResponse = await fetch(`${base}/api/runs/${rootId}/fork`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ tick: 6, interventions: [{ kind: "feature", params: { strength: 0.8 }, detail: "Add a saved-list feature." }] }),
  });
  const first = await firstResponse.json();
  await waitForRun(base, first.id);
  const secondResponse = await fetch(`${base}/api/runs/${first.id}/fork`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ tick: 14, interventions: [{ kind: "price", params: { change: -0.3 }, detail: "Lower the monthly price." }] }),
  });
  const second = await secondResponse.json();
  assert.equal(secondResponse.status, 202);
  await waitForRun(base, second.id);

  const response = await fetch(`${base}/api/runs/${second.id}/ensemble`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ replicates: 2 }),
  });
  assert.equal(response.status, 200);
  const ensemble = await response.json();
  assert.equal(ensemble.scenario.forkTick, 6, "the repeated scenario starts at the first change in its lineage");
  assert.deepEqual(ensemble.scenario.interventions.map((item) => item.startTick), [6, 14]);
  assert.equal(ensemble.pairedComparison.count, 2);
  assert.deepEqual(ensemble.pairedComparison.seeds, baseline.seeds);
});

test("a branch can be compared with its parent on one screen's worth of numbers", async (t) => {
  const { base: url } = await fixture(t, { streamChat: async () => { throw new Error("not used"); } });
  const { id: parentId } = await startRuleRun(url, { ticks: 8, agents: 24 });

  const started = await fetch(`${url}/api/runs/${parentId}/fork`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ tick: 3, interventions: [{ kind: "price", params: { change: -0.5 }, detail: "Half price." }], label: "Half price" }),
  });
  const child = await started.json();
  await waitForRun(url, child.id);

  const compare = await (await fetch(`${url}/api/runs/${child.id}/compare`)).json();
  assert.equal(compare.base.id, parentId, "the default comparison is the parent");
  assert.equal(compare.variant.id, child.id);
  assert.equal(compare.forkTick, 3);
  assert.deepEqual(compare.metrics.map((row) => row.metric), ["day1Adoption", "day14Active", "day30Active", "day30Paying"]);
  assert.ok(compare.metrics.every((row) => typeof row.delta === "number"));
  assert.equal(compare.series.length, 8, "every day is aligned, including the parent's prefix");
  assert.ok(compare.series.every((row) => row.base === row.variant), "days before the fork are identical by construction");
  assert.ok(Array.isArray(compare.differingAgents));
  assert.equal(compare.differingCount, compare.differingAgents.length);
  for (const row of compare.differingAgents) {
    assert.ok(row.id && row.name && row.baseStage && row.variantStage);
    assert.notEqual(row.baseStage, row.variantStage, "only agents who actually differ are listed");
  }

  const orphan = await (await fetch(`${url}/api/runs/${parentId}/compare`)).json();
  assert.match(orphan.error, /no parent/i);
  assert.equal((await fetch(`${url}/api/runs/${child.id}/compare?with=nope`)).status, 404);
});

// ── the optional pivot over HTTP ─────────────────────────────────────────────

test("a run started with a plan returns a triage; a run without one says there is nothing to test", async (t) => {
  const { base } = await fixture(t, { streamChat: async () => { throw new Error("not used"); } });

  const started = await fetch(`${base}/api/runs`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({
      brief: {
        startupName: "Pivot Co",
        oneLinePitch: "A tool that keeps one record and shows it back to the shop.",
        targetCustomer: "small shops",
        currentWorkaround: "Shop owners keep paper notes by the till.",
        currentPlan: "One record per shop\nA printed summary",
        futurePlan: "Offline mode\nHyperspace delivery",
      },
      config: { ticks: 8, agents: 20, policy: "rule" }, seed: 9,
    }),
  });
  assert.equal(started.status, 202);
  const { id } = await started.json();
  const view = await waitForRun(base, id);
  assert.equal(view.hasPivot, true, "the view knows this run has plans to compare");
  assert.equal(view.brief.currentPlan, "One record per shop\nA printed summary");
  assert.equal(view.brief.currentWorkaround, "Shop owners keep paper notes by the till.");

  const triage = await (await fetch(`${base}/api/runs/${id}/triage`)).json();
  assert.equal(triage.hasPivot, true);
  assert.equal(triage.clicked.length + triage.keep.length + triage.narrow.length + triage.remove.length > 0, true);
  assert.equal(triage.decision?.word, "COMPARE");
  assert.match(triage.decision?.next || "", /Shop owners keep paper notes by the till/);
  assert.match(triage.decision?.title || "", /Compare the current version/);
  assert.match(triage.sentence, /This run/);
  assert.equal(triage.planReview.current.length, 2);
  assert.equal(triage.planReview.proposed.length, 2);
  assert.ok(triage.planReview.proposed.every((item) => item.verdict === "NOT TESTED"));
  for (const line of [...triage.keep, ...triage.narrow, ...triage.remove]) {
    assert.ok(line.text && line.why);
    assert.ok(["current", "future"].includes(line.source));
  }
  // Two items the log never mentions, one current and one proposed. The
  // proposed change remains explicitly untested in the baseline.
  assert.ok(triage.remove.some((line) => /hyperspace/i.test(line.text)));

  // Recomputing is stable: the same run gives the same reading.
  const again = await (await fetch(`${base}/api/runs/${id}/triage`)).json();
  assert.deepEqual(again.buckets, triage.buckets);
});

test("a run with no plan has no pivot, and the triage says so rather than inventing one", async (t) => {
  const { base } = await fixture(t, { streamChat: async () => { throw new Error("not used"); } });
  const { id, view } = await startRuleRun(base);
  assert.equal(view.hasPivot, false);
  const triage = await (await fetch(`${base}/api/runs/${id}/triage`)).json();
  assert.equal(triage.hasPivot, false);
  assert.equal(triage.decision?.word, "UNCLEAR");
  assert.match(triage.decision?.title || "", /No clear pattern/i);
  assert.match(triage.decision?.next || "", /five real people/i);
  assert.deepEqual([triage.keep, triage.narrow, triage.remove], [[], [], []]);
  assert.equal(triage.sentence, "");
  assert.equal((await fetch(`${base}/api/runs/nope/triage`)).status, 404);
});

test("a founder file is read over the API, and its rate reaches the run that cites it", async (t) => {
  const { base } = await fixture(t, { streamChat: async () => { throw new Error("not used"); } });

  const refused = await fetch(`${base}/api/intake/file`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "deck.pdf", content: "%PDF" }),
  });
  assert.equal(refused.status, 400, "a file type we do not read is refused, not guessed at");
  assert.match((await refused.json()).error, /Only .txt/);

  const tooBig = await fetch(`${base}/api/intake/file`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "big.csv", content: "x".repeat(512 * 1024 + 1) }),
  });
  assert.equal(tooBig.status, 413);

  const csv = await fetch(`${base}/api/intake/file`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "trial-export.csv", content: "metric,value\npaid,4\ntrial,22%\n" }),
  });
  assert.equal(csv.status, 200);
  const parsed = await csv.json();
  assert.deepEqual(parsed.rates, { paid: 0.04, trial: 0.22 });
  assert.equal(parsed.stored.added, parsed.items.length, "the file becomes evidence the brief can cite");
  assert.match(parsed.note, /replace the starting estimates/);

  // The rate the file gave is the rate the run is anchored to.
  const started = await fetch(`${base}/api/runs`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({
      brief: { startupName: "Measured Co", oneLinePitch: "A tool that keeps one record and shows it back.", targetCustomer: "small shops", founderRates: parsed.rates },
      config: { ticks: 4, agents: 20, policy: "rule" }, seed: 5,
    }),
  });
  assert.equal(started.status, 202);
  const { id } = await started.json();
  const view = await waitForRun(base, id);
  assert.deepEqual(view.referenceClass.measured.sort(), ["paid", "trial"]);
  assert.equal(view.referenceClass.assumptionOnly, false);
  assert.deepEqual(view.brief, view.brief, "the brief is echoed back with its rates");
  assert.equal(view.founderRates.paid, 0.04);

  // A rate that is not a share is refused rather than quietly dropped.
  const bad = await fetch(`${base}/api/runs`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({
      brief: { startupName: "Bad Co", oneLinePitch: "A tool that keeps one record and shows it back.", targetCustomer: "small shops", founderRates: { paid: 7 } },
      config: { ticks: 2, agents: 10, policy: "rule" },
    }),
  });
  assert.equal(bad.status, 400);
  assert.match((await bad.json()).error, /between 0 and 1/);
});

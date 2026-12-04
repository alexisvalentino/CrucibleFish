import "./test-env.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createAppServer } from "../server.mjs";
import { createRunStore } from "../lib/runstore.mjs";
import { collectForBrief } from "../lib/signals/collect.mjs";
import { createTapeFetch, tapeFor, tapes, DEMO_TAPE_NOTE } from "../lib/signals/demo.mjs";
import { buildQueryPlan } from "../lib/signals/queryplan.mjs";
import { exampleBrief, EXAMPLE_KEYS, EXAMPLE_IDS, EXAMPLE_VERSION } from "../lib/fixture-run.mjs";
import { detectFindings, FINDINGS_VERSION, nextTestFor } from "../lib/analyst/findings.mjs";
import { sparklinePath, planLines, renderBriefText, tierLabel } from "../public/signals.mjs";
import { decisionFocusRequirements, missingInputNote } from "../public/setup.mjs";
import { findingsByKind, findingLabel, firstTickOf, renderFindings } from "../public/findings.mjs";
import { renderTriage } from "../public/triage.mjs";

test("setup copy says what the run can and cannot tell a founder", () => {
  const html = fs.readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
  const studio = fs.readFileSync(new URL("../public/studio.mjs", import.meta.url), "utf8");
  assert.match(html, /What do you need to decide\?/i);
  assert.match(html, /name="decisionFocus" value="idea" checked/);
  assert.match(html, /name="decisionFocus" value="features"/);
  assert.match(html, /name="decisionFocus" value="pivot"/);
  assert.match(html, /id="currentPlanRequirement">Optional/);
  assert.match(html, /id="futurePlanRequirement">Optional/);
  assert.match(html, /id="firstUsefulTask"/);
  assert.match(html, /id="firstUsefulTaskRequirement">Recommended/);
  assert.match(html, /id="firstUsefulTaskHelp"/);
  assert.match(html, /id="buyerRole"/);
  assert.match(html, /Who decides or approves payment\?/i);
  assert.match(html, /The simulation does not measure task completion.*real-customer check.*more specific/i);
  assert.match(html, /Business type and price set broad estimates; customer group and place only label profiles/i);
  assert.match(html, /Your task and who approves payment improve advice, not behavior.*does not test features, task completion, or real payments/i);
  assert.match(html, /AI considers your idea, task, customer group, who approves payment, and price.*customers try, use, or pay.*cannot verify task completion or whether anyone pays in real life/i);
  assert.match(html, /Your totals set the starting mix for 100 computer-made customers.*Later choices follow general rules/i);
  assert.match(html, /feature-use counts show which features people used, not whether they helped/i);
  const runModeCopy = [...html.matchAll(/<input type="radio" name="runMode" value="[^\"]+"[^>]*>\s*<span><strong>[^<]+<\/strong>\s*<small>([^<]+)<\/small><\/span>\s*<\/label>/g)].map((match) => match[1]);
  assert.equal(runModeCopy.length, 3, "all three run choices have a readable summary");
  assert.ok(runModeCopy.every((copy) => copy.length <= 300), "run-mode explanations stay short enough to scan");
  assert.match(html, /How will the business make money\?/i);
  assert.match(html, /The report looks for clues and gives you a next step/i);
  assert.match(html, /It cannot prove a feature worked, and it does not test future ideas/i);
  assert.match(html, /<option value="feature">Feature idea \(not tested\)<\/option>/i);
  assert.match(html, /id="forkHint"[^>]*aria-live="polite"/);
  assert.match(studio, /kind === "feature"\s*\? "This is not a real feature test\. The simulation does not know what this feature does, so it cannot tell you whether customers will use it\. The slider only moves the model's overall response up or down\. Your original run stays unchanged\. Ask five real customers to try it and record whether they finish the main task\."/);
  assert.match(missingInputNote({ startupName: "Example", targetCustomer: "Owners", oneLinePitch: "An example idea with a clear customer task." }), /Without a first customer task, the suggested check stays general/i);
  assert.match(html, /does not save the original rows/i);
  assert.deepEqual(decisionFocusRequirements("idea"), { current: "Optional", future: "Optional", task: "Recommended" });
  assert.deepEqual(decisionFocusRequirements("features"), { current: "Required for this choice", future: "Optional", task: "Required for this choice" });
  assert.deepEqual(decisionFocusRequirements("pivot"), { current: "Required for this choice", future: "Required for this choice", task: "Required for this choice" });
});

test("v2 shows the wider-web cost and caps before an explicit Firecrawl opt-in", () => {
  const validation = fs.readFileSync(new URL("../public/validation.jsx", import.meta.url), "utf8");
  assert.match(validation, /checked=\{includeWiderSearch\}/);
  assert.match(validation, /Up to \{config\.firecrawlSearchCredits\} credits for a new search/);
  assert.match(validation, /firecrawlRunCredits\}\/run/);
  assert.match(validation, /firecrawlDayCredits\}\/day/);
  assert.match(validation, /firecrawlMonthCredits\}\/month/);
  assert.match(validation, /budgetRunId: scope/);
});

// ── the smallest DOM the renderers need ────────────────────────────────────

function makeNode(tag) {
  const node = {
    tagName: String(tag).toUpperCase(),
    className: "",
    textContent: "",
    children: [],
    attributes: {},
    dataset: {},
    append(...items) { node.children.push(...items); },
    setAttribute(name, value) { node.attributes[name] = String(value); },
    addEventListener() {},
    querySelector() { return null; },
  };
  return node;
}

function installDom() {
  const previous = globalThis.document;
  globalThis.document = { createElement: (tag) => makeNode(tag), createElementNS: (_ns, tag) => makeNode(tag) };
  return () => { globalThis.document = previous; };
}

function walk(node, out = []) {
  out.push(node);
  for (const child of node.children || []) walk(child, out);
  return out;
}

// ── the demonstration tapes ────────────────────────────────────────────────

test("each example has a tape, and a tape answers every connector's URL", async () => {
  const list = tapes();
  assert.deepEqual(list.map((tape) => tape.key), ["pawsmatch", "tallyline"]);
  for (const { key } of list) {
    const tape = tapeFor(key);
    if (key === "pawsmatch") assert.ok(tape.apps.every((app) => app.currency === "PHP"), "the Metro Manila App Store sample uses the brief's local currency");
    const fetch = createTapeFetch(tape);
    for (const url of ["https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/x", "https://itunes.apple.com/search?term=x", "https://hn.algolia.com/api/v1/search?query=x"]) {
      const response = await fetch(url);
      assert.equal(response.status, 200);
      assert.ok(JSON.parse(response.body), `${key} answers ${url.slice(8, 30)}`);
    }
    await assert.rejects(() => fetch("https://example.org/unknown"), /does not cover/, "an unknown URL is an error, not an empty answer");
  }
});

test("a demonstration runs the real pipeline and says it is a demonstration", async () => {
  const brief = exampleBrief("pawsmatch");
  const plan = buildQueryPlan(brief);
  const outcome = await collectForBrief({
    brief, plan, fetch: createTapeFetch(tapeFor("pawsmatch")), store: null, demo: true,
  });

  assert.ok(outcome.items.length >= 4, "the tape produced items");
  assert.ok(outcome.series.length >= 1, "and a series");
  for (const item of outcome.items) {
    assert.equal(item.demo, true, "every demonstration item is marked");
    assert.match(item.url, /^https:\/\/example\.com\//, "and points at a reserved domain, not a real source");
  }

  const coverage = outcome.brief.coverage.statements;
  assert.match(coverage[0], /Sample search/, "the caveat is the first line of the brief's own coverage");
  assert.equal(outcome.brief.demo, true);
  assert.match(outcome.brief.markdown, /Sample search/, "so it travels with the text, not only with the screen");

  // The detectors still ran: a trend with a confidence, and themes with tiers.
  const trend = outcome.brief.trends[0];
  assert.ok(trend.confidence > 0 && trend.confidence <= 1);
  assert.match(trend.sentence, /Rising|Falling|Flat/);
  assert.ok(outcome.brief.themes.some((theme) => theme.tier === "platform"), "store results are themed by their genre");

  // An incumbent is a competitor, never a headline.
  assert.ok(outcome.brief.incumbents.every((entry) => entry.name && !entry.name.includes("?")), "incumbents are named competitors");
  assert.ok(outcome.brief.incumbents.length >= 3);
});

test("a real collection is not marked as a demonstration", async () => {
  const brief = exampleBrief("tallyline");
  const outcome = await collectForBrief({ brief, plan: buildQueryPlan(brief), fetch: createTapeFetch(tapeFor("tallyline")), store: null });
  assert.equal(outcome.demo, false);
  assert.ok(outcome.items.every((item) => !item.demo));
  assert.equal(outcome.brief.demo, false);
  assert.doesNotMatch(outcome.brief.coverage.statements.join(" "), /Sample search/);
});

// ── the signals screen ─────────────────────────────────────────────────────

test("the plan is readable before anything is fetched", () => {
  const plan = buildQueryPlan(exampleBrief("tallyline"));
  const lines = planLines(plan);
  assert.deepEqual(lines.map((line) => line.label), ["Search phrase", "Wikipedia pages to check"]);
  const pawsLines = planLines(buildQueryPlan(exampleBrief("pawsmatch")));
  assert.deepEqual(pawsLines.map((line) => line.label), ["Search phrase", "Wikipedia pages to check", "App Store country"]);
  assert.doesNotMatch(lines.map((line) => line.label).join(" "), /App Store/i, "B2B founders are not shown an unused source region");
  assert.ok(lines[0].value.length > 0, "the planned search phrase is shown before collecting");
  const empty = planLines({});
  assert.equal(empty[0].value, "—");
  assert.equal(tierLabel("model_inferred"), "inferred");
  assert.equal(tierLabel(undefined), "unrated");
});

test("a sparkline is a path over the values, and refuses to draw one point", () => {
  const flat = [{ value: 1 }, { value: 1 }];
  const rising = [{ value: 1 }, { value: 2 }, { value: 3 }];
  assert.equal(sparklinePath([{ value: 1 }]), "", "one point is not a trend");
  assert.ok(sparklinePath(flat).startsWith("M"));
  const risingPath = sparklinePath(rising);
  const ys = risingPath.split(" ").map((pair) => Number(pair.slice(1).split(",")[1]));
  assert.ok(ys[0] > ys[1] && ys[1] > ys[2], "a rise draws upward on screen");
});

test("the brief's own markdown renders as headings, bullets and quotes", () => {
  const restore = installDom();
  try {
    const node = renderBriefText("# Signal brief\n\n> a caveat\n\n## Themes\n- one x2\n\n_Evidence digest abc._");
    const tags = walk(node).map((child) => child.tagName + ":" + child.textContent);
    assert.ok(tags.includes("H2:Signal brief"));
    assert.ok(tags.includes("P:a caveat"));
    assert.ok(tags.includes("H3:Themes"));
    assert.ok(tags.includes("P:one x2"));
    assert.ok(tags.some((entry) => entry.startsWith("P:Evidence digest")));
  } finally {
    restore();
  }
});

// ── the findings screen ────────────────────────────────────────────────────

test("findings group by kind and name the day they start", () => {
  const findings = [
    { kind: "cascade", eventSeqs: [4, 9] },
    { kind: "cascade", eventSeqs: [12] },
    { kind: "friction", eventSeqs: [2] },
    { kind: "tipping-point", eventSeqs: [] },
  ];
  assert.deepEqual(findingsByKind(findings), [
    { kind: "cascade", label: "Word spread", count: 2 },
    { kind: "friction", label: "Reason for stopping", count: 1 },
    { kind: "tipping-point", label: "Sudden jump", count: 1 },
  ]);
  assert.equal(findingLabel("tipping-point"), "Sudden jump");

  const events = [{ seq: 2, tick: 1 }, { seq: 4, tick: 7 }, { seq: 9, tick: 8 }, { seq: 12, tick: 3 }];
  assert.equal(firstTickOf({ eventSeqs: [4, 9] }, events), 7, "the earliest cited day, not the first listed");
  assert.equal(firstTickOf({ eventSeqs: [99] }, events), null, "an unresolvable citation yields no day");
});

test("finding days use the same one-based labels as the report", () => {
  const restore = installDom();
  try {
    const rendered = renderFindings({
      view: { fixture: false },
      events: [{ seq: 1, tick: 2 }],
      findings: { data: { findings: [{
        kind: "tipping-point",
        title: "Day 3: 8 more people using it",
        detail: "The number rose on day 3.",
        tick: 2,
        eventSeqs: [1],
        agentIds: [],
        nextTest: "Try this with real customers.",
        measure: "Count who finishes the task without help.",
        decisionRule: "If fewer than four finish, simplify the task and try again.",
      }] }, loading: false },
      triage: { data: null, loading: false },
    });
    const text = walk(rendered).map((node) => node.textContent || "").join(" ");
    assert.match(text, /Day 3: 8 more people using it/);
    assert.match(text, /The number rose on day 3/);
    assert.match(text, /See day 3/);
    assert.match(text, /What to track/);
    assert.match(text, /Count who finishes the task/);
    assert.match(text, /Decide before testing/);
    assert.match(text, /fewer than four finish/i);
    const guide = walk(rendered).find((node) => node.className === "find-guide");
    assert.equal(guide?.tagName, "DETAILS", "the long measurement plan uses a native disclosure");
    assert.equal(Boolean(guide.open), false, "the first screen keeps the main next step visible without expanding every detail");
    assert.equal(guide.children[0]?.textContent, "What to track and how to decide");
  } finally { restore(); }
});

test("the direction and feature review keep the next action visible and tuck measurement detail behind disclosures", () => {
  const restore = installDom();
  try {
    const rendered = renderTriage({
      direction: { word: "WAIT BEFORE PIVOT", title: "Check the first-use problem before switching.", reason: "The change was not tested." },
      decision: {
        word: "WAIT BEFORE PIVOT", title: "Check the first-use problem before switching.", reason: "Several profiles stopped at setup.",
        next: "Ask five real customers to complete the first task.", measure: "Count who finishes without help.", decisionRule: "Fix the step if two or more get stuck.",
      },
      current: "Getting started", future: "Photo scan", hasPivot: true,
      planReview: {
        current: [{
          text: "Getting started", verdict: "CHECK WITH CUSTOMERS FIRST", rationale: "Several example profiles stopped at setup.",
          clue: { title: "Day 4: several profiles stopped" }, nextStep: "Test setup with five real customers.",
          secondaryClue: { title: "Day 8: more profiles began using the idea", detail: "A positive clue in this computer-made run." },
          measure: "Count who finishes the first task without help.", decisionRule: "Fix the step if two or more get stuck.",
        }],
        proposed: [{
          text: "Photo scan", verdict: "NOT TESTED", rationale: "This change was not applied in the run.",
          nextStep: "Compare the current version with a version that adds photo scan.",
          measure: "Record which version people choose.", decisionRule: "Keep the current version if there is no clear winner.",
        }],
      },
    });
    const text = walk(rendered).map((node) => node.textContent || "").join(" ");
    assert.match(text, /Ask five real customers to complete the first task/);
    assert.match(text, /Test setup with five real customers/);
    assert.match(text, /Day 8: more profiles began using the idea/);
    assert.match(text, /A positive clue in this computer-made run/);
    assert.match(text, /Compare the current version with a version that adds photo scan/);
    const guides = walk(rendered).filter((node) => node.className === "tri-guide");
    assert.equal(guides.length, 3, "the direction and each feature retain their full measurement guidance");
    assert.ok(guides.every((guide) => guide.tagName === "DETAILS" && !guide.open));
    assert.ok(guides.every((guide) => guide.children[0]?.textContent === "What to track and how to decide"));
  } finally { restore(); }
});

test("the patterns screen distinguishes loading from a run with no findings", () => {
  const restore = installDom();
  try {
    const loading = renderFindings({
      view: { fixture: true }, events: [],
      findings: { data: null, loading: true },
      triage: { data: null, loading: true },
    });
    const text = walk(loading).map((node) => node.textContent || "").join(" ");
    assert.match(text, /Looking for clear patterns/i);
    assert.match(text, /Putting together your next-step guide/i);
    assert.doesNotMatch(text, /No clear patterns showed up/i);

    const empty = renderFindings({
      view: { fixture: false }, events: [],
      findings: { data: { findings: [] }, loading: false },
      triage: { data: null, loading: false },
    });
    assert.match(walk(empty).map((node) => node.textContent || "").join(" "), /No clear patterns showed up/i);
  } finally { restore(); }
});

test("the patterns screen shows the three strongest findings first and keeps the rest in a disclosure", () => {
  const restore = installDom();
  try {
    const findings = [24, 21, 12, 8, 5].map((weight, index) => ({
      kind: index % 2 ? "friction" : "tipping-point",
      title: `Pattern ${index + 1}`,
      detail: `Evidence for pattern ${index + 1}.`,
      tick: index,
      weight,
      eventSeqs: [index + 1],
      agentIds: [],
      nextTest: `Check pattern ${index + 1} with five real customers.`,
    }));
    const rendered = renderFindings({
      view: { fixture: false },
      events: findings.map((finding, index) => ({ seq: index + 1, tick: finding.tick })),
      findings: { data: { findings }, loading: false },
      triage: { data: null, loading: false },
    });
    const cards = walk(rendered).filter((node) => node.className === "find-card");
    const visibleCards = rendered.children.filter((node) => node.className === "find-card");
    const more = walk(rendered).find((node) => node.className === "find-more-patterns");
    assert.equal(visibleCards.length, 3, "the first screen leads with only the strongest three patterns");
    assert.deepEqual(visibleCards.map((node) => node.children.find((child) => child.className === "find-head")?.children.at(-1)?.textContent), [
      "Pattern 1", "Pattern 2", "Pattern 3",
    ]);
    assert.equal(cards.length, 5, "all findings remain available");
    assert.equal(more?.tagName, "DETAILS");
    assert.equal(Boolean(more?.open), false, "extra patterns are available without crowding the default view");
    assert.equal(more?.children[0]?.textContent, "Show 2 more patterns");
    assert.match(walk(rendered).map((node) => node.textContent || "").join(" "), /three clearest patterns appear first/i);
  } finally { restore(); }
});

test("a detector over a flat log finds nothing, and every finding carries a next test", () => {
  const flat = {
    population: { agents: [{ id: "a1", segmentId: "s1" }, { id: "a2", segmentId: "s1" }] },
    events: [{ seq: 1, tick: 0, type: "tick.started", payload: {} }],
    metrics: { ticks: [{ tick: 0, stageCounts: { paying: 0 } }, { tick: 1, stageCounts: { paying: 0 } }] },
  };
  assert.deepEqual(detectFindings(flat), [], "no pattern means no finding");

  for (const finding of detectFindings({
    population: { agents: [{ id: "a1", segmentId: "s1" }] },
    events: [
      { seq: 1, tick: 0, type: "agent.decided", actor: "a1", payload: { action: "churn", reason: "too expensive" } },
      { seq: 2, tick: 1, type: "agent.decided", actor: "a1", payload: { action: "churn", reason: "too expensive" } },
    ],
    metrics: { ticks: [] },
  })) {
    assert.ok(nextTestFor(finding).length > 20, "a finding says what would settle it");
  }
});

// ── the routes ─────────────────────────────────────────────────────────────

async function fixture(t) {
  const runsDir = fs.mkdtempSync(path.join(os.tmpdir(), "cf-screen-runs-"));
  const sessionsDir = fs.mkdtempSync(path.join(os.tmpdir(), "cf-screen-sessions-"));
  const evidenceDir = fs.mkdtempSync(path.join(os.tmpdir(), "cf-screen-evidence-"));
  const store = createRunStore(runsDir);
  const server = createAppServer({ sessionsDir, runsDir, evidenceDir, store });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    for (const dir of [runsDir, sessionsDir, evidenceDir]) fs.rmSync(dir, { recursive: true, force: true });
  });
  return { base, evidenceDir, store };
}

const post = (base, route, body) => fetch(`${base}${route}`, {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body || {}),
});

test("the studio ships exactly two examples, and both say what they are", async (t) => {
  const { base } = await fixture(t);
  const { runs } = await (await fetch(`${base}/api/studio/runs`)).json();
  assert.equal(runs.length, 2, "two examples and nothing else");
  assert.deepEqual(runs.map((run) => run.id).sort(), [...EXAMPLE_IDS].sort());
  assert.equal(EXAMPLE_VERSION, 24);
  assert.doesNotMatch(exampleBrief("pawsmatch").targetCustomer, /paper/i, "the target group and current workaround say different things");
  assert.match(exampleBrief("pawsmatch").currentWorkaround, /paper.*booklet/i);
  assert.match(exampleBrief("tallyline").currentWorkaround, /receipts.*email/i);
  for (const run of runs) {
    assert.equal(run.fixture, true);
    assert.equal(run.status, "complete");
    const triage = await (await fetch(`${base}/api/runs/${run.id}/triage`)).json();
    assert.equal(triage.hasPivot, true, `${run.startupName} includes an example plan to compare`);
    assert.ok(triage.decision?.word && triage.decision?.title && triage.decision?.next, "each example has a clear decision and a real-world next step");
    assert.equal(triage.direction?.word, "WAIT BEFORE PIVOT", `${run.startupName} separates a direction recommendation from feature clues`);
    assert.ok(triage.planReview?.current?.length && triage.planReview?.proposed?.length, "each example gives feature and pivot actions");
    const demoBrief = exampleBrief(run.id === "fixture-pawsmatch" ? "pawsmatch" : "tallyline");
    assert.ok(triage.planReview.current[0].nextStep.includes(demoBrief.firstUsefulTask), `${run.startupName} gives task-specific advice`);
    assert.deepEqual(triage.actions?.map((action) => action.label), ["KEEP TESTING", "CHECK FIRST", "PROTOTYPE NEXT", "DON'T CUT YET"], "each example leads to the same clear founder actions");
    for (const item of [...triage.planReview.current, ...triage.planReview.proposed]) {
      assert.ok(item.text && item.verdict && item.rationale && item.nextStep, "every demo item has a verdict, reason and action");
    }
    assert.ok(triage.planReview.proposed.every((item) => item.verdict === "NOT TESTED"), "possible changes are never presented as tested by the baseline");
    if (run.id === "example-tallyline") {
      assert.match(triage.planReview.proposed.map((item) => item.text).join(" "), /Flag missing receipts before month-end/i, "the example includes a realistic pivot to compare");
      assert.equal(triage.decision.word, "CHECK FIRST");
      assert.match(triage.actions[1].title, /First useful receipt match/i);
      assert.deepEqual(triage.planReview.current.map((item) => item.verdict), ["FOCUS NEXT", "CHECK FIRST", "CHECK WITH CUSTOMERS", "CHECK WITH CUSTOMERS", "TEST BEFORE CUTTING"]);
    }
    if (run.id === "fixture-pawsmatch") {
      assert.deepEqual(
        triage.planReview.current.map((item) => item.text),
        ["Community posts", "Getting started", "Vet guidance", "Digital pet health records"],
        "the example reviews actual product features and the first-use experience",
      );
      assert.equal(triage.decision.word, "CHECK FIRST");
      assert.match(triage.actions[2].title, /Photo scan for paper health records/);
      assert.equal(triage.planReview.current.find((item) => item.text === "Getting started")?.verdict, "CHECK FIRST");
      assert.match(triage.decision.reason, /computer-made profiles shared a similar stopping reason/i);
      for (const name of ["Vet guidance", "Digital pet health records"]) {
        const review = triage.planReview.current.find((item) => item.text === name);
        assert.ok(review?.clue?.title, `${name} shows the example message that informed its review`);
        assert.match(review.clue.detail, /example message.*not real customer feedback/i);
      }
    }
  }

  const kinds = [];
  for (const key of EXAMPLE_KEYS) {
    const view = await (await fetch(`${base}/api/runs/${EXAMPLE_IDS[EXAMPLE_KEYS.indexOf(key)]}/view`)).json();
    kinds.push(view.startupName);
    assert.ok(view.series.length === 30, "each example has thirty days to read");
    assert.ok(view.agents.length > 0);
    assert.ok(view.brief.realWorldTestRule, `${view.startupName} includes an example real-customer decision rule`);
    assert.ok(view.findings?.length, "and findings computed when it was seeded");
    assert.ok(view.findings.every((finding) => Number.isInteger(finding.tick)), "each one names the day it happened");
  }
  assert.match(kinds.join(" "), /PawsMatch/);
  assert.match(kinds.join(" "), /Tallyline/);
});

test("the demonstration route runs the pipeline without writing evidence", async (t) => {
  const { base, evidenceDir } = await fixture(t);
  const response = await post(base, "/api/signals/demo", { example: "pawsmatch" });
  assert.equal(response.status, 200);
  const body = await response.json();

  assert.equal(body.demo, true);
  assert.ok(body.items.length >= 4);
  assert.ok(body.series.length >= 1);
  assert.ok(body.brief.coverage.statements[0].includes("Sample search"));
  assert.equal(body.stored.added, 0);
  assert.equal(fs.existsSync(path.join(evidenceDir, "items.jsonl")), false, "a demonstration must not become evidence on disk");

  const unknown = await post(base, "/api/signals/demo", { example: "nope" });
  assert.equal(unknown.status, 400);
  assert.match((await unknown.json()).error, /pawsmatch, tallyline/);
});

test("findings are served from the run's own log and can be recomputed", async (t) => {
  const { base } = await fixture(t);

  const cached = await (await fetch(`${base}/api/runs/fixture-pawsmatch/findings`)).json();
  assert.ok(cached.findings.length > 0);
  assert.equal(cached.cached, true, "seeded findings are served without walking the log again");
  assert.ok(cached.findings.every((finding) => finding.eventSeqs.length > 0), "every finding points at events");
  assert.ok(cached.findings.every((finding) => typeof finding.nextTest === "string" && finding.nextTest.length > 20));
  assert.ok(cached.findings.every((finding) => !/\ba\d+\b|led by/i.test(`${finding.title} ${finding.detail}`)), "saved examples hide internal customer IDs");

  const fresh = await (await fetch(`${base}/api/runs/fixture-pawsmatch/findings?recompute=1`)).json();
  assert.equal(fresh.cached, false);
  assert.deepEqual(fresh.findings.map((finding) => finding.title), cached.findings.map((finding) => finding.title), "recomputing the same log gives the same findings");

  assert.equal((await fetch(`${base}/api/runs/nope/findings`)).status, 404);
  assert.equal((await fetch(`${base}/api/runs/..%2Fetc/findings`)).status, 400);
});

test("saved findings from an older detector version refresh automatically", async (t) => {
  const { base, store } = await fixture(t);
  const initial = await (await fetch(`${base}/api/runs/fixture-pawsmatch/findings`)).json();
  assert.equal(initial.version, FINDINGS_VERSION);
  assert.equal(initial.cached, true, "example findings are already prepared for the first read");

  const run = await store.readRun("fixture-pawsmatch");
  await store.writeFindings("fixture-pawsmatch", { ...run.findings, version: FINDINGS_VERSION - 1 });
  const refreshed = await (await fetch(`${base}/api/runs/fixture-pawsmatch/findings`)).json();
  assert.equal(refreshed.cached, false, "an older count is not silently reused");
  assert.equal(refreshed.version, FINDINGS_VERSION);

  const cached = await (await fetch(`${base}/api/runs/fixture-pawsmatch/findings`)).json();
  assert.equal(cached.cached, true, "the new result is reusable after refresh");
});

test("both examples have signal tapes that match their own briefs", async (t) => {
  const { base } = await fixture(t);
  const listing = await (await fetch(`${base}/api/signals/tapes`)).json();
  assert.equal(listing.tapes.length, 2);
  assert.equal(listing.note, DEMO_TAPE_NOTE);
  assert.equal(listing.examples.length, 2);

  for (const example of listing.examples) {
    const response = await post(base, "/api/signals/demo", { example: example.key });
    const body = await response.json();
    assert.equal(body.brief.brief.startupName, example.label, "the tape speaks about the example it belongs to");
    assert.ok(body.brief.themes.length >= 2, `${example.key} produced more than one theme`);
    assert.ok(body.brief.trends.length >= 1);
  }
});

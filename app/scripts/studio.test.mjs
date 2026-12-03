import "./test-env.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildExampleRun, buildFixtureRun, exampleBrief, FIXTURE_ID, buildPopulation, buildGraph } from "../lib/fixture-run.mjs";
import { neutralSegments } from "../lib/world/segments.mjs";
import { runToView, sessionToView } from "../lib/viewmodel.mjs";
import { validateEvent, unjustifiedReturns } from "../lib/engine/eventlog.mjs";
import { detectFindings } from "../lib/analyst/findings.mjs";
import { planTriage } from "../lib/analyst/triage.mjs";
import { createLegacySession } from "./fixtures/legacy.mjs";
import { layoutNetwork, stageAt, stageCountsAt, STAGES, STAGE_STYLE, renderSegments, renderFlow, renderNetwork } from "../public/lens.mjs";
import { DEFAULT_FEED_TYPE, renderTimeline, renderInspector, renderFeed, renderFeedFilters } from "../public/panels.mjs";
import { selectInitialRun, selectCompletedFallback } from "../public/run-selection.mjs";
import { PAWSMATCH_DEMO_BRIEF, TALLYLINE_AI_DEMO_BRIEF } from "../public/demo-samples.mjs";

test("the active real run resumes before the example", () => {
  const runs = [
    { id: "demo", fixture: true, status: "complete" },
    { id: "old-real", status: "complete" },
    { id: "active-real", status: "running" },
  ];
  assert.equal(selectInitialRun(runs), "active-real");
});

test("the latest completed real run opens before the example", () => {
  const runs = [
    { id: "demo", fixture: true, status: "complete" },
    { id: "latest-real", status: "complete" },
  ];
  assert.equal(selectInitialRun(runs), "latest-real");
});

test("an explicit run link wins and the example is the empty-workspace fallback", () => {
  const runs = [
    { id: "demo", fixture: true, status: "complete" },
    { id: "real", status: "complete" },
  ];
  assert.equal(selectInitialRun(runs, "demo"), "demo");
  assert.equal(selectInitialRun([{ id: "demo", fixture: true, status: "complete" }]), "demo");
});

test("an unfinished real run remains visible as a stopped state instead of falling back to a demo", () => {
  const runs = [
    { id: "demo", fixture: true, status: "complete" },
    { id: "last-real", status: "interrupted" },
  ];
  assert.equal(selectInitialRun(runs), "last-real");
});

test("a stopped run can show the latest finished result behind its recovery dialog", () => {
  const runs = [
    { id: "demo", fixture: true, status: "complete" },
    { id: "last-real", status: "cancelled" },
    { id: "previous-real", status: "complete" },
  ];
  assert.equal(selectCompletedFallback(runs, "last-real"), "previous-real");
  assert.equal(selectCompletedFallback(runs.slice(0, 2), "last-real"), "demo");
});

// The fixture is now driven by the engine, so it is asynchronous. One default
// run is built once for the whole file; tests that vary the seed await their own.
const BASE_RUN = await buildFixtureRun({ seed: 20260101 });
const BASE_VIEW = runToView({ ...BASE_RUN, events: BASE_RUN.events }, { eventCount: BASE_RUN.events.length });

function fixtureView() {
  return { run: BASE_RUN, view: BASE_VIEW };
}

// ── the generated run ───────────────────────────────────────────────────────

test("the fixture is deterministic and internally valid", async () => {
  const first = await buildFixtureRun({ seed: 5 });
  const second = await buildFixtureRun({ seed: 5 });
  assert.deepEqual(first.metrics.summary, second.metrics.summary);
  assert.equal(first.events.length, second.events.length);
  assert.deepEqual(first.events.map((event) => event.seq), second.events.map((event) => event.seq));

  let previousSeq = 0;
  for (const event of first.events) { validateEvent(event, { previousSeq }); previousSeq = event.seq; }
  assert.equal(unjustifiedReturns(first.events).length, 0, "no customer returns to activity without a cause");
});

test("each worked example uses customer messages that fit its business", async () => {
  const paws = await buildExampleRun("pawsmatch");
  const pawsPosts = paws.events.filter((event) => event.type === "post.created").map((event) => event.payload.text).join(" ");
  assert.match(pawsPosts, /pet|vet|health record/i);
  assert.doesNotMatch(pawsPosts, /booked a check-in|booking a check-in/i, "the baseline does not claim a future booking feature already exists");
  assert.match(paws.brief.oneLinePitch, /mobile.*app/i, "the consumer example states the product form that its app-store search depends on");
  assert.equal(paws.manifest.demoKind, "illustrative", "the example is not presented as real customer research");

  const tally = await buildExampleRun("tallyline");
  const tallyPosts = tally.events.filter((event) => event.type === "post.created").map((event) => event.payload.text).join(" ");
  assert.match(tallyPosts, /receipt|workpaper|reconcil|month-end/i);
  assert.match(tally.brief.currentPlan, /Bank feed reconciliation/i);
  assert.match(tally.brief.currentPlan, /Partner-ready workpaper/i);
  assert.doesNotMatch(tallyPosts, /pet|vet/i, "the accounting example does not inherit pet-care messages");
  const tallyReasons = tally.events.filter((event) => event.type === "agent.decided").map((event) => event.payload.reason).join(" ");
  assert.doesNotMatch(tallyReasons, /\b(pet|vet|clinic|record|vaccination)\b/i, "the accounting example's simulated choices use domain-neutral reasons");
});

test("interactive PawsMatch and Tallyline demos use the same briefs as their finished examples", () => {
  const fields = [
    "decisionFocus", "startupName", "targetCustomer", "currentWorkaround", "oneLinePitch", "businessModel",
    "proposedPricing", "targetGeography", "currentPlan", "futurePlan", "realWorldTestRule", "firstUsefulTask", "buyerRole",
  ];
  for (const [key, demoBrief] of [["pawsmatch", PAWSMATCH_DEMO_BRIEF], ["tallyline", TALLYLINE_AI_DEMO_BRIEF]]) {
    const finishedBrief = exampleBrief(key);
    assert.ok(demoBrief.firstUsefulTask, `${key} demo defines a concrete customer task`);
    for (const field of fields) {
      assert.equal(demoBrief[field], finishedBrief[field], `${key} ${field} stays aligned across run modes`);
    }
  }
  assert.equal(PAWSMATCH_DEMO_BRIEF.buyerRole, "", "the consumer user is also the payer, so there is no separate approver");
  assert.match(TALLYLINE_AI_DEMO_BRIEF.buyerRole, /engagement partner/i, "Tallyline has a separate business approver");
});

test("example customer profiles stay inside their stated market and role", async () => {
  const metroManila = new Set([
    "BGC, Taguig", "Ortigas, Pasig", "Quezon City", "Makati", "Marikina",
    "Mandaluyong", "Alabang, Muntinlupa", "Pasay",
  ]);
  const paws = await buildExampleRun("pawsmatch");
  const tally = await buildExampleRun("tallyline");
  assert.ok(paws.population.agents.every((agent) => metroManila.has(agent.attrs.city)), "PawsMatch profiles should match its Metro Manila target");
  assert.ok(paws.population.agents.every((agent) => /dog owner|cat owner|multiple pets|pet owner/i.test(agent.attrs.occupation)), "PawsMatch profiles should reflect pet owners");
  assert.ok(tally.population.agents.every((agent) => metroManila.has(agent.attrs.city)), "Tallyline profiles should match its Metro Manila target");
  assert.ok(tally.population.agents.every((agent) => /account|bookkeep|audit|tax|partner/i.test(agent.attrs.occupation)), "Tallyline profiles should have accounting-related roles");

  const tallyPosts = tally.events.filter((event) => event.type === "post.created").map((event) => event.payload.text).join(" ");
  assert.doesNotMatch(tallyPosts, /receipt matched without another email/i, "the current manual follow-up flow must not sound like future automatic matching");
});

test("each worked example demonstrates feature checks, prototype guidance and a no-cut limit", async () => {
  const review = async (key) => {
    const run = await buildExampleRun(key);
    return planTriage({ run: { ...run, findings: detectFindings(run) }, brief: run.brief });
  };

  const paws = await review("pawsmatch");
  assert.equal(paws.decision.word, "CHECK FIRST");
  assert.match(paws.decision.next, /show the offer at PHP 299 one-time vet e-consult.*completed bookings or payments, not verbal interest/i);
  assert.match(paws.decision.measure, /completed bookings or payments at PHP 299 one-time vet e-consult/i);
  assert.doesNotMatch(paws.decision.next, /buyer role|approver|paid pilot/i);
  assert.match(paws.actions[0].title, /Community posts/);
  assert.match(paws.actions[1].title, /Getting started/);
  assert.match(paws.actions[2].title, /paper health records/);
  assert.equal(paws.actions[3].label, "DON'T CUT YET");

  const tally = await review("tallyline");
  assert.equal(tally.decision.word, "CHECK FIRST");
  assert.match(tally.decision.next, /Engagement partner.*approve a paid pilot at PHP 2400 per seat per month/i);
  assert.match(tally.actions[0].title, /Bank feed reconciliation/);
  assert.match(tally.actions[1].title, /First useful receipt match/);
  assert.match(tally.actions[2].title, /Automatic receipt matching/);
  assert.equal(tally.actions[3].label, "DON'T CUT YET");
  assert.deepEqual(tally.planReview.current.map((item) => item.verdict), ["FOCUS NEXT", "CHECK FIRST", "CHECK WITH CUSTOMERS", "CHECK WITH CUSTOMERS", "TEST BEFORE CUTTING"]);
});

test("the fixture has a real graph, exact segment mix and 30 ticks", () => {
  const { run } = fixtureView();
  assert.equal(run.population.agents.length, 100);
  assert.ok(run.graph.edges.length > 100, "the graph is dense enough to draw");
  assert.equal(run.metrics.ticks.length, 30);
  const bySegment = {};
  for (const agent of run.population.agents) bySegment[agent.segmentId] = (bySegment[agent.segmentId] || 0) + 1;
  assert.deepEqual(bySegment, { seg_power_user: 15, seg_mainstream: 35, seg_skeptic: 30, seg_price: 20 });
  assert.equal(new Set(run.population.agents.map((agent) => agent.attrs.name)).size, 100, "names are unique");
});

test("activity climbs smoothly rather than jumping, and never leaves 0–100%", () => {
  const { run } = fixtureView();
  const shares = run.metrics.ticks.map((entry) => entry.activeShare);
  const peak = Math.max(...shares);
  assert.ok(peak > 0.3, `peak activity should be material, saw ${peak}`);
  assert.ok(shares.every((value) => value >= 0 && value <= 1), "shares stay in range");
  const biggestStep = shares.slice(1).reduce((worst, value, index) => Math.max(worst, Math.abs(value - shares[index])), 0);
  assert.ok(biggestStep < 0.15, `no single day may move activity by more than 15 points, saw ${Math.round(biggestStep * 100)}`);
  assert.ok(shares.at(-1) > 0.25, "the population is still engaged at the end of the window");
});

test("the policy responds to its parameters, so activity can be made to decay", async () => {
  const healthy = await buildFixtureRun({ seed: 4 });
  const hostile = await buildFixtureRun({ seed: 4, weights: { churnPayBase: 0.5, churnPaySkill: 0.4, lapseBase: 0.25, lapseSkill: 0.25 } });
  const healthyEnd = healthy.metrics.ticks.at(-1).activeShare;
  const hostileEnd = hostile.metrics.ticks.at(-1).activeShare;
  assert.ok(hostileEnd < healthyEnd, "raising churn and lapse must lower final activity");
  assert.ok(hostile.metrics.ticks.length === healthy.metrics.ticks.length, "both runs cover the same window");
});

test("different seeds give different curves, which is why replicates exist", async () => {
  const a = (await buildFixtureRun({ seed: 11 })).metrics.ticks.map((entry) => entry.activeShare);
  const b = (await buildFixtureRun({ seed: 12 })).metrics.ticks.map((entry) => entry.activeShare);
  assert.notDeepEqual(a, b);
});

test("a different population size still produces a consistent run", () => {
  const segments = neutralSegments();
  const population = buildPopulation({ seed: 3, count: 40, segments });
  assert.equal(population.agents.length, 40);
  const graph = buildGraph({ seed: 3, agents: population.agents, channels: ["community:general"] });
  assert.ok(graph.edges.length > 0);
});

// ── the view contract the studio reads ──────────────────────────────────────

test("the view model carries every field the studio depends on", () => {
  const { view } = fixtureView();
  for (const key of ["id", "startupName", "status", "agents", "segments", "graph", "series", "summary", "ticks", "capabilities", "brief", "seed", "eventCount"]) {
    assert.ok(key in view, `view is missing ${key}`);
  }
  assert.equal(view.id, FIXTURE_ID);
  assert.equal(view.fixture, true);
  assert.equal(view.series.length, view.ticks.planned);
  assert.deepEqual(view.capabilities, { network: true, playback: true, scrub: true, chat: true });
  assert.equal(view.brief.decisionFocus, "pivot", "the report view retains the founder's requested decision");
  for (const key of ["oneLinePitch", "targetCustomer", "targetGeography", "businessModel", "proposedPricing"]) {
    assert.equal(typeof view.brief[key], "string");
  }
  assert.match(view.brief.realWorldTestRule, /Review after five/);
  assert.ok("sampling" in view, "the view reports how customer profile labels were chosen");
  assert.equal(view.segments.length, 4);
  assert.equal(view.segments.reduce((sum, segment) => sum + segment.members, 0), 100);
  for (const agent of view.agents) {
    assert.ok(Array.isArray(agent.changes), "each agent carries its stage history");
    assert.equal(typeof agent.segmentName, "string");
  }
  assert.ok(view.agents.some((agent) => agent.changes.length > 0), "at least one agent moves");
});

test("a legacy session becomes a three-tick view with no graph", () => {
  const view = sessionToView(createLegacySession());
  assert.equal(view.legacy, true);
  assert.equal(view.series.length, 3);
  assert.equal(view.agents.length, 20);
  assert.equal(view.graph, null);
  assert.equal(view.capabilities.network, false, "a run with no edges must not offer the network lens");
  assert.equal(view.threads.length, 6, "legacy threads survive for the feed");
  assert.ok(view.critique, "legacy critique survives");
});

// ── lens maths ──────────────────────────────────────────────────────────────

test("stageAt resolves the stage at a tick from recorded changes", () => {
  const agent = { changes: [{ tick: 0, stage: "aware" }, { tick: 4, stage: "trial" }, { tick: 9, stage: "active" }] };
  assert.equal(stageAt(agent, 0), "aware");
  assert.equal(stageAt(agent, 3), "aware");
  assert.equal(stageAt(agent, 4), "trial");
  assert.equal(stageAt(agent, 30), "active");
  assert.equal(stageAt({ changes: [] }, 5), "unaware");
  assert.equal(stageAt({}, 5), "unaware");
});

test("customer status charts begin at the imported starting stage", () => {
  const view = {
    agents: [
      { initialStage: "paying", changes: [] },
      { initialStage: "unaware", changes: [{ tick: 2, stage: "aware" }] },
    ],
  };
  assert.equal(stageAt(view.agents[0], 0), "paying");
  assert.equal(stageCountsAt(view, 0).paying, 1);
  assert.equal(stageCountsAt(view, 0).unaware, 1);
  assert.equal(stageCountsAt(view, 2).aware, 1, "later recorded behavior still takes precedence over the imported start");
});

test("stage counts for a tick always add up to the population", () => {
  const { view } = fixtureView();
  for (const tick of [0, 5, 14, 29]) {
    const counts = stageCountsAt(view, tick);
    assert.equal(Object.values(counts).reduce((sum, value) => sum + value, 0), view.agents.length);
    for (const stage of STAGES) assert.ok(counts[stage] >= 0);
  }
});

test("every stage has both a colour and a non-colour cue", () => {
  for (const stage of STAGES) {
    assert.ok(STAGE_STYLE[stage], `no style for ${stage}`);
    assert.match(STAGE_STYLE[stage].color, /^#[0-9a-f]{6}$/i);
    assert.ok(STAGE_STYLE[stage].mark && STAGE_STYLE[stage].mark !== "", `${stage} relies on colour alone`);
  }
  const marks = STAGES.map((stage) => STAGE_STYLE[stage].mark);
  assert.equal(new Set(marks).size, marks.length, "each stage has a distinct mark");
});

test("the network layout is deterministic, bounded and finite", () => {
  const { view } = fixtureView();
  const a = layoutNetwork(view, { iterations: 40 });
  const b = layoutNetwork(view, { iterations: 40 });
  assert.deepEqual(a.nodes.map((node) => [node.id, Math.round(node.x), Math.round(node.y)]), b.nodes.map((node) => [node.id, Math.round(node.x), Math.round(node.y)]));
  assert.equal(a.nodes.length, 100);
  for (const node of a.nodes) {
    assert.ok(Number.isFinite(node.x) && Number.isFinite(node.y), "positions are finite");
    assert.ok(node.x >= 0 && node.x <= a.width && node.y >= 0 && node.y <= a.height, "positions stay in bounds");
  }
  assert.ok(a.edges.length > 0 && a.edges.every((edge) => edge.source && edge.target));
});

// ── rendering, against a minimal DOM shim ───────────────────────────────────
// The renderers are pure functions over the view model; this exercises them
// without a browser so a crash is caught in CI rather than by a user.

function makeNode(tag) {
  const node = {
    tagName: tag.toUpperCase(),
    className: "",
    textContent: "",
    title: "",
    type: "",
    hidden: false,
    style: {},
    dataset: {},
    children: [],
    attributes: {},
    listeners: {},
    classList: {
      add(name) { if (!node.className.split(" ").includes(name)) node.className = `${node.className} ${name}`.trim(); },
      toggle(name, force) {
        const on = force === undefined ? !node.className.split(" ").includes(name) : force;
        if (on) node.classList.add(name);
        else node.className = node.className.split(" ").filter((entry) => entry !== name).join(" ");
      },
    },
    append(...items) { for (const item of items) node.children.push(item); },
    setAttribute(name, value) { node.attributes[name] = String(value); },
    addEventListener(name, handler) { (node.listeners[name] ||= []).push(handler); },
    getContext() {
      const noop = () => {};
      return { setTransform: noop, clearRect: noop, beginPath: noop, moveTo: noop, lineTo: noop, stroke: noop, arc: noop, fill: noop, strokeStyle: "", fillStyle: "", lineWidth: 0 };
    },
    getBoundingClientRect() { return { width: 900, height: 420, left: 0, top: 0 }; },
    focus() {},
    scrollTop: 0,
    scrollHeight: 0,
  };
  return node;
}

function installDom() {
  const previous = globalThis.document;
  globalThis.document = {
    createElement: (tag) => makeNode(tag),
    createElementNS: (_ns, tag) => makeNode(tag),
    createDocumentFragment: () => makeNode("#fragment"),
    querySelector: () => null,
    addEventListener: () => {},
  };
  return () => { globalThis.document = previous; };
}

function count(root) {
  return root.children.reduce((sum, child) => sum + 1 + count(child), 0);
}

test("each lens renders without throwing and shows every agent", () => {
  const restore = installDom();
  try {
    const { view } = fixtureView();
    const state = { tick: 12, selectedAgentId: null, selectedSegmentId: null, lens: "segments" };

    const segments = renderSegments(view, state);
    const dots = [];
    const walk = (node) => { for (const child of node.children) { if (child.dataset?.agent) dots.push(child); walk(child); } };
    walk(segments.node);
    assert.equal(dots.length, 100, "every agent has a dot");
    assert.equal(segments.legend.length, STAGES.length);

    const groupRows = view.segments.map((segment) => ({
      id: segment.id,
      members: segment.members,
      stillUsing: { n: 3, median: 4, low: 2, high: 7 },
      paying: { n: 3, median: 1, low: 0, high: 3 },
    }));
    const cohortView = { ...view, ensemble: { count: 3, cohortTicks: [{ tick: 12, cohorts: groupRows }] } };
    const cohortLens = renderSegments(cohortView, state);
    const cohortText = [];
    const collect = (node) => { if (node.textContent) cohortText.push(node.textContent); for (const child of node.children || []) collect(child); };
    collect(cohortLens.node);
    assert.match(cohortText.join(" "), /Day 13: \d+ of \d+ still using/);
    assert.match(cohortText.join(" "), /Across 3 repeat runs/);
    assert.match(cohortText.join(" "), /These customer groups are computer-made examples, not a survey\. Repeating the same setup shows how much results can vary for each group/i);

    const flow = renderFlow(view, state);
    assert.equal(flow.node.tagName, "SVG");
    assert.ok(count(flow.node) > STAGES.length, "one polygon per stage at least");

    const layout = layoutNetwork(view);
    const network = renderNetwork(view, state, layout);
    assert.equal(typeof network.redraw, "function");
    network.redraw();
    assert.ok(network.node.children.length >= 2);
  } finally { restore(); }
});

test("the network lens refuses a run with no graph instead of drawing a fake one", () => {
  const restore = installDom();
  try {
    const view = sessionToView(createLegacySession());
    const result = renderNetwork(view, { tick: 0, selectedAgentId: null }, { nodes: [], edges: [], width: 10, height: 10 });
    assert.equal(result.node.className, "empty-stage");
    assert.equal(result.redraw, undefined);
  } finally { restore(); }
});

test("timeline, inspector and feed render for both a fixture and a legacy run", () => {
  const restore = installDom();
  try {
    const { view } = fixtureView();
    const state = { tick: 9, selectedAgentId: null, selectedEvent: null, feedType: "all", selectedSegmentId: null };

    const timeline = renderTimeline(view, state, {});
    assert.ok(count(timeline) > 30, "a column per tick plus the scrubber");

    const workaround = "Customers keep paper appointment cards and call the clinic for openings.";
    const summary = renderInspector({ ...view, brief: { ...view.brief, currentWorkaround: workaround } }, state, {});
    assert.ok(count(summary) > 5, "the run summary has content");
    const summaryText = [];
    const collectSummaryText = (node) => {
      if (node.textContent) summaryText.push(node.textContent);
      for (const child of node.children || []) collectSummaryText(child);
    };
    collectSummaryText(summary);
    assert.ok(summaryText.includes("What they do today"));
    assert.ok(summaryText.includes(workaround));
    const findFactRow = (node, label) => {
      if (node.className?.split(" ").includes("fact") && node.children?.[0]?.textContent === label) return node;
      for (const child of node.children || []) {
        const match = findFactRow(child, label);
        if (match) return match;
      }
      return null;
    };
    assert.ok(findFactRow(summary, "What they do today")?.className.includes("fact-long"), "long brief details can use the full inspector width");
    assert.ok(!findFactRow(summary, "Days in this run")?.className.includes("fact-long"), "short numeric facts keep their compact label/value row");

    const pairedSummary = renderInspector({
      ...view,
      ensemble: {
        count: 5,
        headline: { day30Active: { n: 5, median: 40, low: 30, high: 50 }, day30Paying: { n: 5, median: 6, low: 3, high: 9 } },
        cohortTicks: [{
          tick: state.tick,
          cohorts: view.segments.map((segment, index) => ({
            id: segment.id,
            members: segment.members,
            stillUsing: { n: 5, low: index === 0 ? 2 : 1, high: index === 0 ? 5 : 3 },
            paying: { n: 5, low: 0, high: 0 },
          })),
        }],
        scenario: { interventions: [{ kind: "price", detail: "Lower the price." }] },
        pairedComparison: {
          count: 5,
          metrics: { day30Active: { n: 5, median: 3, low: -2, high: 7 }, day30Paying: { n: 5, median: 1, low: -1, high: 2 } },
        },
      },
    }, state, {});
    const pairedText = [];
    const collectPairedText = (node) => { if (node.textContent) pairedText.push(node.textContent); for (const child of node.children || []) collectPairedText(child); };
    collectPairedText(pairedSummary);
    assert.ok(pairedText.includes("Compared with the original in 5 comparisons using the same example customers"));
    assert.ok(pairedText.includes("Both versions used the same computer-made customers and starting conditions. This is evidence from the model, not proof about the market."));
    assert.ok(pairedText.includes("+3 percentage points; observed range -2 percentage points to +7 percentage points"));
    assert.ok(pairedText.includes("+1 customer; observed range -1 customer to +2 customers"));
    assert.match(pairedText.join(" "), /Middle: 40% · most runs: 30%–50%/);
    assert.match(pairedText.join(" "), /Middle: 6 of 100 · most runs: 3–9/);
    assert.match(pairedText.join(" "), /\d+ profiles · Day 10: \d+ of \d+ still using \(\d+%\), \d+ paying/);
    assert.match(pairedText.join(" "), /Across 5 repeat runs: 2–5 of \d+ still using it; no one paying in any of the 5 repeat runs/);

    const agent = view.agents.find((entry) => entry.changes.length > 1);
    const detail = renderInspector(view, { ...state, selectedAgentId: agent.id }, {});
    assert.ok(count(detail) > 5, "the agent card has content");

    const noMarketView = {
      ...view,
      agents: view.agents.map((entry) => entry.id === agent.id ? { ...entry, city: "" } : entry),
    };
    const noMarketDetail = renderInspector(noMarketView, { ...state, selectedAgentId: agent.id }, {});
    const noMarketText = [];
    const collectNoMarketText = (node) => {
      if (node.textContent) noMarketText.push(node.textContent);
      for (const child of node.children || []) collectNoMarketText(child);
    };
    collectNoMarketText(noMarketDetail);
    assert.ok(noMarketText.includes(`${agent.segmentName} · Market not specified`));

    const event = { seq: 12, tick: 3, type: "agent.state_changed", actor: agent.id, payload: { from: "aware", to: "trial" } };
    const eventCard = renderInspector(view, { ...state, selectedEvent: event }, {});
    assert.ok(count(eventCard) > 3);

    const filters = renderFeedFilters(state, {});
    assert.equal(filters.children.length, 5);
  } finally { restore(); }
});

test("a finding is a marker on the day it happened, and on no other day", () => {
  const restore = installDom();
  try {
    const { view } = fixtureView();
    const state = { tick: 9, selectedAgentId: null, selectedEvent: null, feedType: "all", selectedSegmentId: null };
    const dated = {
      ...view,
      findings: [
        { kind: "tipping-point", tick: 9, title: "Day 9: more paying", eventSeqs: [1] },
        { kind: "friction", tick: 3, title: "Two people left for the same reason", eventSeqs: [2] },
        { kind: "cascade", tick: null, title: "An undated pattern", eventSeqs: [3] },
      ],
    };

    const timeline = renderTimeline(dated, state, {});
    const track = timeline.children[1];
    const markAt = (tick) => track.children[tick].children.find((child) => child.className === "tl-mark");

    assert.ok(markAt(9), "the day the finding happened carries a marker");
    assert.ok(markAt(3));
    assert.equal(markAt(4), undefined, "an unremarkable day is unmarked");
    assert.match(track.children[9].attributes["aria-label"], /1 pattern stood out/);
    assert.equal(track.children[4].attributes["aria-label"], "Show day 4");
    assert.match(track.children[9].title, /Day 9: more paying/, "the marker says what it is on hover");

    const marked = track.children.filter((column) => column.children.some((child) => child.className === "tl-mark"));
    assert.equal(marked.length, 2, "a finding with no day is not drawn on day zero");

    // A run with no findings draws no markers at all, rather than an empty frame.
    const plain = renderTimeline({ ...view, findings: null }, state, {});
    assert.equal(plain.children[1].children.filter((column) => column.children.some((child) => child.className === "tl-mark")).length, 0);
  } finally { restore(); }
});

test("the feed filters by day, by type, and reports an honest empty state", () => {
  const restore = installDom();
  try {
    const { view, run } = fixtureView();
    const state = { tick: 5, feedType: "all", selectedEvent: null, selectedSegmentId: null };
    const feed = renderFeed(run.events, state, {});
    assert.ok(feed.children.length > 0);
    const seen = [];
    for (const item of feed.children) {
      const button = item.children[0];
      if (!button) continue;
      seen.push(Number(button.children[0].textContent.match(/\d+/)?.[0]));
    }
    assert.ok(seen.every((day) => Number.isInteger(day) && day <= 5), "no event from the future leaks into the feed");

    const moved = renderFeed(run.events, { ...state, feedType: "agent.state_changed" }, {});
    assert.ok(moved.children.length > 0);

    const empty = renderFeed(run.events, { ...state, tick: -1 }, {});
    assert.equal(empty.children[0].className, "feed-empty");
    void view;
  } finally { restore(); }
});

test("customer activity opens on useful status changes and keeps every update available", () => {
  const restore = installDom();
  try {
    assert.equal(DEFAULT_FEED_TYPE, "agent.state_changed");
    const filters = renderFeedFilters({ feedType: DEFAULT_FEED_TYPE });
    assert.equal(filters.children[0].textContent, "Status changes");
    assert.ok(filters.children[0].className.includes("active"));
    assert.equal(filters.children[1].textContent, "All updates");

    const { run } = fixtureView();
    const feed = renderFeed(run.events, { tick: 30, feedType: DEFAULT_FEED_TYPE, selectedEvent: null, selectedSegmentId: null }, {});
    assert.ok(feed.children.length > 0);
    assert.ok(feed.children.every((item) => item.children[0]?.children[1]?.textContent === "Status changed"));

    const manyChanges = Array.from({ length: 80 }, (_, seq) => ({
      seq,
      tick: seq,
      type: DEFAULT_FEED_TYPE,
      actor: `a${seq}`,
      payload: { from: "trial", to: "active" },
    }));
    const conciseFeed = renderFeed(manyChanges, { tick: 99, feedType: DEFAULT_FEED_TYPE, selectedEvent: null, selectedSegmentId: null }, {});
    assert.equal(conciseFeed.children.length, 40, "the default view stays to the latest 40 changes");
    assert.equal(conciseFeed.children[0].children[0].children[0].textContent, "Day 79", "the most recent change appears first");

    const empty = renderFeed([], { tick: 0, feedType: DEFAULT_FEED_TYPE, selectedSegmentId: null }, {});
    assert.equal(empty.children[0].textContent, "No customer status changes yet. Choose All updates to see other activity.");
  } finally { restore(); }
});

// ── table equivalents, roving focus, report ─────────────────────────────────

test("every lens has a table equivalent with the same numbers", async () => {
  const restore = installDom();
  try {
    const { lensTable } = await import("../public/tables.mjs");
    const { view } = fixtureView();
    const state = { tick: 14, lens: "segments", selectedAgentId: null, selectedSegmentId: null };

    const segments = lensTable(view, state);
    assert.equal(segments.className, "lens-table-wrap");
    const table = segments.children[0];
    assert.equal(table.tagName, "TABLE");
    const caption = table.children[0];
    assert.match(caption.textContent, /day 15/);
    const body = table.children[2];
    assert.equal(body.children.length, view.segments.length + 1, "one row per segment plus a total");

    // The table's totals agree with the lens maths.
    const counts = stageCountsAt(view, state.tick);
    const total = body.children.at(-1);
    assert.equal(total.children[1].textContent, String(view.agents.length));
    assert.match(total.children.at(-2).textContent, new RegExp(`^${counts.active + counts.paying} of ${view.agents.length} \\(`));

    const flow = lensTable(view, { ...state, lens: "flow" });
    assert.equal(flow.children[0].children[2].children.length, view.series.length);

    const network = lensTable(view, { ...state, lens: "network" });
    assert.equal(network.children[0].children[2].children.length, 25);

    const legacy = sessionToView(createLegacySession());
    const legacyNetwork = lensTable(legacy, { ...state, lens: "network" });
    assert.equal(legacyNetwork.children[0].className, "empty-state", "a run with no graph must not tabulate a fake one");
  } finally { restore(); }
});

test("only one agent dot is in the tab order and arrows move within the population", () => {
  const restore = installDom();
  try {
    const { view } = fixtureView();
    const dots = [];
    const collect = (node) => {
      for (const child of node.children) {
        if (child.dataset?.agent) dots.push(child);
        collect(child);
      }
    };
    const first = renderSegments(view, { tick: 10, selectedAgentId: null, selectedSegmentId: null });
    collect(first.node);
    assert.equal(dots.filter((dot) => dot.tabIndex === 0).length, 1, "exactly one dot is tabbable");
    assert.equal(dots.filter((dot) => dot.tabIndex === -1).length, 99);

    // Focus is preserved across a re-render when it is recorded.
    const focused = dots[5].dataset.agent;
    const second = renderSegments(view, { tick: 10, selectedAgentId: null, selectedSegmentId: null, gridFocusId: focused });
    const redots = [];
    const recollect = (node) => { for (const child of node.children) { if (child.dataset?.agent) redots.push(child); recollect(child); } };
    recollect(second.node);
    assert.equal(redots.filter((dot) => dot.tabIndex === 0)[0].dataset.agent, focused);

    // Arrow handling wraps and announces the move.
    const handlers = second.node.listeners.keydown || [];
    assert.equal(handlers.length, 1, "the grid owns one keydown handler");
    let announced = null;
    second.node.dispatchEvent = (event) => { if (event.type === "focus-agent") announced = event.detail; };
    handlers[0]({ key: "ArrowRight", preventDefault() {}, target: { closest: () => ({ dataset: { agent: focused } }) } });
    assert.ok(announced && announced !== focused, "ArrowRight moves to a different agent");
    handlers[0]({ key: "Home", preventDefault() {}, target: { closest: () => ({ dataset: { agent: focused } }) } });
    assert.equal(announced, redots[0].dataset.agent, "Home returns to the first agent");
  } finally { restore(); }
});

test("the report renders from the view model with its limits and provenance", async () => {
  const restore = installDom();
  try {
    const reportRoot = makeNode("main");
    const printButton = makeNode("button");
    globalThis.document.querySelector = (selector) => (selector === "#reportRoot" ? reportRoot : selector === "#printReportBtn" ? printButton : null);
    globalThis.document.title = "";
    const { render, reportTick, reportAvailability, summaryParagraph, selectCustomerPaths, customerJourneySteps } = await import("../public/report.mjs");
    const { view } = fixtureView();
    assert.match(summaryParagraph({ ...view, brief: { ...view.brief, proposedPricing: "" } }, 29, []), /No price was entered.*paying count.*not evidence/i);
    assert.equal(reportAvailability({ status: "complete" }), null, "finished runs can be reported");
    assert.match(reportAvailability({ status: "running" }), /still running/i);
    assert.match(reportAvailability({ status: "cancelled" }), /did not finish/i);
    render({ ...view, status: "running" }, 14);
    const waitingText = [];
    const collectWaiting = (node) => { if (node.textContent) waitingText.push(node.textContent); for (const child of node.children || []) collectWaiting(child); };
    collectWaiting(reportRoot);
    assert.match(waitingText.join(" "), /still running/i);
    assert.doesNotMatch(waitingText.join(" "), /Direction for now|Summary/);
    assert.equal(printButton.disabled, true, "unfinished runs cannot be saved as a PDF");
    reportRoot.children.length = 0;
    assert.equal(reportTick(30, null), 29, "a report without a selected day opens on the latest results");
    assert.equal(reportTick(30, "14"), 14, "the report keeps an explicitly selected day");
    assert.equal(reportTick(30, "99"), 29, "a selected day is kept within the run");
    const frictionSummary = summaryParagraph(view, 14, [{ kind: "friction", tick: 9, title: "15 example customers stopped with the same simulated reason" }]);
    assert.match(frictionSummary, /15 profiles shared this stopping point on day 10/);
    assert.match(frictionSummary, /; \d+ had left for good\./, "the plain-language summary carries the exit count shown in the metric strip");
    assert.match(frictionSummary, /computer-made customer profiles/);
    assert.doesNotMatch(frictionSummary, /same simulated reason/);

    const pathView = { agents: [
      { id: "pay", name: "Pat Pay", segmentName: "Everyday customers", stage: "paying", changes: [{ tick: 1, stage: "aware" }, { tick: 4, stage: "paying" }] },
      { id: "use", name: "Uma User", segmentName: "People who try new ideas early", stage: "active", changes: [{ tick: 1, stage: "aware" }, { tick: 3, stage: "active" }] },
      { id: "leave", name: "Lee Leaves", segmentName: "People on a tight budget", stage: "churned", changes: [{ tick: 1, stage: "aware" }, { tick: 2, stage: "trial" }, { tick: 7, stage: "churned" }] },
      { id: "quiet", name: "Quinn Quiet", segmentName: "Everyday customers", stage: "unaware", changes: [] },
    ] };
    const selectedPaths = selectCustomerPaths(pathView, 10);
    assert.deepEqual(selectedPaths.map((path) => path.stage), ["paying", "active", "churned"]);
    const journeyEvents = [
      { type: "agent.decided", actor: "leave", tick: 2, payload: { action: "trial", reason: "The first step seems easy." } },
      { type: "agent.state_changed", actor: "leave", tick: 2, payload: { from: "aware", to: "trial" } },
      { type: "agent.decided", actor: "leave", tick: 7, payload: { action: "churn", reason: "It took more effort than it saved." } },
      { type: "agent.state_changed", actor: "leave", tick: 7, payload: { from: "lapsed", to: "churned" } },
    ];
    const journey = customerJourneySteps(selectedPaths[2].agent, journeyEvents, 10);
    assert.deepEqual(journey.map((step) => [step.day, step.label]), [[3, "Tried it"], [8, "Left for good"]]);
    assert.equal(journey[0].reason, "The first step seems easy.");

    // A run with findings, a pivot and one measured band: the report's whole front page.
    const findings = [
      { kind: "tipping-point", tick: 8, title: "Day 9: 8 more people using it", detail: "Posts were shared before the number using it rose from 11 to 19. Timing alone does not show what caused the rise.", eventSeqs: [1, 2], nextTest: "Run the same setup three more times. Then show this message or change to five real people from your target group and watch what they do.", measure: "Compare task completion before and after the change.", decisionRule: "If it does not repeat, do not scale it from this clue alone." },
      { kind: "friction", tick: 29, weight: 15, title: "15 example customers stopped with the same simulated reason", detail: "The simulation assigned this reason to 15 example customers who stopped or left: “The trial never produced a payoff I could point at.” It is not real customer feedback.", eventSeqs: [3], nextTest: "Put the stated friction in front of five real people.", measure: "Record their own words and where they stop.", decisionRule: "If two hit the same barrier, fix it; otherwise this reason is not confirmed." },
    ];
    const triage = {
      hasPivot: true,
      sentence: "This run did not test each part separately or try new ideas.",
      decision: {
        word: "COMPARE",
        title: "Compare the current version with one new idea.",
        reason: "This run did not test the two versions separately.",
        next: "Test “Getting started” with five real customers. Show the offer at PHP 299 one-time vet e-consult before the test; count completed bookings or payments, not verbal interest.",
        measure: "Track task completion, plus completed bookings or payments at PHP 299 one-time vet e-consult.",
      },
      direction: {
        word: "WAIT BEFORE PIVOT",
        title: "Keep the current offer as the baseline. Compare one proposed change before switching direction.",
        reason: "The proposed change was not tested in this run; check the current blocker before committing to a pivot.",
      },
      planReview: {
        current: [
          { text: "Community posts", verdict: "FOCUS NEXT", rationale: "Users rose after related activity; timing does not prove cause.", clue: { title: "Day 9: users rose after posts were shared", detail: "A simulated clue, not customer feedback.", tick: 8 }, nextStep: "Try this with five real target customers.", measure: "PER_FEATURE_MEASURE_HIDDEN", decisionRule: "PER_FEATURE_RULE_HIDDEN" },
          { text: "Offline mode", verdict: "TEST BEFORE CUTTING", rationale: "No clear related clue appeared in this run.", nextStep: "Ask customers to try it before deciding.", measure: "Record who finishes and where they get stuck.", decisionRule: "Do not remove it based on this simulation alone." },
        ],
        proposed: [{ text: "Hyperspace delivery", verdict: "NOT TESTED", rationale: "This proposed change was not applied.", nextStep: "Compare it with today's offer.", measure: "Record which version people choose.", decisionRule: "Build only if it improves the target behavior." }],
      },
      actions: [
        { label: "KEEP TESTING", title: "Keep testing “Community posts”", why: "A useful clue, but it does not prove cause.", next: "Try it with five real target customers." },
        { label: "CHECK FIRST", title: "15 profiles stopped at first value", why: "A repeated computer-made reason, not proof of cause.", next: "Watch five real people try the first task." },
        { label: "PROTOTYPE NEXT", title: "Prototype “Hyperspace delivery” before building it", why: "This idea was not tested.", next: "Compare a demo with the current offer." },
        { label: "DON'T CUT YET", title: "No feature cuts are supported by this run", why: "The simulation does not track feature-by-feature use.", next: "Watch five real customers use the current version." },
      ],
    };
    render({
      ...view,
      sampling: { disclosure: "These profiles use your audience and location as labels. Group sizes and behavior are general assumptions; this is not a representative local sample." },
      summary: { ...view.summary, topFrictions: [{ theme: "stale event count", count: 99 }] },
      demoKind: "illustrative",
      fixture: true,
      brief: {
        ...view.brief,
        decisionFocus: "pivot",
        firstUsefulTask: "Add one pet's health record and find a useful next step for care.",
        buyerRole: "",
        currentWorkaround: "Owners keep paper vaccination booklets and call clinics to ask about openings.",
        realWorldTestRule: "Review after five owner tests; fix the first-use step if people cannot add a pet record without help.",
      },
      findings,
      referenceClass: { id: "consumer-app", label: "Consumer app", measured: ["paid"] },
      hasPivot: true,
      ensemble: {
        count: 5,
        headline: {
          day30Active: { n: 5, median: 52, low: 45, high: 61 },
          day30Paying: { n: 5, median: 11, low: 7, high: 15 },
        },
        scenario: { forkTick: 14, interventions: [{ kind: "price", detail: "Price cut 20%." }] },
        pairedComparison: {
          count: 5,
          metrics: {
            day30Active: { n: 5, median: 3, low: -2, high: 7 },
            day30Paying: { n: 5, median: 1, low: -1, high: 2 },
          },
        },
        cohortTicks: [{
          tick: 14,
          cohorts: view.segments.map((segment) => ({
            id: segment.id,
            members: segment.members,
            stillUsing: { n: 5, median: 5, low: 3, high: 7 },
            paying: { n: 5, median: 2, low: 1, high: 4 },
          })),
        }],
      },
    }, 14, {
      triage,
      customerJourneys: [{
        agent: { id: "m1", name: "Mia Reyes", segmentName: "Everyday customers", city: "Makati", occupation: "Teacher" },
        stage: "lapsed",
        events: [
          { type: "agent.decided", actor: "m1", tick: 5, payload: { action: "lapse", reason: "I could not find a useful result." } },
          { type: "agent.state_changed", actor: "m1", tick: 5, payload: { from: "active", to: "lapsed" } },
        ],
      }],
      degradedEvents: [
        { tick: 10, payload: { reason: "AI response incomplete" } },
        { tick: 12, payload: { reason: "AI response incomplete" } },
        { tick: 12, payload: { reason: "call budget reached" } },
        { tick: 27, payload: { reason: "AI request limit reached" } },
        { tick: 28, payload: { reason: "AI request limit reached" } },
        { tick: 29, payload: { reason: "AI request limit reached" } },
      ],
    });
    assert.equal(printButton.disabled, false, "a finished run can be saved as a PDF");
    assert.ok(reportRoot.children.length > 4, "the report has sections");
    const textFor = (node) => [node.textContent, ...(node.children || []).map(textFor)].join(" ");
    const sectionText = reportRoot.children.map(textFor);
    const summaryPosition = sectionText.findIndex((text) => text.includes("Summary"));
    const glancePosition = sectionText.findIndex((text) => text.includes("The run at a glance"));
    const pathsPosition = sectionText.findIndex((text) => text.includes("Example customer paths"));
    assert.equal(glancePosition, summaryPosition + 1, "headline metrics sit beside the summary instead of orphaning at the end of a printed report");
    assert.ok(glancePosition < pathsPosition, "the summary and its headline metrics come before customer paths");
    const serialised = [];
    const walk = (node) => { if (typeof node.textContent === "string" && node.textContent) serialised.push(node.textContent); for (const child of node.children) walk(child); };
    walk(reportRoot);
    const flat = serialised.join(" | ");
    assert.match(flat, /These are example customers created by a computer/);
    assert.match(flat, /Illustrative example/i, "the report's label matches the kind of example");
    assert.doesNotMatch(flat, /Real-world market example/i, "synthetic behavior is not labelled as real-world evidence");
    assert.match(flat, /No AI request was used to write it/);
    assert.match(flat, /AI run note:/);
    assert.match(flat, /AI replies were incomplete on days 11 and 13/);
    assert.match(flat, /AI request limit was reached on days 28–30; simple rules finished those days/i);
    assert.match(flat, /used its AI call allowance on day 13.*remaining planned replies used simple rules/i);
    assert.match(flat, /PawsMatch/, "the example is identified by its business name");
    assert.match(flat, /Your focus \| Compare a possible pivot/, "the PDF makes the founder's requested decision visible");
    assert.match(flat, /First useful task \| Add one pet's health record and find a useful next step for care/);
    assert.doesNotMatch(flat, /Buyer or approver \|/, "the consumer demo does not have a separate approver");
    assert.match(flat, /Show the offer at PHP 299 one-time vet e-consult before the test; count completed bookings or payments, not verbal interest/);
    assert.match(flat, /Owners keep paper vaccination booklets and call clinics to ask about openings/);
    assert.match(flat, /Example pass rule/);
    assert.match(flat, /Review after five owner tests/);

    // The digestible front page: a paragraph, the findings, and the triage.
    assert.match(flat, /Summary/);
    assert.match(flat, /By day 15, \d+ of \d+ were still using the idea, including \d+ paying/);
    assert.doesNotMatch(flat, /What to keep, fix, and try/, "the feature list below already carries the individual actions");
    assert.doesNotMatch(flat, /KEEP TESTING/);
    assert.doesNotMatch(flat, /PROTOTYPE NEXT/);
    assert.match(flat, /Example customer paths/);
    assert.match(flat, /Mia Reyes/);
    assert.match(flat, /Day 6 · Stopped for now/);
    assert.match(flat, /Computer-generated reason/);
    assert.match(flat, /I could not find a useful result/);
    assert.match(flat, /Patterns in this run/);
    assert.match(flat, /Direction for now/);
    assert.match(flat, /WAIT BEFORE PIVOT/);
    assert.match(flat, /The proposed change was not tested in this run/);
    assert.match(flat, /What the run shows/);
    assert.match(flat, /Keep the current offer as the baseline/);
    assert.match(flat, /Test “Getting started” with five real customers/);
    assert.match(flat, /five real target customers/);
    assert.match(flat, /Day 9: 8 more people using it/);
    assert.match(flat, /Next customer check/);
    assert.match(flat, /Run the same setup three more times/, "the report says what to do next without simulation jargon");
    assert.match(flat, /Current features and proposed change/);
    assert.match(flat, /What customers can use today/);
    assert.match(flat, /Change to compare · not tested/);
    assert.doesNotMatch(flat, /What looked promising/, "the report does not repeat the patterns in its triage section");
    assert.match(flat, /Community posts \| FOCUS NEXT/);
    assert.match(flat, /Offline mode \| DON'T CUT YET/);
    assert.match(flat, /Simulation clue/);
    assert.match(flat, /Do next/i);
    assert.match(flat, /Try this with five real target customers/);
    assert.doesNotMatch(flat, /PER_FEATURE_(MEASURE|RULE)_HIDDEN/, "the short per-feature cards do not repeat the measurement and decision plan");
    assert.match(flat, /No clear related clue appeared in this run/);
    assert.match(flat, /not enough reason to remove a feature/);
    assert.doesNotMatch(flat, /stale event count/, "the PDF uses the same current finding as the Patterns screen");
    assert.doesNotMatch(flat, /Most repeated simulated reason:/, "the run-at-a-glance card does not repeat the reason already described in Summary and Patterns");
    assert.match(flat, /Hyperspace delivery/);
    assert.match(flat, /Results across 5 repeats of this change/);
    assert.match(flat, /Change from the original in 5 comparisons using the same example customers/);
    assert.match(flat, /same computer-made customer profiles and starting conditions/);
    assert.match(flat, /\+3 percentage points · observed range -2 percentage points to \+7 percentage points/);
    assert.match(flat, /\+1 customer · observed range -1 customer to \+2 customers/);
    assert.match(flat, /52% · range 45–61%/);
    assert.match(flat, /11 of 100 · range 7–15/);
    assert.match(flat, /Using it on the last day \| 52%.*45–61%/);
    assert.match(flat, /45–61/);
    assert.match(flat, /price cut 20% from day 15/i);
    assert.match(flat, /smallest and largest change across 5 comparisons.*Both versions started with the same computer-made customer examples/i);
    assert.equal((flat.match(/not a range for real customers or the market/gi) || []).length, 0, "paired report results avoid repeating the limitation in two neighboring notes");
    assert.match(flat, /Your numbers replaced the starting estimates for paying for it/);
    assert.match(flat, /These profiles use your audience and location as labels/);
    assert.match(flat, /not a representative local sample/);
    assert.match(flat, /Daily totals/, "the numbers are an appendix, not the opening");
    assert.match(flat, /Using, not paying/);
    assert.match(flat, /Still using, including paying/);
    assert.match(flat, /Results by customer group/);
    assert.match(flat, /Across 5 repeat runs/);
    assert.match(flat, /These customer groups are computer-made examples, not a survey\. Repeating the same setup shows how much results can vary for each group/i);
    assert.doesNotMatch(flat, /repeat ranges show how much the same setup changed/i);
    assert.match(flat, /2 linked updates shown/);
    assert.equal(reportRoot.children.some((node) => node.className?.includes("rep-appendix")), true, "the daily table can paginate in print");
    const appendix = reportRoot.children.find((node) => node.className?.includes("rep-appendix"));
    const appendixText = [];
    const collectAppendix = (node) => { if (typeof node.textContent === "string" && node.textContent) appendixText.push(node.textContent); for (const child of node.children || []) collectAppendix(child); };
    collectAppendix(appendix);
    assert.match(appendixText.join(" "), /Reason repeated/);
    assert.doesNotMatch(appendixText.join(" "), /a repeated simulated reason for stopping/);

    reportRoot.children.length = 0;
    const featureOnlyTriage = {
      hasPivot: true,
      current: "Community posts\nOffline mode",
      future: "",
      sentence: "This run did not test each current feature separately.",
      decision: { word: "WAIT", title: "Check the current offer before changing direction.", reason: "Feature impact was not tested directly.", next: "Ask five customers to try it." },
      direction: { word: "KEEP TESTING CURRENT OFFER", title: "Test today's offer before trimming features.", reason: "This run did not isolate feature use." },
      planReview: {
        current: [{ text: "Community posts", verdict: "FOCUS NEXT", rationale: "A clue worth checking.", nextStep: "Watch five customers try it." }],
        proposed: [],
      },
      actions: [],
    };
    render({ ...view, hasPivot: true, brief: { ...view.brief, decisionFocus: "features", currentPlan: "Community posts\nOffline mode", futurePlan: "" } }, 14, { triage: featureOnlyTriage, findings });
    const featureOnly = [];
    const walkFeatureOnly = (node) => { if (typeof node.textContent === "string" && node.textContent) featureOnly.push(node.textContent); for (const child of node.children) walkFeatureOnly(child); };
    walkFeatureOnly(reportRoot);
    const featureOnlyText = featureOnly.join(" | ");
    assert.match(featureOnlyText, /Current feature review/);
    assert.match(featureOnlyText, /Community posts/);
    assert.match(featureOnlyText, /KEEP TESTING CURRENT OFFER/);
    assert.doesNotMatch(featureOnlyText, /Ideas to try next|Change to compare|WAIT BEFORE PIVOT/);

    reportRoot.children.length = 0;
    render({ ...view, fixture: false, brief: { ...view.brief, realWorldTestRule: "Continue only if owners can add the record without help." } }, 14, { triage });
    const userRuleText = [];
    const walkUserRule = (node) => { if (typeof node.textContent === "string" && node.textContent) userRuleText.push(node.textContent); for (const child of node.children) walkUserRule(child); };
    walkUserRule(reportRoot);
    assert.match(userRuleText.join(" | "), /Your pass rule/);
    assert.match(userRuleText.join(" | "), /Continue only if owners can add the record without help/);

    reportRoot.children.length = 0;
    render({ ...view, findings }, 14, { triageError: true });
    const unavailable = [];
    const walkUnavailable = (node) => { if (typeof node.textContent === "string" && node.textContent) unavailable.push(node.textContent); for (const child of node.children) walkUnavailable(child); };
    walkUnavailable(reportRoot);
    assert.match(unavailable.join(" | "), /Recommendation unavailable/);
    assert.doesNotMatch(unavailable.join(" | "), /Direction for now/);

    // A no-plan result states what it cannot judge and gives one real test instead of inventing feature verdicts.
    const noPlanBrief = {
      ...view.brief,
      currentPlan: "",
      futurePlan: "",
      proposedPricing: "",
      targetCustomer: "Homeowners and businesses in Metro Manila",
      businessModel: "Customers book cleaning services and pay in cash after inspection.",
      realWorldTestRule: "",
    };
    const noPlanTriage = planTriage({
      run: {
        population: { agents: Array.from({ length: 100 }, (_, index) => ({ id: `p${index}` })), segments: [] },
        events: [],
        findings: [{
          kind: "friction",
          title: "2 example customers stopped at booking",
          detail: "The simulation assigned this reason to 2 example customers who stopped: “Booking took too much effort.”",
          weight: 2,
          eventSeqs: [1, 2],
        }],
      },
      brief: noPlanBrief,
    });
    render({ ...view, hasPivot: false, brief: noPlanBrief }, 14, { triage: noPlanTriage, findings: noPlanTriage.clicked });
    const noRule = [];
    const walkNoRule = (node) => { if (typeof node.textContent === "string" && node.textContent) noRule.push(node.textContent); for (const child of node.children) walkNoRule(child); };
    walkNoRule(reportRoot);
    assert.match(noRule.join(" | "), /Choose your pass mark before the test/);
    assert.match(noRule.join(" | "), /If people complete the task and make the real commitment/i);
    const noPlan = [];
    const walkAgain = (node) => { if (typeof node.textContent === "string" && node.textContent) noPlan.push(node.textContent); for (const child of node.children) walkAgain(child); };
    walkAgain(reportRoot);
    assert.match(noPlan.join(" | "), /HOLD/);
    assert.match(noPlan.join(" | "), /2 of 100 computer-made profiles shared this reason/);
    assert.match(noPlan.join(" | "), /No price was entered/);
    assert.match(noPlan.join(" | "), /Choose one customer group and a price, then watch five real customers try to book/i);
    assert.match(noPlan.join(" | "), /Not assessed: no current features or next idea were listed/);
    assert.match(noPlan.join(" | "), /cannot tell you what to keep, fix, build, trim, or cut/i);
    assert.match(noPlan.join(" | "), /No current features or next idea were entered/);
  } finally { restore(); }
});

test("the report reuses identical customer-test guidance without hiding separate evidence", async () => {
  const restore = installDom();
  try {
    const reportRoot = makeNode("main");
    const printButton = makeNode("button");
    globalThis.document.querySelector = (selector) => (selector === "#reportRoot" ? reportRoot : selector === "#printReportBtn" ? printButton : null);
    globalThis.document.title = "";
    const { render } = await import("../public/report.mjs");
    const { view } = fixtureView();
    const firstCheck = "Ask five real customers to try the first task without help.";
    const sharedMeasure = "Record who finishes and where they pause.";
    const sharedRule = "If two people hit the same barrier, fix it before adding features.";
    const differentCheck = "Compare the current price with a paid pilot.";
    render({
      ...view,
      findings: [
        { kind: "friction", tick: 2, title: "A repeated setup barrier", detail: "Several profiles stopped at the first step.", nextTest: firstCheck, measure: sharedMeasure, decisionRule: sharedRule },
        { kind: "friction", tick: 4, title: "A second setup barrier", detail: "Another group stopped at a different point.", nextTest: firstCheck, measure: sharedMeasure, decisionRule: sharedRule },
        { kind: "spread", tick: 8, title: "Price changed the response", detail: "The paying count changed when the offer changed.", nextTest: differentCheck, measure: "Count completed payments at each price.", decisionRule: "Keep the price that reaches the stated pass mark." },
      ],
    }, 14);
    const parts = [];
    const walk = (node) => { if (node.textContent) parts.push(node.textContent); for (const child of node.children || []) walk(child); };
    walk(reportRoot);
    const flat = parts.join(" | ");
    assert.equal(flat.split(firstCheck).length - 1, 1, "the same real-customer check is not repeated word for word");
    assert.equal(flat.split(sharedMeasure).length - 1, 1, "the same tracking instruction is not repeated word for word");
    assert.equal(flat.split(sharedRule).length - 1, 1, "the same decision rule is not repeated word for word");
    assert.match(flat, /Use the same customer check described above/i);
    assert.match(flat, new RegExp(differentCheck));
    assert.match(flat, /Count completed payments at each price/);
  } finally { restore(); }
});

test("a saved public-source list is separate and only safe web links become citations", async () => {
  const restore = installDom();
  try {
    const reportRoot = makeNode("main");
    const printButton = makeNode("button");
    globalThis.document.querySelector = (selector) => (selector === "#reportRoot" ? reportRoot : selector === "#printReportBtn" ? printButton : null);
    globalThis.document.title = "";
    const { render } = await import("../public/report.mjs");
    const { view } = fixtureView();
    render({
      ...view, status: "complete", demo: false, fixture: false,
      publicResearch: {
        version: 1, collectedAt: "2026-11-29T00:00:00.000Z", search: "customer scheduling tools",
        sources: [
          { source: "hackernews", tier: "community", title: "Scheduling tool discussion", url: "https://news.ycombinator.com/item?id=42", sourceDate: "2026-11-28T12:00:00.000Z" },
          { source: "firecrawl", tier: "press", title: "Scheduling tool pricing", url: "https://example.com/pricing", sourceDate: null },
          { source: "web-search", tier: "press", title: "Unsafe URL stays plain text", url: "javascript:alert(1)", sourceDate: null },
          { source: "web-search", tier: "press", title: "Local URL stays plain text", url: "http://localhost/private", sourceDate: null },
        ],
      },
      decisionReview: {
        provider: "OpenAI Decisions",
        reviewedAt: "2026-12-03T00:00:00.000Z",
        checks: { recommendationFit: "fits_record", actionability: 2, inputCoverage: 1, realWorldClaimRisk: 0.1 },
      },
    }, 0, { triage: {
        hasPivot: true,
        current: "Repeat booking reminders",
        future: "",
        decision: { word: "CHECK FIRST", title: "Check the mixed clue with customers.", reason: "Related wording appears in both a positive clue and a repeated stopping reason.", next: "Ask five real customers to try the reminders.", measure: "Record what helps and what gets in the way.", decisionRule: "Fix a repeated real barrier before adding features." },
        direction: { word: "CHECK FIRST", title: "Check this feature with customers.", reason: "The run did not test the feature directly." },
        planReview: {
          current: [{
            text: "Repeat booking reminders",
            verdict: "CHECK FIRST",
            rationale: "Related wording appears in both a positive clue and a repeated stopping reason.",
            clue: { kind: "friction", title: "Day 12: some customers stopped after reminders", detail: "This is a simulated stopping clue." },
            secondaryClue: { kind: "cascade", title: "Day 8: reminders were followed by more repeat bookings", detail: "This is a positive simulated clue." },
            nextStep: "Ask five real customers to try the reminders.",
            measure: "Record what helps and what gets in the way.",
            decisionRule: "Fix a repeated real barrier before adding features.",
          }],
          proposed: [],
        },
      } });
    const nodes = [];
    const visit = (node) => { nodes.push(node); for (const child of node.children || []) visit(child); };
    visit(reportRoot);
    const publicSection = nodes.find((node) => node.className?.includes("rep-public-research"));
    assert.ok(publicSection, "the report has a distinct public-sources section");
    const aiSection = nodes.find((node) => node.className?.includes("rep-ai-review"));
    assert.ok(aiSection, "the report displays the optional AI check separately from the simulator verdict");
    const reportText = nodes.map((node) => node.textContent || "").join(" ");
    assert.match(reportText, /Optional AI check/);
    assert.match(reportText, /it does not change the verdict above/i);
    assert.match(reportText, /Does the advice fit this run\?/i);
    assert.match(reportText, /Does it say what to do, what to watch, and how to decide\?/i);
    assert.match(reportText, /Does the report use the details needed for this decision\?/i);
    assert.match(reportText, /This check has not been compared with what real customers did later/i);
    assert.doesNotMatch(reportText, /actionability guide|input coverage|calibrated against|AI score against/i);
    assert.match(reportText, /Wider web search/);
    assert.doesNotMatch(reportText, /Firecrawl|OpenAI Decisions/);
    assert.match(reportText, /both a positive clue and a repeated stopping reason/i);
    assert.match(reportText, /Day 12: some customers stopped after reminders/);
    assert.match(reportText, /Day 8: reminders were followed by more repeat bookings/);
    const sectionNodes = [];
    const visitSection = (node) => { sectionNodes.push(node); for (const child of node.children || []) visitSection(child); };
    visitSection(publicSection);
    assert.match(sectionNodes.map((node) => node.textContent || "").join(" "), /not customer feedback and did not change the simulated behavior or recommendation/i);
    assert.match(sectionNodes.map((node) => node.textContent || "").join(" "), /Search: customer scheduling tools.*Sources saved .*2026/i);
    assert.match(sectionNodes.map((node) => node.textContent || "").join(" "), /date in source Nov 28, 2026/i);
    const links = sectionNodes.filter((node) => node.tagName === "A");
    assert.equal(links.length, 2, "safe source URLs are clickable while unsafe schemes stay plain text");
    assert.equal(links[0].href, "https://news.ycombinator.com/item?id=42");
    assert.equal(links[0].rel, "noopener noreferrer");
    assert.equal(links[1].href, "https://example.com/pricing");

    reportRoot.children = [];
    render({ ...view, status: "complete", demo: false, fixture: false }, 0, { decisionsAvailable: false });
    const unavailableText = [];
    const collectUnavailableText = (node) => { if (node.textContent) unavailableText.push(node.textContent); for (const child of node.children || []) collectUnavailableText(child); };
    collectUnavailableText(reportRoot);
    assert.match(unavailableText.join(" "), /Optional AI review is not set up on this server/i);
    assert.match(unavailableText.join(" "), /recommendations are complete without it/i);
    assert.doesNotMatch(unavailableText.join(" "), /OPENAI_[A-Z_]+/);
  } finally { restore(); }
});

test("a customer-data report prints its imported-mix limits instead of the general-sample note", async () => {
  const restore = installDom();
  try {
    const reportRoot = makeNode("main");
    const printButton = makeNode("button");
    globalThis.document.querySelector = (selector) => (selector === "#reportRoot" ? reportRoot : selector === "#printReportBtn" ? printButton : null);
    globalThis.document.title = "";
    const { render } = await import("../public/report.mjs");
    const { view } = fixtureView();
    render({
      ...view,
      fixture: false,
      assumptionOnly: false,
      referenceClass: { id: "consumer-app", label: "Consumer app", measured: [] },
      customerData: {
        recordCount: 12,
        fields: ["customer status", "recent activity", "feature use"],
        featureUsage: { observedRecordCount: 12, features: [{ feature: "Save pet health records", status: "available", usedCount: 6, notUsedCount: 6 }] },
      },
      sampling: { disclosure: "These profiles use your audience and location as labels; this is a general example sample." },
    }, 29, {
      triage: planTriage({
        run: {
          population: { agents: [], segments: [] }, events: [], findings: [],
          manifest: { customerData: { featureUsage: {
            observedRecordCount: 12,
            features: [{ feature: "Save pet health records", status: "available", usedCount: 6, notUsedCount: 6 }],
          } } },
        },
        brief: { currentPlan: "Save pet health records" },
      }),
    });

    const text = [];
    const walk = (node) => { if (node.textContent) text.push(node.textContent); for (const child of node.children || []) walk(child); };
    walk(reportRoot);
    const summary = text.join(" | ");
    assert.match(summary, /Starting profiles use grouped customer status, recent activity from 12 customer records/);
    assert.match(summary, /only grouped counts are saved with this run/i);
    assert.match(summary, /All later customer choices are simulated/);
    assert.match(summary, /Feature-use counts come from the uploaded records/i);
    assert.match(summary, /6 of 12 people used this feature/i, "the printable feature review carries observed usage counts");
    assert.match(summary, /does not show.*cause/i, "the report separates usage from feature impact");
    assert.match(summary, /Your file shaped the starting customer mix/i);
    assert.doesNotMatch(summary, /Your data did not replace any of them/i);
    assert.doesNotMatch(summary, /general example sample/i, "the imported mix is not described as the default sample");
    assert.equal(printButton.disabled, false, "the finished imported-data report is printable");
  } finally { restore(); }
});

test("a pivot report puts baseline and changed outcomes beside each other", async () => {
  const restore = installDom();
  try {
    const reportRoot = makeNode("main");
    const printButton = makeNode("button");
    globalThis.document.querySelector = (selector) => (selector === "#reportRoot" ? reportRoot : selector === "#printReportBtn" ? printButton : null);
    globalThis.document.title = "";
    const { render } = await import("../public/report.mjs");
    const { view } = fixtureView();
    render({ ...view, branch: { parentRunId: "baseline", forkTick: 0, label: "Offer same-day delivery" } }, 29, {
      comparison: {
        base: { id: "baseline", startupName: "MarketCart", summary: { day30Active: 52, day30Paying: 2 } },
        variant: { id: "pivot", startupName: "MarketCart", summary: { day30Active: 55, day30Paying: 10 } },
        forkTick: 0,
        metrics: [
          { metric: "day1Adoption", baseline: 10, variant: 10, delta: 0 },
          { metric: "day14Active", baseline: 28, variant: 34, delta: 6 },
          { metric: "day30Active", baseline: 52, variant: 55, delta: 3 },
          { metric: "day30Paying", baseline: 2, variant: 10, delta: 8 },
        ],
      },
    });
    const text = [];
    const walk = (node) => { if (node.textContent) text.push(node.textContent); for (const child of node.children || []) walk(child); };
    walk(reportRoot);
    const flat = text.join(" | ");
    assert.match(flat, /How the change compared with the original/);
    assert.match(flat, /Offer same-day delivery/);
    assert.match(flat, /52%.*55%|52%\s*→\s*55%/);
    assert.match(flat, /\+3 percentage points/);
    assert.match(flat, /2.*10|2\s*→\s*10/);
    assert.match(flat, /\+8 example customers/);
    assert.match(flat, /one pair/i, "a single changed run is not presented as a reliable forecast");

    reportRoot.children.length = 0;
    render({ ...view, branch: { parentRunId: "missing-baseline", forkTick: 0, label: "Offer same-day delivery" } }, 29);
    const missingComparison = [];
    const walkMissing = (node) => { if (node.textContent) missingComparison.push(node.textContent); for (const child of node.children || []) walkMissing(child); };
    walkMissing(reportRoot);
    assert.match(missingComparison.join(" | "), /original run could not be loaded/i);

    reportRoot.children.length = 0;
    render({ ...view, branch: { parentRunId: "baseline", forkTick: 0, label: "Offer same-day delivery" } }, 29, {
      comparison: { metrics: [
        { metric: "day30Active", baseline: null, variant: 55 },
        { metric: "day30Paying", baseline: "", variant: 10 },
      ] },
    });
    const incompleteComparison = [];
    const walkIncomplete = (node) => { if (node.textContent) incompleteComparison.push(node.textContent); for (const child of node.children || []) walkIncomplete(child); };
    walkIncomplete(reportRoot);
    assert.match(incompleteComparison.join(" | "), /does not contain comparable day 30 results/i);
    assert.doesNotMatch(incompleteComparison.join(" | "), /Original 0%/);

    reportRoot.children.length = 0;
    render({ ...view, branch: { parentRunId: "baseline", forkTick: 0, label: "Offer same-day delivery" } }, 29, {
      comparison: { metrics: [
        { metric: "day30Active", baseline: 52, variant: 55, delta: null },
        { metric: "day30Paying", baseline: 2, variant: 10, delta: "" },
      ] },
    });
    const missingDelta = [];
    const walkMissingDelta = (node) => { if (node.textContent) missingDelta.push(node.textContent); for (const child of node.children || []) walkMissingDelta(child); };
    walkMissingDelta(reportRoot);
    assert.match(missingDelta.join(" | "), /\+3 percentage points/);
    assert.match(missingDelta.join(" | "), /\+8 example customers/);
  } finally { restore(); }
});

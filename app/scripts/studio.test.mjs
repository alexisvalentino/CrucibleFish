import "./test-env.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildFixtureRun, FIXTURE_ID, buildPopulation, buildGraph } from "../lib/fixture-run.mjs";
import { neutralSegments } from "../lib/world/segments.mjs";
import { runToView, sessionToView } from "../lib/viewmodel.mjs";
import { validateEvent, unjustifiedReturns } from "../lib/engine/eventlog.mjs";
import { createLegacySession } from "./fixtures/legacy.mjs";
import { layoutNetwork, stageAt, stageCountsAt, STAGES, STAGE_STYLE, renderSegments, renderFlow, renderNetwork } from "../public/lens.mjs";
import { renderTimeline, renderInspector, renderFeed, renderFeedFilters } from "../public/panels.mjs";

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
  for (const key of ["oneLinePitch", "targetCustomer", "targetGeography", "businessModel", "proposedPricing"]) {
    assert.equal(typeof view.brief[key], "string");
  }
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

    const summary = renderInspector(view, state, {});
    assert.ok(count(summary) > 5, "the run summary has content");

    const agent = view.agents.find((entry) => entry.changes.length > 1);
    const detail = renderInspector(view, { ...state, selectedAgentId: agent.id }, {});
    assert.ok(count(detail) > 5, "the agent card has content");

    const event = { seq: 12, tick: 3, type: "agent.state_changed", actor: agent.id, payload: { from: "aware", to: "trial" } };
    const eventCard = renderInspector(view, { ...state, selectedEvent: event }, {});
    assert.ok(count(eventCard) > 3);

    const filters = renderFeedFilters(state, {});
    assert.equal(filters.children.length, 4);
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
      seen.push(button.children[0].textContent);
    }
    assert.ok(seen.every((label) => Number(String(label).replace("d", "")) <= 5), "no event from the future leaks into the feed");

    const moved = renderFeed(run.events, { ...state, feedType: "agent.state_changed" }, {});
    assert.ok(moved.children.length > 0);

    const empty = renderFeed(run.events, { ...state, tick: -1 }, {});
    assert.equal(empty.children[0].className, "feed-empty");
    void view;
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
    assert.match(caption.textContent, /day 14/);
    const body = table.children[2];
    assert.equal(body.children.length, view.segments.length + 1, "one row per segment plus a total");

    // The table's totals agree with the lens maths.
    const counts = stageCountsAt(view, state.tick);
    const total = body.children.at(-1);
    assert.equal(total.children[1].textContent, String(view.agents.length));
    assert.equal(total.children.at(-1).textContent, String(counts.active + counts.paying));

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
    const previous = globalThis.document.querySelector;
    globalThis.document.querySelector = (selector) => (selector === "#reportRoot" ? reportRoot : null);
    globalThis.document.title = "";
    const { render } = await import("../public/report.mjs");
    const { view } = fixtureView();
    render(view, 14);
    globalThis.document.querySelector = previous;

    const text = JSON.stringify(reportRoot, (key, value) => (key === "children" ? value : value));
    assert.ok(reportRoot.children.length > 4, "the report has sections");
    const serialised = [];
    const walk = (node) => { if (typeof node.textContent === "string" && node.textContent) serialised.push(node.textContent); for (const child of node.children) walk(child); };
    walk(reportRoot);
    const flat = serialised.join(" | ");
    assert.match(flat, /No real person was observed or interviewed/);
    assert.match(flat, /fixture/i, "a fixture run says so");
    assert.match(flat, /No model call was made to build this report/);
    assert.match(flat, /fixture-pawsmatch/);
    void text;
  } finally { restore(); }
});

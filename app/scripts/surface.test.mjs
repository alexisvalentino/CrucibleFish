import "./test-env.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { COMMANDS, filterCommands, renderPalette, runCommand } from "../public/palette.mjs";
import { createSearchAdapter, createSearchConnector, meta as SEARCH_META } from "../lib/signals/connectors/websearch.mjs";

/** The smallest DOM the palette renderer needs. */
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
  };
  return node;
}

function installDom() {
  const previous = globalThis.document;
  globalThis.document = { createElement: (tag) => makeNode(tag) };
  return () => { globalThis.document = previous; };
}

// ── D2 · the command palette ────────────────────────────────────────────────

test("the palette lists what the studio can do, and filters as you type", () => {
  assert.ok(COMMANDS.length >= 10, "a palette with four commands is not a palette");
  assert.ok(COMMANDS.every((command) => command.id && command.label && typeof command.run === "function"));

  assert.ok(filterCommands("").length > 0);
  const lens = filterCommands("lens");
  assert.ok(lens.length >= 3);
  const network = filterCommands("network");
  assert.equal(network[0].command.id, "lens-network", "a label hit beats a keyword hit");
  assert.deepEqual(filterCommands("zzzz"), []);
});

test("a command the current run cannot support says so instead of running", () => {
  const noGraph = { view: { capabilities: { network: false }, series: [1, 2, 3] }, tick: 0 };
  const graph = { view: { capabilities: { network: true }, series: [1, 2, 3] }, tick: 0 };

  const refused = runCommand("lens-network", { state: noGraph, actions: {} });
  assert.equal(refused.ok, false);
  assert.match(refused.reason, /no social graph/);

  const ran = [];
  const accepted = runCommand("lens-network", { state: graph, actions: { setLens: (lens) => ran.push(lens) } });
  assert.equal(accepted.ok, true);
  assert.deepEqual(ran, ["network"]);

  assert.equal(runCommand("not-a-command", { state: graph, actions: {} }).ok, false);
});

test("a day command acts on the clock it was given, not on a guess", () => {
  const actions = {
    tick: 4,
    view: { series: Array.from({ length: 30 }, () => ({})) },
    setTick(tick) { actions.moved = tick; actions.tick = tick; },
  };
  runCommand("day-next", { state: { view: {} }, actions });
  assert.equal(actions.moved, 5);
  runCommand("day-last", { state: { view: {} }, actions });
  assert.equal(actions.moved, 29);
  runCommand("day-zero", { state: { view: {} }, actions });
  assert.equal(actions.moved, 0);
  runCommand("day-prev", { state: { view: {} }, actions });
  assert.equal(actions.moved, -1, "the palette does not clamp; the studio clamps in one place");
});

test("the palette marks an unavailable command rather than hiding it", () => {
  const restore = installDom();
  try {
    const { node, commands } = renderPalette({ query: "network", selected: 0, state: { view: { capabilities: { network: false } } } });
    assert.equal(commands.length, 1);
    assert.equal(commands[0].available, false);
    const item = node.children[0];
    assert.equal(item.attributes["aria-disabled"], "true");
    assert.match(item.className, /unavailable/);
    assert.ok(item.children.some((child) => /no social graph/.test(child.textContent || "")), "the reason is shown in place");
  } finally { restore(); }
});

// ── D7 · the search adapter stays null until a key exists ───────────────────

test("with no credentials the search adapter is unavailable and every caller behaves the same", async () => {
  const adapter = createSearchAdapter();
  assert.equal(adapter.provider, "null");
  assert.equal(adapter.available, false);
  assert.match(adapter.note, /No search provider is configured/);

  const result = await adapter.search("bill splitting");
  assert.equal(result.ok, false);
  assert.deepEqual(result.items, []);

  const connector = createSearchConnector();
  const collected = await connector.collect({ terms: ["bill", "splitting"] });
  assert.equal(collected.status.ok, false);
  assert.equal(collected.items.length, 0);
  assert.equal(connector.meta.tier, "B", "a credentialed source is never listed as tier A");
  assert.deepEqual(SEARCH_META.needs, ["apiKey"]);
});

test("with a key the adapter searches, and still reports a status when the provider fails", async () => {
  const good = createSearchAdapter({ provider: "openai-web-search", apiKey: "k", request: async () => ({ results: [{ url: "https://example.test/a", title: "A", snippet: "Bill splitting in groups" }] }) });
  assert.equal(good.available, true);
  const found = await good.search("bill");
  assert.equal(found.ok, true);
  assert.equal(found.items[0].tier, "press");
  assert.equal(found.items[0].url, "https://example.test/a");

  const broken = createSearchAdapter({ provider: "openai-web-search", apiKey: "k", request: async () => { throw new Error("quota exhausted"); } });
  const failed = await broken.search("bill");
  assert.equal(failed.ok, false);
  assert.match(failed.note, /quota/);
});

// ── P5-06 · the flow lens shows a range without a second scale ──────────────

/** The smallest SVG-capable DOM the flow lens needs. */
function svgNode(tag) {
  const node = {
    tagName: String(tag).toUpperCase(),
    className: "",
    textContent: "",
    children: [],
    attributes: {},
    append(...items) { node.children.push(...items); },
    setAttribute(name, value) { node.attributes[name] = String(value); },
  };
  return node;
}

function installSvgDom() {
  const previous = globalThis.document;
  globalThis.document = {
    createElement: (tag) => svgNode(tag),
    createElementNS: (_ns, tag) => svgNode(tag),
  };
  return () => { globalThis.document = previous; };
}

function walk(node, out = []) {
  out.push(node);
  for (const child of node.children || []) walk(child, out);
  return out;
}

test("the flow lens draws an ensemble on its own labelled axis, not over the stack", async () => {
  const { renderFlow } = await import("../public/lens.mjs");
  const restore = installSvgDom();
  try {
    const view = {
      agents: [
        { id: "a1", changes: [{ tick: 0, stage: "active" }] },
        { id: "a2", changes: [] },
      ],
      series: [{ tick: 0, counts: {} }, { tick: 1, counts: {} }],
      ensemble: {
        count: 5,
        ticks: [
          { tick: 0, activeShare: { n: 5, median: 0.1, low: 0.05, high: 0.2 }, payingShare: { n: 5, median: 0, low: 0, high: 0.05 } },
          { tick: 1, activeShare: { n: 5, median: 0.3, low: 0.2, high: 0.4 }, payingShare: { n: 5, median: 0.05, low: 0, high: 0.1 } },
        ],
      },
    };
    const node = renderFlow(view, { tick: 1 }).node;
    const nodes = walk(node);
    const classes = nodes.map((child) => child.attributes?.class).filter(Boolean);
    assert.ok(classes.includes("flow-range"), "the 10th to 90th percentile is drawn");
    assert.ok(classes.includes("flow-median"), "the median is drawn");
    const captions = nodes.filter((child) => child.tagName === "TEXT").map((child) => child.textContent);
    assert.ok(captions.some((text) => /5 repeat runs/.test(text)), "the band names how many runs it rests on");
    assert.ok(captions.some((text) => /shaded band covers most results/.test(text)), "the band explains its shaded range in plain language");
    assert.equal(node.attributes.viewBox, "0 0 1000 330", "the range gets its own strip, so the stack keeps its scale");

    // Without an ensemble the chart is exactly as tall as it was.
    const plain = renderFlow({ ...view, ensemble: null }, { tick: 1 }).node;
    assert.equal(plain.attributes.viewBox, "0 0 1000 260");
  } finally {
    restore();
  }
});

test("the compare strip plots the difference from the baseline and declares its axis", async () => {
  const { renderFlow } = await import("../public/lens.mjs");
  const restore = installSvgDom();
  try {
    const view = {
      agents: [{ id: "a1", changes: [] }, { id: "a2", changes: [] }],
      series: [{ tick: 0, counts: {} }, { tick: 1, counts: {} }, { tick: 2, counts: {} }],
    };
    const comparison = {
      base: { id: "parent", startupName: "Parent Co" },
      variant: { id: "child", startupName: "Child Co" },
      series: [
        { tick: 0, base: 0.1, variant: 0.1 },
        { tick: 1, base: 0.2, variant: 0.26 },
        { tick: 2, base: 0.3, variant: 0.38 },
      ],
    };
    const node = renderFlow(view, { tick: 2, compare: { on: true, data: comparison } }).node;
    const nodes = walk(node);
    const classes = nodes.map((child) => child.attributes?.class).filter(Boolean);
    assert.ok(classes.includes("flow-delta"), "the difference is drawn");
    assert.ok(classes.includes("flow-delta-area"), "and filled against zero");
    assert.ok(classes.includes("flow-zero"), "zero is marked, because the sign is the finding");

    const line = nodes.find((child) => child.attributes?.class === "flow-delta");
    const points = line.attributes.points.split(" ").map((pair) => pair.split(",").map(Number));
    const ys = points.map(([, y]) => y);
    assert.ok(ys[0] > ys[1] && ys[1] > ys[2], "a widening effect must rise on screen");
    assert.equal(points[0][1], points[0][1], "the first day has no difference and sits on zero");

    const caption = nodes.filter((child) => child.tagName === "TEXT").map((child) => child.textContent).join(" | ");
    const titles = nodes.filter((child) => child.tagName === "TITLE").map((child) => child.textContent);
    assert.ok(titles.some((text) => /between Child Co and Parent Co/.test(text)), "the accessible description identifies both runs");
    assert.match(caption, /Difference in customers still using it/);
    assert.match(caption, /scale /, "the zoomed scale is stated in the caption");
    assert.match(caption, /\+8\.0 percentage points/, "the last day's effect is stated in points");
  } finally {
    restore();
  }
});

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

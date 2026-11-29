import "./test-env.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { renderSignals, planLines } from "../public/signals.mjs";

function makeNode(tag) {
  const node = {
    tagName: String(tag).toUpperCase(), className: "", textContent: "", children: [], attributes: {}, dataset: {},
    append(...items) { node.children.push(...items); },
    setAttribute(name, value) { node.attributes[name] = String(value); },
    addEventListener() {},
  };
  return node;
}

test("the signals screen renders a plan that has not arrived yet without throwing", () => {
  const previous = globalThis.document;
  globalThis.document = { createElement: makeNode, createElementNS: (_ns, tag) => makeNode(tag) };
  try {
    const node = renderSignals({ signals: { plan: null, result: null, loading: false, error: null, tapes: [] } }, { tapes: [] });
    assert.ok(node, "renders");
    assert.match(JSON.stringify(node.children.map((child) => child.children?.map?.((c) => c.textContent).join(" ")).join(" ")), /Building the plan|Nothing has been fetched/);
  } finally {
    globalThis.document = previous;
  }
});

test("planLines tolerates nothing at all", () => {
  for (const value of [null, undefined, {}]) {
    const lines = planLines(value);
    assert.equal(lines.length, 4);
    assert.match(lines[0].value, /too thin|none|—|^$|/);
  }
});

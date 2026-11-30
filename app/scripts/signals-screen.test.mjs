import "./test-env.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { renderSignals, planLines } from "../public/signals.mjs";
import { renderTriage } from "../public/triage.mjs";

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
    assert.match(JSON.stringify(node.children.map((child) => child.children?.map?.((c) => c.textContent).join(" ")).join(" ")), /Preparing a search for this idea/);
    assert.match(JSON.stringify(node.children.map((child) => child.children?.map?.((c) => c.textContent).join(" ")).join(" ")), /Sample information is marked clearly and is not saved/);
  } finally {
    globalThis.document = previous;
  }
});

test("example coverage names the source count unit clearly", () => {
  const previous = globalThis.document;
  globalThis.document = { createElement: makeNode, createElementNS: (_ns, tag) => makeNode(tag) };
  try {
    const node = renderSignals({ signals: {
      plan: null,
      loading: false,
      error: null,
      tapes: [],
      result: {
        demo: true,
        note: "Example data only.",
        sources: [], items: [], series: [],
        brief: { coverage: { statements: [], citable: 3, series: 1, distinctSources: 2 }, trends: [], themes: [], incumbents: [], quotes: [] },
      },
    } }, { tapes: [] });
    assert.match(flatten(node).join(" "), /sources shown in cited items/i);
  } finally { globalThis.document = previous; }
});

test("planLines tolerates nothing at all", () => {
  for (const value of [null, undefined, {}]) {
    const lines = planLines(value);
    assert.equal(lines.length, 4);
    assert.match(lines[0].value, /too thin|none|—|^$|/);
  }
});

// ── the pivot triage screen ─────────────────────────────────────────────────

function flatten(node, out = []) {
  if (typeof node.textContent === "string" && node.textContent) out.push(node.textContent);
  for (const child of node.children || []) flatten(child, out);
  return out;
}

test("the triage screen shows feature verdicts, reasons, customer actions and empty states", () => {
  const previous = globalThis.document;
  globalThis.document = { createElement: makeNode, createElementNS: (_ns, tag) => makeNode(tag) };
  try {
    const none = renderTriage({ hasPivot: false }, {});
    assert.match(flatten(none).join(" "), /Test the idea with real customers before committing/);
    assert.match(flatten(none).join(" "), /No features or new ideas were added for this run/);
    assert.match(flatten(none).join(" "), /get a verdict and next step for each one/);

    const triage = {
      hasPivot: true,
      sentence: "This run did not test each item separately or try the new idea.",
      decision: { word: "COMPARE", title: "Compare the current version with one new idea.", reason: "This is a simulation, not customer feedback.", next: "Try both versions with five real customers." },
      planReview: {
        current: [{ text: "Community posts", verdict: "FOCUS NEXT", rationale: "Users rose after related activity; timing does not prove cause.", clue: { title: "Day 8: users rose after posts were shared", detail: "This is a simulated clue.", tick: 8 }, nextStep: "Try this with five real target customers." }],
        proposed: [{ text: "Hyperspace delivery", verdict: "NOT TESTED", rationale: "This change was not applied in the simulation.", nextStep: "Compare it with today's offer." }],
      },
    };
    const node = renderTriage(triage, {});
    const text = flatten(node).join(" | ");
    assert.match(text, /Feedback on each feature/);
    assert.match(text, /This run did not test each item separately/);
    assert.match(text, /Decision for your next step/);
    assert.match(text, /Compare the current version with one new idea/);
    for (const title of ["What customers can use today", "Ideas to try next"]) assert.match(text, new RegExp(title));
    assert.doesNotMatch(text, /What looked promising/, "patterns are listed on the Patterns screen, not repeated here");
    assert.match(text, /Community posts/);
    assert.match(text, /FOCUS NEXT/);
    assert.match(text, /Why this verdict/);
    assert.match(text, /What happened in this run/);
    assert.match(text, /Next step/);
    assert.match(text, /Try this with five real target customers/);
    assert.match(text, /NOT TESTED/);
    assert.match(text, /not enough reason to remove a feature/);

    const withRule = renderTriage(triage, {
      decisionRule: "Review after five customer tests; keep improving if people finish the task without help.",
      example: true,
    });
    const ruleText = flatten(withRule).join(" | ");
    assert.match(ruleText, /Example: what to look for/);
    assert.match(ruleText, /Review after five customer tests/);

    // A bucket with nothing in it still renders, with a sentence rather than a blank.
    const empty = renderTriage({ hasPivot: true, clicked: [], keep: [], narrow: [], remove: [] }, {});
    assert.match(flatten(empty).join(" "), /This run did not test/);
  } finally {
    globalThis.document = previous;
  }
});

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
    listeners: {},
    addEventListener(type, callback) { node.listeners[type] = callback; },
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

test("sample search summary uses readable singular and plural counts", () => {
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
        sources: [{ id: "wikimedia", ok: true, fetched: 1 }], items: [], series: [],
        brief: {
          coverage: { statements: [], citable: 3, series: 1, distinctSources: 2 },
          trends: [{ label: "Page views · Pet Health Records", points: 12, label_short: "rising", points_data: [] }],
          themes: [{ theme: "health", count: 1 }, { theme: "medical", count: 2 }], incumbents: [], quotes: [],
        },
      },
    } }, { tapes: [] });
    const text = flatten(node).join(" ");
    assert.match(text, /3 example items/i);
    assert.match(text, /1 example trend\b/i);
    assert.match(text, /2 different sources/i);
    assert.match(text, /Example changes over time/i);
    assert.match(text, /mentioned 1 time\b/i);
    assert.match(text, /mentioned 2 times\b/i);
    assert.doesNotMatch(text, /mentioned 1 times/i);
    assert.match(text, /1 example item\b/i);
    assert.doesNotMatch(text, /1 example items/i);
  } finally { globalThis.document = previous; }
});

test("the live source screen explains filtered results without repeating the count", () => {
  const previous = globalThis.document;
  globalThis.document = { createElement: makeNode, createElementNS: (_ns, tag) => makeNode(tag) };
  try {
    const note = "9 store listings did not closely match “pet health records app” and were left out.";
    const node = renderSignals({ signals: {
      plan: null,
      loading: false,
      error: null,
      tapes: [],
      result: {
        demo: false,
        sources: [{ id: "itunes-search", ok: true, fetched: 15, skipped: 9, note }],
        items: [], series: [],
        brief: { coverage: { statements: [], citable: 0, series: 0, distinctSources: 0 }, trends: [], themes: [], incumbents: [], quotes: [], markdown: "" },
      },
    } }, { tapes: [] });
    const text = flatten(node).join(" ");
    assert.match(text, /15 items found/);
    assert.match(text, /9 store listings did not closely match/);
    assert.doesNotMatch(text, /9 unrelated items skipped/, "the number is not repeated in vague wording");
  } finally { globalThis.document = previous; }
});

test("a successful source search with no match is not labelled unavailable", () => {
  const previous = globalThis.document;
  globalThis.document = { createElement: makeNode, createElementNS: (_ns, tag) => makeNode(tag) };
  try {
    const node = renderSignals({ signals: {
      plan: null,
      loading: false,
      error: null,
      tapes: [],
      result: {
        demo: false,
        sources: [{ id: "wikimedia", ok: true, fetched: 0, note: "No closely related Wikipedia topic page was found for this phrase." }],
        items: [], series: [],
        brief: { coverage: { statements: [], citable: 0, series: 0, distinctSources: 0 }, trends: [], themes: [], incumbents: [], quotes: [], markdown: "" },
      },
    } }, { tapes: [] });
    const text = flatten(node).join(" ");
    assert.match(text, /1 of 1 source checked successfully/);
    assert.match(text, /0 items found/);
    assert.match(text, /No closely related Wikipedia topic page was found/);
    assert.doesNotMatch(text, /Could not check/);
  } finally { globalThis.document = previous; }
});

test("a completed public-source search can return to the editable search plan", () => {
  const previous = globalThis.document;
  globalThis.document = { createElement: makeNode, createElementNS: (_ns, tag) => makeNode(tag) };
  try {
    let returnedToSearch = false;
    const node = renderSignals({ signals: {
      plan: { search: "pet health records", terms: ["pet", "health", "records"] },
      loading: false,
      error: null,
      tapes: [],
      result: { demo: false, sources: [], items: [], series: [], brief: { coverage: { statements: [], citable: 0, series: 0, distinctSources: 0 }, trends: [], themes: [], incumbents: [], quotes: [], markdown: "" } },
    } }, { tapes: [], onEditSearch: () => { returnedToSearch = true; } });
    const elements = [];
    const visit = (entry) => { elements.push(entry); for (const child of entry.children || []) visit(child); };
    visit(node);
    const button = elements.find((entry) => entry.tagName === "BUTTON" && entry.textContent === "Search again");
    assert.ok(button, "the results view offers a recoverable search action");
    button.listeners.click();
    assert.equal(returnedToSearch, true);
  } finally { globalThis.document = previous; }
});

test("live public sources can be saved to a finished run report but sample data cannot", () => {
  const previous = globalThis.document;
  globalThis.document = { createElement: makeNode, createElementNS: (_ns, tag) => makeNode(tag) };
  try {
    let saved = false;
    const liveResult = {
      demo: false, sources: [], series: [],
      items: [{ source: "hackernews", tier: "community", title: "A discussion", url: "https://news.ycombinator.com/item?id=2", text: "A public comment." }],
      brief: { coverage: { statements: [], citable: 1, series: 0, distinctSources: 1 }, trends: [], themes: [], incumbents: [], quotes: [], markdown: "" },
    };
    const live = renderSignals({ view: { id: "run-1", status: "complete", publicResearch: null }, signals: { result: liveResult } }, {
      tapes: [], onAttachResearch: () => { saved = true; },
    });
    const liveText = flatten(live).join(" ");
    assert.match(liveText, /Include sources in report/i);
    assert.match(liveText, /Public information.*does not change/i);
    const nodes = [];
    const visit = (node) => { nodes.push(node); for (const child of node.children || []) visit(child); };
    visit(live);
    nodes.find((node) => node.tagName === "BUTTON" && /Include sources in report/i.test(node.textContent)).listeners.click();
    assert.equal(saved, true);

    const tooMany = renderSignals({ view: { id: "run-1", status: "complete" }, signals: { result: { ...liveResult, items: Array(21).fill(liveResult.items[0]) } } }, { tapes: [] });
    assert.match(flatten(tooMany).join(" "), /found 21 sources.*Narrow the search phrase.*up to 20/i);
    assert.doesNotMatch(flatten(tooMany).join(" "), /Include sources in report/i);

    const demo = renderSignals({ view: { id: "fixture-pawsmatch", status: "complete", demo: true, fixture: true }, signals: { result: { ...liveResult, demo: true } } }, { tapes: [] });
    assert.doesNotMatch(flatten(demo).join(" "), /Include sources in report/i);

    const reopened = renderSignals({ view: {
      id: "run-1", status: "complete",
      publicResearch: { search: "customer scheduling tools", collectedAt: "2026-11-29T00:00:00.000Z", sources: [{ ...liveResult.items[0], sourceDate: null }] },
    }, signals: { result: null, plan: null, loading: false, tapes: [] } }, { tapes: [] });
    assert.match(flatten(reopened).join(" "), /Sources already in this report/);
    assert.match(flatten(reopened).join(" "), /A discussion/);

    const running = renderSignals({ view: { id: "run-2", status: "running" }, signals: { result: liveResult } }, { tapes: [] });
    assert.doesNotMatch(flatten(running).join(" "), /Include sources in report/i);
    assert.match(flatten(running).join(" "), /Finish the simulation before adding sources/i);
  } finally { globalThis.document = previous; }
});

test("the source search phrase is editable and wider-web setup uses plain language", () => {
  const previous = globalThis.document;
  globalThis.document = { createElement: makeNode, createElementNS: (_ns, tag) => makeNode(tag) };
  try {
    let edited = "";
    const node = renderSignals({ signals: {
      plan: { search: "pet health records", terms: ["pet", "health", "records"], storefront: "ph", articles: ["Pet_Health_Records"] },
      loading: false,
      error: null,
      tapes: [],
      result: null,
    } }, { tapes: [], webSearchAvailable: false, onSearchChange: (value) => { edited = value; } });
    const elements = [];
    const visit = (entry) => { elements.push(entry); for (const child of entry.children || []) visit(child); };
    visit(node);
    const phrase = elements.find((entry) => entry.tagName === "INPUT" && entry.type === "search");
    const aiSearch = elements.find((entry) => entry.tagName === "INPUT" && entry.type === "checkbox");
    assert.ok(phrase, "a founder can correct the planned product search");
    assert.equal(phrase.value, "pet health records");
    assert.equal(phrase.required, true, "the collection cannot be started with a blank phrase");
    assert.equal(aiSearch.disabled, true, "general web search is disabled without a supported provider");
    assert.match(flatten(node).join(" "), /still search free public sources/i);
    assert.match(flatten(node).join(" "), /wider web search isn't set up here/i);
    assert.doesNotMatch(flatten(node).join(" "), /Firecrawl|OpenAI key/i);
    phrase.listeners.input({ target: { value: "cat health records" } });
    assert.equal(edited, "cat health records");
  } finally { globalThis.document = previous; }
});

test("wider-web search is explained without provider jargon and only live results can be attached", () => {
  const previous = globalThis.document;
  globalThis.document = { createElement: makeNode, createElementNS: (_ns, tag) => makeNode(tag) };
  try {
    const planView = renderSignals({ signals: {
      plan: { search: "pet health records", terms: ["pet", "health", "records"], storefront: "ph", articles: [] },
      webSearchAvailable: true,
      webSearchProvider: "firecrawl",
      useWebSearch: false,
      loading: false,
      error: null,
      tapes: [],
    } }, { tapes: [] });
    assert.match(flatten(planView).join(" "), /search a few related pages across the wider web/i);
    assert.doesNotMatch(flatten(planView).join(" "), /Firecrawl|OpenAI key/i);

    const live = renderSignals({
      view: { id: "run-1", status: "complete", demo: false, fixture: false },
      signals: {
        result: {
          demo: false,
          sources: [{ id: "firecrawl", ok: true, fetched: 1 }],
          items: [{ title: "Pet records", url: "https://example.test/records", text: "A public page.", source: "firecrawl", tier: "press" }],
          series: [],
          brief: { coverage: { statements: [], citable: 1, series: 0, distinctSources: 1 }, trends: [], themes: [], incumbents: [], quotes: [], markdown: "" },
        },
        loading: false,
        error: null,
        tapes: [],
      },
    }, { tapes: [], onAttachResearch: () => {} });
    const liveText = flatten(live).join(" ");
    assert.match(liveText, /Include sources in report/);
    assert.match(liveText, /Wider web search/i);
    assert.doesNotMatch(liveText, /Firecrawl|AI web search/i);
    assert.match(liveText, /1 item linked to a source/i);
    assert.match(liveText, /0 trends/i);
    assert.match(liveText, /1 different source\b/i);
    assert.doesNotMatch(liveText, /1 items linked to sources|1 different sources/i);

    const sample = renderSignals({
      view: { id: "run-1", status: "complete", demo: false, fixture: false },
      signals: {
        result: { demo: true, label: "PawsMatch", sources: [], items: [], series: [], brief: { coverage: {}, trends: [], themes: [], incumbents: [], quotes: [] } },
        loading: false,
        error: null,
        tapes: [],
      },
    }, { tapes: [] });
    assert.doesNotMatch(flatten(sample).join(" "), /Add sources to report/);
  } finally { globalThis.document = previous; }
});

test("planLines tolerates nothing at all", () => {
  for (const value of [null, undefined, {}]) {
    const lines = planLines(value);
    assert.equal(lines.length, 2);
    assert.equal(lines[0].value, "—");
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
    assert.match(flatten(none).join(" "), /suggestions about what to keep, improve, or check with real customers/i);

    const triage = {
      hasPivot: true,
      sentence: "This run did not test each item separately or try the new idea.",
      decision: { word: "COMPARE", title: "Compare the current version with one new idea.", reason: "This is a simulation, not customer feedback.", next: "Try both versions with five real customers." },
      direction: { word: "WAIT BEFORE PIVOT", title: "Keep the current offer as the baseline.", reason: "The proposed change was not tested in this run." },
      planReview: {
        current: [
          { text: "Community posts", verdict: "FOCUS NEXT", rationale: "Users rose after related activity; timing does not prove cause.", clue: { title: "Day 8: users rose after posts were shared", detail: "This is a simulated clue.", tick: 8 }, nextStep: "Try this with five real target customers." },
          { text: "Offline mode", verdict: "TEST BEFORE CUTTING", rationale: "No clear related clue appeared in this run.", nextStep: "Ask customers to try it before deciding." },
        ],
        proposed: [{ text: "Hyperspace delivery", verdict: "NOT TESTED", rationale: "This change was not applied in the simulation.", nextStep: "Compare it with today's offer." }],
      },
    };
    const node = renderTriage(triage, {});
    const text = flatten(node).join(" | ");
    assert.match(text, /Current features and proposed change/);
    assert.match(text, /This run did not test each item separately/);
    assert.match(text, /Direction for now/);
    assert.match(text, /WAIT BEFORE PIVOT/);
    assert.match(text, /What the run shows/);
    assert.match(text, /Try both versions with five real customers/);
    for (const title of ["What customers can use today", "Change to compare"]) assert.match(text, new RegExp(title));
    assert.doesNotMatch(text, /What looked promising/, "patterns are listed on the Patterns screen, not repeated here");
    assert.match(text, /Community posts/);
    assert.match(text, /FOCUS NEXT/);
    assert.match(text, /Offline mode \| DON'T CUT YET/, "the live feature review uses the same direct verdict as the PDF");
    assert.match(text, /Why we suggest this/);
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
    assert.match(ruleText, /Example pass rule/);
    assert.match(ruleText, /Review after five customer tests/);

    // A bucket with nothing in it still renders, with a sentence rather than a blank.
    const empty = renderTriage({ hasPivot: true, clicked: [], keep: [], narrow: [], remove: [] }, {});
    assert.match(flatten(empty).join(" "), /This run did not test/);
  } finally {
    globalThis.document = previous;
  }
});

test("a current-features-only review does not imply a pivot or show an empty ideas section", () => {
  const previous = globalThis.document;
  globalThis.document = { createElement: makeNode, createElementNS: (_ns, tag) => makeNode(tag) };
  try {
    const node = renderTriage({
      hasPivot: true,
      current: "Community posts\nOffline mode",
      future: "",
      sentence: "This run did not test each current feature separately.",
      decision: { word: "WAIT", title: "Check the current offer before changing direction.", reason: "Feature impact was not tested directly.", next: "Ask five customers to try it." },
      direction: { word: "KEEP TESTING CURRENT OFFER", title: "Test today's offer before trimming features.", reason: "This run did not isolate feature use." },
      planReview: { current: [{ text: "Community posts", verdict: "FOCUS NEXT", rationale: "A clue worth checking.", nextStep: "Watch five customers try it." }], proposed: [] },
    }, {});
    const text = flatten(node).join(" | ");
    assert.match(text, /Current feature review/);
    assert.match(text, /Community posts/);
    assert.match(text, /KEEP TESTING CURRENT OFFER/);
    assert.doesNotMatch(text, /Ideas to try next/);
    assert.doesNotMatch(text, /No next ideas were listed/);
    assert.doesNotMatch(text, /WAIT BEFORE PIVOT/);
  } finally {
    globalThis.document = previous;
  }
});

import "./test-env.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createAppServer } from "../server.mjs";
import { collectForBrief } from "../lib/signals/collect.mjs";
import { createTapeFetch, tapeFor, tapes, DEMO_TAPE_NOTE } from "../lib/signals/demo.mjs";
import { buildQueryPlan } from "../lib/signals/queryplan.mjs";
import { exampleBrief, EXAMPLE_KEYS, EXAMPLE_IDS } from "../lib/fixture-run.mjs";
import { detectFindings, nextTestFor } from "../lib/analyst/findings.mjs";
import { sparklinePath, planLines, renderBriefText, tierLabel } from "../public/signals.mjs";
import { findingsByKind, findingLabel, firstTickOf } from "../public/findings.mjs";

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
  assert.match(coverage[0], /Demonstration tape/, "the caveat is the first line of the brief's own coverage");
  assert.equal(outcome.brief.demo, true);
  assert.match(outcome.brief.markdown, /Demonstration tape/, "so it travels with the text, not only with the screen");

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
  assert.doesNotMatch(outcome.brief.coverage.statements.join(" "), /Demonstration tape/);
});

// ── the signals screen ─────────────────────────────────────────────────────

test("the plan is readable before anything is fetched", () => {
  const plan = buildQueryPlan(exampleBrief("tallyline"));
  const lines = planLines(plan);
  assert.deepEqual(lines.map((line) => line.label), ["Terms", "Search", "Articles", "Store front"]);
  assert.ok(lines[0].value.length > 0, "the terms are shown, which is the point of a plan");
  const empty = planLines({});
  assert.match(empty[0].value, /too thin/);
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
    { kind: "cascade", label: "cascade", count: 2 },
    { kind: "friction", label: "friction", count: 1 },
    { kind: "tipping-point", label: "tipping point", count: 1 },
  ]);
  assert.equal(findingLabel("tipping-point"), "tipping point");

  const events = [{ seq: 2, tick: 1 }, { seq: 4, tick: 7 }, { seq: 9, tick: 8 }, { seq: 12, tick: 3 }];
  assert.equal(firstTickOf({ eventSeqs: [4, 9] }, events), 7, "the earliest cited day, not the first listed");
  assert.equal(firstTickOf({ eventSeqs: [99] }, events), null, "an unresolvable citation yields no day");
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
  const server = createAppServer({ sessionsDir, runsDir, evidenceDir });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    for (const dir of [runsDir, sessionsDir, evidenceDir]) fs.rmSync(dir, { recursive: true, force: true });
  });
  return { base, evidenceDir };
}

const post = (base, route, body) => fetch(`${base}${route}`, {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body || {}),
});

test("the studio ships exactly two examples, and both say what they are", async (t) => {
  const { base } = await fixture(t);
  const { runs } = await (await fetch(`${base}/api/studio/runs`)).json();
  assert.equal(runs.length, 2, "two examples and nothing else");
  assert.deepEqual(runs.map((run) => run.id).sort(), [...EXAMPLE_IDS].sort());
  for (const run of runs) {
    assert.equal(run.fixture, true);
    assert.equal(run.status, "complete");
  }

  const kinds = [];
  for (const key of EXAMPLE_KEYS) {
    const view = await (await fetch(`${base}/api/runs/${EXAMPLE_IDS[EXAMPLE_KEYS.indexOf(key)]}/view`)).json();
    kinds.push(view.startupName);
    assert.ok(view.series.length === 30, "each example has thirty days to read");
    assert.ok(view.agents.length > 0);
    assert.ok(view.findings?.findings, "and findings computed when it was seeded");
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
  assert.ok(body.brief.coverage.statements[0].includes("Demonstration tape"));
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

  const fresh = await (await fetch(`${base}/api/runs/fixture-pawsmatch/findings?recompute=1`)).json();
  assert.equal(fresh.cached, false);
  assert.deepEqual(fresh.findings.map((finding) => finding.title), cached.findings.map((finding) => finding.title), "recomputing the same log gives the same findings");

  assert.equal((await fetch(`${base}/api/runs/nope/findings`)).status, 404);
  assert.equal((await fetch(`${base}/api/runs/..%2Fetc/findings`)).status, 400);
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

import "./test-env.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createEngine, runTicks, seedLaunch } from "../lib/engine/tick.mjs";
import { createRulePolicy } from "../lib/engine/policies/rule.mjs";
import { buildPopulation, buildGraph } from "../lib/world/sample.mjs";
import { neutralSegments } from "../lib/world/segments.mjs";
import { agentsWhere, causeChain, compareBranches, eventsWhere, evidenceSearch, historyOf, reachTree, runTool, segmentSeries, validIds } from "../lib/analyst/tools.mjs";
import { detectCascades, detectFindings, detectFrictions, detectSegmentDivergence, detectTippingPoints, nextTestFor } from "../lib/analyst/findings.mjs";
import { createAnalyst, localAnswer, validateAnswer } from "../lib/analyst/answer.mjs";

/** A small run with a real log, built the way the server builds one. */
async function run({ seed = 21, count = 40, ticks = 20, brief = {} } = {}) {
  const population = buildPopulation({ seed, count, segments: neutralSegments() });
  const graph = buildGraph({ seed, agents: population.agents, channels: ["community:general", "shortform:general"] });
  const manifest = { id: "r1", startupName: brief.startupName || "Test Co", seed, config: { policy: "rule" }, ticks: { completed: ticks, planned: ticks } };
  const engine = createEngine({ manifest, brief, population, graph, seed });
  seedLaunch(engine, { share: 0.3 });
  const series = await runTicks(engine, { fromTick: 0, toTick: ticks - 1, policy: createRulePolicy() });
  return { manifest, brief, population, graph, metrics: { ticks: series, summary: {} }, events: engine.events };
}

const fixtures = await run();

// ── P6-01 · the tools ──────────────────────────────────────────────────────

test("the tools answer questions about the run and nothing else", () => {
  const aware = agentsWhere(fixtures, (agent) => agent.state?.stage !== "unaware");
  assert.ok(aware.length > 0);
  assert.ok(aware.every((agent) => agent.id && agent.segmentId));

  const posts = eventsWhere(fixtures, { type: "post.created" });
  assert.ok(posts.every((event) => event.type === "post.created"));
  assert.ok(eventsWhere(fixtures, { from: 100, to: 5 }).every((event) => event.tick >= 100 && event.tick <= 5));

  const history = historyOf(fixtures, fixtures.population.agents[0].id);
  assert.ok(Array.isArray(history));
  assert.ok(history.every((entry) => entry.tick >= 0 && typeof entry.stage === "string"));
});

test("a cause chain walks backwards to the event that started it", () => {
  // A launch move has no cause by design; a decision-driven move does.
  const changed = fixtures.events.find((event) => event.type === "agent.state_changed" && (event.cause || []).length > 0);
  const chain = causeChain(fixtures, changed.seq);
  assert.ok(chain.length >= 2, "a driven state change has at least the decision behind it");
  assert.equal(chain.at(-1).seq, changed.seq, "the chain ends with the event asked about");
  assert.deepEqual(chain.map((event) => event.seq), [...chain.map((event) => event.seq)].sort((a, b) => a - b), "oldest first");
  assert.deepEqual(causeChain(fixtures, 999999), [], "a sequence that does not exist has no chain");
});

test("reach is measured from the post, not asserted", () => {
  const post = fixtures.events.find((event) => event.type === "post.created");
  const tree = reachTree(fixtures, post.seq);
  assert.equal(tree.seq, post.seq);
  assert.equal(tree.agentId, post.actor);
  for (const child of tree.children) {
    const exposure = fixtures.events.find((event) => event.seq === child.seq);
    assert.equal(exposure.type, "agent.exposed");
    assert.ok(exposure.cause.includes(post.seq), "every child is a real exposure to this post");
  }
  assert.equal(reachTree(fixtures, 999999), null);
});

test("a segment series is recomputed from the log and agrees with the run", () => {
  const segmentId = fixtures.population.agents[0].segmentId;
  const series = segmentSeries(fixtures, segmentId, "activeShare");
  assert.equal(series.length, fixtures.metrics.ticks.length);
  assert.ok(series.every((entry) => entry.value >= 0 && entry.value <= 1));
  const last = series.at(-1);
  const total = last.counts.active + last.counts.paying + last.counts.trial + last.counts.aware + last.counts.lapsed + last.counts.churned + last.counts.unaware;
  assert.ok(total > 0);
  assert.equal(segmentSeries(fixtures, "no-such-segment").every((entry) => entry.value === 0), true);
});

test("two runs of the same seed compare by outcome, and different seeds differ", async () => {
  const same = await run({ seed: 21 });
  const identical = compareBranches(fixtures, same);
  assert.equal(identical.differingAgents, 0, "the same seed gives the same run");
  assert.equal(identical.deltas.activeShare, 0);

  const other = await run({ seed: 22 });
  const different = compareBranches(fixtures, other);
  assert.ok(different.differingAgents > 0, "a different seed diverges");
});

test("evidence search matches words and refuses an empty query", () => {
  const evidence = [
    { id: "e1", tier: "community", text: "Splitting a bill by item is the only way that survives a group", title: "Ask HN" },
    { id: "e2", tier: "platform", text: "TabTally costs 249 PHP", title: "TabTally" },
  ];
  assert.deepEqual(evidenceSearch(evidence, ""), []);
  assert.equal(evidenceSearch(evidence, "bill splitting")[0].id, "e1");
  assert.equal(evidenceSearch(evidence, "249 php")[0].id, "e2");
});

test("a tool call with invented arguments fails without throwing", () => {
  assert.equal(runTool("causeChain", { seq: 999999 }, { run: fixtures }).ok, false);
  assert.equal(runTool("nonsense", {}, { run: fixtures }).ok, false);
  assert.equal(runTool("compareBranches", {}, { run: fixtures }).ok, false, "no branch, no comparison");
  assert.equal(runTool("eventsWhere", { type: "post.created" }, { run: fixtures }).ok, true);
});

// ── P6-02 · findings ───────────────────────────────────────────────────────

test("findings point at real events, and a flat log produces none", async () => {
  const findings = detectFindings(fixtures);
  assert.ok(findings.length > 0, "a real run has something in it");
  for (const finding of findings) {
    assert.ok(finding.eventSeqs.length > 0, `${finding.kind} must cite an event`);
    for (const seq of finding.eventSeqs) assert.ok(fixtures.events.some((event) => event.seq === seq), `finding cites ${seq}, which exists`);
    assert.ok(finding.title && finding.detail);
    assert.ok(nextTestFor(finding).length > 20, "every finding comes with a real-world test");
  }

  // A population nobody can reach: the loop runs, nothing happens, nothing is found.
  const quietPopulation = buildPopulation({ seed: 3, count: 10, segments: neutralSegments() });
  const quietGraph = buildGraph({ seed: 3, agents: quietPopulation.agents, channels: ["community:general"] });
  for (const agent of quietPopulation.agents) agent.channels = [];
  const quietEngine = createEngine({ population: quietPopulation, graph: { edges: [], communities: [] }, seed: 3 });
  const quietSeries = await runTicks(quietEngine, { fromTick: 0, toTick: 5, policy: createRulePolicy() });
  const quiet = { manifest: { id: "q" }, population: quietPopulation, graph: quietGraph, metrics: { ticks: quietSeries, summary: {} }, events: quietEngine.events };
  assert.deepEqual(detectFindings(quiet), [], "an isolated population yields no findings");
  assert.deepEqual(detectCascades(quiet), []);
  assert.deepEqual(detectTippingPoints(quiet), []);
  assert.deepEqual(detectFrictions(quiet), []);
  assert.deepEqual(detectSegmentDivergence(quiet), []);
});

test("a friction finding counts the agents who gave the same reason", () => {
  const frictions = detectFrictions(fixtures);
  for (const friction of frictions) {
    assert.ok(friction.agentIds.length >= 2, "one person is not a pattern");
    const reasons = friction.eventSeqs.map((seq) => fixtures.events.find((event) => event.seq === seq).payload.reason);
    assert.equal(new Set(reasons).size, 1, "every cited event gave the same reason");
  }
});

// ── P6-04 · the citation contract ──────────────────────────────────────────

test("a citation that does not resolve is dropped, not softened", () => {
  const ids = validIds(fixtures);
  const realSeq = [...ids.events][0];
  const realAgent = [...ids.agents][0];
  const checked = validateAnswer({
    confidence: "high",
    sentences: [
      { text: "A true sentence with a real event.", agentIds: [], eventSeqs: [realSeq], evidenceIds: [] },
      { text: "A sentence citing an event that does not exist.", agentIds: [], eventSeqs: [999999], evidenceIds: [] },
      { text: "A sentence citing a real agent and one invented one.", agentIds: [realAgent, "a999"], eventSeqs: [], evidenceIds: [] },
      { text: "A remark with no citation at all.", agentIds: [], eventSeqs: [], evidenceIds: [] },
    ],
  }, { run: fixtures });
  assert.equal(checked.dropped, 1, "the fabricated citation is gone");
  assert.equal(checked.uncited, 1, "the uncited remark is kept, but counted");
  assert.equal(checked.sentences.length, 3);
  assert.deepEqual(checked.citations.agents, [realAgent]);
  assert.deepEqual(checked.citations.events, [realSeq]);
  assert.equal(checked.confidence, "high");
});

test("the analyst plans, looks, then answers — and every sentence is checkable", async () => {
  const realPost = fixtures.events.find((event) => event.type === "post.created");
  const realChange = fixtures.events.find((event) => event.type === "agent.state_changed");
  const calls = [];
  const requestJson = async (options) => {
    calls.push(options);
    if (options.schemaName === "analyst_plan") {
      return { looks: [{ tool: "causeChain", reason: "why did this agent move", args: JSON.stringify({ seq: realChange.seq }) }, { tool: "reachTree", reason: "who heard it", args: JSON.stringify({ seq: realPost.seq }) }] };
    }
    return {
      confidence: "medium",
      sentences: [
        { text: "The customer moved because they were exposed to a post.", agentIds: [realChange.actor], eventSeqs: [realChange.seq], evidenceIds: [] },
        { text: "One made-up event explains the rest.", agentIds: [], eventSeqs: [424242], evidenceIds: [] },
      ],
    };
  };
  const analyst = createAnalyst({ requestJson, model: "test-model" });
  const result = await analyst.answer({ question: "Why did they move on day 1?", run: fixtures });

  assert.equal(calls.length, 2, "one call to plan, one to answer");
  assert.equal(calls[0].schemaName, "analyst_plan");
  assert.equal(calls[1].schemaName, "analyst_answer");
  assert.match(calls[1].prompt, /TOOL RESULTS/, "the answer turn receives what the tools returned");
  assert.deepEqual(result.looked.map((entry) => entry.tool), ["causeChain", "reachTree"]);
  assert.ok(result.looked.every((entry) => entry.ok));
  assert.equal(result.sentences.length, 1, "the fabricated sentence never reaches the surface");
  assert.equal(result.dropped, 1);
  assert.deepEqual(result.citations.events, [realChange.seq]);
  assert.ok(result.findings.length >= 0);
});

test("an analyst with no key still answers from the run's own numbers", () => {
  const answer = localAnswer({ run: fixtures, question: "What happened?" });
  assert.equal(answer.local, true);
  assert.equal(answer.calls, 0);
  assert.ok(answer.sentences.length > 0);
  for (const sentence of answer.sentences) {
    for (const seq of sentence.eventSeqs) assert.ok(fixtures.events.some((event) => event.seq === seq));
  }
  assert.match(answer.sentences[0].text, /agents were active/);
});

import "./test-env.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createEngine, runTicks, seedLaunch } from "../lib/engine/tick.mjs";
import { createRulePolicy } from "../lib/engine/policies/rule.mjs";
import { buildPopulation, buildGraph } from "../lib/world/sample.mjs";
import { neutralSegments } from "../lib/world/segments.mjs";
import { agentsWhere, causeChain, compareBranches, eventsWhere, evidenceSearch, historyOf, reachTree, runTool, segmentSeries, validIds } from "../lib/analyst/tools.mjs";
import { actionPlanFor, backfillFindingTicks, detectCascades, detectFindings, detectFrictions, detectSegmentDivergence, detectTippingPoints, humanizeFinding, nextTestFor } from "../lib/analyst/findings.mjs";
import { createAnalyst, localAnswer, validateAnswer, dayFromQuestion } from "../lib/analyst/answer.mjs";
import { planItems, planTriage, runVocabulary, tokens, triageSentence } from "../lib/analyst/triage.mjs";
import { decisionReviewInput, normalizeDecisionReview } from "../lib/analyst/decision-review.mjs";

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

test("the optional decision review uses aggregate run details and validates typed answers", () => {
  const record = {
    manifest: { startupName: "Test Co", status: "complete", inputMode: "customer-data", config: { policy: "rule", agents: 12 }, ticks: { completed: 5 } },
    brief: { startupName: "Test Co", oneLinePitch: "A tool for independent shops.", targetCustomer: "Shop owners", firstUsefulTask: "Finish a stock count", proposedPricing: "$9/month" },
    population: { agents: Array.from({ length: 12 }, (_, index) => ({ id: `a${index}`, attrs: { email: "private@example.test" } })) },
    metrics: { summary: { day30Active: 7, day30Paying: 2 }, ticks: [{ stageCounts: { active: 5, paying: 2 } }] },
  };
  const input = decisionReviewInput(record, {
    decision: { word: "TEST", title: "Try one task", reason: "The run suggests a first step.", next: "Ask five shop owners to complete a stock count and track completion." },
    planReview: { current: [{ text: "Stock count", verdict: "FOCUS NEXT", nextStep: "Watch five owners complete it." }], proposed: [] },
  });
  const serialized = JSON.stringify(input);
  assert.equal(input.simulation.customerCount, 12);
  assert.match(serialized, /Stock count/);
  assert.doesNotMatch(serialized, /private@example\.test|"a0"/, "the review receives no customer rows or agent records");

  const review = normalizeDecisionReview({ answers: [
    { type: "choice", name: "recommendation_fit", choice: "fits_record" },
    { type: "score", name: "next_step_actionability", score: 1.75 },
    { type: "score", name: "input_coverage", score: 1.25 },
    { type: "predicate", name: "real_world_claim_risk", probability: 0.12 },
  ] }, "2026-12-03T00:00:00.000Z");
  assert.equal(review.checks.recommendationFit, "fits_record");
  assert.equal(review.checks.actionability, 1.75);
  assert.equal(review.checks.inputCoverage, 1.25);
  assert.equal(review.checks.realWorldClaimRisk, 0.12);
  assert.throws(() => normalizeDecisionReview({ answers: [] }), /all expected checks/i);
  assert.throws(() => normalizeDecisionReview({ answers: [
    { type: "choice", name: "recommendation_fit", choice: "fits_record" },
    { type: "score", name: "next_step_actionability", score: 1 },
    { type: "score", name: "input_coverage", score: 1 },
    { type: "predicate", name: "real_world_claim_risk" },
  ] }), /incomplete score details/i, "a missing claim-risk estimate must not become a low-risk label");
});

// ── P6-01 · the tools ──────────────────────────────────────────────────────────────────────────────────────────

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

// ── P6-02 · findings ───────────────────────────────────────────────────────────────────────────────────────────

test("findings point at real events, and a flat log produces none", async () => {
  const findings = detectFindings(fixtures);
  assert.ok(findings.length > 0, "a real run has something in it");
  for (const finding of findings) {
    assert.ok(finding.eventSeqs.length > 0, `${finding.kind} must cite an event`);
    for (const seq of finding.eventSeqs) assert.ok(fixtures.events.some((event) => event.seq === seq), `finding cites ${seq}, which exists`);
    assert.ok(finding.title && finding.detail);
    assert.ok(nextTestFor(finding).length > 20, "every finding comes with a real-world test");
    // A marker on the timeline needs a day, and it must be a day this run has.
    assert.ok(Number.isInteger(finding.tick) && finding.tick >= 0, `${finding.kind} names its day`);
    assert.ok(finding.tick <= Math.max(...fixtures.metrics.ticks.map((entry) => entry.tick)), `${finding.kind} is inside the run`);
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
    assert.match(friction.title, /simulated reason/i);
    assert.match(friction.detail, /not real customer feedback/i);
    assert.doesNotMatch(friction.detail, /[.!?][”"]\./, "quoted reasons do not get a duplicate period");
    assert.ok(friction.agentIds.length >= 2, "one person is not a pattern");
    const reasons = friction.eventSeqs.map((seq) => fixtures.events.find((event) => event.seq === seq).payload.reason);
    assert.equal(new Set(reasons).size, 1, "every cited event gave the same reason");
  }
});

test("repeat reasons from the same customer across days count once", () => {
  const run = { events: [
    { type: "agent.decided", seq: 1, tick: 2, actor: "customer-1", payload: { action: "lapse", reason: "Could not find a useful result" } },
    { type: "agent.decided", seq: 2, tick: 5, actor: "customer-1", payload: { action: "churn", reason: "Could not find a useful result" } },
    { type: "agent.decided", seq: 3, tick: 4, actor: "customer-2", payload: { action: "lapse", reason: "Could not find a useful result" } },
  ] };
  const [friction] = detectFrictions(run);
  assert.match(friction.title, /^2 example customers/);
  assert.match(friction.detail, /2 example customers/);
  assert.deepEqual(friction.agentIds, ["customer-1", "customer-2"]);
  assert.deepEqual(friction.eventSeqs, [1, 2, 3], "the evidence still includes the repeated event");
});

test("several similar jumps become one finding with all days and evidence", () => {
  const run = {
    metrics: { ticks: [
      { tick: 1, stageCounts: { active: 4, paying: 0 } },
      { tick: 2, stageCounts: { active: 10, paying: 0 } },
      { tick: 3, stageCounts: { active: 10, paying: 0 } },
      { tick: 4, stageCounts: { active: 16, paying: 0 } },
    ] },
    events: [
      { seq: 1, tick: 2, type: "post.created", actor: "customer-a", payload: { text: "Try it" } },
      { seq: 2, tick: 4, type: "post.created", actor: "customer-b", payload: { text: "Use it" } },
    ],
  };

  const [finding] = detectTippingPoints(run);
  assert.equal(detectTippingPoints(run).length, 1);
  assert.match(finding.title, /2 different days/i);
  assert.match(finding.detail, /day 3:.*from 4 to 10.*day 5:.*from 10 to 16/i);
  assert.deepEqual(finding.eventSeqs, [1, 2], "the grouped finding keeps both supporting triggers");
});

test("next steps never ask founders to interview simulated customers", () => {
  const cascade = nextTestFor({ kind: "cascade" });
  assert.match(cascade, /five real people who fit your target group/i);
  assert.doesNotMatch(cascade, /interview the people who adopted/i);
  assert.match(nextTestFor({ kind: "friction" }), /five real people who fit your target group/i);
});

test("each pattern gives a concrete action, something to track, and a decision rule", () => {
  for (const kind of ["cascade", "tipping-point", "segment-divergence", "friction"]) {
    const plan = actionPlanFor({ kind, title: "More customers used it", detail: "A clue from the simulation." });
    assert.match(plan.nextTest, /real (customers|people)/i, `${kind} gives a real-world action`);
    assert.ok(plan.measure.length > 20, `${kind} says what to record`);
    assert.ok(plan.decisionRule.length > 20, `${kind} says how to use the result`);
    assert.match(plan.decisionRule, /before|if/i, `${kind} makes the decision rule practical`);
  }

  const friction = actionPlanFor({ kind: "friction" });
  assert.match(friction.nextTest, /without help/i);
  assert.match(friction.measure, /person's own words/i);
  assert.match(friction.decisionRule, /not confirmed/i);

  const tipping = actionPlanFor({ kind: "tipping-point" });
  assert.match(tipping.nextTest, /same setup three more times/i);
  assert.doesNotMatch(tipping.nextTest, /seed|intervention/i, "founder actions use ordinary language");
});

test("finding summaries hide internal customer IDs and explain results in everyday words", () => {
  const cascade = humanizeFinding({
    kind: "cascade",
    title: "One post by a033 reached 9 people and moved 3 into real use",
    detail: "On day 8 an agent posted: “Try the new app” 9 of its ties saw it over the following days, and 3 of them reached active.",
  });
  assert.equal(cascade.title, "One post reached 9 people; 3 later started using the idea");
  assert.match(cascade.detail, /computer-made customer shared/i);
  assert.match(cascade.detail, /people connected to them/i);
  assert.doesNotMatch(`${cascade.title} ${cascade.detail}`, /a033|ties|\bagent\b/i);

  const tipping = humanizeFinding({
    kind: "tipping-point",
    title: "Day 8: 8 more active in one day",
    detail: "Posts that day, led by a033 preceded the jump from 11 to 19 active.",
  });
  assert.equal(tipping.title, "Day 8: 8 more people using it");
  assert.match(tipping.detail, /timing alone does not show what caused the rise/i);
  assert.doesNotMatch(`${tipping.title} ${tipping.detail}`, /a033|\bactive\b/i);
});

test("group findings use the same plain names as the customer page", () => {
  const finding = humanizeFinding({
    kind: "segment-divergence",
    title: "seg_partner ended well below the population",
    detail: "27% of this segment was active against 47% overall (11 people, 4 lapsed or churned).",
  });

  assert.equal(finding.title, "Fewer audit partners were still using it");
  assert.equal(finding.detail, "27% of the 11 audit partners in this example were still using it, compared with 47% overall. 4 had stopped for now or left for good.");
  assert.doesNotMatch(`${finding.title} ${finding.detail}`, /seg_|population|\bactive\b|lapsed|churned/i);
});

// ── P6-04 · the citation contract ──────────────────────────────────────────────────────────────────────────────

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

test("a question that names a day is answered for that day, or not at all", () => {
  const run = {
    manifest: { ticks: { completed: 30 }, config: {} },
    population: { agents: new Array(10).fill({ id: "a" }).map((_, index) => ({ id: `a${index}`, segmentId: "s1" })) },
    events: [{ seq: 1, tick: 0, type: "tick.started", payload: {} }],
    metrics: {
      summary: { day30Paying: 4 },
      ticks: [
        { tick: 0, stageCounts: { active: 0, paying: 0 } },
        { tick: 20, stageCounts: { active: 6, paying: 2 } },
        { tick: 29, stageCounts: { active: 9, paying: 4 } },
      ],
    },
  };

  assert.equal(dayFromQuestion("how many paying on day 20?"), 20);
  assert.equal(dayFromQuestion("DAY 7 please"), 7);
  assert.equal(dayFromQuestion("how many paying?"), null);

  const twenty = localAnswer({ run, question: "How many paying on day 20?" });
  assert.match(twenty.sentences[0].text, /On day 20, 6 agents were active and 2 were paying/);
  assert.doesNotMatch(twenty.sentences.join(" "), /day 29/, "the answer is about the day that was asked about");

  const missing = localAnswer({ run, question: "What about day 99?" });
  assert.match(missing.sentences[0].text, /no day 99/);
  assert.match(missing.sentences[0].text, /day 0 to day 29/, "and it says which days exist");
  assert.equal(missing.sentences.length, 1, "rather than answering a different question");

  const open = localAnswer({ run, question: "What happened?" });
  assert.match(open.sentences[0].text, /On day 29/);
});

// ── the optional pivot ───────────────────────────────────────────────────────────────────────────────────────

test("a plan is split by lines and bullets without breaking comma-containing feature names", () => {
  assert.deepEqual(planItems("Pricing\nOffline mode").map((item) => item.text), ["Pricing", "Offline mode"]);
  assert.deepEqual(planItems("pricing; offline mode").map((item) => item.text), ["pricing", "offline mode"]);
  assert.deepEqual(planItems("1. pricing\n2) offline mode").map((item) => item.text), ["pricing", "offline mode"]);
  assert.deepEqual(planItems("pricing, offline mode").map((item) => item.text), ["pricing, offline mode"]);
  assert.equal(planItems("").length, 0, "an empty plan is no items, not one blank one");
  assert.ok(tokens("the pricing and the offline mode").includes("pricing"));
  assert.ok(!tokens("the pricing and the offline mode").includes("the"), "stopwords are not evidence of anything");
  assert.ok(planItems(Array.from({ length: 40 }, (_, index) => `item ${index}`).join("\n")).length <= 12);
});

test("no plan means no pivot, and the triage says so instead of guessing", async () => {
  const triage = planTriage({ run: { ...fixtures, findings: detectFindings(fixtures) }, brief: {} });
  assert.equal(triage.hasPivot, false);
  assert.equal(triage.keep.length + triage.narrow.length + triage.remove.length, 0, "nothing is assessed without a plan");
  assert.match(triageSentence(triage), /^$/);
  assert.notEqual(triage.decision.word, "TEST", "the decision headline should reflect the run's clearest pattern");
  assert.match(triage.decision.next, /five real people/i);
  assert.match(triage.decision.reason, /simulation/i);
});

test("a repeated simulated drop-off gets a direct first action without a feature list", () => {
  const triage = planTriage({
    run: {
      population: { agents: [], segments: [] },
      events: [],
      findings: [{
        kind: "friction",
        title: "6 example customers stopped with the same simulated reason",
        detail: "The simulation assigned this reason to 6 example customers who stopped: “It took too much effort.”",
        eventSeqs: [1, 2, 3],
        weight: 6,
      }],
    },
    brief: {},
  });

  assert.equal(triage.decision.word, "CHECK FIRST");
  assert.match(triage.decision.title, /stopping point/i);
  assert.match(triage.decision.reason, /simulation/i);
  assert.match(triage.decision.next, /five real people/i);
});

test("a two-profile friction clue holds changes instead of promoting it to the first fix", () => {
  const triage = planTriage({
    run: {
      population: { agents: Array.from({ length: 100 }, (_, index) => ({ id: `p${index}` })), segments: [] },
      events: [],
      findings: [{
        kind: "friction",
        title: "2 example customers stopped with the same simulated reason",
        detail: "The simulation assigned this reason to 2 example customers who stopped: “The booking took too much effort.”",
        eventSeqs: [1, 2],
        agentIds: ["p1", "p2"],
        weight: 2,
      }],
    },
    brief: { targetCustomer: "Homeowners and businesses in Metro Manila", businessModel: "Customers book cleaning services and pay in cash after inspection.", proposedPricing: "" },
  });

  assert.equal(triage.decision.word, "HOLD");
  assert.match(triage.decision.title, /hold.*changes/i);
  assert.match(triage.decision.reason, /2 of 100 computer-made profiles/i);
  assert.match(triage.decision.reason, /weak clue/i);
  assert.match(triage.decision.reason, /no price was entered/i);
  assert.equal(triage.direction.word, "HOLD CHANGES");
  assert.match(triage.decision.next, /one customer group/i);
  assert.match(triage.decision.next, /five real customers/i);
  assert.match(triage.decision.next, /booking/i);

  assert.deepEqual(triage.actions.map((action) => action.label), ["POSSIBLE WIN", "POSSIBLE PROBLEM", "FEATURE DECISION", "NEXT MOVE"]);
  assert.match(triage.actions.find((action) => action.label === "FEATURE DECISION").title, /not assessed/i);
  assert.match(triage.actions.find((action) => action.label === "FEATURE DECISION").why, /keep.*fix.*build.*cut/i);
  assert.match(triage.actions.find((action) => action.label === "POSSIBLE PROBLEM").why, /not customer evidence/i);
});

test("a positive simulated spread gets a repeatable next action without a feature list", () => {
  const triage = planTriage({
    run: {
      population: { agents: [], segments: [] },
      events: [],
      findings: [{
        kind: "cascade",
        title: "One message reached 12 people; 5 later started using the idea",
        detail: "A computer-made message was followed by more example customers starting to use the idea.",
        eventSeqs: [1, 2],
        weight: 12,
      }],
    },
    brief: {},
  });

  assert.equal(triage.decision.word, "RETEST");
  assert.equal(triage.direction.word, "RETEST BEFORE SCALING");
  assert.match(triage.decision.title, /message/i);
  assert.match(triage.decision.next, /five real people/i);
  assert.match(triage.decision.reason, /simulation/i);
});

test("a run with no repeatable pattern says the signal is unclear", () => {
  const triage = planTriage({ run: { population: { agents: [], segments: [] }, events: [], findings: [] }, brief: {} });
  assert.equal(triage.decision.word, "UNCLEAR");
  assert.equal(triage.direction.word, "NO DECISION YET");
  assert.match(triage.decision.title, /no clear pattern/i);
  assert.match(triage.decision.next, /five real people/i);
});

test("repeated simulated friction is not presented as something to keep", () => {
  const run = {
    population: { agents: [], segments: [] },
    events: [],
    findings: [{ kind: "friction", title: "People stopped after getting started", detail: "The simulation assigned this reason: I did not get anything useful when I got started.", eventSeqs: [1] }],
  };
  const triage = planTriage({ run, brief: { currentPlan: "Getting started" } });
  assert.equal(triage.keep.some((line) => line.source === "current" && line.text === "Getting started"), false);
  assert.ok(triage.narrow.some((line) => line.source === "current" && line.text === "Getting started" && line.signal === "friction"));
});

test("a current version and new idea lead to a real-customer comparison, not a simulated verdict", () => {
  const run = {
    population: { agents: [{ id: "a", segmentId: "group-a" }, { id: "b", segmentId: "group-b" }], segments: [] },
    events: [{ seq: 1, tick: 1, type: "post.created", actor: "a", payload: { text: "community posts" } }],
    findings: [{ kind: "cascade", title: "Community posts reached both groups", detail: "Community posts moved two people.", eventSeqs: [1], agentIds: ["a", "b"] }],
    metrics: { ticks: [{ tick: 1, stageCounts: { active: 2, paying: 0 } }] },
  };
  const triage = planTriage({ run, brief: { currentPlan: "manual intake", futurePlan: "more community posts" } });
  assert.equal(triage.decision.word, "COMPARE");
  assert.equal(triage.direction.word, "WAIT BEFORE PIVOT");
  assert.match(triage.direction.reason, /proposed change was not tested/i);
  assert.match(triage.decision.title, /compare the current version/i);
  assert.match(triage.decision.next, /real customers/i);
  assert.match(triage.remove.find((line) => line.source === "future")?.why || "", /not applied in the simulation/i);
});

test("feature review turns matching simulation clues into cautious, actionable recommendations", () => {
  const run = {
    population: { agents: [], segments: [] },
    events: [],
    findings: [
      { kind: "tipping-point", title: "Day 8: users rose after posts were shared", detail: "Posts were shared before more people began using the product. Timing alone does not show what caused the rise.", eventSeqs: [11], tick: 8, weight: 8 },
      { kind: "friction", title: "12 example customers stopped after getting started", detail: "The simulation assigned this reason: “I did not get anything useful when I got started.” It is not real customer feedback.", eventSeqs: [21], tick: 29, weight: 12 },
    ],
  };
  const triage = planTriage({
    run,
    brief: {
      currentPlan: "Community posts\nGetting started\nPaper health records",
      futurePlan: "AI vet advice",
    },
  });

  assert.deepEqual(triage.planReview.current.map((item) => item.verdict), ["FOCUS NEXT", "CHECK FIRST", "TEST BEFORE CUTTING"]);
  assert.equal(triage.planReview.current[0].clue?.tick, 8);
  assert.match(triage.planReview.current[0].rationale, /does not prove this feature caused/i);
  assert.match(triage.planReview.current[0].nextStep, /five real customers/i);
  assert.equal(triage.planReview.current[1].clue?.kind, "friction");
  assert.match(triage.planReview.current[1].measure, /useful result/i);
  assert.match(triage.planReview.current[2].rationale, /not a reason to remove/i);
  for (const item of [...triage.planReview.current, ...triage.planReview.proposed]) {
    assert.ok(item.measure?.length > 20, `${item.text} includes an observable measure`);
    assert.ok(item.decisionRule?.length > 20, `${item.text} explains when to keep working or compare`);
  }
  assert.equal(triage.planReview.proposed[0].verdict, "NOT TESTED");
  assert.match(triage.planReview.proposed[0].nextStep, /compare/i);
  assert.equal(triage.decision.word, "CHECK FIRST");
  assert.equal(triage.actions[0].label, "KEEP TESTING");
  assert.match(triage.actions[0].title, /community posts/i);
  assert.equal(triage.actions[1].label, "CHECK FIRST");
  assert.match(triage.actions[1].title, /getting started/i);
  assert.equal(triage.actions[2].label, "PROTOTYPE NEXT");
  assert.match(triage.actions[2].title, /AI vet advice/i);
  assert.equal(triage.actions[3].label, "DON'T CUT YET");
});

test("a mixed feature signal keeps its positive and stopping clues visible", () => {
  const triage = planTriage({
    run: {
      population: { agents: [], segments: [] },
      events: [],
      findings: [
        { kind: "cascade", title: "Repeat booking reminders brought people back", detail: "The reminders were followed by more repeat bookings.", eventSeqs: [1], tick: 8, weight: 8 },
        { kind: "friction", title: "Customers stopped after repeat booking reminders", detail: "The simulation assigned this reason: Repeat reminders felt like too many messages.", eventSeqs: [2], tick: 12, weight: 6 },
      ],
    },
    brief: { currentPlan: "Repeat booking reminders" },
  });
  const feature = triage.planReview.current[0];
  assert.equal(feature.signal, "mixed");
  assert.equal(feature.verdict, "CHECK FIRST");
  assert.match(feature.rationale, /both a positive clue and a repeated stopping reason/i);
  assert.equal(feature.clue.kind, "friction");
  assert.equal(feature.secondaryClue.kind, "cascade");
  assert.match(triage.decision.reason, /both a positive clue and a repeated stopping reason/i);
});

test("feature and pivot recommendations name the task the founder needs customers to complete", () => {
  const task = "Match one bank line to its receipt and finish the month-end review";
  const triage = planTriage({
    run: { population: { agents: [], segments: [] }, events: [], findings: [] },
    brief: {
      currentPlan: "First useful receipt match",
      futurePlan: "Automatic receipt matching",
      firstUsefulTask: task,
    },
  });

  for (const item of [...triage.planReview.current, ...triage.planReview.proposed]) {
    assert.match(item.nextStep, /Match one bank line to its receipt and finish the month-end review/i);
    assert.match(item.measure, /Match one bank line to its receipt and finish the month-end review/i);
  }
  assert.match(triage.decision.next, /Match one bank line to its receipt and finish the month-end review/i);
  assert.ok(triage.actions.every((action) => /Match one bank line to its receipt and finish the month-end review/i.test(action.next)));
});

test("B2B recommendations include a real check with the named buyer", () => {
  const triage = planTriage({
    run: { population: { agents: [], segments: [] }, events: [], findings: [] },
    brief: {
      currentPlan: "Bank feed reconciliation",
      futurePlan: "Automatic receipt matching",
      firstUsefulTask: "Match a bank line to its receipt and send the workpaper.",
      buyerRole: "Engagement partner who approves the workpaper and software budget.",
      proposedPricing: "PHP 2,400 per seat each month",
    },
  });
  assert.match(triage.decision.next, /Ask the Engagement partner.*approve a paid pilot/i);
  assert.match(triage.decision.next, /approve a paid pilot.*PHP 2,400 per seat each month/i);
  assert.doesNotMatch(triage.decision.next, /budget\.\s+whether/i);
  assert.match(triage.decision.measure, /Engagement partner.*approves a paid pilot/i);
  assert.doesNotMatch(triage.decision.measure, /budget\.\s+approves/i);

  const unknownPrice = planTriage({
    run: { population: { agents: [], segments: [] }, events: [], findings: [] },
    brief: { buyerRole: "Finance manager", proposedPricing: "TBD" },
  });
  assert.match(unknownPrice.decision.next, /what proof or budget they need/i);
  assert.doesNotMatch(unknownPrice.decision.next, /paid pilot at TBD/i);
});

test("consumer pricing advice tests customer commitment without inventing a separate approver", () => {
  const triage = planTriage({
    run: { population: { agents: [], segments: [] }, events: [], findings: [] },
    brief: {
      targetCustomer: "Pet owners who already attend local pet events",
      firstUsefulTask: "Add one pet's health record and find a useful next step for care.",
      proposedPricing: "PHP 299 one-time vet e-consult",
    },
  });

  assert.match(triage.decision.next, /show.*PHP 299 one-time vet e-consult/i);
  assert.match(triage.decision.next, /bookings or payments, not verbal interest/i);
  assert.match(triage.decision.measure, /completed bookings or payments/i);
  assert.doesNotMatch(triage.decision.next, /buyer role|approver|paid pilot/i);
});

test("a repeated stopping reason leads a current-plus-pivot run, with a clear cut limit", () => {
  const triage = planTriage({
    run: {
      population: { agents: [], segments: [] },
      events: [],
      findings: [{
        kind: "friction",
        title: "20 example customers stopped after getting started",
        detail: "The simulation assigned this reason: “I did not get anything useful when I got started.” It is not real customer feedback.",
        weight: 20,
        tick: 29,
        eventSeqs: [1, 2],
      }],
    },
    brief: { currentPlan: "A guided setup", futurePlan: "AI suggestions" },
  });

  assert.equal(triage.decision.word, "CHECK FIRST");
  assert.match(triage.decision.title, /repeated stopping point/i);
  assert.match(triage.decision.next, /five real people/i);
  assert.deepEqual(triage.actions.map((action) => action.label), ["KEEP TESTING", "CHECK FIRST", "PROTOTYPE NEXT", "DON'T CUT YET"]);
  assert.match(triage.actions[1].title, /20 example customers/i);
  assert.match(triage.actions[1].title, /I did not get anything useful when I got started/i);
  assert.match(triage.actions[1].why, /not proof/i);
  assert.match(triage.actions[1].next, /five real people/i);
  assert.match(triage.actions[2].title, /AI suggestions/i);
  assert.match(triage.actions[2].why, /not tested/i);
  assert.match(triage.actions[3].why, /feature-by-feature use/i);
  assert.match(triage.actions[3].next, /before trimming or removing/i);
});

test("a proposed change stays untested even when similar words appear in the baseline run", () => {
  const run = {
    population: { agents: [{ id: "a", segmentId: "group-a" }, { id: "b", segmentId: "group-b" }], segments: [] },
    events: [{ seq: 1, tick: 1, type: "post.created", actor: "a", payload: { text: "community posts" } }],
    findings: [{ kind: "cascade", title: "Community posts spread", detail: "Posts reached people.", eventSeqs: [1], agentIds: ["a", "b"] }],
    metrics: { ticks: [{ tick: 1, stageCounts: { active: 1, paying: 0 } }] },
  };
  const triage = planTriage({ run, brief: { futurePlan: "more community posts" } });

  assert.equal(triage.keep.some((line) => line.source === "future"), false, "baseline activity is not evidence for a change that was never applied");
  assert.ok(triage.remove.some((line) => line.source === "future" && /community posts/i.test(line.text)));
  assert.match(triage.remove.find((line) => line.source === "future").why, /not applied in the simulation/i);
  assert.equal(triage.decision.word, "TEST");
});

test("a proposed change in a branch is labelled as a what-if assumption, not a test of the feature itself", () => {
  const run = {
    manifest: { parentRunId: "baseline", branch: { interventions: [{ kind: "feature", label: "Automatic receipt matching", detail: "Automatic receipt matching is enabled." }] } },
    population: { agents: [], segments: [] },
    events: [{ seq: 1, tick: 5, type: "intervention.applied", actor: "system", payload: { label: "Automatic receipt matching" } }],
    findings: [],
    metrics: { ticks: [] },
  };
  const triage = planTriage({ run, brief: { currentPlan: "Manual receipt follow-up", futurePlan: "Automatic receipt matching" } });
  const proposed = triage.planReview.proposed[0];
  assert.equal(proposed.verdict, "SCENARIO ONLY");
  assert.match(proposed.rationale, /did not model the feature itself/i);
  assert.match(proposed.nextStep, /real customers/i);
  assert.match(triage.direction.reason, /what-if changed general response assumptions/i);
  assert.match(triageSentence(triage), /separate practice run/i);
});

test("a compare decision names the proposed change in its customer test", () => {
  const run = {
    population: { agents: [{ id: "a", segmentId: "group-a" }, { id: "b", segmentId: "group-b" }], segments: [] },
    events: [
      { seq: 1, tick: 1, type: "post.created", actor: "a", payload: { text: "current offer" } },
      { seq: 2, tick: 2, type: "post.created", actor: "a", payload: { text: "community posts" } },
      { seq: 3, tick: 3, type: "post.created", actor: "a", payload: { text: "single sign on" } },
    ],
    findings: [
      { kind: "cascade", title: "Current offer reached both groups", detail: "Current offer moved people.", eventSeqs: [1], agentIds: ["a", "b"] },
      { kind: "cascade", title: "Community posts reached both groups", detail: "Community posts moved people.", eventSeqs: [2], agentIds: ["a", "b"] },
      { kind: "cascade", title: "Single sign on reached both groups", detail: "Single sign on moved people.", eventSeqs: [3], agentIds: ["a", "b"] },
    ],
    metrics: { ticks: [] },
  };
  const triage = planTriage({ run, brief: { currentPlan: "current offer", futurePlan: "more community posts\nsingle sign on" } });
  assert.equal(triage.decision.word, "COMPARE");
  assert.match(triage.decision.next, /community posts/i);
  assert.match(triage.decision.next, /five real customers/i);
});

test("a proposed change is compared with the current offer even when the run did not apply it", () => {
  const triage = planTriage({
    run: { population: { agents: [], segments: [] }, events: [], findings: [], metrics: { ticks: [] } },
    brief: { currentPlan: "manual receipt follow-up", futurePlan: "AI review" },
  });
  assert.equal(triage.decision.word, "COMPARE");
  assert.match(triage.decision.title, /compare the current version/i);
  assert.match(triage.decision.reason, /did not compare the two versions/i);
});

test("the next customer test compares the idea with the stated current workaround", () => {
  const currentWorkaround = "People keep paper records and call the clinic for openings.";
  const triage = planTriage({
    run: { population: { agents: [], segments: [] }, events: [], findings: [], metrics: { ticks: [] } },
    brief: { currentWorkaround },
  });
  assert.match(triage.decision.next, /show how they solve the problem today/i);
  assert.match(triage.decision.next, /People keep paper records and call the clinic for openings/);
  assert.match(triage.decision.next, /compare what they choose and why/i);
});

test("a repeated-stopping-point recommendation includes the workaround once", () => {
  const currentWorkaround = "Customers message groomers on Facebook and wait for a reply.";
  const runWithRepeatedFriction = {
    ...fixtures,
    findings: [{
      kind: "friction",
      title: "26 profiles stopped at the first step",
      detail: "I did not get anything useful when I got started.",
      weight: 26,
      tick: 29,
      eventSeqs: [],
      agentIds: [],
    }],
  };
  const triage = planTriage({
    run: runWithRepeatedFriction,
    brief: {
      targetCustomer: "Independent dog groomers in Quezon City",
      currentWorkaround,
      currentPlan: "Same-day appointment slots\nRepeat booking reminders",
      futurePlan: "Group appointments by neighborhood",
    },
  });
  assert.equal(triage.direction.word, "WAIT BEFORE PIVOT");
  assert.equal((triage.decision.next.match(/show their current workaround/gi) || []).length, 1);
  assert.doesNotMatch(triage.decision.next, /Ask each person to show how they solve/i);
  assert.match(triage.decision.next, /Customers message groomers on Facebook and wait for a reply/);
  assert.match(triage.decision.next, /compare what they choose and why/i);
});

test("a plan item the log never mentions is not treated as a reason to remove it", async () => {
  const run = { ...fixtures, findings: detectFindings(fixtures) };
  const triage = planTriage({
    run,
    brief: {
      currentPlan: "quantum teleportation for pets",
      futurePlan: "hyperspace delivery drones",
    },
  });
  assert.equal(triage.hasPivot, true);
  assert.equal(triage.keep.length, 0, "an unmentioned current item is not kept on faith");
  assert.equal(triage.narrow.length, 1, "it becomes a narrow, not a verdict");
  assert.match(triage.narrow[0].why, /does not mean this part fails/i);
  assert.equal(triage.remove.length, 1);
  assert.match(triage.remove[0].why, /not applied in the simulation/i);
  for (const line of [...triage.keep, ...triage.narrow, ...triage.remove]) {
    assert.ok(line.text && line.why, "every triage line carries its own reason");
    for (const seq of line.eventSeqs) assert.ok(run.events.some((event) => event.seq === seq), "and cites an event that exists");
  }
});

test("a plan item the log does mention is exercised, not invented", async () => {
  // "Exercised" is a deliberate definition: the word appears in the run's own
  // vocabulary, and that entry carries the events behind it.
  const run = { ...fixtures, findings: detectFindings(fixtures) };
  const vocab = runVocabulary(run);
  const [mentioned, entry] = [...vocab.entries()].find(([, value]) => value.seqs.length > 0);
  assert.ok(mentioned, "the fixture log has words in it");

  const triage = planTriage({ run, brief: { currentPlan: mentioned, futurePlan: "" } });
  const lines = [...triage.keep, ...triage.narrow];
  assert.equal(lines.length, 1, "the item is assessed exactly once");
  assert.equal(triage.direction.word, "KEEP TESTING CURRENT OFFER", "a current-feature review keeps the current offer as its direction");
  assert.deepEqual(triage.planReview.proposed, [], "it does not invent a proposed pivot");
  assert.ok(lines[0].eventSeqs.length > 0, "and it names the events that mention it");
  assert.ok(!/No event/.test(lines[0].why), "the run did mention it");
  assert.ok(entry.seqs.every((seq) => run.events.some((event) => event.seq === seq)));
  assert.match(triageSentence(triage), /This run/);

  // A word that only appears inside a field the vocabulary ignores is not
  // "exercised": the definition is the log's own words, not any substring.
  const stray = planTriage({ run, brief: { currentPlan: "unaware", futurePlan: "" } });
  assert.equal(stray.keep.length, 0);
  assert.match(stray.narrow[0].why, /does not mean this part fails/i);
});

test("customer group labels alone do not count as feature evidence", () => {
  const run = {
    population: {
      agents: [{ id: "owner-1", segmentId: "urban-shop-owners" }],
      segments: [{ id: "urban-shop-owners", name: "Urban shop owners" }],
    },
    events: [],
    findings: [],
  };
  const triage = planTriage({ run, brief: { currentPlan: "Owners dashboard" } });

  assert.equal(triage.keep.length, 0, "a cohort label cannot put an untested feature in the keep bucket");
  assert.equal(triage.narrow[0]?.text, "Owners dashboard");
  assert.match(triage.narrow[0]?.why || "", /did not test it directly/i);
  assert.equal(triage.planReview.current[0]?.verdict, "TEST BEFORE CUTTING");
  assert.deepEqual(triage.planReview.current[0]?.clue, null, "there is no customer event to cite");
});

test("a finding stored before findings carried a day is dated from its own events", () => {
  const findings = [
    { kind: "friction", title: "Old one", eventSeqs: [12, 9] },
    { kind: "tipping-point", title: "New one", tick: 4, eventSeqs: [5] },
    { kind: "cascade", title: "Gone", eventSeqs: [999] },
  ];
  const events = [{ seq: 9, tick: 3 }, { seq: 12, tick: 7 }, { seq: 5, tick: 4 }];
  const dated = backfillFindingTicks(findings, events);
  assert.equal(dated[0].tick, 7, "the last day one of its events happened");
  assert.equal(dated[1].tick, 4, "a finding that already has a day keeps it");
  assert.equal(dated[2].tick, null, "an orphan is left undated rather than placed on day zero");
});

import "./test-env.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildPopulation, buildGraph } from "../lib/world/sample.mjs";
import { NEUTRAL_SEGMENTS, neutralSegments, isAssumptionOnly } from "../lib/world/segments.mjs";
import { samplingProfileForBrief } from "../lib/world/targeting.mjs";
import { createEngine, seedLaunch, summariseSeries, runTicks, replayTo } from "../lib/engine/tick.mjs";
import { createRulePolicy } from "../lib/engine/policies/rule.mjs";
import { stageCountsAfter, validateEvent } from "../lib/engine/eventlog.mjs";

// ── sampling ────────────────────────────────────────────────────────────────

test("the neutral segment set is an explicit assumption with shares that sum to one", () => {
  const total = NEUTRAL_SEGMENTS.reduce((sum, segment) => sum + segment.share, 0);
  assert.ok(Math.abs(total - 1) < 1e-9, `shares must sum to 1, saw ${total}`);
  assert.ok(NEUTRAL_SEGMENTS.every((segment) => segment.assumption === true));
  assert.ok(NEUTRAL_SEGMENTS.every((segment) => Array.isArray(segment.channels) && segment.channels.length));
  assert.equal(isAssumptionOnly(neutralSegments()), true);

  const grounded = neutralSegments();
  grounded[0].assumption = false;
  grounded[0].evidenceIds = ["ev_1"];
  assert.equal(isAssumptionOnly(grounded), false);
});

test("a population keeps the exact segment mix, unique names and a stable seed", () => {
  const segments = neutralSegments();
  const first = buildPopulation({ seed: 3, count: 100, segments });
  const second = buildPopulation({ seed: 3, count: 100, segments });
  assert.deepEqual(first.agents.map((agent) => agent.id), second.agents.map((agent) => agent.id));
  assert.deepEqual(first.agents.map((agent) => agent.attrs.name), second.agents.map((agent) => agent.attrs.name));
  assert.equal(first.agents.length, 100);
  assert.equal(new Set(first.agents.map((agent) => agent.attrs.name)).size, 100);

  const counts = {};
  for (const agent of first.agents) counts[agent.segmentId] = (counts[agent.segmentId] || 0) + 1;
  for (const segment of segments) {
    const expected = Math.round(segment.share * 100);
    assert.equal(counts[segment.id], expected, `${segment.id} should have ${expected} agents`);
  }

  // IDs are shuffled against segments, not striped in blocks.
  const firstTen = new Set(first.agents.slice(0, 10).map((agent) => agent.segmentId));
  assert.ok(firstTen.size > 1, "the first ten agents are not one segment");

  assert.throws(() => buildPopulation({ seed: 1, count: 5, segments: [] }), /at least one segment/);
});

test("traits stay in range and carry the segment's disposition", () => {
  const segments = neutralSegments();
  const { agents } = buildPopulation({ seed: 9, count: 200, segments });
  for (const agent of agents) {
    for (const key of ["activity", "influence", "priceSensitivity", "skepticism"]) {
      assert.ok(agent.traits[key] >= 0 && agent.traits[key] <= 1, `${key} out of range: ${agent.traits[key]}`);
    }
  }
  const priceAgents = agents.filter((agent) => agent.segmentId === "seg_price");
  const skepticAgents = agents.filter((agent) => agent.segmentId === "seg_skeptic");
  const mean = (list, key) => list.reduce((sum, agent) => sum + agent.traits[key], 0) / list.length;
  assert.ok(mean(priceAgents, "priceSensitivity") > mean(skepticAgents, "priceSensitivity"), "the price-sensitive segment is more price sensitive");
  assert.ok(mean(skepticAgents, "skepticism") > mean(priceAgents, "skepticism"), "the skeptic segment is more skeptical");
});

test("sampling follows the founder's audience and location while disclosing broad assumptions", () => {
  const manila = samplingProfileForBrief({
    targetCustomer: "Independent bookkeepers",
    targetGeography: "Metro Manila, Philippines",
  });
  assert.deepEqual(manila.cities, [
    "BGC, Taguig", "Ortigas, Pasig", "Quezon City", "Makati", "Marikina",
    "Mandaluyong", "Alabang, Muntinlupa", "Pasay",
  ]);
  assert.deepEqual(manila.occupations, ["Bookkeeper", "Staff accountant", "Tax preparer", "Audit associate"]);
  assert.equal(manila.geography.mode, "illustrative city mix");
  assert.equal(manila.audience.mode, "matched role examples");
  assert.match(manila.disclosure, /mix and behavior are assumptions/i);
  assert.match(manila.disclosure, /not a sample of local customers/i);

  const quezonCity = samplingProfileForBrief({
    targetCustomer: "Independent dog groomers in Quezon City",
    targetGeography: "Quezon City, Philippines",
  });
  assert.deepEqual(quezonCity.cities, ["Quezon City"], "a specific city stays specific when the country is also named");
  assert.equal(quezonCity.geography.mode, "founder-entered area");

  const philippines = samplingProfileForBrief({
    targetCustomer: "Pet owners",
    targetGeography: "Philippines",
  });
  assert.ok(philippines.cities.length > 1, "a country-only market uses the illustrative country mix");
  assert.ok(philippines.cities.includes("Cebu City"));

  const international = samplingProfileForBrief({
    targetCustomer: "Freelance travel photographers",
    targetGeography: "Lisbon, Portugal",
  });
  assert.deepEqual(international.cities, ["Lisbon, Portugal"], "unrecognized markets keep the founder's label instead of using Philippine cities");
  assert.ok(international.occupations.every((role) => /freelance|photograph|designer|creative/i.test(role)));

  const broad = samplingProfileForBrief({ targetCustomer: "Remote-first teams choosing a note tool", targetGeography: "" });
  assert.deepEqual(broad.cities, [], "a missing geography stays visibly unspecified");
  assert.equal(broad.geography.mode, "not specified");
  assert.deepEqual(broad.occupations, ["Remote-first teams choosing a note tool"], "an unsupported audience is kept as written instead of being assigned unrelated jobs");
  assert.equal(broad.audience.mode, "founder audience label");
  assert.match(broad.disclosure, /You did not give a location/i);
});

test("the graph only references real agents and reflects channel membership", () => {
  const segments = neutralSegments();
  const { agents } = buildPopulation({ seed: 5, count: 60, segments });
  const graph = buildGraph({ seed: 5, agents, channels: ["community:a", "shortform:b"] });
  const ids = new Set(agents.map((agent) => agent.id));
  assert.ok(graph.edges.length > 0);
  for (const edge of graph.edges) {
    assert.ok(ids.has(edge.source) && ids.has(edge.target), "no dangling edge");
    assert.notEqual(edge.source, edge.target, "no self loops");
  }
  const pairs = new Set(graph.edges.map((edge) => `${edge.source}>${edge.target}`));
  assert.equal(pairs.size, graph.edges.length, "no duplicate edges");
  assert.equal(graph.communities.length, 2);
  const members = graph.communities.flatMap((entry) => entry.members);
  assert.ok(members.every((id) => ids.has(id)));
  assert.ok(new Set(members).size > 0);
});

// ── launch and summary ──────────────────────────────────────────────────────

test("launch marks a share aware without opening a second day", async () => {
  const segments = neutralSegments();
  const population = buildPopulation({ seed: 8, count: 40, segments });
  const graph = buildGraph({ seed: 8, agents: population.agents, channels: ["community:a"] });
  const engine = createEngine({ population, graph, seed: 8 });

  const reached = seedLaunch(engine, { share: 0.3 });
  assert.ok(reached > 0, "some agents start aware");
  assert.equal(stageCountsAfter(engine.events, 40).aware, reached);
  assert.equal(engine.events.filter((event) => event.type === "tick.started").length, 0, "launch is not a tick");

  await runTicks(engine, { fromTick: 0, toTick: 2, policy: createRulePolicy() });
  assert.equal(engine.events.filter((event) => event.type === "tick.started").length, 3, "one tick.started per day");
  let previousSeq = 0;
  for (const event of engine.events) { validateEvent(event, { previousSeq }); previousSeq = event.seq; }
});

test("a summary agrees with the log and names one definition of active", async () => {
  const segments = neutralSegments();
  const population = buildPopulation({ seed: 12, count: 50, segments });
  const graph = buildGraph({ seed: 12, agents: population.agents, channels: ["community:a"] });
  const engine = createEngine({ population, graph, seed: 12 });
  seedLaunch(engine, { share: 0.2 });
  const series = await runTicks(engine, { fromTick: 0, toTick: 9, policy: createRulePolicy() });

  const summary = summariseSeries(series, engine.events, 50);
  const lastMetrics = replayTo(engine.events, 9, 50);
  assert.equal(summary.day30Active, Math.round(lastMetrics.activeShare * 100));
  assert.equal(summary.day30Paying, lastMetrics.stageCounts.paying);
  assert.ok(summary.topFrictions.every((entry) => typeof entry.theme === "string" && entry.count > 0));
  const frictionTotal = summary.topFrictions.reduce((sum, entry) => sum + entry.count, 0);
  const lapses = engine.events.filter((event) => event.type === "agent.decided" && ["lapse", "churn"].includes(event.payload?.action)).length;
  assert.ok(frictionTotal <= lapses, "frictions are a subset of the losses recorded");

  const repeatedReason = summariseSeries([{ tick: 0, activeShare: 0 }], [
    { type: "agent.decided", actor: "customer-1", payload: { action: "lapse", reason: "same reason" } },
    { type: "agent.decided", actor: "customer-1", payload: { action: "churn", reason: "same reason" } },
    { type: "agent.decided", actor: "customer-2", payload: { action: "lapse", reason: "same reason" } },
  ], 2);
  assert.equal(repeatedReason.topFrictions[0]?.count, 2, "a repeated event from one customer is still one customer");
});

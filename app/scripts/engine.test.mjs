import "./test-env.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { STAGES, TRANSITIONS, canTransition, assertTransition, applyTransition, needsCause, reachableStages } from "../lib/engine/state.mjs";
import { createEngine, runTicks, replayTo, summariseRun, ACTION_TARGET } from "../lib/engine/tick.mjs";
import { createRulePolicy, createInertPolicy } from "../lib/engine/policies/rule.mjs";
import { validateEvent, unjustifiedReturns, stageCountsAfter } from "../lib/engine/eventlog.mjs";

function world({ count = 6, edges = [], channels = [] } = {}) {
  const agents = Array.from({ length: count }, (_, index) => ({
    id: `a${String(index + 1).padStart(3, "0")}`,
    segmentId: "seg_test",
    attrs: { name: `Agent ${index + 1}` },
    voice: "test",
    traits: { activity: 0.6, influence: 0.3, priceSensitivity: 0.5, skepticism: 0.5 },
    state: { stage: "unaware", satisfaction: 0.5, trust: 0.5, habit: 0 },
    memory: [],
  }));
  return { population: { seed: 1, segments: [], agents }, graph: { edges, communities: channels.map((channel) => ({ channel, members: agents.map((agent) => agent.id) })) } };
}

/** A policy that returns a fixed script, index by index. */
function scriptedPolicy(script) {
  return {
    name: "scripted",
    async decide({ agents }) {
      return agents.map((agent, index) => {
        const entry = script[index % script.length];
        return { agentId: agent.id, action: entry.action, propensity: 1, reason: entry.reason || "scripted", caused: entry.caused, post: entry.post };
      });
    },
  };
}

// ── the state machine ───────────────────────────────────────────────────────

test("the transition table is the only way a customer moves", () => {
  assert.ok(STAGES.every((stage) => Array.isArray(TRANSITIONS[stage])));
  assert.equal(canTransition("unaware", "aware"), true);
  assert.equal(canTransition("unaware", "active"), false, "nobody skips from unaware to active");
  assert.equal(canTransition("unaware", "paying"), false, "nobody pays before they know the product exists");
  assert.equal(canTransition("active", "paying"), true);
  assert.equal(canTransition("paying", "active"), false, "paying is not a step backwards to active");
  assert.equal(canTransition("churned", "active"), false, "a churned customer needs a cause, not a nudge");
  assert.equal(canTransition("aware", "aware"), false, "a transition must change something");
  assert.throws(() => assertTransition("unaware", "spectral"), /Unknown stage/);
  assert.throws(() => assertTransition("churned", "paying"), /Illegal stage transition/);
});

test("coming back requires a cause, and says so", () => {
  assert.equal(needsCause("lapsed", "active"), true);
  assert.equal(needsCause("churned", "trial"), true);
  assert.equal(canTransition("lapsed", "active"), false);
  assert.equal(canTransition("lapsed", "active", { caused: true }), true);
  assert.equal(canTransition("churned", "trial", { caused: true }), true);
  assert.throws(() => assertTransition("lapsed", "active"), /needs a recorded cause/);
  assert.deepEqual(reachableStages("lapsed"), ["churned"], "nothing brings a lapsed customer back on its own");
});

test("applying a transition mutates only the stage", () => {
  const agent = { state: { stage: "trial", trust: 0.4 }, traits: { activity: 0.5 } };
  const from = applyTransition(agent, "active");
  assert.equal(from, "trial");
  assert.equal(agent.state.stage, "active");
  assert.equal(agent.state.trust, 0.4, "other state is untouched");
  assert.throws(() => applyTransition(agent, "unaware"), /Illegal/);
});

// ── the loop ────────────────────────────────────────────────────────────────

test("an isolated population never hears about anything", async () => {
  const { population, graph } = world({ count: 3 });
  const engine = createEngine({ population, graph, seed: 2 });
  await runTicks(engine, { fromTick: 0, toTick: 4, policy: createRulePolicy() });
  const counts = stageCountsAfter(engine.events, 3);
  assert.equal(counts.unaware, 3, "no ties and no channels means no reach");
  assert.equal(counts.aware + counts.active + counts.paying, 0);
});

test("a channel reaches its members without any ties", async () => {
  const { population, graph } = world({ count: 3, channels: ["community:test"] });
  const engine = createEngine({ population, graph, seed: 2 });
  await runTicks(engine, { fromTick: 0, toTick: 3, policy: createRulePolicy() });
  assert.ok(stageCountsAfter(engine.events, 3).unaware < 3, "community exposure is enough to move someone");
});

test("a policy that does nothing leaves the world exactly as it was", async () => {
  const { population, graph } = world({ count: 4, channels: ["community:test"] });
  const engine = createEngine({ population, graph, seed: 3 });
  const metrics = await runTicks(engine, { fromTick: 0, toTick: 5, policy: createInertPolicy() });
  assert.equal(metrics.length, 6);
  assert.ok(metrics.every((entry) => entry.activeShare === 0));
  assert.equal(engine.events.filter((event) => event.type === "agent.state_changed").length, 0);
  assert.ok(engine.events.some((event) => event.type === "agent.exposed"), "exposure still happens; only decisions stop");
});

test("the engine refuses an illegal move even when a policy asks for one", async () => {
  const { population, graph } = world({ count: 2, channels: ["community:test"] });
  const engine = createEngine({ population, graph, seed: 4 });
  // Nobody is reachable on tick 0 except through the channel; ask for "pay" anyway.
  await runTicks(engine, { fromTick: 0, toTick: 0, policy: scriptedPolicy([{ action: "pay" }]) });
  const changes = engine.events.filter((event) => event.type === "agent.state_changed");
  assert.equal(changes.length, 0, "unaware -> paying is not in the table, so nothing moved");
  assert.ok(engine.events.some((event) => event.type === "agent.decided"), "the decision is still recorded, and visible as refused");
});

test("a caused return is allowed and an uncaused one is not", async () => {
  const { population, graph } = world({ count: 1, channels: ["community:test"] });
  population.agents[0].state.stage = "lapsed";
  const engine = createEngine({ population, graph, seed: 6 });
  await runTicks(engine, { fromTick: 0, toTick: 0, policy: scriptedPolicy([{ action: "adopt" }]) });
  assert.equal(population.agents[0].state.stage, "lapsed", "without a cause the customer stays lapsed");

  const second = world({ count: 1, channels: ["community:test"] });
  second.population.agents[0].state.stage = "lapsed";
  const engine2 = createEngine({ population: second.population, graph: second.graph, seed: 6 });
  await runTicks(engine2, { fromTick: 0, toTick: 0, policy: scriptedPolicy([{ action: "adopt", caused: true }]) });
  assert.equal(second.population.agents[0].state.stage, "active", "with a cause the customer returns");
});

test("posts reach ties on the next tick, never the same one", async () => {
  const { population, graph } = world({ count: 2, edges: [{ source: "a001", target: "a002", weight: 1 }] });
  population.agents[0].state.stage = "active";
  const engine = createEngine({ population, graph, seed: 7 });
  const policy = {
    name: "poster",
    async decide({ agents }) {
      return agents.map((agent) => (agent.id === "a001"
        ? { agentId: agent.id, action: "ignore", propensity: 1, reason: "post", post: { kind: "praise", text: "works" } }
        : { agentId: agent.id, action: "ignore", propensity: 0, reason: "quiet" }));
    },
  };
  await runTicks(engine, { fromTick: 0, toTick: 0, policy });
  const posts = engine.events.filter((event) => event.type === "post.created");
  assert.equal(posts.length, 1);
  assert.equal(engine.events.filter((event) => event.type === "agent.exposed").length, 0, "exposure lands next tick, not now");
  assert.equal(engine.pendingExposure.get("a002")?.length, 1, "the post is queued for the tie");

  await runTicks(engine, { fromTick: 1, toTick: 1, policy });
  const exposures = engine.events.filter((event) => event.type === "agent.exposed");
  assert.equal(exposures.length, 1);
  assert.equal(exposures[0].actor, "a002");
  assert.deepEqual(exposures[0].cause, [posts[0].seq], "the exposure cites the post that caused it");
});

test("every event in a real run is valid, sequenced and causally honest", async () => {
  const { population, graph } = world({ count: 20, channels: ["community:test"] });
  grid: (() => {
    for (let index = 0; index < population.agents.length; index += 1) {
      const other = population.agents[(index + 1) % population.agents.length];
      graph.edges.push({ source: population.agents[index].id, target: other.id, weight: 1 });
    }
  })();
  const engine = createEngine({ population, graph, seed: 9 });
  await runTicks(engine, { fromTick: 0, toTick: 8, policy: createRulePolicy() });

  let previousSeq = 0;
  for (const event of engine.events) { validateEvent(event, { previousSeq }); previousSeq = event.seq; }
  assert.equal(unjustifiedReturns(engine.events).length, 0);

  // Every state change is legal by the table.
  for (const event of engine.events) {
    if (event.type !== "agent.state_changed") continue;
    assert.equal(canTransition(event.payload.from, event.payload.to, { caused: true }) || canTransition(event.payload.from, event.payload.to), true,
      `illegal move recorded: ${event.payload.from} -> ${event.payload.to}`);
  }

  // Every decided event names a known action.
  for (const event of engine.events) {
    if (event.type !== "agent.decided") continue;
    assert.ok([...Object.keys(ACTION_TARGET), "ignore"].includes(event.payload.action), `unknown action ${event.payload.action}`);
  }

  // Each tick opens and closes exactly once.
  for (let tick = 0; tick <= 8; tick += 1) {
    assert.equal(engine.events.filter((event) => event.tick === tick && event.type === "tick.started").length, 1);
    assert.equal(engine.events.filter((event) => event.tick === tick && event.type === "tick.ended").length, 1);
  }
});

// ── replay and summary ──────────────────────────────────────────────────────

test("replay from the log alone reproduces the live metrics", async () => {
  const { population, graph } = world({ count: 15, channels: ["community:test"] });
  for (let index = 0; index < population.agents.length; index += 1) {
    graph.edges.push({ source: population.agents[index].id, target: population.agents[(index + 2) % population.agents.length].id, weight: 1 });
  }
  const engine = createEngine({ population, graph, seed: 12 });
  const live = await runTicks(engine, { fromTick: 0, toTick: 6, policy: createRulePolicy() });
  for (const entry of live) {
    const replayed = replayTo(engine.events, entry.tick, population.agents.length);
    assert.equal(replayed.activeShare, entry.activeShare, `tick ${entry.tick} activeShare`);
    assert.equal(replayed.payingShare, entry.payingShare, `tick ${entry.tick} payingShare`);
    assert.equal(replayed.postsCreated, entry.postsCreated);
  }
  const summary = summariseRun(engine.events, population.agents.length, 6);
  assert.equal(summary.active, summary.stageCounts.active + summary.stageCounts.paying);
  assert.ok(summary.activeShare >= 0 && summary.activeShare <= 1);
});

test("an aborted run stops where it was told to", async () => {
  const { population, graph } = world({ count: 10, channels: ["community:test"] });
  const engine = createEngine({ population, graph, seed: 13 });
  const controller = new AbortController();
  controller.abort();
  const metrics = await runTicks(engine, { fromTick: 0, toTick: 9, policy: createRulePolicy(), signal: controller.signal });
  assert.deepEqual(metrics, [], "nothing runs after an abort");
  assert.equal(engine.events.length, 0);
});

test("the same seed and policy produce byte-identical events", async () => {
  const build = () => {
    const { population, graph } = world({ count: 8, channels: ["community:test"] });
    for (let index = 0; index < 8; index += 1) graph.edges.push({ source: population.agents[index].id, target: population.agents[(index + 3) % 8].id, weight: 1 });
    return createEngine({ population, graph, seed: 21 });
  };
  const first = build();
  const second = build();
  await runTicks(first, { fromTick: 0, toTick: 5, policy: createRulePolicy() });
  await runTicks(second, { fromTick: 0, toTick: 5, policy: createRulePolicy() });
  assert.deepEqual(first.events, second.events);
});

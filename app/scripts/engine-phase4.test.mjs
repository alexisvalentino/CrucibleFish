import "./test-env.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createEngine, restoreEngine, runTicks, seedLaunch, summariseSeries } from "../lib/engine/tick.mjs";
import { createRulePolicy } from "../lib/engine/policies/rule.mjs";
import { createModelPolicy } from "../lib/engine/policies/llm.mjs";
import { buildPopulation, buildGraph } from "../lib/world/sample.mjs";
import { neutralSegments } from "../lib/world/segments.mjs";
import { validateEvent, unjustifiedReturns } from "../lib/engine/eventlog.mjs";
import { bandsFor } from "../lib/world/baserates.mjs";

function world({ seed = 5, count = 30, brief = { startupName: "Test Co", oneLinePitch: "A test idea with enough words.", targetCustomer: "testers" } } = {}) {
  const population = buildPopulation({ seed, count, segments: neutralSegments() });
  const graph = buildGraph({ seed, agents: population.agents, channels: ["community:general", "shortform:general"] });
  return { population, graph, brief };
}

// ── P4-09 · a signal reaches the world and justifies a return ───────────────—

test("an injected signal is recorded once, with its reach, in the day it lands", async () => {
  const { population, graph, brief } = world({ count: 20 });
  const engine = createEngine({ population, graph, brief, seed: 3 });
  engine.injectSignal({ label: "A rival raised prices", kind: "competitor", text: "Their plan doubled overnight.", share: 1 });
  await runTicks(engine, { fromTick: 0, toTick: 0, policy: createRulePolicy() });

  const signals = engine.events.filter((event) => event.type === "signal.injected");
  assert.equal(signals.length, 1, "the queued signal lands exactly once");
  assert.equal(signals[0].tick, 0);
  assert.equal(signals[0].payload.kind, "competitor");
  assert.match(signals[0].payload.label, /rival/);
  assert.ok(signals[0].payload.targets > 0, "it reached somebody");

  // Nothing else in the log pretends the signal was spontaneous.
  assert.equal(engine.events.filter((event) => event.type === "signal.injected").length, 1);
});

test("a lapsed customer can return only when a signal is the recorded cause", async () => {
  const { population, graph, brief } = world({ count: 8 });
  for (const agent of population.agents) agent.state.stage = "lapsed";
  const engine = createEngine({ population, graph, brief, seed: 3 });
  engine.injectSignal({ label: "A free tier returned", text: "Everything is free this week.", share: 1 });

  // Everybody tries to come back. Only the people the signal actually reached may.
  const returner = {
    name: "returner",
    async decide({ agents }) {
      return agents.map((agent) => ({ agentId: agent.id, action: "adopt", propensity: 1, reason: "the free week brought me back" }));
    },
  };
  await runTicks(engine, { fromTick: 0, toTick: 1, policy: returner });

  const signal = engine.events.find((event) => event.type === "signal.injected");
  const changes = engine.events.filter((event) => event.type === "agent.state_changed");
  assert.ok(changes.length > 0, "the signal did bring somebody back");
  assert.ok(changes.length <= signal.payload.targets, "nobody outside the signal's reach returned");
  for (const change of changes) {
    assert.equal(change.payload.from, "lapsed");
    assert.equal(change.payload.to, "active");
    assert.ok(change.cause.includes(signal.seq), "the state change cites the signal that caused it");
  }
  assert.equal(unjustifiedReturns(engine.events).length, 0);
});

// ── P4-08 · calibration is wired into the loop ──────────────────────────────—

test("a run anchored to a band cannot convert more of the population than the band allows", async () => {
  const { population, graph, brief } = world({ count: 60, brief: { startupName: "Paywall Co", oneLinePitch: "A subscription for something people like.", targetCustomer: "consumers", proposedPricing: "PHP 200 per month" } });
  for (const agent of population.agents) agent.state.stage = "active";
  const engine = createEngine({ population, graph, brief, seed: 9 });
  assert.equal(engine.bands.id, "consumer-app");

  const eager = {
    name: "eager",
    async decide({ agents }) {
      return agents.map((agent) => ({ agentId: agent.id, action: "pay", propensity: 1, reason: "happy to pay" }));
    },
  };
  await runTicks(engine, { fromTick: 0, toTick: 0, policy: eager });

  const paid = engine.events.filter((event) => event.type === "agent.state_changed" && event.payload.to === "paying").length;
  const band = bandsFor(brief).bands.paid;
  const ceiling = Math.ceil(band.high * 60) + 1;
  assert.ok(paid <= ceiling, `the paid band is ${band.low}-${band.high}, but ${paid} of 60 converted`);

  // The refusal is visible rather than silent.
  const refused = engine.events.filter((event) => event.type === "agent.decided" && event.payload.refusedByRate);
  assert.ok(refused.length > 0, "the log says which decisions the rate held back");
  assert.ok(refused.every((event) => event.payload.action === "pay"), "only calibrated actions are rate-limited");
});

test("lapsing is never rate-limited, so a run can still decay", async () => {
  const { population, graph, brief } = world({ count: 20 });
  for (const agent of population.agents) agent.state.stage = "active";
  const engine = createEngine({ population, graph, brief, seed: 4 });
  const hostile = createRulePolicy({ lapseBase: 1, lapseSkill: 0 });
  await runTicks(engine, { fromTick: 0, toTick: 0, policy: hostile });
  const lapsed = engine.events.filter((event) => event.type === "agent.state_changed" && event.payload.to === "lapsed").length;
  assert.ok(lapsed > 0, "a certain lapse still lapses");
});

// ── P4-10 · snapshots and restore ───────────────────────────────────────────—

test("a snapshot restores the world exactly, and continuing from it matches the original", async () => {
  const { population, graph, brief } = world({ count: 25, seed: 12 });
  const engine = createEngine({ population, graph, brief, seed: 12 });
  seedLaunch(engine, { share: 0.3 });
  await runTicks(engine, { fromTick: 0, toTick: 5, policy: createRulePolicy() });
  const snapshot = engine.snapshot(5);
  assert.equal(snapshot.tick, 5);
  assert.equal(snapshot.agents.length, 25);
  assert.deepEqual(JSON.parse(JSON.stringify(snapshot)), snapshot, "a snapshot is plain JSON");

  const world2 = world({ count: 25, seed: 12 });
  const restored = restoreEngine({ population: world2.population, graph: world2.graph, brief, seed: 12, snapshot, events: engine.events });
  assert.equal(restored.seq, snapshot.seq, "the sequence continues rather than restarting");
  assert.equal(restored.events.length, engine.events.length, "the prefix log comes with it, so metrics stay cumulative");
  for (const agent of world2.population.agents) {
    const original = population.agents.find((entry) => entry.id === agent.id);
    assert.equal(agent.state.stage, original.state.stage);
    assert.equal(agent.memory.length, original.memory.length);
  }

  // Continuing the restored world produces the same next day as the original.
  const [originalNext] = await runTicks(engine, { fromTick: 6, toTick: 6, policy: createRulePolicy() });
  const [restoredNext] = await runTicks(restored, { fromTick: 6, toTick: 6, policy: createRulePolicy() });
  assert.deepEqual(restoredNext.stageCounts, originalNext.stageCounts);
});

test("a snapshot that does not match its population is refused", () => {
  const { population, graph, brief } = world({ count: 5 });
  const engine = createEngine({ population, graph, brief, seed: 2 });
  const snapshot = engine.snapshot(0);
  snapshot.agents.pop();
  assert.throws(() => restoreEngine({ population, graph, brief, snapshot }), /missing agent/);
  assert.throws(() => restoreEngine({ population, graph, brief, snapshot: {} }), /needs a snapshot/);
});

// ── P4-07 · reflection in a real run ────────────────────────────────────────—

test("an agent that changes enough concludes something, and the conclusion is in the log", async () => {
  const { population, graph, brief } = world({ count: 6 });
  for (const agent of population.agents) {
    agent.state.stage = "aware";
    agent.traits.activity = 0.99; // so nobody misses a day for an unrelated reason
  }
  // Calibration is off here on purpose: this test is about memory, not rates.
  const engine = createEngine({ population, graph, brief, seed: 6, calibrate: false });
  // One legal move per day: aware -> trial -> active. Three changes, one reflection.
  const script = ["trial", "adopt", "pay"];
  const mover = {
    name: "mover",
    async decide({ agents, tick }) {
      const action = script[Math.min(tick, script.length - 1)];
      return agents.map((agent) => ({ agentId: agent.id, action, propensity: 1, reason: `day ${tick}: ${action}` }));
    },
  };
  await runTicks(engine, { fromTick: 0, toTick: script.length - 1, policy: mover });

  const reflected = engine.events.filter((event) => event.type === "agent.reflected");
  assert.ok(reflected.length > 0, "enough change produces a reflection");
  for (const event of reflected) {
    assert.match(event.payload.text, /^After \d+ things since day \d+/);
    assert.ok(event.cause.length > 0, "a reflection cites the memory it summarises");
    const source = engine.events.find((entry) => entry.seq === event.cause[0]);
    assert.equal(source.type, "agent.decided");
  }
  let previousSeq = 0;
  for (const event of engine.events) { validateEvent(event, { previousSeq }); previousSeq = event.seq; }
});

// ── P4-06 · composed posts ──────────────────────────────────────────────────—

test("composed posts are written in a second call and cannot move anyone", async () => {
  const { population, graph, brief } = world({ count: 10 });
  for (const agent of population.agents) agent.state.stage = "active";
  const engine = createEngine({ population, graph, brief, seed: 8 });

  const calls = [];
  const requestJson = async (options) => {
    calls.push(options);
    const body = JSON.parse(options.prompt);
    if (options.schemaName === "day_posts") {
      return { posts: body.speakers.map((speaker) => ({ id: speaker.id, kind: speaker.kind, text: `Composed line for ${speaker.id}: it fit my day.` })) };
    }
    return {
      decisions: body.customers.map((customer) => ({
        id: customer.id, action: "ignore", propensity: 0.1, reason: "nothing today",
        postKind: "praise", postText: "template line",
      })),
    };
  };
  const policy = createModelPolicy({ requestJson, model: "test-model", batchSize: 20, composePosts: true });
  await runTicks(engine, { fromTick: 0, toTick: 0, policy });

  const decided = calls.filter((call) => call.schemaName === "day_decisions");
  const composed = calls.filter((call) => call.schemaName === "day_posts");
  assert.equal(decided.length, 1);
  assert.equal(composed.length, 1, "one extra call composes the day's posts");

  const posts = engine.events.filter((event) => event.type === "post.created");
  assert.ok(posts.length > 0);
  assert.ok(posts.every((post) => post.payload.text.startsWith("Composed line")), "the composed text replaced the template");
  assert.equal(engine.events.filter((event) => event.type === "agent.state_changed").length, 0, "composing moves nobody");
});

test("a composer that would exceed the call ceiling stops the run without fallback output", async () => {
  const { population, graph, brief } = world({ count: 6 });
  for (const agent of population.agents) agent.state.stage = "active";
  const engine = createEngine({ population, graph, brief, seed: 8 });
  const requestJson = async (options) => {
    const body = JSON.parse(options.prompt);
    if (options.schemaName === "day_posts") throw new Error("the composer must not be called on an exhausted budget");
    return { decisions: body.customers.map((customer) => ({ id: customer.id, action: "ignore", propensity: 0.1, reason: "quiet", postKind: "praise", postText: "template line" })) };
  };
  const policy = createModelPolicy({ requestJson, model: "test-model", batchSize: 20, ceiling: 1, composePosts: true });
  await assert.rejects(() => runTicks(engine, { fromTick: 0, toTick: 0, policy }), (error) => error.code === "CALL_BUDGET");

  assert.equal(policy.calls, 1, "the one available call went on decisions");
  assert.equal(policy.degraded, false);
  assert.equal(engine.events.filter((event) => event.type === "post.created").length, 0, "an incomplete capped tick is not committed");
});

// ── the summary still agrees with the log ───────────────────────────────────—

test("a summary of a calibrated run agrees with its own log", async () => {
  const { population, graph, brief } = world({ count: 40, seed: 21 });
  const engine = createEngine({ population, graph, brief, seed: 21 });
  seedLaunch(engine, { share: 0.2 });
  const series = await runTicks(engine, { fromTick: 0, toTick: 14, policy: createRulePolicy() });
  const summary = summariseSeries(series, engine.events, 40);
  const last = series.at(-1).stageCounts;
  assert.equal(summary.day30Active, Math.round(((last.active + last.paying) / 40) * 100));
  assert.equal(summary.day30Paying, last.paying);
  assert.equal(summary.cleanliness.consistent, true);
});

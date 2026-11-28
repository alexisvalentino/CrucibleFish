import "./test-env.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { checkIntegrity, findLeaks, renderScorecard, runValidity, sd, range, mean } from "./eval/harness.mjs";
import { FIXTURES, STRONG, plannedCallCount } from "./eval/fixtures.mjs";
import { runEngineBrief } from "./eval/from-engine.mjs";

function makeResult({ active = 40, paying = 10, names = ["Alpha", "Beta"], stage = "active", events = [], extraText = "", threads = [] } = {}) {
  return {
    metrics: {
      summary: {
        day1Adoption: 60, day14Active: Math.max(0, active - 10), day30Active: active, day30Paying: paying,
        cleanliness: { consistent: true, reactivatedCount: 0, note: "" },
      },
    },
    agents: names.map((name, index) => ({
      id: `a${String(index + 1).padStart(3, "0")}`,
      attrs: { name },
      state: { stage },
      record: { specificIdentityContext: `${extraText} context ${index}`, round3Day30ReactionNote: extraText },
      memory: [],
    })),
    events,
    ontology: { socialThreads: threads },
  };
}

const engines = {
  wellBehaved: async (brief) => makeResult({ active: brief.startupName === STRONG.startupName ? 60 : 20 }),
  briefBlind: async () => makeResult({ active: 40 }),
  leaky: async () => makeResult({ extraText: "I take my dog to the vet every week." }),
  priceBlind: async (brief, { intervention } = {}) => makeResult({ paying: intervention ? 30 : 10 }),
  dirty: async () => makeResult({ names: ["Same Name", "Same Name"] }),
};

test("a well-behaved engine passes every measured check", async () => {
  const { results, passed } = await runValidity({ runSimulation: engines.wellBehaved, fixtures: FIXTURES, seeds: [1, 2] });
  assert.equal(passed, true, JSON.stringify(results, null, 2));
  assert.deepEqual(results.map((result) => result.id), ["V1", "V2", "V3", "V4", "V5", "V6", "V7"]);
});

test("grounding counts claims against the evidence behind them", async () => {
  const withEvidence = await runValidity({
    runSimulation: async () => ({
      ...makeResult(),
      evidence: [{ id: "e1", tier: "platform", url: "https://example.test", text: "measured" }],
      marketClaims: [{ id: "c1", tier: "model_inferred", text: "a guess, honestly labelled" }],
    }),
    fixtures: FIXTURES, seeds: [1], tests: ["V6"],
  });
  assert.equal(withEvidence.results[0].pass, true, "an inferred claim is allowed when it says so");
  assert.equal(withEvidence.results[0].value, 50);

  const unlabelled = await runValidity({
    runSimulation: async () => ({
      ...makeResult(),
      evidence: [],
      marketClaims: [{ id: "c1", tier: "unknown", text: "a number with no source" }],
    }),
    fixtures: FIXTURES, seeds: [1], tests: ["V6"],
  });
  assert.equal(unlabelled.results[0].pass, false, "an unsourced number presented as fact is a failure");
  assert.match(unlabelled.results[0].detail, /unsourced and unlabelled/);
});

test("an engine that ignores the brief fails sensitivity", async () => {
  const { results } = await runValidity({ runSimulation: engines.briefBlind, fixtures: FIXTURES, seeds: [1, 2], tests: ["V1"] });
  assert.equal(results[0].pass, false);
  assert.match(results[0].detail, /separation 0/);
});

test("an engine that imports another domain fails leakage", async () => {
  const { results } = await runValidity({ runSimulation: engines.leaky, fixtures: FIXTURES, seeds: [1], tests: ["V7"] });
  assert.equal(results[0].pass, false);
  assert.match(results[0].detail, /pet/);
});

test("an engine that raises paying share when the price triples fails monotonicity", async () => {
  const { results } = await runValidity({ runSimulation: engines.priceBlind, fixtures: FIXTURES, seeds: [1, 2], tests: ["V4"] });
  assert.equal(results[0].pass, false);
  assert.match(results[0].detail, /rose under a 3x price/);
});

test("duplicate names fail the integrity check", async () => {
  const { results } = await runValidity({ runSimulation: engines.dirty, fixtures: FIXTURES, seeds: [1], tests: ["V5"] });
  assert.equal(results[0].pass, false);
  assert.match(results[0].detail, /duplicate names/);
});

test("integrity catches a mis-signed thread and a jumping event sequence", () => {
  const result = makeResult({
    names: ["Alpha", "Beta"],
    threads: [{ threadId: "t1", authorPersonaId: 1, authorName: "Someone Else" }],
    events: [{ seq: 1, type: "tick.started", cause: [] }, { seq: 3, type: "tick.ended", cause: [] }],
  });
  const problems = checkIntegrity(result);
  assert.ok(problems.some((problem) => /signed Someone Else but held by Alpha/.test(problem)), problems.join(" | "));
  assert.ok(problems.some((problem) => /seq breaks/.test(problem)), problems.join(" | "));
});

test("integrity catches a cause that points forward in time", () => {
  const result = makeResult({ events: [{ seq: 1, type: "tick.started", cause: [] }, { seq: 2, type: "tick.ended", cause: [5] }] });
  assert.ok(checkIntegrity(result).some((problem) => /cites cause 5/.test(problem)));
});

test("leakage ignores a vocabulary family the brief already belongs to", () => {
  const result = makeResult({ extraText: "The restaurant was busy and the kitchen was loud." });
  assert.deepEqual(findLeaks(result, STRONG), [], "hospitality is the brief's own domain, so it is not foreign");
  assert.ok(findLeaks(result, FIXTURES.weak).includes("hospitality"));
  const petBrief = makeResult({ extraText: "A dog with a bad knee and a nervous kitten." });
  assert.deepEqual(findLeaks(petBrief, { startupName: "X", oneLinePitch: "pet care for owners", targetCustomer: "pet owners" }), [], "a pet brief may talk about dogs");
  assert.ok(findLeaks(petBrief, STRONG).includes("pet"), "a billing brief may not");
});

test("the scorecard marks a failing check and never silently passes", () => {
  const markdown = renderScorecard([{ id: "V4", name: "Monotonicity", value: 2, pass: false, detail: "rose | twice" }], { seeds: [1] });
  assert.match(markdown, /\*\*fail\*\*/);
  assert.match(markdown, /rose \\\| twice/, "pipes are escaped so the table survives");
  assert.match(markdown, /A failing test is information/);
});

test("statistics are correct on a known vector", () => {
  assert.equal(mean([2, 4, 6]), 4);
  assert.equal(Math.round(sd([2, 4, 6]) * 1000) / 1000, 2);
  assert.deepEqual(range([5, 1, 9]), { min: 1, max: 9, width: 8 });
  assert.equal(sd([7]), 0);
  assert.equal(mean([]), 0);
});

test("the cost estimate counts every run and day before anything is spent", () => {
  const plan = plannedCallCount({ seeds: [1, 2, 3] });
  assert.equal(plan.runs, 2 * 3 + 3 + 2 * 3 + 2 * 3 + 1 + 3);
  assert.equal(plan.callsPerTick, 2, "100 agents at 35% activation, batched at 30, is two calls a day");
  assert.equal(plan.calls, plan.runs * 30 * 2);
  assert.ok(plan.calls > 0);

  const small = plannedCallCount({ seeds: [1], ticks: 7, agents: 20, batchSize: 30 });
  assert.equal(small.callsPerTick, 1, "a small population needs one call a day");
  assert.equal(small.calls, small.runs * 7);
});

// -- the harness against the real engine, free --------------------------------

test("the validity harness runs on the engine with no provider and separates what it can", async () => {
  const runSimulation = (brief, options = {}) => runEngineBrief(brief, {
    seed: options.seed, ticks: 8, count: 40, intervention: options.intervention,
  });
  const { results } = await runValidity({ runSimulation, fixtures: FIXTURES, seeds: [1, 2] });
  const byId = Object.fromEntries(results.map((result) => [result.id, result]));

  assert.equal(byId.V3.pass, true, "a logo change must move nothing");
  assert.equal(byId.V3.value, 0, "and must move it by exactly zero under a fixed seed");
  assert.equal(byId.V4.pass, true, "tripling the price must not raise paying");
  assert.equal(byId.V5.pass, true, `integrity: ${byId.V5.detail}`);
  assert.equal(byId.V7.pass, true, `leakage: ${byId.V7.detail}`);
  // The rule policy reads traits, not the brief's words. It is honestly blind,
  // and the baseline records that rather than hiding it.
  assert.equal(byId.V1.pass, false, "a free rule policy cannot tell two briefs apart");
});

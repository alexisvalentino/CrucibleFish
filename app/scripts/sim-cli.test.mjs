import "./test-env.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildSimulationCollectionCacheKey, parseSimulationArgs } from "./sim.mjs";

test("simulation CLI accepts a stable run ID for resumable batch execution", () => {
  assert.deepEqual(parseSimulationArgs(["idea.json", "--preset=quick", "--cutoff=2012-05-31", "--seed=2", "--run-id=bt-batch-case-r1"]), {
    file: "idea.json", preset: "quick", cutoff: "2012-05-31", seed: 2, runId: "bt-batch-case-r1",
  });
  assert.throws(() => parseSimulationArgs(["idea.json", "--run-id=bad_id"]), /run ID must use/);
});

test("evidence collection cache keys differ when the selected provider changes", () => {
  const input = {
    cutoff: "",
    queryPlan: {
      start: "20250101",
      end: "20251231",
      search: "weekly budget meal plan",
      audience: "busy households",
      geography: "Singapore",
      storefront: "budget meal app",
      articles: ["meal planning"],
    },
  };
  const publicOnly = buildSimulationCollectionCacheKey({ ...input, providerMode: "public-only", presetName: "quick", providerLimit: 0 });
  const openAiQuick = buildSimulationCollectionCacheKey({ ...input, providerMode: "openai-web-search:gpt-6-luna", presetName: "quick", providerLimit: 0 });
  const openAiStandard = buildSimulationCollectionCacheKey({ ...input, providerMode: "openai-web-search:gpt-6-luna", presetName: "standard", providerLimit: 0 });
  assert.notEqual(publicOnly, openAiQuick);
  assert.notEqual(openAiQuick, openAiStandard);
  assert.equal(openAiQuick, buildSimulationCollectionCacheKey({ ...input, providerMode: "openai-web-search:gpt-6-luna", presetName: "quick", providerLimit: 0 }));
});

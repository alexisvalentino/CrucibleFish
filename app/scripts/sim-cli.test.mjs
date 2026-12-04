import "./test-env.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildSimulationCollectionCacheKey, collectHistoricalEvidence, parseSimulationArgs } from "./sim.mjs";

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

test("cutoff simulations collect Wayback captures through the declared source rate gate", async () => {
  const requests = [];
  const rateGateCalls = [];
  const connectorRateGate = { run: async (meta, operation) => { rateGateCalls.push(meta.id); return operation(); } };
  const json = [["timestamp", "original", "mimetype", "statuscode"], ["20250120120000", "https://archive-source.example/story", "text/html", "200"]];
  const fetch = async (url) => {
    requests.push(String(url));
    return String(url).includes("/cdx/search/cdx")
      ? { status: 200, headers: { "content-type": "application/json" }, body: JSON.stringify(json) }
      : { status: 200, headers: { "content-type": "text/html" }, body: "<p>A dated source quote for this case.</p>" };
  };

  const result = await collectHistoricalEvidence({
    cutoff: "2025-01-31",
    items: [{ url: "https://archive-source.example/story", publishedAt: null }],
    fetch,
    connectorRateGate,
  });
  assert.equal(result.id, "internet-archive-wayback");
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].publishedAt, "2025-01-20T12:00:00Z");
  assert.deepEqual(rateGateCalls, ["internet-archive-wayback", "internet-archive-wayback"]);
  assert.equal(requests.length, 2);
  assert.equal(await collectHistoricalEvidence({ cutoff: "", items: [], fetch }), null);
});

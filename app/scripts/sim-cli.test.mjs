import "./test-env.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseSimulationArgs } from "./sim.mjs";

test("simulation CLI accepts a stable run ID for resumable batch execution", () => {
  assert.deepEqual(parseSimulationArgs(["idea.json", "--preset=quick", "--cutoff=2012-05-31", "--seed=2", "--run-id=bt-batch-case-r1"]), {
    file: "idea.json", preset: "quick", cutoff: "2012-05-31", seed: 2, runId: "bt-batch-case-r1",
  });
  assert.throws(() => parseSimulationArgs(["idea.json", "--run-id=bad_id"]), /run ID must use/);
});

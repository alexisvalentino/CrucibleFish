import "./test-env.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseArgs } from "./backtest-run.mjs";

test("backtest runner requires an M2 gate run and parses resumable batch settings", () => {
  assert.throws(() => parseArgs([]), /gated until a successful live-cost run/);
  assert.deepEqual(parseArgs([
    "--m2-gate-run=sim-live-cost",
    "--batch-id=sea-launches-1",
    "--preset=quick",
    "--seed=2",
  ]), {
    m2GateRunId: "sim-live-cost", batchId: "sea-launches-1", preset: "quick", seed: 2,
  });
  assert.throws(() => parseArgs(["--m2-gate-run=sim", "--preset=unknown"]), /Preset must be/);
});

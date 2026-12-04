import "./test-env.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseArgs, simulationEnvironment } from "./backtest-run.mjs";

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

test("backtest runtime wiring uses private dummy config and caps Firecrawl daily credits", () => {
  const names = ["OPENAI_API_KEY", "FIRECRAWL_API_KEY", "FIRECRAWL_DAILY_CREDIT_CAP"];
  const previous = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  try {
    process.env.OPENAI_API_KEY = "your_openai_key_here";
    process.env.FIRECRAWL_API_KEY = "your_firecrawl_key_here";
    process.env.FIRECRAWL_DAILY_CREDIT_CAP = "80";
    const configured = simulationEnvironment();
    assert.equal(configured.OPENAI_API_KEY, "your_openai_key_here");
    assert.equal(configured.FIRECRAWL_API_KEY, "your_firecrawl_key_here");
    assert.equal(configured.FIRECRAWL_DAILY_CREDIT_CAP, "50");
  } finally {
    for (const name of names) {
      if (previous[name] === undefined) delete process.env[name];
      else process.env[name] = previous[name];
    }
  }
});

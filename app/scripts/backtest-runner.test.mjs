import "./test-env.mjs";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { predictionFromSimulation, runBacktestBatch } from "../lib/simulation/backtest-runner.mjs";

async function tempDir() { return fs.mkdtemp(path.join(os.tmpdir(), "cf-backtest-")); }

function fakeSimulation(runId, label = "Go test it") {
  return {
    id: runId,
    status: "complete",
    input: { proposedPricing: "PHP 199 per month" },
    verdict: { label },
    aggregates: [
      { priceRange: { lower: 90, upper: 180, currency: "PHP", cadence: "month" } },
      { priceRange: { lower: 100, upper: 200, currency: "PHP", cadence: "month" } },
    ],
    budget: { costUsd: 0.02 },
  };
}

test("backtest predictions use the median replicate interval and freeze only complete cases", async (t) => {
  const root = await tempDir();
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const cases = [
    { id: "first", input: "first.json", cutoff: "2015-01-01" },
    { id: "second", input: "second.json", cutoff: "2016-01-01" },
  ];
  const calls = [];
  const batch = await runBacktestBatch({
    cases, batchId: "frozen-test", rootDir: root,
    now: () => "2026-12-03T00:00:00.000Z",
    runCase: async (item, options) => {
      calls.push({ caseId: item.id, ...options });
      return fakeSimulation(options.runId, item.id === "first" ? "Go test it" : "Not enough signal");
    },
  });
  assert.equal(batch.predictions.length, 2);
  assert.deepEqual(batch.predictions.map((item) => item.caseId), ["first", "second"]);
  assert.deepEqual(batch.predictions[0].priceRange, { lower: 95, upper: 190, currency: "PHP", cadence: "month", replicateCount: 2 });
  assert.deepEqual(batch.predictions.map((item) => item.runId), calls.map((item) => item.runId));
  assert.equal(JSON.parse(await fs.readFile(path.join(root, "frozen-test", "progress.json"), "utf8")).status, "frozen");
  const repeated = await runBacktestBatch({ cases, batchId: "frozen-test", rootDir: root, runCase: async () => assert.fail("Frozen predictions must never rerun.") });
  assert.deepEqual(repeated, batch);
  assert.equal(calls.length, 2);
});

test("a failed case resumes without repeating completed cases and gets a new saved run ID", async (t) => {
  const root = await tempDir();
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const cases = [
    { id: "first", input: "first.json", cutoff: "2015-01-01" },
    { id: "second", input: "second.json", cutoff: "2016-01-01" },
  ];
  const firstCaseRuns = [];
  const secondCaseRuns = [];
  await assert.rejects(() => runBacktestBatch({
    cases, batchId: "resume-test", rootDir: root,
    runCase: async (item, options) => {
      (item.id === "first" ? firstCaseRuns : secondCaseRuns).push(options.runId);
      if (item.id === "second") throw new Error("Daily budget cap reached.");
      return fakeSimulation(options.runId);
    },
  }), /Daily budget cap reached/);

  const batch = await runBacktestBatch({
    cases, batchId: "resume-test", rootDir: root,
    runCase: async (item, options) => {
      (item.id === "first" ? firstCaseRuns : secondCaseRuns).push(options.runId);
      return fakeSimulation(options.runId);
    },
  });
  assert.equal(batch.predictions.length, 2);
  assert.equal(firstCaseRuns.length, 1);
  assert.equal(secondCaseRuns.length, 2);
  assert.notEqual(secondCaseRuns[0], secondCaseRuns[1]);
});

test("an interrupted case marked running blocks resume until its saved run is inspected", async (t) => {
  const root = await tempDir();
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const batchDir = path.join(root, "interrupted-test");
  await fs.mkdir(batchDir, { recursive: true });
  await fs.writeFile(path.join(batchDir, "progress.json"), JSON.stringify({
    schemaVersion: 1,
    batchId: "interrupted-test",
    preset: "quick",
    seed: 1,
    caseIds: ["first"],
    status: "running",
    attempts: [{ caseId: "first", runId: "bt-interrupted-test-first-r1", status: "running" }],
    predictions: [],
  }));
  await assert.rejects(() => runBacktestBatch({
    cases: [{ id: "first", input: "first.json", cutoff: "2015-01-01" }],
    batchId: "interrupted-test",
    rootDir: root,
    runCase: async () => assert.fail("An uncertain in-flight run must not be duplicated."),
    recoverRun: async () => ({ status: "running" }),
  }), /Inspect it before resuming/);
});

test("a backtest prediction must come from a completed run with a fixed verdict", () => {
  assert.throws(() => predictionFromSimulation("case", fakeSimulation("run", "maybe")), /fixed rules-table verdict/);
  assert.throws(() => predictionFromSimulation("case", { ...fakeSimulation("run"), status: "error" }), /not complete/);
});

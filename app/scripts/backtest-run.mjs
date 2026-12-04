import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { validateStartupInput } from "../lib/brief.mjs";
import { env as appEnv } from "../lib/env.mjs";
import { runBacktestBatch } from "../lib/simulation/backtest-runner.mjs";
import { resolveFirecrawlCreditLimit } from "../lib/budget/gate.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const RUNS_ROOT = path.join(ROOT, "data", "runs");
const CASES_FILE = path.join(ROOT, "docs", "backtest", "cases.json");
const GATE_BRIEF_FILE = path.join(ROOT, "app", "scripts", "fixtures", "live-cost-idea.json");

export function parseArgs(argv) {
  const options = { batchId: "", m2GateRunId: "", preset: "quick", seed: 1 };
  for (const arg of argv) {
    if (arg.startsWith("--batch-id=")) options.batchId = arg.slice(11);
    else if (arg.startsWith("--m2-gate-run=")) options.m2GateRunId = arg.slice(14);
    else if (arg.startsWith("--preset=")) options.preset = arg.slice(9);
    else if (arg.startsWith("--seed=")) options.seed = Number(arg.slice(7)) || 1;
    else throw new Error(`Unexpected argument: ${arg}`);
  }
  if (!options.m2GateRunId) throw new Error("Backtesting is gated until a successful live-cost run is recorded; pass --m2-gate-run=<saved-run-id>.");
  if (!/^[a-zA-Z0-9-]{1,80}$/.test(options.m2GateRunId)) throw new Error("M2 gate run ID must use 1–80 letters, numbers, or hyphens.");
  if (options.preset !== "quick" && options.preset !== "standard" && options.preset !== "deep") throw new Error("Preset must be quick, standard, or deep.");
  if (!Number.isInteger(options.seed) || options.seed < 1) throw new Error("Seed must be a positive integer.");
  if (!options.batchId) options.batchId = `bt-${new Date().toISOString().replace(/[-:.]/g, "").replace("T", "-").replace("Z", "")}`;
  if (!/^[a-zA-Z0-9-]{1,40}$/.test(options.batchId)) throw new Error("Batch ID must use 1–40 letters, numbers, or hyphens.");
  return options;
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]));
}

async function readJson(file) {
  return JSON.parse(await fs.readFile(file, "utf8"));
}

async function verifyM2Gate(runId) {
  const [simulation, rawFixture] = await Promise.all([
    readJson(path.join(RUNS_ROOT, runId, "simulation.json")),
    readJson(GATE_BRIEF_FILE),
  ]);
  if (simulation.id !== runId || simulation.status !== "complete") throw new Error("M2 gate run must be a completed saved simulation.");
  const budget = simulation.budget || {};
  const costCap = Number.isFinite(budget.costCapUsd) ? Math.min(2, budget.costCapUsd) : 2;
  if (budget.calls < 1 || budget.totalTokens < 1 || budget.costSource !== "provider-usage"
    || !Number.isFinite(budget.costUsd) || budget.costUsd <= 0 || budget.costUsd > costCap) {
    throw new Error("M2 gate run needs provider-reported token usage and cost within the US$2 cap.");
  }
  const expected = validateStartupInput(rawFixture);
  const actual = validateStartupInput(simulation.input || {});
  if (!isDeepStrictEqual(canonical(expected), canonical(actual))) throw new Error("M2 gate run must use the approved live-cost fixture input.");
}

function cappedEnv(name, cap) {
  const value = Number(process.env[name] || appEnv(name));
  return Number.isFinite(value) && value >= 0 ? String(Math.min(value, cap)) : String(cap);
}

function configuredValue(name) {
  return String(process.env[name] || appEnv(name) || "").trim();
}

export function simulationEnvironment() {
  const apiKey = configuredValue("OPENAI_API_KEY");
  if (!apiKey) throw new Error("Set OPENAI_API_KEY in runtime configuration before starting the backtest.");
  return {
    ...process.env,
    OPENAI_API_KEY: apiKey,
    FIRECRAWL_API_KEY: configuredValue("FIRECRAWL_API_KEY"),
    RUN_COST_CAP_USD: cappedEnv("RUN_COST_CAP_USD", 2),
    OPENAI_DAILY_CAP_USD: cappedEnv("OPENAI_DAILY_CAP_USD", 6),
    OPENAI_MONTHLY_CAP_USD: cappedEnv("OPENAI_MONTHLY_CAP_USD", 60),
    OPENAI_RUN_TOKEN_CAP: cappedEnv("OPENAI_RUN_TOKEN_CAP", 5_000_000),
    FIRECRAWL_RUN_CREDIT_CAP: cappedEnv("FIRECRAWL_RUN_CREDIT_CAP", 10),
    FIRECRAWL_DAILY_CREDIT_CAP: String(resolveFirecrawlCreditLimit(process.env.FIRECRAWL_DAILY_CREDIT_CAP || appEnv("FIRECRAWL_DAILY_CREDIT_CAP"), { legacyDefault: 10, cap: 50 })),
    FIRECRAWL_MONTHLY_CREDIT_CAP: String(resolveFirecrawlCreditLimit(process.env.FIRECRAWL_MONTHLY_CREDIT_CAP || appEnv("FIRECRAWL_MONTHLY_CREDIT_CAP"), { legacyDefault: 30, cap: 1_000 })),
    OPENAI_REQUESTS_PER_MINUTE: cappedEnv("OPENAI_REQUESTS_PER_MINUTE", 30),
    FIRECRAWL_REQUESTS_PER_MINUTE: cappedEnv("FIRECRAWL_REQUESTS_PER_MINUTE", 10),
    PROVIDER_CONCURRENCY: cappedEnv("PROVIDER_CONCURRENCY", 2),
    SIM_WEB_SEARCH_PROVIDER: "openai",
  };
}

function runSimulation(caseInfo, { runId, preset, seed }, env) {
  const input = path.resolve(ROOT, caseInfo.input);
  const relative = path.relative(ROOT, input);
  if (relative.startsWith("..") || path.isAbsolute(relative)) throw new Error(`Case ${caseInfo.id} input path escapes the project.`);
  const args = [
    path.join(ROOT, "app", "scripts", "sim.mjs"),
    input,
    `--preset=${preset}`,
    `--cutoff=${caseInfo.cutoff}`,
    `--seed=${seed}`,
    `--run-id=${runId}`,
  ];
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd: ROOT, env, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => { if (stdout.length < 32_000) stdout += chunk.toString(); });
    child.stderr.on("data", (chunk) => { if (stderr.length < 8_000) stderr += chunk.toString(); });
    child.once("error", reject);
    child.once("close", async (code, signal) => {
      if (code !== 0) {
        reject(new Error(`Case ${caseInfo.id} failed${signal ? ` (${signal})` : ` (exit ${code})`}: ${stderr.trim() || stdout.trim() || "simulation did not finish"}`));
        return;
      }
      try {
        const simulation = await readJson(path.join(RUNS_ROOT, runId, "simulation.json"));
        if (simulation.status !== "complete") throw new Error(`Saved simulation for ${caseInfo.id} is incomplete.`);
        process.stdout.write(`${JSON.stringify({ caseId: caseInfo.id, runId, verdict: simulation.verdict.label, costUsd: simulation.budget.costUsd })}\n`);
        resolve(simulation);
      } catch (error) {
        reject(error);
      }
    });
  });
}

export async function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  const env = simulationEnvironment();
  await verifyM2Gate(options.m2GateRunId);
  const caseManifest = await readJson(CASES_FILE);
  process.stdout.write(`${JSON.stringify({ status: "starting-or-resuming", batchId: options.batchId, preset: options.preset, seed: options.seed })}\n`);
  const batch = await runBacktestBatch({
    cases: caseManifest.cases,
    batchId: options.batchId,
    preset: options.preset,
    seed: options.seed,
    rootDir: path.join(RUNS_ROOT, "backtests"),
    recoverRun: async (runId) => readJson(path.join(RUNS_ROOT, runId, "simulation.json")).catch(async (error) => {
      if (error.code !== "ENOENT") throw error;
      const manifest = await readJson(path.join(RUNS_ROOT, runId, "manifest.json")).catch(() => null);
      return manifest ? { status: manifest.status, error: manifest.error || "Saved simulation output is missing." } : null;
    }),
    runCase: (item, settings) => runSimulation(item, settings, env),
  });
  process.stdout.write(`${JSON.stringify({ status: "predictions-frozen", batchId: batch.batchId, frozenAt: batch.frozenAt, count: batch.predictions.length, predictionsFile: path.join(RUNS_ROOT, "backtests", batch.batchId, "predictions.json") }, null, 2)}\n`);
  return batch;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    process.stderr.write(`${String(error?.message || "Backtest runner failed.").slice(0, 700)}\n`);
    process.exitCode = 1;
  });
}

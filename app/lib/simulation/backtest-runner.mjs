import fs from "node:fs/promises";
import path from "node:path";
import { parsePrice } from "../world/price.mjs";

const VERDICTS = new Set(["Go test it", "Fix this first", "Change the offer", "Not enough signal"]);

function safeMessage(error) {
  return String(error?.message || "Backtest case failed.")
    .replace(/\bsk-[A-Za-z0-9_-]{12,}\b/g, "[credential redacted]")
    .replace(/(api[_-]?key\s*[=:]\s*)[^\s,;]+/ig, "$1[credential redacted]")
    .slice(0, 500);
}

function median(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function combinedPriceRange(simulation) {
  const offeredPrice = parsePrice(simulation.input?.proposedPricing);
  if (!offeredPrice) return null;
  const ranges = (simulation.aggregates || []).map((row) => row.priceRange)
    .filter((range) => range && range.currency === offeredPrice.currency
      && range.cadence === offeredPrice.cadence
      && Number.isFinite(range.lower) && Number.isFinite(range.upper)
      && range.lower >= 0 && range.upper >= range.lower);
  if (!ranges.length) return null;
  const lower = median(ranges.map((range) => range.lower));
  const upper = median(ranges.map((range) => range.upper));
  if (lower === null || upper === null || upper < lower) return null;
  return { lower, upper, currency: offeredPrice.currency, cadence: offeredPrice.cadence, replicateCount: ranges.length };
}

export function predictionFromSimulation(caseId, simulation) {
  if (simulation?.status !== "complete") throw new Error(`Simulation for ${caseId} is not complete.`);
  if (typeof simulation.id !== "string" || !simulation.id) throw new Error(`Simulation for ${caseId} has no saved run ID.`);
  const verdict = simulation.verdict?.label;
  if (!VERDICTS.has(verdict)) throw new Error(`Simulation for ${caseId} has no fixed rules-table verdict.`);
  return {
    caseId,
    runId: simulation.id,
    verdict,
    priceRange: combinedPriceRange(simulation),
  };
}

function validateCases(cases) {
  if (!Array.isArray(cases) || !cases.length) throw new Error("Backtest runner needs at least one case.");
  const ids = new Set();
  for (const item of cases) {
    if (!item || typeof item.id !== "string" || !/^[a-z0-9_-]+$/i.test(item.id)) throw new Error("Backtest case has an invalid ID.");
    if (ids.has(item.id)) throw new Error(`Duplicate backtest case ${item.id}.`);
    ids.add(item.id);
    const cutoffDate = typeof item.cutoff === "string" && /^\d{4}-\d{2}-\d{2}$/.test(item.cutoff)
      ? new Date(`${item.cutoff}T00:00:00.000Z`)
      : null;
    if (typeof item.input !== "string" || !item.input || !cutoffDate || Number.isNaN(cutoffDate.getTime())
      || cutoffDate.toISOString().slice(0, 10) !== item.cutoff) {
      throw new Error(`Backtest case ${item.id} needs an input path and YYYY-MM-DD cutoff.`);
    }
  }
}

async function readJson(file) {
  return JSON.parse(await fs.readFile(file, "utf8"));
}

async function readOptionalJson(file) {
  try { return await readJson(file); }
  catch (error) { if (error.code === "ENOENT") return null; throw error; }
}

async function writeJsonAtomic(file, value) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  await fs.writeFile(temporary, JSON.stringify(value, null, 2), "utf8");
  await fs.rename(temporary, file);
}

function runIdFor(batchId, caseId, attemptNumber) {
  const safeCase = caseId.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
  const runId = `bt-${batchId}-${safeCase}-r${attemptNumber}`;
  if (runId.length > 80) throw new Error(`Generated run ID for ${caseId} exceeds the run store limit.`);
  return runId;
}

function validateProgress(progress, { batchId, preset, seed, caseIds }) {
  if (progress.schemaVersion !== 1 || progress.batchId !== batchId || progress.preset !== preset || progress.seed !== seed
    || JSON.stringify(progress.caseIds) !== JSON.stringify(caseIds) || !Array.isArray(progress.attempts) || !Array.isArray(progress.predictions)) {
    throw new Error("Existing backtest progress does not match this batch's case set, preset, or seed.");
  }
  const predictions = new Map();
  for (const prediction of progress.predictions) {
    if (!caseIds.includes(prediction.caseId) || predictions.has(prediction.caseId)) throw new Error("Existing backtest progress has an invalid prediction list.");
    predictions.set(prediction.caseId, prediction);
  }
  return predictions;
}

/** Execute and freeze every prediction without loading the outcome key. */
export async function runBacktestBatch({
  cases,
  batchId,
  preset = "quick",
  seed = 1,
  rootDir,
  runCase,
  recoverRun = async () => null,
  now = () => new Date().toISOString(),
} = {}) {
  validateCases(cases);
  if (typeof batchId !== "string" || !/^[a-zA-Z0-9-]{1,40}$/.test(batchId)) throw new Error("Backtest batch ID must use 1–40 letters, numbers, or hyphens.");
  if (!rootDir) throw new Error("Backtest runner needs a progress directory.");
  if (typeof runCase !== "function") throw new Error("Backtest runner needs an explicit runCase executor.");
  if (!Number.isInteger(seed) || seed < 1) throw new Error("Backtest seed must be a positive integer.");

  const batchDir = path.join(rootDir, batchId);
  const progressFile = path.join(batchDir, "progress.json");
  const predictionsFile = path.join(batchDir, "predictions.json");
  const caseIds = cases.map((item) => item.id);
  const frozen = await readOptionalJson(predictionsFile);
  if (frozen) {
    const frozenByCase = new Map((Array.isArray(frozen.predictions) ? frozen.predictions : []).map((row) => [row?.caseId, row]));
    const completeFrozenSet = frozenByCase.size === cases.length && cases.every((item) => {
      const row = frozenByCase.get(item.id);
      return row && typeof row.runId === "string" && row.runId && VERDICTS.has(row.verdict);
    });
    if (frozen.schemaVersion === 1 && frozen.batchId === batchId && frozen.preset === preset && frozen.seed === seed
      && Number.isFinite(Date.parse(frozen.frozenAt)) && completeFrozenSet) return frozen;
    throw new Error("A frozen prediction file already exists for this batch and cannot be overwritten.");
  }

  let progress = await readOptionalJson(progressFile);
  if (progress) validateProgress(progress, { batchId, preset, seed, caseIds });
  else {
    progress = {
      schemaVersion: 1,
      batchId,
      preset,
      seed,
      caseIds,
      status: "running",
      startedAt: now(),
      updatedAt: now(),
      attempts: [],
      predictions: [],
    };
    await writeJsonAtomic(progressFile, progress);
  }

  const predictionByCase = validateProgress(progress, { batchId, preset, seed, caseIds });
  const saveProgress = async () => {
    progress.updatedAt = now();
    await writeJsonAtomic(progressFile, progress);
  };

  for (const attempt of progress.attempts.filter((row) => row.status === "running")) {
    const recovered = await recoverRun(attempt.runId);
    if (recovered?.status === "complete") {
      const prediction = predictionFromSimulation(attempt.caseId, recovered);
      attempt.status = "complete";
      attempt.completedAt = now();
      predictionByCase.set(attempt.caseId, prediction);
      progress.predictions = [...predictionByCase.values()];
      await saveProgress();
    } else if (recovered?.status === "running") {
      throw new Error(`Run ${attempt.runId} is still marked running. Inspect it before resuming to avoid duplicate paid work.`);
    } else {
      attempt.status = "failed";
      attempt.error = recovered?.error || "The interrupted run has no complete saved output.";
      attempt.completedAt = now();
      await saveProgress();
    }
  }

  for (const item of cases) {
    if (predictionByCase.has(item.id)) continue;
    const previousAttempts = progress.attempts.filter((row) => row.caseId === item.id);
    const attemptNumber = previousAttempts.length + 1;
    const runId = runIdFor(batchId, item.id, attemptNumber);
    const attempt = { caseId: item.id, runId, attempt: attemptNumber, status: "running", startedAt: now() };
    progress.attempts.push(attempt);
    progress.status = "running";
    progress.currentCaseId = item.id;
    await saveProgress();
    try {
      const simulation = await runCase(item, { runId, preset, seed });
      if (simulation?.id !== runId) throw new Error(`Run ID mismatch for case ${item.id}.`);
      const prediction = predictionFromSimulation(item.id, simulation);
      attempt.status = "complete";
      attempt.completedAt = now();
      attempt.costUsd = Number(simulation.budget?.costUsd) || 0;
      predictionByCase.set(item.id, prediction);
      progress.predictions = [...predictionByCase.values()];
      delete progress.currentCaseId;
      await saveProgress();
    } catch (error) {
      attempt.status = "failed";
      attempt.completedAt = now();
      attempt.error = safeMessage(error);
      progress.status = "paused";
      progress.lastFailure = { caseId: item.id, runId, error: attempt.error };
      delete progress.currentCaseId;
      await saveProgress();
      throw error;
    }
  }

  const predictions = cases.map((item) => predictionByCase.get(item.id));
  if (predictions.some((item) => !item)) throw new Error("Backtest batch cannot freeze until every case has a prediction.");
  const frozenAt = now();
  const output = { schemaVersion: 1, batchId, preset, seed, frozenAt, predictions };
  await writeJsonAtomic(predictionsFile, output);
  progress.status = "frozen";
  progress.frozenAt = frozenAt;
  await saveProgress();
  return output;
}

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { scoreBacktest } from "../lib/simulation/backtest.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

async function readJson(filePath) {
  return JSON.parse(await fs.readFile(filePath, "utf8"));
}

const predictionFile = process.argv[2];
if (!predictionFile) {
  console.error("Usage: npm run backtest:score -- path/to/frozen-predictions.json");
  process.exitCode = 2;
} else {
  try {
    const frozen = await readJson(path.resolve(process.cwd(), predictionFile));
    if (frozen.schemaVersion !== 1 || !Number.isFinite(Date.parse(frozen.frozenAt)) || !Array.isArray(frozen.predictions)) {
      throw new Error("Prediction file must have schemaVersion 1, a valid frozenAt date, and a predictions array.");
    }
    const cases = await readJson(path.join(ROOT, "docs/backtest/cases.json"));
    const outcomes = await readJson(path.join(ROOT, "docs/backtest/outcomes.json"));
    const report = scoreBacktest({ cases: cases.cases, outcomes: outcomes.outcomes, predictions: frozen.predictions });
    console.log(JSON.stringify({ schemaVersion: 1, frozenAt: frozen.frozenAt, ...report }, null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

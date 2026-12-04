import fs from "node:fs/promises";
import path from "node:path";

const RUN_ID = /^[a-zA-Z0-9-]{1,80}$/;
const RESULT_FIELDS = ["testType", "sampleSize", "startDate", "endDate", "source", "exposed", "signups", "payments", "interviews", "positiveInterviews", "actualPrice", "currency"];
const SCORE_FIELDS = ["predictedIntent", "observedRate", "absoluteError", "predictedDirection", "actualDirection", "directionHit", "priceRangeHit", "scoringNote"];
const pick = (value, fields) => Object.fromEntries(fields.filter((key) => value?.[key] !== undefined).map((key) => [key, value[key]]));

export function createValidationStore(rootDir) {
  if (!rootDir) throw new Error("createValidationStore needs a directory.");
  const file = path.join(rootDir, "real-results.json");
  let lock = Promise.resolve();

  async function read() {
    try {
      const data = JSON.parse(await fs.readFile(file, "utf8"));
      return Array.isArray(data?.results) ? data.results : [];
    } catch (error) {
      if (error.code === "ENOENT") return [];
      throw new Error("The real-results record could not be read safely.");
    }
  }

  async function add(input = {}) {
    let release;
    const prior = lock;
    lock = new Promise((resolve) => { release = resolve; });
    await prior;
    try {
      const id = String(input.id || "");
      const runId = String(input.runId || "");
      if (!/^[a-zA-Z0-9-]{1,80}$/.test(id)) throw new Error("A real-result ID must use letters, numbers, and hyphens.");
      if (!RUN_ID.test(runId)) throw new Error("The simulation run ID is not valid.");
      const rows = await read();
      if (rows.some((row) => row.id === id)) throw new Error(`Real-result ID ${id} already exists.`);
      const record = {
        id, runId,
        createdAt: String(input.createdAt || new Date().toISOString()),
        result: pick(input.result, RESULT_FIELDS),
        score: pick(input.score, SCORE_FIELDS),
      };
      const next = [...rows, record];
      await fs.mkdir(rootDir, { recursive: true });
      const temp = `${file}.${process.pid}.tmp`;
      await fs.writeFile(temp, JSON.stringify({ schemaVersion: 1, results: next }, null, 2), "utf8");
      await fs.rename(temp, file);
      return record;
    } finally {
      release();
    }
  }

  async function list() {
    return read();
  }

  async function listByRun(runId) {
    if (!RUN_ID.test(String(runId || ""))) throw new Error("The simulation run ID is not valid.");
    return (await read()).filter((row) => row.runId === runId);
  }

  return { rootDir, file, add, list, listByRun };
}

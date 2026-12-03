// Run storage. Contract: docs/interfaces.md I1.
//
// A run is a directory, not a blob: a manifest, a brief, events as JSONL, and
// metrics. Listing runs reads a small index, never the run files.

import fs from "node:fs/promises";
import path from "node:path";

export const SCHEMA_VERSION = 2;
const VALID_ID = /^[a-zA-Z0-9-]{1,80}$/;

async function readJson(file, fallback = null) {
  try { return JSON.parse(await fs.readFile(file, "utf8")); } catch { return fallback; }
}

async function writeJson(file, value, { indent = 0 } = {}) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(value, null, indent), "utf8");
}

async function exists(file) {
  try { await fs.access(file); return true; } catch { return false; }
}

export function createRunStore(rootDir) {
  if (!rootDir) throw new Error("createRunStore needs a directory.");
  const indexFile = path.join(rootDir, "index.json");

  const paths = (runId) => {
    const dir = path.join(rootDir, runId);
    return {
      dir,
      manifest: path.join(dir, "manifest.json"),
      brief: path.join(dir, "brief.json"),
      population: path.join(dir, "population.json"),
      graph: path.join(dir, "graph.json"),
      events: path.join(dir, "events.jsonl"),
      metrics: path.join(dir, "metrics.json"),
      findings: path.join(dir, "findings.json"),
      ensemble: path.join(dir, "ensemble.json"),
      publicResearch: path.join(dir, "public-research.json"),
      simulation: path.join(dir, "simulation.json"),
      snapshots: path.join(dir, "snapshots"),
    };
  };

  const validId = (id) => VALID_ID.test(String(id || ""));

  const toIndexEntry = (manifest) => ({
    id: manifest.id,
    startupName: manifest.startupName || manifest.brief?.startupName || "Untitled run",
    createdAt: manifest.createdAt || null,
    status: manifest.status || "complete",
    demo: Boolean(manifest.demo),
    fixture: Boolean(manifest.fixture),
    legacy: Boolean(manifest.legacy),
    // Lineage travels with the index, so a branch list costs one small read.
    parentRunId: manifest.parentRunId || null,
    demoKind: manifest.demoKind || null,
    policy: manifest.config?.policy || null,
    inputMode: manifest.inputMode || manifest.config?.inputMode || "synthetic",
    forkTick: manifest.forkTick ?? null,
    branchLabel: manifest.branch?.label || null,
    ...(Number.isInteger(manifest.ownerPid) ? { ownerPid: manifest.ownerPid } : {}),
    ...(manifest.ownerInstanceId ? { ownerInstanceId: manifest.ownerInstanceId } : {}),
  });

  async function rebuildIndex() {
    let entries = [];
    try { entries = await fs.readdir(rootDir, { withFileTypes: true }); } catch { entries = []; }
    const rows = [];
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const manifest = await readJson(path.join(rootDir, entry.name, "manifest.json"));
      if (manifest?.id) rows.push(toIndexEntry(manifest));
    }
    rows.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    await writeJson(indexFile, rows, { indent: 0 });
    return rows;
  }

  async function listRuns() {
    const index = await readJson(indexFile);
    // An index written before a field existed is re-read from the manifests once,
    // rather than answering with a shape the caller cannot trust.
    if (Array.isArray(index) && index.every((row) => "fixture" in row && "parentRunId" in row && "demoKind" in row && "policy" in row && "inputMode" in row)) return index;
    return rebuildIndex();
  }

  /** Banks a manifest change into the index without re-reading run files. */
  async function patchIndex(manifest) {
    const index = await readJson(indexFile);
    const rows = Array.isArray(index) ? index : [];
    const entry = toIndexEntry(manifest);
    const at = rows.findIndex((row) => row.id === entry.id);
    if (at >= 0) rows[at] = entry; else rows.push(entry);
    rows.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    await writeJson(indexFile, rows);
  }

  async function createRun({ manifest, brief = {} } = {}) {
    if (!manifest?.id) throw new Error("createRun needs a manifest with an id.");
    if (!validId(manifest.id)) throw new Error(`Run id ${manifest.id} must match ${VALID_ID}.`);
    const target = paths(manifest.id);
    if (await exists(target.manifest)) throw new Error(`Run ${manifest.id} already exists.`);
    const now = new Date().toISOString();
    const record = { ...manifest, schemaVersion: SCHEMA_VERSION, createdAt: manifest.createdAt || now, updatedAt: now, startupName: manifest.startupName || brief.startupName || "Untitled run" };
    await writeJson(target.manifest, record, { indent: 2 });
    await writeJson(target.brief, brief, { indent: 2 });
    await fs.writeFile(target.events, "", "utf8");
    await patchIndex(record);
    return record.id;
  }

  async function readManifest(runId) {
    if (!validId(runId)) return null;
    return readJson(paths(runId).manifest);
  }

  async function writeManifest(runId, manifest) {
    if (!validId(runId)) throw new Error(`Invalid run id ${runId}.`);
    const target = paths(runId);
    const current = (await readJson(target.manifest)) || {};
    const merged = { ...current, ...manifest, id: runId, schemaVersion: SCHEMA_VERSION, updatedAt: new Date().toISOString() };
    await writeJson(target.manifest, merged, { indent: 2 });
    await patchIndex(merged);
    return merged;
  }

  async function readRun(runId) {
    if (!validId(runId)) return null;
    const target = paths(runId);
    const manifest = await readJson(target.manifest);
    if (!manifest) return null;
    return {
      manifest,
      brief: (await readJson(target.brief, {})) || {},
      population: await readJson(target.population),
      graph: await readJson(target.graph),
      metrics: (await readJson(target.metrics, { ticks: [], summary: {} })) || { ticks: [], summary: {} },
      events: await readEvents(runId),
      findings: await readJson(target.findings),
      ensemble: await readJson(target.ensemble),
      publicResearch: await readJson(target.publicResearch),
      simulation: await readJson(target.simulation),
    };
  }

  async function appendEvent(runId, event) {
    if (!validId(runId)) throw new Error(`Invalid run id ${runId}.`);
    await fs.appendFile(paths(runId).events, `${JSON.stringify(event)}\n`, "utf8");
    return event;
  }

  /** Bulk write, so seeding a generated run does not cost one write per event. */
  async function writeEvents(runId, events) {
    if (!validId(runId)) throw new Error(`Invalid run id ${runId}.`);
    const body = (events || []).map((event) => JSON.stringify(event)).join("\n");
    await fs.writeFile(paths(runId).events, body ? `${body}\n` : "", "utf8");
    return (events || []).length;
  }

  /**
   * Appends a chunk of events in one write. A running simulation flushes one
   * chunk per tick, so a reader can see the run as it happens.
   */
  async function appendEvents(runId, events) {
    if (!validId(runId)) throw new Error(`Invalid run id ${runId}.`);
    if (!events?.length) return 0;
    const body = events.map((event) => JSON.stringify(event)).join("\n");
    await fs.appendFile(paths(runId).events, `${body}\n`, "utf8");
    return events.length;
  }

  async function readEvents(runId, { from, to, type, actor } = {}) {
    if (!validId(runId)) return [];
    let raw = "";
    try { raw = await fs.readFile(paths(runId).events, "utf8"); } catch { return []; }
    const events = [];
    for (const line of raw.split("\n")) {
      if (!line.trim()) continue;
      try { events.push(JSON.parse(line)); } catch { /* a torn final line is ignored, not fatal */ }
    }
    return events.filter((event) =>
      (from === undefined || event.tick >= from) &&
      (to === undefined || event.tick <= to) &&
      (!type || event.type === type) &&
      (!actor || event.actor === actor));
  }

  const writeMetrics = (runId, metrics) => writeJson(paths(runId).metrics, metrics, { indent: 0 });
  const writePopulation = (runId, population) => writeJson(paths(runId).population, population);
  const writeGraph = (runId, graph) => writeJson(paths(runId).graph, graph);
  const writeFindings = (runId, findings) => writeJson(paths(runId).findings, findings, { indent: 2 });
  const writeEnsemble = (runId, ensemble) => writeJson(paths(runId).ensemble, ensemble, { indent: 0 });
  const writePublicResearch = (runId, research) => writeJson(paths(runId).publicResearch, research, { indent: 2 });
  const writeSimulation = (runId, record) => writeJson(paths(runId).simulation, record, { indent: 2 });
  const readSimulation = (runId) => validId(runId) ? readJson(paths(runId).simulation) : Promise.resolve(null);

  /**
   * A snapshot is the state at the end of one tick, small enough to write often
   * and complete enough to resume or fork from. Phase 5 forks; Phase 4 only
   * needs the history to be on disk and readable.
   */
  async function writeSnapshot(runId, tick, state) {
    if (!validId(runId)) throw new Error(`Invalid run id ${runId}.`);
    if (!Number.isInteger(tick) || tick < 0) throw new Error("writeSnapshot needs a non-negative integer tick.");
    const file = path.join(paths(runId).snapshots, `tick-${String(tick).padStart(4, "0")}.json`);
    await writeJson(file, { tick, ...state });
    return file;
  }

  async function readSnapshot(runId, tick) {
    if (!validId(runId)) return null;
    return readJson(path.join(paths(runId).snapshots, `tick-${String(tick).padStart(4, "0")}.json`));
  }

  /** Ticks that have a snapshot, ascending. */
  async function listSnapshots(runId) {
    if (!validId(runId)) return [];
    let names = [];
    try { names = await fs.readdir(paths(runId).snapshots); } catch { return []; }
    return names
      .map((name) => name.match(/^tick-(\d+)\.json$/))
      .filter(Boolean)
      .map((match) => Number(match[1]))
      .sort((a, b) => a - b);
  }

  async function deleteRun(runId) {
    if (!validId(runId)) throw new Error(`Invalid run id ${runId}.`);
    await fs.rm(paths(runId).dir, { recursive: true, force: true });
    await rebuildIndex();
  }

  return {
    rootDir, indexFile, paths, validId,
    createRun, readManifest, writeManifest, readRun, appendEvent, writeEvents, appendEvents, readEvents,
    writeMetrics, writePopulation, writeGraph, writeFindings, writeEnsemble, writePublicResearch, writeSimulation, readSimulation,
    writeSnapshot, readSnapshot, listSnapshots,
    listRuns, rebuildIndex, deleteRun,
  };
}

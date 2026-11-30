import "./test-env.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { REPO_ROOT } from "../lib/env.mjs";
import { EVENT_TYPES, causeChain, eventsForTick, metricsForTick, nextEvent, stageCountsAfter, unjustifiedReturns, validateEvent } from "../lib/engine/eventlog.mjs";
import { createRunStore } from "../lib/runstore.mjs";
import { migrateSessionsDir, stageTimeline, v1ToV2 } from "../lib/migrate/v1-to-v2.mjs";

async function tempDir() {
  return fs.mkdtemp(path.join(os.tmpdir(), "cruciblefish-"));
}

// ── event log ───────────────────────────────────────────────────────────────

test("event validation rejects unknown types, bad sequences, forward causes and missing actors", () => {
  const base = { seq: 1, tick: 0, type: "tick.started", actor: null, channel: null, payload: {}, cause: [], evidenceRefs: [], llmCallId: null };
  assert.equal(validateEvent(base).seq, 1);
  assert.throws(() => validateEvent({ ...base, type: "agent.teleported" }), /Unknown event type/);
  assert.throws(() => validateEvent({ ...base, seq: 3 }, { previousSeq: 1 }), /must follow 1/);
  assert.throws(() => validateEvent({ ...base, type: "agent.decided", actor: null }), /needs an actor/);
  assert.throws(() => validateEvent({ ...base, seq: 2, cause: [2] }, { previousSeq: 1 }), /not earlier than itself/);
  assert.throws(() => validateEvent({ ...base, tick: -1 }), /non-negative integer tick/);
  assert.throws(() => validateEvent({ ...base, type: "agent.state_changed", actor: "a001", payload: { from: "unaware", to: "spectral" } }), /not a valid stage transition/);
  assert.ok(EVENT_TYPES.has("intervention.applied"));
});

test("nextEvent assigns the next sequence and applies contract defaults", () => {
  const event = nextEvent(41, { type: "tick.ended", tick: 3 });
  assert.equal(event.seq, 42);
  assert.equal(event.tick, 3);
  assert.deepEqual(event.cause, []);
  assert.equal(event.llmCallId, null);
});

test("causeChain returns ancestors oldest first and survives a cycle", () => {
  const events = [
    { seq: 1, tick: 0, type: "tick.started", cause: [] },
    { seq: 2, tick: 0, type: "agent.exposed", actor: "a001", cause: [1] },
    { seq: 3, tick: 0, type: "agent.decided", actor: "a001", cause: [2] },
    { seq: 4, tick: 0, type: "agent.state_changed", actor: "a001", cause: [3, 99] },
  ];
  assert.deepEqual(causeChain(events, 4).map((event) => event.seq), [1, 2, 3, 4], "a missing cause is skipped, not fatal");
  const cyclic = [
    { seq: 1, tick: 0, type: "a", cause: [2] },
    { seq: 2, tick: 0, type: "b", cause: [1] },
  ];
  assert.equal(causeChain(cyclic, 1).length, 2, "a cycle terminates");
});

test("stage counts and per-tick metrics come from state changes only", () => {
  const events = [
    { seq: 1, tick: 0, type: "tick.started", actor: null, payload: {} },
    { seq: 2, tick: 0, type: "agent.state_changed", actor: "a001", payload: { from: "unaware", to: "trial" } },
    { seq: 3, tick: 0, type: "agent.state_changed", actor: "a002", payload: { from: "unaware", to: "paying" } },
    { seq: 4, tick: 0, type: "agent.exposed", actor: "a003", payload: {} },
    { seq: 5, tick: 0, type: "post.created", actor: "a001", payload: {} },
    { seq: 6, tick: 0, type: "tick.ended", actor: null, payload: {}, llmCallId: "c1" },
  ];
  const counts = stageCountsAfter(events, 5);
  assert.equal(counts.trial, 1);
  assert.equal(counts.paying, 1);
  assert.equal(counts.unaware, 3, "agents that never changed are still at their initial stage");
  const metrics = metricsForTick(events, 5);
  assert.equal(metrics.activeShare, 0.2);
  assert.equal(metrics.payingShare, 0.2);
  assert.equal(metrics.postsCreated, 1);
  assert.equal(metrics.exposures, 1);
  assert.equal(metrics.calls, 1);
  assert.equal(eventsForTick(events, 0).length, 6);
});

test("a return to activity without a recorded cause is flagged", () => {
  const events = [
    { seq: 1, tick: 13, type: "agent.state_changed", actor: "a001", payload: { from: "lapsed", to: "active" }, cause: [] },
    { seq: 2, tick: 13, type: "intervention.applied", actor: null, payload: {}, cause: [] },
    { seq: 3, tick: 20, type: "agent.state_changed", actor: "a002", payload: { from: "lapsed", to: "active" }, cause: [2] },
  ];
  const flagged = unjustifiedReturns(events);
  assert.deepEqual(flagged.map((event) => event.actor), ["a001"], "only the unjustified return is flagged");
});

// ── run store ───────────────────────────────────────────────────────────────

test("a run round-trips through the store and the index is used for listing", async () => {
  const dir = await tempDir();
  const store = createRunStore(dir);
  await store.createRun({
    manifest: { id: "run-1", startupName: "SplitBook", status: "running", createdAt: "2026-01-01T00:00:00.000Z", config: { policy: "llm" } },
    brief: { startupName: "SplitBook" },
  });
  await store.appendEvent("run-1", nextEvent(0, { type: "tick.started", tick: 0 }));
  await store.appendEvent("run-1", nextEvent(1, { type: "tick.ended", tick: 0 }));
  await store.writeMetrics("run-1", { ticks: [{ tick: 0 }], summary: { day30Active: 12 } });

  const loaded = await store.readRun("run-1");
  assert.equal(loaded.manifest.schemaVersion, 2);
  assert.equal(loaded.manifest.startupName, "SplitBook");
  assert.equal(loaded.brief.startupName, "SplitBook");
  assert.equal(loaded.events.length, 2);
  assert.equal(loaded.metrics.summary.day30Active, 12);
  assert.equal(loaded.population, null, "a run without a population loads rather than throwing");

  const listed = await store.listRuns();
  assert.deepEqual(listed.map((run) => run.id), ["run-1"]);
  assert.equal(listed[0].status, "running");
  assert.equal(listed[0].policy, "llm", "the run list keeps enough information to label resumed progress accurately");

  await fs.rm(store.indexFile);
  const rebuilt = await store.listRuns();
  assert.deepEqual(rebuilt.map((run) => run.id), ["run-1"], "a missing index is rebuilt from manifests");

  // An index from before a field existed is rebuilt rather than trusted.
  await fs.writeFile(store.indexFile, JSON.stringify([{ id: "run-1", startupName: "SplitBook", status: "running" }]), "utf8");
  const upgraded = await store.listRuns();
  assert.equal("fixture" in upgraded[0], true, "a stale index is upgraded from the manifests");
  assert.equal(upgraded[0].startupName, "SplitBook");

  assert.equal(await store.readRun("../../etc"), null, "an invalid id never resolves a path");
  await assert.rejects(() => store.createRun({ manifest: { id: "run-1" } }), /already exists/);
  await store.deleteRun("run-1");
  assert.deepEqual(await store.listRuns(), []);
});

test("event reads filter by tick range and type", async () => {
  const dir = await tempDir();
  const store = createRunStore(dir);
  await store.createRun({ manifest: { id: "run-2", startupName: "X" } });
  await store.appendEvent("run-2", nextEvent(0, { type: "tick.started", tick: 0 }));
  await store.appendEvent("run-2", nextEvent(1, { type: "agent.decided", tick: 5, actor: "a001", payload: { action: "adopt" } }));
  await store.appendEvent("run-2", nextEvent(2, { type: "tick.ended", tick: 9 }));
  assert.equal((await store.readEvents("run-2", { from: 1, to: 6 })).length, 1);
  assert.equal((await store.readEvents("run-2", { type: "tick.ended" })).length, 1);
  assert.equal((await store.readEvents("run-2")).length, 3);
});

// ── migration ───────────────────────────────────────────────────────────────

test("stage timeline maps the three historical actions onto real stages", () => {
  assert.deepEqual(stageTimeline({ round1Day1Action: "BOUNCE_IMMEDIATELY", round2Day14ActionRawIdea: "BOUNCE_IMMEDIATELY", finalLifecycleStatus: "CHURNED_PERMANENTLY" }), ["churned", "lapsed", "churned"]);
  assert.deepEqual(stageTimeline({ round1Day1Action: "CONVERT_TO_PAID", round2Day14ActionRawIdea: "CONVERT_TO_PAID", finalLifecycleStatus: "PAYING_CHAMPION" }), ["paying", "paying", "paying"]);
});

async function firstSessionPath() {
  const dir = path.join(REPO_ROOT, "data", "sessions");
  let entries = [];
  try { entries = await fs.readdir(dir); } catch { return null; }
  const file = entries.filter((name) => name.endsWith(".json")).sort()[0];
  return file ? path.join(dir, file) : null;
}

test("a real session converts into a valid, internally consistent v2 run", async (t) => {
  const file = await firstSessionPath();
  if (!file) { t.skip("no saved sessions on this machine"); return; }
  const session = JSON.parse(await fs.readFile(file, "utf8"));
  const converted = v1ToV2(session);

  assert.equal(converted.manifest.schemaVersion, 2);
  assert.equal(converted.manifest.legacy, true);
  assert.equal(converted.population.agents.length, 100);
  assert.equal(converted.metrics.ticks.length, 3);

  let previousSeq = 0;
  for (const event of converted.events) {
    assert.equal(validateEvent(event, { previousSeq }).seq, previousSeq + 1);
    previousSeq = event.seq;
  }
  const seqs = new Set(converted.events.map((event) => event.seq));
  for (const event of converted.events) {
    for (const cause of event.cause) assert.ok(seqs.has(cause) && cause < event.seq, `event ${event.seq} cites a real earlier cause`);
  }

  // The original file is untouched by conversion.
  const reread = JSON.parse(await fs.readFile(file, "utf8"));
  assert.equal(reread.telemetry.day30Active, session.telemetry.day30Active);

  // The recomputed summary uses one definition of "active".
  assert.ok(converted.metrics.summary.day30Active >= 0 && converted.metrics.summary.day30Active <= 100);
  assert.equal(typeof converted.metrics.summary.cleanliness.consistent, "boolean");
});

test("migrateSessionsDir writes runs, skips duplicates and survives a broken file", async () => {
  const sourceDir = await tempDir();
  const targetDir = await tempDir();
  const store = createRunStore(targetDir);
  const file = await firstSessionPath();
  if (!file) {
    await fs.writeFile(path.join(sourceDir, "bad.json"), "{ not json", "utf8");
    const only = await migrateSessionsDir(sourceDir, store);
    assert.equal(only.migrated.length, 0);
    assert.equal(only.failed.length, 1);
    return;
  }
  const session = JSON.parse(await fs.readFile(file, "utf8"));
  await fs.writeFile(path.join(sourceDir, "a.json"), JSON.stringify({ ...session, id: "legacy-a" }), "utf8");
  await fs.writeFile(path.join(sourceDir, "bad.json"), "{ not json", "utf8");

  const first = await migrateSessionsDir(sourceDir, store);
  assert.deepEqual(first.migrated, ["legacy-a"]);
  assert.equal(first.failed.length, 1, "one broken file is reported, not thrown");
  assert.match(first.failed[0].error, /JSON|Unexpected/i);

  const second = await migrateSessionsDir(sourceDir, store);
  assert.deepEqual(second.migrated, []);
  assert.deepEqual(second.skipped, ["legacy-a"], "an id that already exists is skipped, not overwritten");

  const loaded = await store.readRun("legacy-a");
  assert.equal(loaded.manifest.legacy, true);
  assert.equal(loaded.events.length > 0, true);
  assert.equal(loaded.population.agents.length, 100);
});

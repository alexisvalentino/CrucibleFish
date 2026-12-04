import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createValidationStore } from "../lib/simulation/validation-store.mjs";

test("real-result store appends aggregate-only records by run and ignores unknown personal fields", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "cf-validation-store-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const store = createValidationStore(root);
  await store.add({ id: "result-1", runId: "sim-1", result: { sampleSize: 20, signups: 4, email: "not-stored@example.test" }, score: { directionHit: true } });
  const rows = await store.listByRun("sim-1");
  assert.equal(rows.length, 1);
  assert.equal("email" in rows[0].result, false);
  assert.equal((await store.listByRun("sim-2")).length, 0);
});

test("real-result store rejects duplicate IDs and invalid run IDs", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "cf-validation-store-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const store = createValidationStore(root);
  const row = { id: "result-1", runId: "sim-1", result: {}, score: {} };
  await store.add(row);
  await assert.rejects(() => store.add(row), /already exists/i);
  await assert.rejects(() => store.listByRun("../sim-1"), /valid/i);
});

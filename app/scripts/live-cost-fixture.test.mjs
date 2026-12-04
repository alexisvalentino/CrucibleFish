import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const fixture = JSON.parse(await readFile(new URL("./fixtures/live-cost-run.json", import.meta.url), "utf8"));

test("the single recorded live M2 fixture stays under the run cap and contains no credentials", () => {
  assert.equal(fixture.id, "m2-live-20261204-retry-03ca3304");
  assert.equal(fixture.status, "complete");
  assert.equal(fixture.budget.calls, 1);
  assert.equal(fixture.budget.totalTokens, 2858);
  assert.equal(fixture.budget.costUsd, 0.0005134);
  assert.ok(fixture.budget.costUsd <= 2);
  assert.equal(fixture.evidence.length, 2);
  assert.equal(fixture.coverage.status, "insufficient");
  assert.equal(fixture.verdict.label, "Not enough signal");
  assert.doesNotMatch(JSON.stringify(fixture), /(?:sk-(?:proj-)?[A-Za-z0-9_-]{20,}|Bearer\s+\S+)/i);
});

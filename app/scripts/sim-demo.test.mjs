import assert from "node:assert/strict";
import { test } from "node:test";
import { runOfflineDemo } from "../lib/simulation/demo.mjs";

test("offline demo exposes synthetic strong, weak, price, feature, and audience sensitivities", async () => {
  const result = await runOfflineDemo();
  assert.equal(result.mode, "offline-mock");
  assert.match(result.disclaimer, /synthetic test evidence/i);
  assert.deepEqual(result.cases.map((row) => row.name), ["Strong offer", "Weak offer", "Overpriced offer", "Core feature removed", "Audience changed"]);
  assert.deepEqual(result.cases.map((row) => row.verdict), ["Go test it", "Fix this first", "Change the offer", "Fix this first", "Fix this first"]);
  assert.ok(result.cases.every((row) => row.sourceDomains.every((host) => host.endsWith(".example"))));
  assert.ok(result.cases.every((row) => row.personas > 0 && row.replicates >= 2));
  assert.equal(result.cases[1].objections.length, 1, "the same objection across segments should be consolidated");
  assert.equal(result.cases[1].objections[0].weightedShare, 1);
  assert.doesNotMatch(result.cases[1].reason, /\.\./, "verdict reason punctuation should be clean");
  const words = (value) => new Set(String(value).toLowerCase().match(/[a-z]{4,}/g) || []);
  const objections = result.cases.flatMap((row) => row.objections);
  assert.ok(objections.length > 0, "supported mock objections are visible");
  for (const objection of objections) {
    for (const source of objection.evidence) {
      const sourceWords = words(source.quote);
      assert.ok([...words(objection.text)].some((word) => sourceWords.has(word)), `${objection.text} must share a meaningful term with its exact source quote`);
    }
  }
  assert.equal(result.paidCalls, 0);
  assert.equal(result.networkCalls, 0);
});

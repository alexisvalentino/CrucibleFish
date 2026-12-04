import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createAppServer } from "../server.mjs";
import { evidenceFixture, inputFor, mockModel } from "../lib/simulation/demo.mjs";

async function listen(server) {
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  return `http://127.0.0.1:${server.address().port}`;
}

async function json(url, method = "GET", body) {
  const response = await fetch(url, {
    method,
    headers: body ? { "content-type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, body: await response.json() };
}

async function waitForStatus(base, id, status) {
  const until = Date.now() + 12_000;
  let latest;
  while (Date.now() < until) {
    latest = await json(`${base}/api/v2/runs/${id}/status`);
    if (latest.body.status === status || ["error", "cancelled"].includes(latest.body.status)) return latest.body;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`Timed out waiting for ${status}; latest status was ${latest?.body?.status}.`);
}

test("v2 API runs offline through review, report, follow-up, what-if, real results, and track record", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "cf-v2-api-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const server = createAppServer({
    runsDir: path.join(root, "runs"), sessionsDir: path.join(root, "sessions"),
    evidenceDir: path.join(root, "evidence"), validationDir: path.join(root, "validation"),
    requestJson: mockModel(), signalFetch: async () => { throw new Error("The API test must not access the network."); },
  });
  const base = await listen(server);
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const demo = await json(`${base}/api/v2/demo`);
  assert.equal(demo.status, 200);
  assert.equal(demo.body.paidCalls, 0);
  assert.equal(demo.body.networkCalls, 0);

  const started = await json(`${base}/api/v2/runs`, "POST", { brief: inputFor("strong"), evidence: evidenceFixture(), preset: "quick" });
  assert.equal(started.status, 202);
  const review = await waitForStatus(base, started.body.id, "awaiting-review");
  assert.equal(review.review.coverage.status, "enough");
  assert.equal(review.review.segments.length, 3);
  const continueReview = await json(`${base}/api/v2/runs/${started.body.id}/continue`, "POST", {
    segments: review.review.segments.map((segment) => ({ id: segment.id, name: `${segment.name} reviewed` })),
  });
  assert.equal(continueReview.status, 202);

  const complete = await waitForStatus(base, started.body.id, "complete");
  assert.equal(complete.status, "complete");
  const original = await json(`${base}/api/v2/runs/${started.body.id}`);
  assert.equal(original.body.simulation.status, "complete");
  assert.ok(original.body.simulation.segments.every((segment) => segment.name.endsWith("reviewed")));

  const followup = await json(`${base}/api/v2/runs/${started.body.id}/analyst`, "POST", { question: "Why is setup a concern?" });
  assert.equal(followup.status, 200);
  assert.ok(followup.body.citations.evidence.length);
  const firstPersona = original.body.simulation.personas[0];
  const personaAnswer = await json(`${base}/api/v2/runs/${started.body.id}/analyst`, "POST", {
    question: `Interview ${firstPersona.label} (${firstPersona.id}): what would make you try this?`,
  });
  assert.match(personaAnswer.body.text, /synthetic saved response/i);
  assert.deepEqual(personaAnswer.body.citations.personas, [firstPersona.id]);
  assert.equal((await json(`${base}/api/v2/runs/${started.body.id}/analyst`, "POST", { question: "What if the price were PHP 198?" })).body.suggestWhatIf, true);

  const whatIf = await json(`${base}/api/v2/runs/${started.body.id}/what-if`, "POST", { change: { kind: "price", value: "PHP 198 per month" } });
  assert.equal(whatIf.status, 202);
  const changedStatus = await waitForStatus(base, whatIf.body.id, "complete");
  assert.equal(changedStatus.status, "complete");
  const changed = await json(`${base}/api/v2/runs/${whatIf.body.id}`);
  assert.equal(changed.body.simulation.parentRunId, started.body.id);
  assert.equal(changed.body.simulation.input.proposedPricing, "PHP 198 per month");
  assert.ok(changed.body.comparison);

  const logged = await json(`${base}/api/v2/runs/${started.body.id}/results`, "POST", {
    testType: "landing-page", sampleSize: 100, startDate: "2026-11-01", endDate: "2026-11-07",
    source: "Experiment dashboard", exposed: 100, signups: 15, payments: 3,
    actualPrice: 99, currency: "PHP", customerName: "never persist this",
  });
  assert.equal(logged.status, 201);
  assert.equal(logged.body.result.score.priceRangeHit, true);
  assert.equal(logged.body.calibration.status, "insufficient-data");
  const storedResults = await json(`${base}/api/v2/runs/${started.body.id}/results`);
  assert.equal(storedResults.body.results.length, 1);
  assert.equal("customerName" in storedResults.body.results[0].result, false);
  const track = await json(`${base}/api/v2/track-record`);
  assert.equal(track.body.summary.loggedTests, 1);
  assert.ok(track.body.runs.some((row) => row.id === started.body.id));

  const thin = await json(`${base}/api/v2/runs`, "POST", { brief: inputFor("strong"), evidence: [], preset: "quick" });
  const thinReview = await waitForStatus(base, thin.body.id, "awaiting-review");
  assert.equal(thinReview.review.coverage.status, "insufficient");
  assert.equal((await json(`${base}/api/v2/runs/${thin.body.id}/continue`, "POST", { segments: [] })).status, 409);
  assert.equal((await json(`${base}/api/v2/runs/${thin.body.id}/continue`, "POST", { segments: [], override: true })).status, 202);
  assert.equal((await waitForStatus(base, thin.body.id, "complete")).status, "complete");
  const overridden = await json(`${base}/api/v2/runs/${thin.body.id}`);
  assert.equal(overridden.body.simulation.verdict.label, "Not enough signal");
  assert.equal(overridden.body.simulation.evidenceOverride.recorded, true);
  await new Promise((resolve) => server.close(resolve));
});

test("v2 evidence uses paid Firecrawl only after opt-in and keeps its credits on the simulation budget", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "cf-v2-firecrawl-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  let firecrawlCalls = 0;
  const server = createAppServer({
    runsDir: path.join(root, "runs"), sessionsDir: path.join(root, "sessions"),
    evidenceDir: path.join(root, "evidence"), validationDir: path.join(root, "validation"),
    firecrawlApiKey: "your_firecrawl_key_here",
    signalFetch: async () => { throw new Error("The API test must not access the network."); },
    firecrawlSearchRequest: async ({ onRequestStart, limit }) => {
      firecrawlCalls += 1;
      await onRequestStart();
      return { results: [{
        title: "Budget meal planning discussion",
        url: "https://allowed.example/meal-plans",
        markdown: "Families say weekly meal planning is hard when food prices change.",
        publishedAt: "2025-01-02",
      }], credits: 1, requestedLimit: limit };
    },
  });
  const base = await listen(server);
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const config = await json(`${base}/api/v2/config`);
  assert.equal(config.body.hasFirecrawlKey, true);
  assert.equal(config.body.firecrawlSearchCredits, 7);
  assert.equal(config.body.budgetLimits.firecrawlDayCredits, 50);
  assert.equal(config.body.budgetLimits.firecrawlMonthCredits, 1_000);

  const brief = inputFor("strong");
  const free = await json(`${base}/api/v2/evidence`, "POST", { brief, budgetRunId: "research-v2-test" });
  assert.equal(free.status, 200);
  assert.equal(firecrawlCalls, 0, "paid search is off unless the user opts in");

  const paid = await json(`${base}/api/v2/evidence`, "POST", { brief, includeWiderSearch: true, budgetRunId: "research-v2-test" });
  assert.equal(paid.status, 200);
  assert.equal(paid.body.budgetRunId, "research-v2-test");
  assert.ok(paid.body.items.some((item) => item.source === "firecrawl"));
  assert.equal(firecrawlCalls, 1);
  const repeated = await json(`${base}/api/v2/evidence`, "POST", { brief, includeWiderSearch: true, budgetRunId: "research-v2-test" });
  assert.equal(repeated.status, 200);
  assert.equal(firecrawlCalls, 1, "cached search results do not spend again for a retry or what-if");
  const ledger = JSON.parse(await fs.readFile(path.join(root, "runs", "budget-ledger.json"), "utf8"));
  assert.equal(ledger.runs["research-v2-test"].firecrawlCredits, 1);
  await new Promise((resolve) => server.close(resolve));
});

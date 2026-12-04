import "./test-env.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { createBudgetGate } from "../lib/budget/gate.mjs";

const prices = { "test-luna": { inputUsdPerMillion: 1, outputUsdPerMillion: 2 } };
const at = (date) => () => new Date(date);

test("the budget gate refuses an over-cap OpenAI request before calling the provider", async (t) => {
  const ledgerPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cf-budget-")), "ledger.json");
  t.after(() => fs.rmSync(path.dirname(ledgerPath), { recursive: true, force: true }));
  const gate = createBudgetGate({
    ledgerPath, prices, now: at("2026-12-03T04:00:00.000Z"),
    limits: { runUsd: 0.001, dayUsd: 1, monthUsd: 1, runTokens: 10000, concurrency: 2 },
  });
  let sent = 0;
  await assert.rejects(() => gate.execute({
    provider: "openai", runId: "run-1", model: "test-luna", estimatedInputTokens: 100, maxOutputTokens: 1000,
    request: async ({ onRequestStart }) => { await onRequestStart(); sent += 1; },
  }), (error) => error.code === "BUDGET_EXCEEDED" && /per-run/i.test(error.message));
  assert.equal(sent, 0);
  assert.equal((await gate.summary("run-1")).calls, 0);
});

test("the budget gate reserves input and maximum output against the per-run token cap", async (t) => {
  const ledgerPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cf-budget-")), "ledger.json");
  t.after(() => fs.rmSync(path.dirname(ledgerPath), { recursive: true, force: true }));
  const gate = createBudgetGate({ ledgerPath, prices, limits: { runUsd: 1, dayUsd: 2, monthUsd: 3, runTokens: 100 } });
  let sent = false;
  await assert.rejects(() => gate.execute({
    provider: "openai", runId: "token-run", model: "test-luna", estimatedInputTokens: 90, maxOutputTokens: 20,
    request: async () => { sent = true; },
  }), (error) => error.code === "BUDGET_EXCEEDED" && /token per-run/i.test(error.message));
  assert.equal(sent, false);
});

test("reported token usage settles spend and persists a credential-free run summary", async (t) => {
  const ledgerPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cf-budget-")), "ledger.json");
  t.after(() => fs.rmSync(path.dirname(ledgerPath), { recursive: true, force: true }));
  const now = at("2026-12-03T04:00:00.000Z");
  const gate = createBudgetGate({ ledgerPath, prices, now });
  await gate.execute({
    provider: "openai", runId: "run-2", model: "test-luna", estimatedInputTokens: 1000, maxOutputTokens: 2000,
    request: async ({ onRequestStart, onUsage }) => {
      await onRequestStart();
      await onUsage({ prompt_tokens: 1000, completion_tokens: 2000 });
      return { ok: true };
    },
  });
  const summary = await gate.summary("run-2");
  assert.equal(summary.promptTokens, 1000);
  assert.equal(summary.completionTokens, 2000);
  assert.equal(summary.calls, 1);
  assert.equal(summary.costUsd, 0.005);
  const ledger = JSON.parse(fs.readFileSync(ledgerPath, "utf8"));
  assert.doesNotMatch(JSON.stringify(ledger), /api.?key|secret|token_value/i);

  const reloaded = createBudgetGate({ ledgerPath, prices, now });
  assert.equal((await reloaded.summary("run-2")).costUsd, 0.005);
});

test("retries count against the provider rate limit and run call total", async (t) => {
  const ledgerPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cf-budget-")), "ledger.json");
  t.after(() => fs.rmSync(path.dirname(ledgerPath), { recursive: true, force: true }));
  const gate = createBudgetGate({
    ledgerPath, prices, now: at("2026-12-03T04:00:00.000Z"),
    limits: { requestsPerMinute: 2, concurrency: 2 },
  });
  let sent = 0;
  await assert.rejects(() => gate.execute({
    provider: "openai", runId: "run-3", model: "test-luna", estimatedInputTokens: 1, maxOutputTokens: 1,
    request: async ({ onRequestStart }) => {
      await onRequestStart(); sent += 1;
      await onRequestStart(); sent += 1;
      await onRequestStart(); sent += 1;
    },
  }), (error) => error.code === "BUDGET_EXCEEDED" && /rate limit/i.test(error.message));
  assert.equal(sent, 2);
  assert.equal((await gate.summary("run-3")).calls, 2);
});

test("Firecrawl credits enforce both run and monthly limits", async (t) => {
  const ledgerPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cf-budget-")), "ledger.json");
  t.after(() => fs.rmSync(path.dirname(ledgerPath), { recursive: true, force: true }));
  const gate = createBudgetGate({
    ledgerPath, prices, now: at("2026-12-03T04:00:00.000Z"),
    limits: { firecrawlRunCredits: 5, firecrawlMonthCredits: 5, concurrency: 2 },
  });
  const request = async ({ onRequestStart }) => { await onRequestStart(); return { ok: true }; };
  await gate.execute({ provider: "firecrawl", runId: "run-a", firecrawlCredits: 4, request });
  let sent = false;
  await assert.rejects(() => gate.execute({ provider: "firecrawl", runId: "run-b", firecrawlCredits: 2, request: async (hooks) => { sent = true; return request(hooks); } }),
    (error) => error.code === "BUDGET_EXCEEDED" && /monthly Firecrawl/i.test(error.message));
  assert.equal(sent, false);
  assert.equal((await gate.summary("run-a")).firecrawlCredits, 4);
});

test("daily Firecrawl credits apply across runs and reset on the next UTC day", async (t) => {
  const ledgerPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cf-budget-")), "ledger.json");
  t.after(() => fs.rmSync(path.dirname(ledgerPath), { recursive: true, force: true }));
  let current = "2026-12-03T23:59:00.000Z";
  const gate = createBudgetGate({
    ledgerPath, prices, now: () => new Date(current),
    limits: { firecrawlRunCredits: 10, firecrawlDayCredits: 5, firecrawlMonthCredits: 30 },
  });
  const request = async ({ onRequestStart }) => { await onRequestStart(); return { ok: true }; };
  await gate.execute({ provider: "firecrawl", runId: "fire-day-1", firecrawlCredits: 4, request });
  let sent = false;
  await assert.rejects(() => gate.execute({
    provider: "firecrawl", runId: "fire-day-2", firecrawlCredits: 2,
    request: async (hooks) => { sent = true; return request(hooks); },
  }), (error) => error.code === "BUDGET_EXCEEDED" && /daily Firecrawl/i.test(error.message));
  assert.equal(sent, false, "the daily credit limit is checked before a provider request");
  current = "2026-12-04T00:00:00.000Z";
  await gate.execute({ provider: "firecrawl", runId: "fire-day-3", firecrawlCredits: 2, request });
  const summary = await gate.summary("fire-day-3");
  assert.equal(summary.firecrawlCredits, 2);
  assert.equal(summary.limits.firecrawlDayCredits, 5);
});

test("daily OpenAI spend applies across separate run ids", async (t) => {
  const ledgerPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cf-budget-")), "ledger.json");
  t.after(() => fs.rmSync(path.dirname(ledgerPath), { recursive: true, force: true }));
  const gate = createBudgetGate({
    ledgerPath, prices, now: at("2026-12-03T04:00:00.000Z"),
    limits: { runUsd: 1, dayUsd: 0.0015, monthUsd: 1, concurrency: 2 },
  });
  const request = async ({ onRequestStart, onUsage }) => {
    await onRequestStart();
    await onUsage({ prompt_tokens: 1000, completion_tokens: 0 });
  };
  await gate.execute({ provider: "openai", runId: "day-run-1", model: "test-luna", estimatedInputTokens: 1000, request });
  let sent = false;
  await assert.rejects(() => gate.execute({
    provider: "openai", runId: "day-run-2", model: "test-luna", estimatedInputTokens: 1000,
    request: async (hooks) => { sent = true; return request(hooks); },
  }), (error) => error.code === "BUDGET_EXCEEDED" && /daily/i.test(error.message));
  assert.equal(sent, false);
});

test("monthly OpenAI spend applies across days and Firecrawl has a per-run credit cap", async (t) => {
  const ledgerPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cf-budget-")), "ledger.json");
  t.after(() => fs.rmSync(path.dirname(ledgerPath), { recursive: true, force: true }));
  let current = "2026-12-03T04:00:00.000Z";
  const now = () => new Date(current);
  const gate = createBudgetGate({ ledgerPath, prices, now, limits: { runUsd: 1, dayUsd: 1, monthUsd: 0.0015, firecrawlRunCredits: 5, firecrawlMonthCredits: 30 } });
  await gate.execute({
    provider: "openai", runId: "month-1", model: "test-luna", estimatedInputTokens: 1000,
    request: async ({ onRequestStart, onUsage }) => { await onRequestStart(); await onUsage({ prompt_tokens: 1000 }); },
  });
  current = "2026-12-04T04:00:00.000Z";
  let sent = false;
  await assert.rejects(() => gate.execute({
    provider: "openai", runId: "month-2", model: "test-luna", estimatedInputTokens: 1000,
    request: async () => { sent = true; },
  }), (error) => error.code === "BUDGET_EXCEEDED" && /monthly/i.test(error.message));
  await assert.rejects(() => gate.execute({
    provider: "firecrawl", runId: "firecrawl-run", firecrawlCredits: 6,
    request: async () => { sent = true; },
  }), (error) => error.code === "BUDGET_EXCEEDED" && /per-run Firecrawl/i.test(error.message));
  assert.equal(sent, false);
});

test("provider concurrency is reserved before either request can start", async (t) => {
  const ledgerPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cf-budget-")), "ledger.json");
  t.after(() => fs.rmSync(path.dirname(ledgerPath), { recursive: true, force: true }));
  const gate = createBudgetGate({ ledgerPath, prices, limits: { concurrency: 1 } });
  let started;
  const didStart = new Promise((resolve) => { started = resolve; });
  let finish;
  const hold = new Promise((resolve) => { finish = resolve; });
  const first = gate.execute({
    provider: "openai", runId: "concurrent-1", model: "test-luna", estimatedInputTokens: 1,
    request: async ({ onRequestStart }) => { await onRequestStart(); started(); await hold; },
  });
  await didStart;
  let sent = false;
  await assert.rejects(() => gate.execute({
    provider: "openai", runId: "concurrent-2", model: "test-luna", estimatedInputTokens: 1,
    request: async () => { sent = true; },
  }), (error) => error.code === "BUDGET_EXCEEDED" && /concurrency/i.test(error.message));
  assert.equal(sent, false);
  finish();
  await first;
});

test("separate gate instances sharing a ledger observe the same in-flight reservation", async (t) => {
  const ledgerPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cf-budget-")), "ledger.json");
  t.after(() => fs.rmSync(path.dirname(ledgerPath), { recursive: true, force: true }));
  const firstGate = createBudgetGate({ ledgerPath, prices, limits: { concurrency: 1 } });
  const secondGate = createBudgetGate({ ledgerPath, prices, limits: { concurrency: 1 } });
  let started;
  const didStart = new Promise((resolve) => { started = resolve; });
  let finish;
  const hold = new Promise((resolve) => { finish = resolve; });
  const first = firstGate.execute({
    provider: "openai", runId: "shared-1", model: "test-luna", estimatedInputTokens: 1,
    request: async ({ onRequestStart }) => { await onRequestStart(); started(); await hold; },
  });
  await didStart;
  let sent = false;
  await assert.rejects(() => secondGate.execute({
    provider: "openai", runId: "shared-2", model: "test-luna", estimatedInputTokens: 1,
    request: async ({ onRequestStart }) => { await onRequestStart(); sent = true; },
  }), (error) => error.code === "BUDGET_EXCEEDED" && /concurrency/i.test(error.message));
  assert.equal(sent, false);
  finish();
  await first;
  assert.equal((await secondGate.summary("shared-1")).calls, 1, "a fresh read sees the other gate's settlement");
});

import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { DEFAULT_JOB_MODELS, MODEL_PRICE_TABLE } from "./model-prices.mjs";

export const DEFAULT_BUDGET_LIMITS = Object.freeze({
  runUsd: 2,
  dayUsd: 6,
  monthUsd: 60,
  runTokens: 5_000_000,
  firecrawlRunCredits: 10,
  firecrawlDayCredits: 50,
  firecrawlMonthCredits: 1_000,
  requestsPerMinute: 30,
  firecrawlRequestsPerMinute: 10,
  concurrency: 2,
  reservationTtlMs: 10 * 60_000,
});

// Upgrade the former product defaults (10/day and 30/month) when they are
// still present in runtime config. Lower custom limits remain in force, and
// the new values are hard ceilings for higher overrides.
export function resolveFirecrawlCreditLimit(raw, { legacyDefault, cap }) {
  const text = String(raw ?? "").trim();
  if (!text) return cap;
  const value = Number(text);
  if (!Number.isFinite(value) || value < 0 || value === legacyDefault) return cap;
  return Math.min(value, cap);
}

const round = (value, digits = 8) => Number(Number(value || 0).toFixed(digits));
const safeNumber = (value, fallback) => Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : fallback;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function processIsAlive(pid) {
  if (!Number.isSafeInteger(Number(pid)) || Number(pid) < 1) return false;
  try { process.kill(Number(pid), 0); return true; }
  catch (error) { return error.code === "EPERM"; }
}
const tokenPair = (usage = {}) => ({
  input: Math.max(0, Math.round(Number(usage.input_tokens ?? usage.prompt_tokens ?? usage.inputTokens ?? 0) || 0)),
  output: Math.max(0, Math.round(Number(usage.output_tokens ?? usage.completion_tokens ?? usage.outputTokens ?? 0) || 0)),
  cachedInput: Math.max(0, Math.round(Number(usage.input_tokens_details?.cached_tokens ?? usage.prompt_tokens_details?.cached_tokens ?? usage.cached_input_tokens ?? 0) || 0)),
});

export function calculateModelCost(model, { inputTokens = 0, outputTokens = 0, cachedInputTokens = 0 } = {}, prices = MODEL_PRICE_TABLE) {
  const price = prices?.[String(model || "")];
  if (!price) return null;
  const input = Math.max(0, Number(inputTokens) || 0);
  const output = Math.max(0, Number(outputTokens) || 0);
  const cached = Math.min(input, Math.max(0, Number(cachedInputTokens) || 0));
  const normalInput = input - cached;
  return round((normalInput * price.inputUsdPerMillion + cached * (price.cachedInputUsdPerMillion ?? price.inputUsdPerMillion) + output * price.outputUsdPerMillion) / 1_000_000);
}

export class BudgetLimitError extends Error {
  constructor(message, detail = {}) {
    super(message);
    this.name = "BudgetLimitError";
    this.code = "BUDGET_EXCEEDED";
    this.status = 429;
    Object.assign(this, detail);
  }
}

function initialLedger() {
  return { version: 1, runs: {}, days: {}, months: {}, reservations: {}, attempts: [] };
}

export function createBudgetGate({
  ledgerPath = "",
  limits: limitOverrides = {},
  prices = MODEL_PRICE_TABLE,
  jobModels = DEFAULT_JOB_MODELS,
  now = () => new Date(),
  allowUnpricedModels = false,
} = {}) {
  const limits = Object.freeze({ ...DEFAULT_BUDGET_LIMITS, ...limitOverrides });
  let ledger = null;
  let lock = Promise.resolve();

  async function acquireLedgerLock() {
    if (!ledgerPath) return async () => {};
    const lockPath = ledgerPath + ".lock";
    await fs.mkdir(path.dirname(ledgerPath), { recursive: true });
    const startedAt = Date.now();
    const token = randomUUID();
    while (true) {
      let handle;
      try {
        handle = await fs.open(lockPath, "wx");
        await handle.writeFile(JSON.stringify({ pid: process.pid, token, createdAt: Date.now() }), "utf8");
        await handle.close();
        return async () => {
          try {
            const owner = JSON.parse(await fs.readFile(lockPath, "utf8"));
            if (owner.token === token) await fs.unlink(lockPath);
          } catch { /* a stale owner will be reclaimed by the next process */ }
        };
      } catch (error) {
        await handle?.close().catch(() => {});
        if (error.code !== "EEXIST") throw error;
        let owner = null;
        let modifiedAt = 0;
        try {
          owner = JSON.parse(await fs.readFile(lockPath, "utf8"));
          modifiedAt = (await fs.stat(lockPath)).mtimeMs;
        } catch { /* another process may still be creating the lock metadata */ }
        const ownerIsDead = owner?.pid && !processIsAlive(Number(owner.pid));
        const staleMalformedLock = !owner && modifiedAt > 0 && Date.now() - modifiedAt > 30_000;
        if (ownerIsDead || staleMalformedLock) {
          await fs.unlink(lockPath).catch(() => {});
          continue;
        }
        if (Date.now() - startedAt > 30_000) {
          const busy = new Error("The shared budget ledger is locked by another process. No provider call was made; retry shortly.");
          busy.code = "BUDGET_LOCKED";
          busy.status = 503;
          throw busy;
        }
        await pause(20);
      }
    }
  }

  async function refreshLedger() {
    if (!ledgerPath) {
      ledger ||= initialLedger();
      return;
    }
    try {
      ledger = JSON.parse(await fs.readFile(ledgerPath, "utf8"));
    } catch (error) {
      if (error.code === "ENOENT" && !ledger) ledger = initialLedger();
      else if (error.code === "ENOENT") return;
      else {
        const blocked = new Error("The shared budget ledger is unreadable. Repair it before making paid provider calls.");
        blocked.code = "BUDGET_LEDGER_UNREADABLE";
        blocked.status = 503;
        throw blocked;
      }
    }
    ledger.runs ||= {}; ledger.days ||= {}; ledger.months ||= {}; ledger.reservations ||= {}; ledger.attempts ||= [];
  }

  const exclusive = async (fn) => {
    let release;
    const previous = lock;
    lock = new Promise((resolve) => { release = resolve; });
    await previous;
    let releaseFileLock;
    try {
      releaseFileLock = await acquireLedgerLock();
      await refreshLedger();
      return await fn();
    } finally {
      await releaseFileLock?.();
      release();
    }
  };

  const dateParts = () => {
    const date = now();
    const iso = (date instanceof Date ? date : new Date(date)).toISOString();
    return { day: iso.slice(0, 10), month: iso.slice(0, 7), time: Date.parse(iso) };
  };

  const save = async () => {
    if (!ledgerPath) return;
    await fs.mkdir(path.dirname(ledgerPath), { recursive: true });
    const tmp = `${ledgerPath}.${process.pid}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(ledger), "utf8");
    await fs.rename(tmp, ledgerPath);
  };

  const usageFor = (runId) => ledger.runs[runId] || {
    runId, calls: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0,
    costUsd: 0, estimatedCostUsd: 0, firecrawlCredits: 0, costSource: "none", byModel: {},
  };

  const chargeAbandonedReservation = (row) => {
    if (!row.started) return;
    const run = usageFor(row.runId);
    const calls = Math.max(1, Number(row.attempts) || 1);
    run.calls += calls;
    run.costUsd = round(run.costUsd + (Number(row.reservedUsd) || 0));
    run.estimatedCostUsd = round(run.estimatedCostUsd + (Number(row.reservedUsd) || 0));
    run.costSource = run.costSource === "none" ? "conservative-estimate" : "mixed";
    if (row.provider === "openai") {
      const promptTokens = Number(row.reservedInputTokens) || 0;
      const completionTokens = Number(row.reservedOutputTokens) || 0;
      run.promptTokens += promptTokens;
      run.completionTokens += completionTokens;
      run.totalTokens += Number(row.reservedTokens) || 0;
      if (row.model) {
        const item = run.byModel[row.model] || { calls: 0, inputTokens: 0, outputTokens: 0, costUsd: 0 };
        item.calls += calls;
        item.inputTokens += promptTokens;
        item.outputTokens += completionTokens;
        item.costUsd = round(item.costUsd + (Number(row.reservedUsd) || 0));
        run.byModel[row.model] = item;
      }
      ledger.days[row.day] ||= { openaiUsd: 0 };
      ledger.months[row.month] ||= { openaiUsd: 0, firecrawlCredits: 0 };
      ledger.days[row.day].openaiUsd = round(ledger.days[row.day].openaiUsd + (Number(row.reservedUsd) || 0));
      ledger.months[row.month].openaiUsd = round(ledger.months[row.month].openaiUsd + (Number(row.reservedUsd) || 0));
    } else if (row.provider === "firecrawl") {
      run.firecrawlCredits += Number(row.reservedCredits) || 0;
      ledger.days[row.day] ||= { openaiUsd: 0, firecrawlCredits: 0 };
      ledger.days[row.day].firecrawlCredits = round((Number(ledger.days[row.day].firecrawlCredits) || 0) + (Number(row.reservedCredits) || 0));
      ledger.months[row.month] ||= { openaiUsd: 0, firecrawlCredits: 0 };
      ledger.months[row.month].firecrawlCredits += Number(row.reservedCredits) || 0;
    }
    ledger.runs[row.runId] = run;
  };

  const prune = (time) => {
    const ttl = safeNumber(limits.reservationTtlMs, DEFAULT_BUDGET_LIMITS.reservationTtlMs);
    for (const [id, row] of Object.entries(ledger.reservations)) {
      if (time - row.createdAt > ttl) {
        chargeAbandonedReservation(row);
        delete ledger.reservations[id];
      }
    }
    ledger.attempts = ledger.attempts.filter((entry) => time - entry.at < 60_000);
  };

  const activeReservations = (predicate) => Object.values(ledger.reservations).filter(predicate);
  const totalReserved = (field, predicate) => activeReservations(predicate).reduce((sum, row) => sum + (Number(row[field]) || 0), 0);

  const violationFor = (row, { day, month }) => {
    const run = usageFor(row.runId);
    const otherReserved = (field, predicate) => totalReserved(field, (entry) => entry.id !== row.id && predicate(entry));
    const runReservedUsd = otherReserved("reservedUsd", (entry) => entry.runId === row.runId);
    const runReservedTokens = otherReserved("reservedTokens", (entry) => entry.runId === row.runId);
    const dayUsd = Number(ledger.days[day]?.openaiUsd) || 0;
    const dayReservedUsd = otherReserved("reservedUsd", (entry) => entry.provider === "openai" && entry.day === day);
    const monthUsd = Number(ledger.months[month]?.openaiUsd) || 0;
    const monthReservedUsd = otherReserved("reservedUsd", (entry) => entry.provider === "openai" && entry.month === month);
    const dayCredits = Number(ledger.days[day]?.firecrawlCredits) || 0;
    const dayReservedCredits = otherReserved("reservedCredits", (entry) => entry.provider === "firecrawl" && entry.day === day);
    const monthCredits = Number(ledger.months[month]?.firecrawlCredits) || 0;
    const monthReservedCredits = otherReserved("reservedCredits", (entry) => entry.provider === "firecrawl" && entry.month === month);
    const runReservedCredits = otherReserved("reservedCredits", (entry) => entry.runId === row.runId && entry.provider === "firecrawl");
    const inFlight = activeReservations((entry) => entry.id !== row.id && entry.provider === row.provider).length;

    if (inFlight >= safeNumber(limits.concurrency, DEFAULT_BUDGET_LIMITS.concurrency)) return `The ${row.provider} concurrency limit is busy. Wait for another request to finish.`;
    if (row.provider === "openai") {
      if (run.costUsd + runReservedUsd + row.reservedUsd > safeNumber(limits.runUsd, DEFAULT_BUDGET_LIMITS.runUsd) + 1e-12) return `This request would exceed the US$${limits.runUsd} per-run OpenAI cap. No provider call was made.`;
      if (dayUsd + dayReservedUsd + row.reservedUsd > safeNumber(limits.dayUsd, DEFAULT_BUDGET_LIMITS.dayUsd) + 1e-12) return `This request would exceed the US$${limits.dayUsd} daily OpenAI cap. No provider call was made.`;
      if (monthUsd + monthReservedUsd + row.reservedUsd > safeNumber(limits.monthUsd, DEFAULT_BUDGET_LIMITS.monthUsd) + 1e-12) return `This request would exceed the US$${limits.monthUsd} monthly OpenAI cap. No provider call was made.`;
      if (run.totalTokens + runReservedTokens + row.reservedTokens > safeNumber(limits.runTokens, DEFAULT_BUDGET_LIMITS.runTokens)) return `This request would exceed the ${limits.runTokens.toLocaleString()} token per-run OpenAI cap. No provider call was made.`;
    } else if (row.provider === "firecrawl") {
      if (run.firecrawlCredits + runReservedCredits + row.reservedCredits > safeNumber(limits.firecrawlRunCredits, DEFAULT_BUDGET_LIMITS.firecrawlRunCredits)) return `This request would exceed the ${limits.firecrawlRunCredits}-credit per-run Firecrawl cap. No provider call was made.`;
      if (dayCredits + dayReservedCredits + row.reservedCredits > safeNumber(limits.firecrawlDayCredits, DEFAULT_BUDGET_LIMITS.firecrawlDayCredits)) return `This request would exceed the daily Firecrawl cap of ${limits.firecrawlDayCredits} credits. No provider call was made.`;
      if (monthCredits + monthReservedCredits + row.reservedCredits > safeNumber(limits.firecrawlMonthCredits, DEFAULT_BUDGET_LIMITS.firecrawlMonthCredits)) return `This request would exceed the monthly Firecrawl cap of ${limits.firecrawlMonthCredits} credits. No provider call was made.`;
    }
    return "";
  };

  const rateLimitFor = (provider) => provider === "firecrawl"
    ? safeNumber(limits.firecrawlRequestsPerMinute, DEFAULT_BUDGET_LIMITS.firecrawlRequestsPerMinute)
    : safeNumber(limits.requestsPerMinute, DEFAULT_BUDGET_LIMITS.requestsPerMinute);

  const settledLimitViolation = (runId, provider, { day, month }) => {
    const run = usageFor(runId);
    if (provider === "openai") {
      const daily = Number(ledger.days[day]?.openaiUsd) || 0;
      const monthly = Number(ledger.months[month]?.openaiUsd) || 0;
      if (run.costUsd > safeNumber(limits.runUsd, DEFAULT_BUDGET_LIMITS.runUsd) + 1e-12) return `The US$${limits.runUsd} per-run OpenAI cap was exceeded by reported usage.`;
      if (daily > safeNumber(limits.dayUsd, DEFAULT_BUDGET_LIMITS.dayUsd) + 1e-12) return `The US$${limits.dayUsd} daily OpenAI cap was exceeded by reported usage.`;
      if (monthly > safeNumber(limits.monthUsd, DEFAULT_BUDGET_LIMITS.monthUsd) + 1e-12) return `The US$${limits.monthUsd} monthly OpenAI cap was exceeded by reported usage.`;
      if (run.totalTokens > safeNumber(limits.runTokens, DEFAULT_BUDGET_LIMITS.runTokens)) return `The ${limits.runTokens.toLocaleString()} token per-run OpenAI cap was exceeded by reported usage.`;
    } else if (provider === "firecrawl") {
      const daily = Number(ledger.days[day]?.firecrawlCredits) || 0;
      const monthly = Number(ledger.months[month]?.firecrawlCredits) || 0;
      if (run.firecrawlCredits > safeNumber(limits.firecrawlRunCredits, DEFAULT_BUDGET_LIMITS.firecrawlRunCredits)) return `The ${limits.firecrawlRunCredits}-credit per-run Firecrawl cap was exceeded.`;
      if (daily > safeNumber(limits.firecrawlDayCredits, DEFAULT_BUDGET_LIMITS.firecrawlDayCredits)) return `The daily Firecrawl cap of ${limits.firecrawlDayCredits} credits was exceeded.`;
      if (monthly > safeNumber(limits.firecrawlMonthCredits, DEFAULT_BUDGET_LIMITS.firecrawlMonthCredits)) return `The monthly Firecrawl cap of ${limits.firecrawlMonthCredits} credits was exceeded.`;
    }
    return "";
  };

  async function execute({
    provider, runId = "unscoped", model = "", job = "", estimatedInputTokens = 0,
    maxOutputTokens = 0, firecrawlCredits = 0, fixedCostUsd = 0, request,
  } = {}) {
    if (!["openai", "firecrawl"].includes(provider)) throw new Error("Budget gate received an unknown provider.");
    if (typeof request !== "function") throw new Error("Budget gate needs a provider request callback.");
    const id = String(runId || "unscoped");
    const chosenModel = String(model || jobModels[job] || "");
    const input = Math.max(0, Math.ceil(Number(estimatedInputTokens) || 0));
    const output = Math.max(0, Math.ceil(Number(maxOutputTokens) || 0));
    const estimate = provider === "openai" ? calculateModelCost(chosenModel, { inputTokens: input, outputTokens: output }, prices) : 0;
    if (provider === "openai" && estimate === null && !allowUnpricedModels) {
      throw new BudgetLimitError(`The model “${chosenModel || "(not set)"}” has no price row. Add its current rates to app/lib/budget/model-prices.mjs before using it.`);
    }
    const estimatedCost = round((estimate ?? 0) + Math.max(0, Number(fixedCostUsd) || 0));
    const credits = provider === "firecrawl" ? Math.max(0, Math.ceil(Number(firecrawlCredits) || 0)) : 0;
    const reservationId = `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    let attempts = 0;
    let sent = false;
    let reportedUsage = null;
    let providerError = null;

    await exclusive(async () => {
      const parts = dateParts();
      prune(parts.time);
      const row = {
        id: reservationId, runId: id, provider, model: chosenModel, job,
        day: parts.day, month: parts.month, createdAt: parts.time,
        reservedUsd: estimatedCost, reservedTokens: input + output, reservedCredits: credits,
        reservedInputTokens: input, reservedOutputTokens: output, attempts: 0, started: false,
      };
      const violation = violationFor(row, parts);
      if (violation) throw new BudgetLimitError(violation, { runId: id, provider });
      ledger.reservations[reservationId] = row;
      await save();
    });

    const onRequestStart = async () => exclusive(async () => {
      const parts = dateParts();
      prune(parts.time);
      const row = ledger.reservations[reservationId];
      if (!row) throw new BudgetLimitError("The provider budget reservation expired. Start a new request.", { runId: id, provider });
      const recent = ledger.attempts.filter((entry) => entry.provider === provider && parts.time - entry.at < 60_000).length;
      if (recent >= rateLimitFor(provider)) throw new BudgetLimitError(`The ${provider} request rate limit was reached (${rateLimitFor(provider)} per minute). No provider call was made.`, { runId: id, provider });
      if (attempts > 0) {
        row.reservedUsd += estimatedCost;
        row.reservedTokens += input + output;
        row.reservedCredits += credits;
        const violation = violationFor(row, parts);
        if (violation) {
          row.reservedUsd -= estimatedCost;
          row.reservedTokens -= input + output;
          row.reservedCredits -= credits;
          throw new BudgetLimitError(violation, { runId: id, provider });
        }
      }
      attempts += 1;
      row.attempts = attempts;
      row.started = true;
      sent = true;
      ledger.attempts.push({ provider, at: parts.time });
      await save();
    });

    const onUsage = async (usage) => { reportedUsage = tokenPair(usage); };
    let result;
    try { result = await request({ onRequestStart, onUsage }); }
    catch (error) { providerError = error; }

    let actualCost = 0;
    let actualTokens = 0;
    let promptTokens = 0;
    let completionTokens = 0;
    let costSource = "none";
    if (sent && provider === "openai") {
      if (reportedUsage) {
        promptTokens = reportedUsage.input;
        completionTokens = reportedUsage.output;
        actualTokens = promptTokens + completionTokens;
        actualCost = (calculateModelCost(chosenModel, {
          inputTokens: reportedUsage.input,
          outputTokens: reportedUsage.output,
          cachedInputTokens: reportedUsage.cachedInput,
        }, prices) ?? 0) + Math.max(0, Number(fixedCostUsd) || 0) * Math.max(attempts, 1);
        costSource = "provider-usage";
      } else {
        actualTokens = (input + output) * Math.max(attempts, 1);
        actualCost = estimatedCost * Math.max(attempts, 1);
        promptTokens = input * Math.max(attempts, 1);
        completionTokens = output * Math.max(attempts, 1);
        costSource = "conservative-estimate";
      }
    }
    const reportedCredits = Number(result?.credits);
    const actualCredits = sent && provider === "firecrawl"
      ? Math.max(0, Math.ceil(Number.isFinite(reportedCredits) ? reportedCredits : credits * Math.max(attempts, 1)))
      : 0;

    let settlementViolation = "";
    await exclusive(async () => {
      const parts = dateParts();
      prune(parts.time);
      delete ledger.reservations[reservationId];
      const run = usageFor(id);
      run.calls += attempts;
      run.promptTokens += promptTokens;
      run.completionTokens += completionTokens;
      run.totalTokens += actualTokens;
      run.costUsd = round(run.costUsd + actualCost);
      run.estimatedCostUsd = round(run.estimatedCostUsd + estimatedCost * Math.max(attempts, sent ? 1 : 0));
      run.firecrawlCredits += actualCredits;
      run.costSource = run.costSource === "none" ? costSource : run.costSource === costSource ? costSource : "mixed";
      if (chosenModel && provider === "openai" && sent) {
        const modelUsage = run.byModel[chosenModel] || { calls: 0, inputTokens: 0, outputTokens: 0, costUsd: 0 };
        modelUsage.calls += attempts;
        modelUsage.inputTokens += promptTokens;
        modelUsage.outputTokens += completionTokens;
        modelUsage.costUsd = round(modelUsage.costUsd + actualCost);
        run.byModel[chosenModel] = modelUsage;
      }
      ledger.runs[id] = run;
      if (provider === "openai" && sent) {
        ledger.days[parts.day] ||= { openaiUsd: 0 };
        ledger.months[parts.month] ||= { openaiUsd: 0, firecrawlCredits: 0 };
        ledger.days[parts.day].openaiUsd = round(ledger.days[parts.day].openaiUsd + actualCost);
        ledger.months[parts.month].openaiUsd = round(ledger.months[parts.month].openaiUsd + actualCost);
      }
      if (provider === "firecrawl" && sent) {
        ledger.days[parts.day] ||= { openaiUsd: 0, firecrawlCredits: 0 };
        ledger.months[parts.month] ||= { openaiUsd: 0, firecrawlCredits: 0 };
        ledger.days[parts.day].firecrawlCredits = round((Number(ledger.days[parts.day].firecrawlCredits) || 0) + actualCredits);
        ledger.months[parts.month].firecrawlCredits += actualCredits;
      }
      settlementViolation = settledLimitViolation(id, provider, parts);
      await save();
    });

    if (providerError) throw providerError;
    if (settlementViolation) throw new BudgetLimitError(`Provider usage exceeded a configured limit after settlement: ${settlementViolation}`, { runId: id, provider });
    return result;
  }

  async function summary(runId) {
    return exclusive(async () => {
      const parts = dateParts();
      prune(parts.time);
      await save();
      const id = String(runId || "unscoped");
      const run = usageFor(id);
      return {
        ...run,
        limits: {
          runUsd: limits.runUsd, dayUsd: limits.dayUsd, monthUsd: limits.monthUsd,
          runTokens: limits.runTokens,
          firecrawlRunCredits: limits.firecrawlRunCredits,
          firecrawlDayCredits: limits.firecrawlDayCredits,
          firecrawlMonthCredits: limits.firecrawlMonthCredits,
        },
      };
    });
  }

  function estimate({ model = "", inputTokens = 0, outputTokens = 0 } = {}) {
    return calculateModelCost(model, { inputTokens, outputTokens }, prices);
  }

  return Object.freeze({ execute, summary, estimate, limits, prices, jobModels });
}

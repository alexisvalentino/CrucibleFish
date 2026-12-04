import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { env as appEnv, REPO_ROOT } from "../lib/env.mjs";
import { requestJson } from "../lib/openai.mjs";
import { createBudgetGate, resolveFirecrawlCreditLimit } from "../lib/budget/gate.mjs";
import { DEFAULT_JOB_MODELS } from "../lib/budget/model-prices.mjs";
import { createRunStore } from "../lib/runstore.mjs";
import { requestOpenAIWebSearch, openAIWebSearchAvailable } from "../lib/openai.mjs";
import { collectForBrief, connectorsForBrief } from "../lib/signals/collect.mjs";
import { runConnector } from "../lib/signals/connectors/contract.mjs";
import * as wayback from "../lib/signals/connectors/wayback.mjs";
import { buildQueryPlan } from "../lib/signals/queryplan.mjs";
import { createEvidenceStore } from "../lib/signals/store.mjs";
import { createFirecrawlSearchConnector, meta as firecrawlConnectorMeta, requestFirecrawlSearch } from "../lib/signals/connectors/firecrawl.mjs";
import { createConnectorRateGate } from "../lib/signals/connectors/rate-gate.mjs";
import { createSearchConnector, meta as webSearchConnectorMeta } from "../lib/signals/connectors/websearch.mjs";
import { createGuardedFetch } from "../lib/signals/safety.mjs";
import { scrubText } from "../lib/signals/scrub.mjs";
import { estimatedFirecrawlCredits, planEvidenceSearches } from "../lib/simulation/sources.mjs";
import { resolveSimulationPreset } from "../lib/simulation/presets.mjs";
import { runSimulation } from "../lib/simulation/run.mjs";

export function parseSimulationArgs(argv) {
  const options = { file: "", preset: "standard", cutoff: "", seed: 1, runId: "" };
  for (const item of argv) {
    if (item.startsWith("--preset=")) options.preset = item.slice(9);
    else if (item.startsWith("--cutoff=")) options.cutoff = item.slice(9);
    else if (item.startsWith("--seed=")) options.seed = Number(item.slice(7)) || 1;
    else if (item.startsWith("--run-id=")) {
      options.runId = item.slice(9);
      if (!options.runId) throw new Error("Simulation run ID cannot be empty.");
    }
    else if (!options.file) options.file = item;
    else throw new Error(`Unexpected argument: ${item}`);
  }
  if (!options.file || options.file.startsWith("--")) throw new Error("Usage: npm run sim -- idea.json [--preset=quick|standard|deep] [--cutoff=YYYY-MM-DD] [--seed=1] [--run-id=id]");
  if (options.runId && !/^[a-zA-Z0-9-]{1,80}$/.test(options.runId)) throw new Error("Simulation run ID must use 1–80 letters, numbers, or hyphens.");
  return options;
}

export function buildSimulationCollectionCacheKey({ cutoff, queryPlan, providerMode, presetName, providerLimit }) {
  return [
    "sim-collection-v3", providerMode, presetName, providerLimit, cutoff,
    queryPlan.start || "", queryPlan.end || "", queryPlan.search, queryPlan.audience,
    queryPlan.geography, queryPlan.storefront, queryPlan.articles.join(","),
  ].join(":");
}

export function collectHistoricalEvidence({ cutoff, items, fetch, cache, connectorRateGate, now = Date.now } = {}) {
  if (!cutoff) return Promise.resolve(null);
  return runConnector(wayback, { cutoff, items }, { fetch, cache, connectorRateGate, now });
}

function limitFromEnv(name, fallback) {
  const configured = String(process.env[name] || appEnv(name) || "").trim();
  const value = Number(configured);
  return configured && Number.isFinite(value) && value >= 0 ? value : fallback;
}

function configuredValue(name) {
  return String(process.env[name] || appEnv(name) || "").trim();
}

export async function main(argv = process.argv.slice(2)) {
  const args = parseSimulationArgs(argv);
  const file = path.resolve(process.cwd(), args.file);
  const brief = JSON.parse(await fs.readFile(file, "utf8"));
  const apiKey = configuredValue("OPENAI_API_KEY");
  if (!apiKey) throw new Error("Set OPENAI_API_KEY in runtime configuration before starting the paid simulation.");
  const runsDir = path.join(REPO_ROOT, "data", "runs");
  const cache = createEvidenceStore({ rootDir: path.join(REPO_ROOT, "data", "evidence", "simulation-cache"), ttlMinutes: 7 * 24 * 60 });
  const gate = createBudgetGate({
    ledgerPath: path.join(runsDir, "budget-ledger.json"),
    limits: {
      runUsd: limitFromEnv("RUN_COST_CAP_USD", 2),
      dayUsd: limitFromEnv("OPENAI_DAILY_CAP_USD", 6),
      monthUsd: limitFromEnv("OPENAI_MONTHLY_CAP_USD", 60),
      runTokens: limitFromEnv("OPENAI_RUN_TOKEN_CAP", 5_000_000),
      firecrawlRunCredits: limitFromEnv("FIRECRAWL_RUN_CREDIT_CAP", 10),
      firecrawlDayCredits: resolveFirecrawlCreditLimit(process.env.FIRECRAWL_DAILY_CREDIT_CAP || appEnv("FIRECRAWL_DAILY_CREDIT_CAP"), { legacyDefault: 10, cap: 50 }),
      firecrawlMonthCredits: resolveFirecrawlCreditLimit(process.env.FIRECRAWL_MONTHLY_CREDIT_CAP || appEnv("FIRECRAWL_MONTHLY_CREDIT_CAP"), { legacyDefault: 30, cap: 1_000 }),
      requestsPerMinute: limitFromEnv("OPENAI_REQUESTS_PER_MINUTE", 30),
      firecrawlRequestsPerMinute: limitFromEnv("FIRECRAWL_REQUESTS_PER_MINUTE", 10),
      concurrency: limitFromEnv("PROVIDER_CONCURRENCY", 2),
    },
  });
  const models = Object.fromEntries(Object.keys(DEFAULT_JOB_MODELS).map((job) => {
    const envName = `OPENAI_MODEL_${job.replace(/[A-Z]/g, (letter) => `_${letter}`).toUpperCase()}`;
    return [job, configuredValue(envName) || DEFAULT_JOB_MODELS[job]];
  }));
  const settings = {
    apiKey, baseUrl: configuredValue("OPENAI_BASE_URL") || "https://api.openai.com/v1",
    model: models.report, fastModel: models.swarm, models,
  };
  const firecrawlApiKey = configuredValue("FIRECRAWL_API_KEY");
  const runStore = createRunStore(runsDir);
  const signalFetch = createGuardedFetch();
  const connectorRateGate = createConnectorRateGate();
  const plan = resolveSimulationPreset(args.preset);
  const firecrawlWillRun = Boolean(firecrawlApiKey && plan.firecrawlResults > 0);
  const useOpenAISearch = !firecrawlWillRun
    && configuredValue("SIM_WEB_SEARCH_PROVIDER") === "openai"
    && openAIWebSearchAvailable(settings);
  const webSearchQuery = buildQueryPlan(brief).webSearch || "";
  const estimatedAdditionalCalls = useOpenAISearch ? [{
    job: "intake", model: models.intake,
    estimatedInputTokens: 8_000 + Math.ceil(Buffer.byteLength(webSearchQuery, "utf8") / 3.2),
    maxOutputTokens: 1_200,
    fixedCostUsd: 0.01,
  }] : [];

  const collectEvidence = async (input, { preset, runId, cutoff }) => {
    const firecrawl = firecrawlApiKey && preset.firecrawlResults > 0 ? createFirecrawlSearchConnector({
      apiKey: firecrawlApiKey,
      request: async ({ apiKey: token, query, limit, location, country }) => {
        const requestedLimit = Math.min(preset.firecrawlResults, Math.max(1, Math.trunc(Number(limit) || preset.firecrawlResults)));
        const searches = planEvidenceSearches(query, requestedLimit);
        const combined = [];
        let actualCredits = 0;
        for (const search of searches) {
          const key = `sim-v1:${country}:${location}:${search.kind}:${search.query}:${search.limit}`;
          const response = await cache.cached(key, async () => {
            const raw = await connectorRateGate.run(firecrawlConnectorMeta, () => gate.execute({
              provider: "firecrawl", runId,
              firecrawlCredits: estimatedFirecrawlCredits([search]),
              request: (hooks) => requestFirecrawlSearch({ apiKey: token, query: search.query, limit: search.limit, location, country, ...hooks }),
            }));
            const results = [];
            for (const row of raw.results || []) {
              const page = await cache.cached(`sim-page-v1:${row.url}`, async () => ({
                ...row,
                markdown: scrubText(row.markdown || "", { maxLength: 10_000 }).text,
                description: scrubText(row.description || "", { maxLength: 1_200 }).text,
              }));
              results.push(page.value);
            }
            return { ...raw, results };
          });
          actualCredits += Number(response.value.credits) || 0;
          combined.push(...(response.value.results || []));
        }
        const unique = [...new Map(combined.map((row) => [row.url, row])).values()].slice(0, requestedLimit);
        return { results: unique, credits: actualCredits };
      },
    }) : null;
    const webSearch = !firecrawl && useOpenAISearch ? createSearchConnector({
      provider: "openai-web-search",
      apiKey,
      request: async ({ query, limit }) => {
        const key = `sim-openai-search-v1:${models.intake}:${query}:${limit}`;
        const cachedResult = await cache.cached(key, async () => {
          const response = await connectorRateGate.run(webSearchConnectorMeta, () => gate.execute({
            provider: "openai", runId, job: "intake", model: models.intake,
            estimatedInputTokens: 8_000 + Math.ceil(Buffer.byteLength(query, "utf8") / 3.2),
            maxOutputTokens: 1_200,
            fixedCostUsd: 0.01,
            request: (hooks) => requestOpenAIWebSearch({ settings, model: models.intake, query, limit, ...hooks }),
          }));
          return {
            ...response,
            results: (response.results || []).map((row) => ({
              ...row,
              snippet: scrubText(row.snippet || "", { maxLength: 600 }).text,
            })),
          };
        });
        return cachedResult.value;
      },
    }) : null;
    const queryPlan = buildQueryPlan(input);
    if (cutoff) {
      const end = new Date(`${cutoff}T00:00:00.000Z`);
      const start = new Date(end);
      start.setUTCMonth(start.getUTCMonth() - 11);
      queryPlan.at = cutoff.replaceAll("-", "");
      queryPlan.start = start.toISOString().slice(0, 10).replaceAll("-", "");
      queryPlan.end = queryPlan.at;
    }
    const providerMode = firecrawl
      ? "firecrawl"
      : webSearch ? `openai-web-search:${models.intake}` : "public-only";
    const cacheKey = buildSimulationCollectionCacheKey({
      cutoff,
      queryPlan,
      providerMode,
      presetName: preset.name,
      providerLimit: preset.firecrawlResults,
    });
    const cached = await cache.cached(cacheKey, async () => {
      const result = await collectForBrief({
        brief: input,
        plan: queryPlan,
        fetch: signalFetch,
        store: null,
        connectors: connectorsForBrief(input, { firecrawl, webSearch }),
        connectorRateGate,
      });
      const archive = await collectHistoricalEvidence({
        cutoff,
        items: result.items,
        fetch: signalFetch,
        now: Date.now,
        connectorRateGate,
        cache,
      });
      return {
        plan: result.plan,
        sources: [
          ...result.sources,
          ...(archive ? [{ id: archive.id, ok: archive.status.ok, fetched: archive.status.fetched, skipped: archive.status.skipped, note: archive.status.note }] : []),
        ],
        items: [...result.items, ...(archive?.items || [])].map((item) => ({ ...item, id: "", text: scrubText(item.text || "", { maxLength: 10_000 }).text })),
        series: result.series,
      };
    });
    const result = { ...cached.value, fromCache: cached.cached };
    const evidenceLimit = preset.name === "quick" ? 20 : preset.name === "deep" ? 40 : 35;
    const beforeCap = result.items.length;
    result.items = result.items.slice(0, evidenceLimit);
    result.cutItems = Math.max(0, beforeCap - evidenceLimit);
    return result;
  };

  const simulation = await runSimulation({
    brief, runId: args.runId || undefined, preset: args.preset, cutoff: args.cutoff, seed: args.seed,
    collectEvidence, requestJson, settings, budgetGate: gate, store: runStore,
    estimatedAdditionalCalls,
  });
  const output = path.join(runsDir, simulation.id, "simulation.json");
  process.stdout.write(`${JSON.stringify({ id: simulation.id, verdict: simulation.verdict.label, coverage: simulation.coverage.status, evidenceItems: simulation.evidence.length, personas: simulation.personas.length, costUsd: simulation.budget.costUsd, output }, null, 2)}\n`);
  return simulation;
}

const currentFile = fileURLToPath(import.meta.url);
if (process.argv[1] && path.resolve(process.argv[1]) === currentFile) {
  main().catch((error) => {
    process.stderr.write(`${String(error?.message || "Simulation failed.").slice(0, 600)}\n`);
    process.exitCode = 1;
  });
}

// Collection. Contract: P2-04 and the pipeline in docs/01-target-design.md §5.
//
// One pass: take a plan, run the connectors that can run, store what came back,
// and build the brief. A connector that fails is reported in the brief's coverage
// statement — it never fails the pass. Nothing here needs a model.

import { buildQueryPlan } from "./queryplan.mjs";
import { runConnector } from "./connectors/contract.mjs";
import { buildSignalBrief } from "./brief.mjs";
import { digestOf } from "./store.mjs";
import * as wikimedia from "./connectors/wikimedia.mjs";
import * as itunes from "./connectors/itunes-search.mjs";
import * as hackernews from "./connectors/hackernews.mjs";

export const CONNECTORS = Object.freeze([wikimedia, itunes, hackernews]);

/**
 * What each connector is asked. Keeping this in one place means a plan is the
 * only thing collection reads, and a connector never has to know about briefs.
 */
export function connectorQuery(id, plan = {}) {
  const now = plan.at || new Date().toISOString().slice(0, 10).replaceAll("-", "");
  if (id === "wikimedia") {
    return {
      article: plan.articles?.[0] || "",
      articles: plan.articles || [],
      search: plan.search || "",
      project: plan.project || "en.wikipedia",
      start: plan.start || `${now.slice(0, 4)}0101`,
      end: plan.end || now,
    };
  }
  if (id === "itunes-search") return { term: plan.storeQuery || plan.search || plan.terms?.[0] || "", country: plan.storefront || "us" };
  if (id === "hackernews") {
    const terms = String(plan.search || "").split(/\s+/).filter(Boolean).slice(0, 5);
    const brief = plan.brief || {};
    return {
      terms: terms.length ? terms : (plan.terms || []).slice(0, 3),
      context: String(brief.targetCustomer || plan.audience || "").trim(),
    };
  }
  if (id === "web-search" || id === "firecrawl") {
    const brief = plan.brief || {};
    const geography = brief.targetGeography || plan.geography || plan.country || "";
    const search = plan.webSearch || [
      plan.search,
      (brief.targetCustomer || plan.audience) && `for ${brief.targetCustomer || plan.audience}`,
      geography && `in ${geography}`,
      "alternatives competitors pricing",
    ].filter(Boolean).join(" ");
    return {
      search: String(search).trim().slice(0, 600),
      terms: plan.terms || [],
      limit: 5,
      location: brief.targetGeography || plan.geography || "",
      country: /^[a-z]{2}$/i.test(String(plan.storefront || "")) ? String(plan.storefront).toUpperCase() : "",
    };
  }
  return plan;
}

/** Skip app stores for explicit web products and non-mobile B2B tools. */
export function connectorsForBrief(brief = {}, { webSearch = null, firecrawl = null } = {}) {
  const customer = String(brief.targetCustomer || "").toLowerCase();
  const business = String(brief.businessModel || "").toLowerCase();
  const product = [brief.oneLinePitch, brief.currentPlan].filter(Boolean).join(" ").toLowerCase();
  const clearlyB2B = /\b(accounting|bookkeeping|audit|law|consulting)\b/.test(customer)
    || /\b(per seat|small firms|companies pay|businesses pay)\b/.test(business);
  const mobileProduct = /\b(mobile|iphone|ipad|android|ios)\b.{0,32}\bapp\b/i.test(product);
  const explicitWebProduct = /\b(website|web site|web page|booking page|web app|browser-based|desktop tool)\b/i.test(product);
  const selected = [wikimedia];
  if (mobileProduct || (!explicitWebProduct && !clearlyB2B)) selected.push(itunes);
  selected.push(hackernews);
  if (firecrawl || webSearch) selected.push(firecrawl || webSearch);
  return selected;
}

/**
 * Runs one plan against a set of connectors.
 *
 * @param {object} options
 * @param {object} options.plan
 * @param {Array}  [options.connectors]  modules; default is the shipped set
 * @param {Function} options.fetch       the guarded fetch
 * @param {object} options.store         an evidence store
 * @param {Function} [options.now]
 */
export async function collectSignals({ plan, connectors = CONNECTORS, fetch, store, now = Date.now, demo = false, connectorRateGate = null } = {}) {
  if (!plan) throw new Error("collectSignals needs a query plan.");
  if (typeof fetch !== "function") throw new Error("collectSignals needs a guarded fetch.");

  const sources = [];
  const items = [];
  const series = [];

  for (const module of connectors) {
    const id = module?.meta?.id || "unknown";
    const query = connectorQuery(id, plan);
    if (plan.edited && plan.query) Object.assign(query, plan.query);
    const result = await runConnector(module, query, { fetch, now, connectorRateGate });
    sources.push({ id, ok: result.status.ok, fetched: result.status.fetched, skipped: result.status.skipped, note: result.status.note });
    items.push(...result.items);
    series.push(...result.series);
  }

  let stored = { added: 0, duplicates: [] };
  if (store) {
    stored = await store.addItems(items);
    await store.addSeries(series);
  }

  const tagged = [...items].map(withId).map((item) => (demo ? { ...item, demo: true, source: item.source || "demo" } : item));
  const brief = buildSignalBrief({ brief: plan.brief || {}, items: tagged, series, sources, plan, demo });
  return { plan, sources, items: tagged, series, stored, brief, demo: Boolean(demo) };
}

/** The same digest the store would assign, computed before storing. */
function withId(item) {
  return { ...item, id: item.id || digestOf(item.tier, item.url, item.title, item.text) };
}

/**
 * The whole feature, from a brief: plan, collect, brief. Used by the server so
 * there is one path and the tests exercise it.
 */
export async function collectForBrief({ brief, fetch, store, now = Date.now, connectors = CONNECTORS, plan = null, demo = false, connectorRateGate = null } = {}) {
  const resolved = plan ? { ...plan, brief } : { ...buildQueryPlan(brief), brief };
  return collectSignals({ plan: resolved, connectors, fetch, store, now, demo, connectorRateGate });
}

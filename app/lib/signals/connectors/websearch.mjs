// Optional OpenAI-backed web search, behind an explicit user choice.
//
// Without a provider the system must behave identically, so the null adapter is
// not a stub that throws: it reports itself unavailable and every caller treats
// that as "no extra sources", the same way a disabled connector is treated.

import { htmlToText } from "../../discover.mjs";
import { scrubText } from "../scrub.mjs";
import { vetUrl } from "../safety.mjs";
import { isPolicyRestrictedSourceUrl } from "../source-policy.mjs";

export const SEARCH_PROVIDERS = Object.freeze(["null", "openai-web-search"]);

function attribute(tag, name) {
  const match = String(tag || "").match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return String(match?.[1] || match?.[2] || match?.[3] || "").trim();
}

function validDate(value) {
  const text = String(value || "").trim();
  return text && Number.isFinite(Date.parse(text)) ? text : "";
}

function jsonLdPublishedDate(html) {
  const scripts = String(html || "").matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  const visit = (value) => {
    if (Array.isArray(value)) {
      for (const item of value) { const date = visit(item); if (date) return date; }
    } else if (value && typeof value === "object") {
      const date = validDate(value.datePublished);
      if (date) return date;
      for (const item of Object.values(value)) { const nested = visit(item); if (nested) return nested; }
    }
    return "";
  };
  for (const match of scripts) {
    try { const date = visit(JSON.parse(match[1])); if (date) return date; } catch { /* Ignore malformed structured metadata. */ }
  }
  return "";
}

function pagePublishedDate(html) {
  for (const match of String(html || "").matchAll(/<meta\b[^>]*>/gi)) {
    const tag = match[0];
    const key = attribute(tag, "property") || attribute(tag, "name") || attribute(tag, "itemprop");
    if (!["article:publishedtime", "datepublished", "publishdate", "pubdate"].includes(key.toLowerCase().replace(/[\s_-]/g, ""))) continue;
    const date = validDate(attribute(tag, "content"));
    if (date) return date;
  }
  return jsonLdPublishedDate(html);
}

/**
 * @param {object} options
 * @param {string} [options.provider]  "null" by default
 * @param {string} [options.apiKey]    never logged, never stored in a run
 * @param {Function} [options.request] injected transport, so tests make no call
 */
export function createSearchAdapter({ provider = "null", apiKey = "", request = null } = {}) {
  const configured = provider !== "null" && Boolean(apiKey) && typeof request === "function";

  return {
    id: "web-search",
    provider,
    available: configured,
    /** Why it is not available, in a sentence a screen can show. */
    note: configured ? "" : "No search provider is configured. Add one in Settings to widen discovery; the query plan and the keyless sources work without it.",
    async search(query, { limit = 10 } = {}) {
      if (!configured) return { ok: false, items: [], note: "No search provider is configured." };
      try {
        const response = await request({ provider, apiKey, query: String(query || "").slice(0, 300), limit });
        const items = (Array.isArray(response?.results) ? response.results : []).map((result) => ({
          tier: "press",
          url: String(result.url || ""),
          title: String(result.title || "").slice(0, 200),
          text: String(result.snippet || "").slice(0, 600),
          publishedAt: String(result.publishedAt || result.date || "").slice(0, 80) || null,
          source: "web-search",
          themes: String(query || "").toLowerCase().split(/\s+/).filter((word) => word.length > 3).slice(0, 3),
        })).filter((item) => item.url && item.text && !isPolicyRestrictedSourceUrl(item.url));
        return { ok: true, items, note: items.length ? "" : "The provider returned nothing for that query." };
      } catch (error) {
        if (String(error?.code || "").startsWith("BUDGET_")) throw error;
        return { ok: false, items: [], note: String(error.message || error) };
      }
    },
  };
}

/** The connector shape, so the search adapter can sit beside the others. */
export const meta = Object.freeze({
  id: "web-search",
  tier: "B",
  kind: "search",
  needs: ["apiKey"],
  kinds: ["item"],
  terms: "provider-specific",
  rateLimit: { perMinute: 10 },
  ttlHours: 6,
});

export function createSearchConnector(options = {}) {
  const adapter = createSearchAdapter(options);
  return {
    meta,
    adapter,
    async collect(query = {}, { now = Date.now, fetch } = {}) {
      const search = String(query.search || (Array.isArray(query.terms) ? query.terms.join(" ") : "")).trim();
      if (!search) return { items: [], series: [], status: { ok: false, fetched: 0, skipped: 0, note: "no search phrase" } };
      const result = await adapter.search(search, { limit: query.limit || 5 });
      if (!result.ok) return { items: [], series: [], status: { ok: false, fetched: 0, skipped: 0, note: result.note } };
      const stamp = new Date(now()).toISOString();
      const items = [];
      let skipped = 0;
      for (const row of result.items) {
        try {
          if (isPolicyRestrictedSourceUrl(row.url)) { skipped += 1; continue; }
          if (typeof fetch !== "function") { skipped += 1; continue; }
          vetUrl(row.url);
          const page = await fetch(row.url);
          if (!page || Number(page.status) < 200 || Number(page.status) >= 300) { skipped += 1; continue; }
          const text = scrubText(htmlToText(page.body || ""), { maxLength: 10_000 }).text;
          if (text.length < 20) { skipped += 1; continue; }
          const publishedAt = pagePublishedDate(page.body) || row.publishedAt || null;
          items.push({
            tier: "press",
            url: page.url || row.url,
            title: row.title || new URL(page.url || row.url).hostname,
            text,
            quoteEligible: true,
            publishedAt,
            source: "web-search",
            sourceType: "web_search",
            at: publishedAt || stamp,
            collectedAt: stamp,
            themes: String(search).toLowerCase().split(/\s+/).filter((word) => word.length > 3).slice(0, 3),
          });
        } catch { skipped += 1; }
      }
      return {
        items,
        series: [],
        status: { ok: true, fetched: items.length, skipped, note: items.length ? "" : "Search found no readable public source pages." },
      };
    },
  };
}

// Firecrawl search. Optional and server-keyed; the rest of public-source
// collection continues to work when this provider is not configured.

import { isPolicyRestrictedSourceUrl, RESTRICTED_AUTOMATED_SOURCE_DOMAINS } from "../source-policy.mjs";
import { scrubText } from "../scrub.mjs";

export const RESTRICTED_WEB_DOMAINS = RESTRICTED_AUTOMATED_SOURCE_DOMAINS;

const clean = (value, max = 500) => String(value || "").replace(/\s+/g, " ").trim().slice(0, max);

function publicUrl(value) {
  try {
    const url = new URL(String(value || ""));
    return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password ? url.toString() : "";
  } catch { return ""; }
}

function sourceTypeForUrl(value) {
  try {
    const hostname = new URL(value).hostname.toLowerCase().replace(/^www\./, "");
    if (hostname === "play.google.com") return "play_store_review";
    if (hostname === "reddit.com" || hostname.endsWith(".reddit.com")) return "forum";
    if (["g2.com", "capterra.com"].some((domain) => hostname === domain || hostname.endsWith(`.${domain}`))) return "review_site";
    return "web_search";
  } catch { return "web_search"; }
}

export async function requestFirecrawlSearch({
  apiKey = "", query = "", limit = 5, location = "", country = "", fetchImpl = globalThis.fetch, timeoutMs = 30_000, onRequestStart,
} = {}) {
  const token = String(apiKey || "").trim();
  const phrase = clean(query, 500);
  if (!token) throw new Error("Add a Firecrawl API key on the server to search the wider web.");
  if (!phrase) throw new Error("Add a search phrase before searching public information.");
  if (typeof fetchImpl !== "function") throw new Error("This server cannot reach the public search provider.");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    await onRequestStart?.();
    const response = await fetchImpl("https://api.firecrawl.dev/v2/search", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        query: phrase,
        limit: Math.min(5, Math.max(1, Math.trunc(Number(limit) || 5))),
        sources: [{ type: "web" }],
        excludeDomains: [...RESTRICTED_WEB_DOMAINS],
        safe: true,
        location: clean(location, 100) || undefined,
        country: /^[a-z]{2}$/i.test(country) ? country.toUpperCase() : undefined,
        scrapeOptions: { formats: [{ type: "markdown" }] },
      }),
      signal: controller.signal,
    });
    const raw = await response.text();
    if (raw.length > 2_000_000) throw new Error("Firecrawl returned too much page data. Try a narrower search.");
    let body = {};
    try { body = raw ? JSON.parse(raw) : {}; } catch { throw new Error("Firecrawl returned an unreadable response."); }
    if (!response.ok || body.success === false) {
      if (response.status === 401) throw new Error("Firecrawl rejected the server API key. Check it and try again.");
      if (response.status === 402) throw new Error("Firecrawl has no available search credit. Check its account usage.");
      if (response.status === 429) throw new Error("Firecrawl reached its request limit. Wait a moment and try again.");
      throw new Error(clean(body.error, 240) || `Firecrawl could not complete the search (${response.status}).`);
    }
    const webRows = (Array.isArray(body.data?.web) ? body.data.web : []).slice(0, 5);
    const results = webRows.map((row) => ({
        url: publicUrl(row.url),
        title: clean(row.title || row.metadata?.title, 200),
        description: clean(row.description || row.metadata?.description, 700),
        markdown: clean(row.markdown, 2_000),
        publishedAt: clean(row.date || row.metadata?.publishedTime || row.metadata?.date, 80),
      })).filter((row) => row.url && (row.markdown || row.description) && !isPolicyRestrictedSourceUrl(row.url));
    return {
      results,
      // Search is 2 credits per 10 results, plus 1 credit per page when
      // scrapeOptions returns full markdown. Reserve against the requested cap
      // before sending, then settle from the rows actually returned.
      credits: webRows.length ? 2 * Math.ceil(webRows.length / 10) + webRows.length : 0,
      warning: clean(body.warning, 240),
    };
  } catch (error) {
    if (controller.signal.aborted) throw new Error("Firecrawl search timed out. Try again with a shorter search phrase.");
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export const meta = Object.freeze({
  id: "firecrawl",
  tier: "B",
  kind: "search",
  needs: ["apiKey"],
  kinds: ["item"],
  terms: "provider-specific",
  rateLimit: { perMinute: 10 },
  ttlHours: 24,
});

export function createFirecrawlSearchConnector({ apiKey = "", request = null } = {}) {
  const configured = Boolean(String(apiKey || "").trim()) && typeof request === "function";
  return {
    meta,
    available: configured,
    async collect(query = {}, { now = Date.now } = {}) {
      if (!configured) {
        return { items: [], series: [], status: { ok: false, fetched: 0, skipped: 0, note: "Firecrawl is not configured." } };
      }
      const phrase = clean(query.search || "", 500);
      if (!phrase) return { items: [], series: [], status: { ok: false, fetched: 0, skipped: 0, note: "no search phrase" } };
      const response = await request({
        apiKey,
        query: phrase,
        limit: Math.min(5, Math.max(1, Math.trunc(Number(query.limit) || 5))),
        location: query.location || "",
        country: query.country || "",
      });
      const stamp = new Date(now()).toISOString();
      const rows = Array.isArray(response?.results) ? response.results : [];
      const items = rows.map((row) => {
        const url = publicUrl(row.url);
        const text = scrubText(clean(row.markdown || row.description, 1_000), { maxLength: 1_000 }).text;
        if (!url || !text) return null;
        return {
          tier: "press",
          url,
          title: clean(row.title, 200) || new URL(url).hostname,
          text,
          // Search descriptions can be provider metadata; only scraped page text
          // is eligible to support an exact customer quote.
          quoteEligible: Boolean(String(row.markdown || "").trim()),
          source: "firecrawl",
          sourceType: sourceTypeForUrl(url),
          at: row.publishedAt || stamp,
          publishedAt: row.publishedAt || null,
          collectedAt: stamp,
          themes: String(phrase).toLowerCase().split(/\s+/).filter((word) => word.length > 3).slice(0, 4),
        };
      }).filter((item) => item && !isPolicyRestrictedSourceUrl(item.url));
      return {
        items,
        series: [],
        status: { ok: true, fetched: items.length, skipped: Math.max(0, rows.length - items.length), note: response?.warning || (items.length ? "" : "Firecrawl found no usable linked pages.") },
      };
    },
  };
}

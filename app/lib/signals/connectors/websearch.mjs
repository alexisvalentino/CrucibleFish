// Optional OpenAI-backed web search, behind an explicit user choice.
//
// Without a provider the system must behave identically, so the null adapter is
// not a stub that throws: it reports itself unavailable and every caller treats
// that as "no extra sources", the same way a disabled connector is treated.

export const SEARCH_PROVIDERS = Object.freeze(["null", "openai-web-search"]);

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
          source: "web-search",
          themes: String(query || "").toLowerCase().split(/\s+/).filter((word) => word.length > 3).slice(0, 3),
        })).filter((item) => item.url && item.text);
        return { ok: true, items, note: items.length ? "" : "The provider returned nothing for that query." };
      } catch (error) {
        if (error?.code === "BUDGET_EXCEEDED") throw error;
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
    async collect(query = {}, { now } = {}) {
      void now;
      const search = String(query.search || (Array.isArray(query.terms) ? query.terms.join(" ") : "")).trim();
      if (!search) return { items: [], series: [], status: { ok: false, fetched: 0, skipped: 0, note: "no search phrase" } };
      const result = await adapter.search(search, { limit: query.limit || 5 });
      return {
        items: result.items,
        series: [],
        status: { ok: result.ok, fetched: result.items.length, skipped: 0, note: result.note },
      };
    },
  };
}

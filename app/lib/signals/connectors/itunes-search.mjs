// iTunes Search: who the incumbents are and what they charge.
//
// The best keyless source for competitors in a consumer category: names, prices
// in a real currency, ratings and rating counts, per country. A price here is a
// platform-reported fact, not a demand estimate.

import { failedStatus, okStatus, readJson } from "./contract.mjs";
import { isSearchRelevant } from "../search-relevance.mjs";

export const meta = {
  id: "itunes-search",
  tier: "A",
  kind: "platform",
  needs: [],
  kinds: ["item"],
  terms: "https://performance-partners.apple.com/search-api",
  rateLimit: { perMinute: 20 },
  ttlHours: 48,
};

const BASE = "https://itunes.apple.com/search";

export function itemFromResult(result, { country }) {
  const price = Number(result.price);
  return {
    tier: "platform",
    url: result.trackViewUrl || result.sellerUrl || "",
    title: String(result.trackName || "").slice(0, 160),
    text: [
      `${result.trackName || "Untitled"} by ${result.sellerName || "unknown seller"}`,
      Number.isFinite(price) && price > 0 ? `costs ${price} ${result.currency || ""}`.trim() : "is free to download",
      Number.isFinite(result.averageUserRating) ? `rated ${Number(result.averageUserRating).toFixed(1)} by ${result.userRatingCount || 0} people` : "unrated",
      result.releaseDate ? `released ${String(result.releaseDate).slice(0, 10)}` : "",
      result.currentVersionReleaseDate ? `last updated ${String(result.currentVersionReleaseDate).slice(0, 10)}` : "",
    ].filter(Boolean).join("; ").slice(0, 400),
    // This is a useful structured listing summary, not customer wording from the page.
    quoteEligible: false,
    source: "itunes-search",
    proof: { incumbent: result.trackName || "", price: Number.isFinite(price) ? price : null, currency: result.currency || "", country, rating: result.averageUserRating ?? null, ratings: result.userRatingCount ?? null },
    at: result.currentVersionReleaseDate || result.releaseDate || new Date().toISOString(),
    themes: [result.primaryGenreName, result.genres?.[1]].filter(Boolean).slice(0, 2),
  };
}

/**
 * @param {object} query
 * @param {string} query.term
 * @param {string} [query.country]  two-letter store front, e.g. "ph"
 * @param {string} [query.entity]   "software" by default
 * @param {number} [query.limit]
 */
export async function collect(query = {}, { fetch } = {}) {
  if (!query.term) return { items: [], series: [], status: failedStatus(new Error("no search term"), { note: "the query plan named no term" }) };
  if (typeof fetch !== "function") return { items: [], series: [], status: failedStatus(new Error("no guarded fetch")) };

  const country = (query.country || "us").toLowerCase();
  const limit = Math.min(50, Math.max(1, Number(query.limit) || 25));
  const url = `${BASE}?term=${encodeURIComponent(query.term)}&country=${encodeURIComponent(country)}&entity=${encodeURIComponent(query.entity || "software")}&limit=${limit}`;

  let body;
  try { body = await readJson(fetch, url); }
  catch (error) { return { items: [], series: [], status: failedStatus(error) }; }

  const results = Array.isArray(body?.results) ? body.results : [];
  const named = results.filter((result) => result?.trackName);
  const matching = named
    .filter((result) => isSearchRelevant(query.term, `${result.trackName} ${result.sellerName || ""}`));
  const items = matching
    .map((result) => itemFromResult(result, { country }));
  const skipped = results.length - items.length;
  const unrelated = named.length - items.length;
  const unnamed = results.length - named.length;
  const note = !results.length
    ? "no apps matched that phrase"
    : !items.length
      ? `None of the ${results.length} App Store listings closely matched “${String(query.term).slice(0, 80)}”.${unnamed ? ` ${unnamed} had no name to check.` : ""} Try a shorter or broader phrase.`
      : skipped
        ? `${unrelated ? `${unrelated} store listings did not closely match “${String(query.term).slice(0, 80)}” and were left out.` : ""}${unnamed ? ` ${unnamed} listing${unnamed === 1 ? " had" : "s had"} no name and was left out.` : ""}`
        : "";

  return { items, series: [], status: okStatus(items.length, { skipped, note }) };
}

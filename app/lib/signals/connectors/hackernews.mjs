// Hacker News search: what practitioners say about a problem.
//
// Strong for B2B and developer markets, weak for consumer topics — full-text
// relevance is loose, so every hit passes a relevance filter before it becomes
// evidence. Points and comment counts are platform-reported attention, not
// demand.

import { failedStatus, okStatus, readJson } from "./contract.mjs";
import { scrubText } from "../scrub.mjs";

export const meta = {
  id: "hackernews",
  tier: "A",
  kind: "community",
  needs: [],
  kinds: ["item"],
  terms: "https://github.com/HackerNews/API",
  rateLimit: { perMinute: 30 },
  ttlHours: 12,
};

const BASE = "https://hn.algolia.com/api/v1/search";

const STOPWORDS = new Set([
  "the", "a", "an", "for", "and", "or", "to", "of", "in", "on", "with", "that", "this", "is", "are", "be", "it", "we", "our", "your", "you", "from", "by", "at", "as", "how", "why", "what",
  "independent", "local", "city", "customer", "customers", "people", "user", "users", "consumer", "consumers", "business", "businesses", "startup",
]);

function normalizeWord(word) {
  if (word.length > 5 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.length > 4 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

function wordsIn(value) {
  return new Set((String(value || "").toLowerCase().match(/[a-z0-9]+/g) || []).map(normalizeWord));
}

function meaningfulWords(value) {
  return [...wordsIn(value)].filter((word) => word.length > 2 && !STOPWORDS.has(word));
}

/** Match the idea phrase and, when known, a customer or offer detail beyond the search words. */
export function isRelevant(hit, terms, context = "") {
  const text = `${hit.title || ""} ${hit.story_text || ""} ${hit.comment_text || ""}`;
  const haystack = wordsIn(text);
  const wanted = meaningfulWords(terms);
  if (!wanted.length) return true;
  const matched = wanted.filter((term) => haystack.has(term));
  if (matched.length < Math.min(2, wanted.length)) return false;
  const contextTerms = meaningfulWords(context).filter((term) => !wanted.includes(term));
  return !contextTerms.length || contextTerms.some((term) => haystack.has(term));
}

export function itemFromHit(hit, terms = []) {
  const raw = hit.comment_text || hit.story_text || hit.title || "";
  const { text } = scrubText(String(raw).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(), { maxLength: 400 });
  return {
    tier: "community",
    url: hit.url || (hit.objectID ? `https://news.ycombinator.com/item?id=${hit.objectID}` : ""),
    title: String(hit.title || hit.story_title || "").slice(0, 160),
    text: text.slice(0, 600),
    quoteEligible: true,
    source: "hackernews",
    at: hit.created_at || new Date().toISOString(),
    publishedAt: hit.created_at || null,
    proof: { points: hit.points ?? null, comments: hit.num_comments ?? null },
    // The terms this hit actually contains, so a theme is a match and not a guess.
    themes: terms
      .filter((term) => meaningfulWords(term).some((word) => wordsIn(`${hit.title || ""} ${hit.story_text || ""} ${hit.comment_text || ""}`).has(word)))
      .slice(0, 3),
  };
}

export async function collect(query = {}, { fetch } = {}) {
  const terms = Array.isArray(query.terms) ? query.terms.filter(Boolean) : String(query.term || "").split(/\s+/).filter(Boolean);
  if (!terms.length) return { items: [], series: [], status: failedStatus(new Error("no terms"), { note: "the query plan named no terms" }) };
  if (typeof fetch !== "function") return { items: [], series: [], status: failedStatus(new Error("no guarded fetch")) };

  const limit = Math.min(50, Math.max(1, Number(query.limit) || 20));
  const url = `${BASE}?query=${encodeURIComponent(terms.join(" "))}&tags=story&hitsPerPage=${limit}`;

  let body;
  try { body = await readJson(fetch, url); }
  catch (error) { return { items: [], series: [], status: failedStatus(error) }; }

  const hits = Array.isArray(body?.hits) ? body.hits : [];
  const relevant = hits.filter((hit) => isRelevant(hit, terms, query.context || query.audience));
  const items = relevant.map((hit) => itemFromHit(hit, terms)).filter((item) => item.title || item.text);
  const skipped = hits.length - relevant.length;
  const note = items.length
    ? (skipped ? `${skipped} results did not closely match your search and idea` : "")
    : "No close discussions matched your search and idea.";

  return {
    items,
    series: [],
    status: okStatus(items.length, { skipped, note }),
  };
}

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

const STOPWORDS = new Set(["the", "a", "an", "for", "and", "or", "to", "of", "in", "on", "with", "that", "this", "is", "are", "be", "it", "we", "our", "your", "you", "from", "by", "at", "as", "how", "why", "what"]);

/** Every meaningful term in the query must appear in the hit, or it is noise. */
export function isRelevant(hit, terms) {
  const haystack = `${hit.title || ""} ${hit.story_text || ""} ${hit.comment_text || ""}`.toLowerCase();
  const wanted = terms.map((term) => String(term).toLowerCase()).filter((term) => term.length > 2 && !STOPWORDS.has(term));
  if (!wanted.length) return true;
  return wanted.some((term) => haystack.includes(term));
}

export function itemFromHit(hit, terms = []) {
  const raw = hit.comment_text || hit.story_text || hit.title || "";
  const { text } = scrubText(String(raw).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(), { maxLength: 400 });
  return {
    tier: "community",
    url: hit.url || (hit.objectID ? `https://news.ycombinator.com/item?id=${hit.objectID}` : ""),
    title: String(hit.title || hit.story_title || "").slice(0, 160),
    text: text.slice(0, 600),
    source: "hackernews",
    at: hit.created_at || new Date().toISOString(),
    proof: { points: hit.points ?? null, comments: hit.num_comments ?? null },
    // The terms this hit actually contains, so a theme is a match and not a guess.
    themes: terms
      .filter((term) => String(term).length > 2 && `${hit.title || ""} ${hit.story_text || ""} ${hit.comment_text || ""}`.toLowerCase().includes(String(term).toLowerCase()))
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
  const relevant = hits.filter((hit) => isRelevant(hit, terms));
  const items = relevant.map((hit) => itemFromHit(hit, terms)).filter((item) => item.title || item.text);
  const skipped = hits.length - relevant.length;
  const note = items.length
    ? (skipped ? `${skipped} hits were unrelated to the terms` : "")
    : "No matching discussions were found for these terms.";

  return {
    items,
    series: [],
    status: okStatus(items.length, { skipped, note }),
  };
}

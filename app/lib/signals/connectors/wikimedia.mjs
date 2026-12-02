// Wikimedia Pageviews: interest over time for a named article.
//
// The most reliable keyless trend source in the catalogue: one article, one
// series, an explicit timestamp per point. What it measures is attention to a
// topic — never demand for a product — and the brief says so.

import { failedStatus, okStatus, readJson } from "./contract.mjs";
import { isSearchRelevant } from "../search-relevance.mjs";

export const meta = {
  id: "wikimedia",
  tier: "A",
  kind: "series",
  needs: [],
  kinds: ["series_point"],
  terms: "https://meta.wikimedia.org/wiki/Policy:Wikimedia_Foundation_User-Agent_Policy",
  rateLimit: { perMinute: 30 },
  ttlHours: 24,
};

const BASE = "https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article";
const SEARCH_API = "https://en.wikipedia.org/w/api.php";

function pageviewsUrl(project, agent, article, start, end) {
  return `${BASE}/${encodeURIComponent(project)}/all-access/${encodeURIComponent(agent)}/${encodeURIComponent(article)}/monthly/${start}/${end}`;
}

async function pageviews(fetch, { project, agent, article, start, end }) {
  const body = await readJson(fetch, pageviewsUrl(project, agent, article, start, end));
  return (body?.items || []).map((entry) => ({
    at: `${String(entry.timestamp).slice(0, 4)}-${String(entry.timestamp).slice(4, 6)}`,
    value: Number(entry.views),
  })).filter((point) => Number.isFinite(point.value));
}

async function relatedArticles(fetch, search) {
  if (!search) return [];
  const url = `${SEARCH_API}?action=query&list=search&srsearch=${encodeURIComponent(search)}&srlimit=3&format=json&utf8=1`;
  const body = await readJson(fetch, url);
  return (body?.query?.search || [])
    .map((result) => ({
      title: String(result.title || "").trim(),
      snippet: String(result.snippet || ""),
    }))
    .filter((result) => result.title);
}

function asSeries(project, article, points) {
  return {
    id: `wikimedia:${project}:${article}`,
    label: `Pageviews · ${article.replaceAll("_", " ")}`,
    unit: "views",
    tier: "platform",
    url: `https://pageviews.wmcloud.org/?project=${project}&pages=${encodeURIComponent(article)}`,
    source: "wikimedia",
    points,
  };
}

/**
 * @param {object} query
 * @param {string} query.article   e.g. "Mobile_payment"
 * @param {string} [query.project] e.g. "en.wikipedia"
 * @param {string} [query.start]   YYYYMMDD
 * @param {string} [query.end]     YYYYMMDD
 */
export async function collect(query = {}, { fetch } = {}) {
  if (!query.article) return { items: [], series: [], status: failedStatus(new Error("no article chosen"), { note: "the query plan named no article" }) };
  if (typeof fetch !== "function") return { items: [], series: [], status: failedStatus(new Error("no guarded fetch")) };

  const project = query.project || "en.wikipedia";
  const end = query.end || "20260101";
  const start = query.start || "20251201";
  const agent = query.agent || "user";
  const articles = [...new Set([query.article, ...(Array.isArray(query.articles) ? query.articles : [])].filter(Boolean))].slice(0, 6);
  let lastNote = "No related Wikipedia page had views in this date range.";
  let sawRelevantPage = false;
  let sourceError = null;
  const tried = new Set();
  const relevantArticles = query.search ? articles.filter((article) => isSearchRelevant(query.search, article.replaceAll("_", " "))) : articles;
  if (query.search && !relevantArticles.length) lastNote = "No closely related Wikipedia topic page was found for this phrase.";
  for (const article of relevantArticles) {
    tried.add(article.toLowerCase());
    let points;
    try { points = await pageviews(fetch, { project, agent, article, start, end }); }
    catch (error) {
      lastNote = error.message === "HTTP 404" ? `${article.replaceAll("_", " ")} is not a Wikipedia page; trying the next related page.` : String(error.message || error);
      if (error.message === "HTTP 404") continue;
      return { items: [], series: [], status: failedStatus(error, { note: lastNote }) };
    }
    sawRelevantPage = true;

    if (!points.length) {
      lastNote = `${article.replaceAll("_", " ")} had no views in this window; trying the next related page.`;
      continue;
    }
    return {
      items: [],
      series: [asSeries(project, article, points)],
      status: okStatus(points.length, { note: article === query.article ? "" : `Showing a related topic page: ${article.replaceAll("_", " ")}. This is attention to a topic, not demand for the product.` }),
    };
  }

  if (query.search) {
    let discovered = [];
    try { discovered = await relatedArticles(fetch, query.search); }
    catch (error) {
      sourceError = error;
      lastNote = `Wikipedia's topic search was unavailable (${error.message}).`;
    }
    // The title names the trend being graphed. A matching excerpt alone can be
    // a passing mention on an otherwise unrelated article, so it cannot qualify.
    const relevantDiscovered = discovered.filter((result) => isSearchRelevant(query.search, result.title));
    if (!sourceError && !relevantArticles.length && !relevantDiscovered.length) {
      lastNote = "No closely related Wikipedia topic page was found for this phrase.";
    }
    for (const { title } of relevantDiscovered) {
      const article = title.replaceAll(" ", "_");
      if (tried.has(article.toLowerCase())) continue;
      tried.add(article.toLowerCase());
      let points;
      try { points = await pageviews(fetch, { project, agent, article, start, end }); }
      catch (error) {
        if (error.message === "HTTP 404") continue;
        sourceError = error;
        lastNote = String(error.message || error);
        break;
      }
      sawRelevantPage = true;
      if (!points.length) continue;
      return {
        items: [],
        series: [asSeries(project, article, points)],
        status: okStatus(points.length, { note: `Showing a related topic page: ${title}. This is attention to a topic, not demand for the product.` }),
      };
    }
    if (!sourceError && query.search && !sawRelevantPage && !relevantDiscovered.length) {
      lastNote = "No closely related Wikipedia topic page was found for this phrase.";
    }
  }

  if (sourceError) return { items: [], series: [], status: failedStatus(sourceError, { note: lastNote }) };
  return { items: [], series: [], status: okStatus(0, { note: lastNote.replace(/; trying the next related page\.$/, ".") }) };
}

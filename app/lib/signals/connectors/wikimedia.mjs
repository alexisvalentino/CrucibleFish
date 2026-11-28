// Wikimedia Pageviews: interest over time for a named article.
//
// The most reliable keyless trend source in the catalogue: one article, one
// series, an explicit timestamp per point. What it measures is attention to a
// topic — never demand for a product — and the brief says so.

import { failedStatus, okStatus, readJson } from "./contract.mjs";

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
  const url = `${BASE}/${encodeURIComponent(project)}/all-access/${encodeURIComponent(agent)}/${encodeURIComponent(query.article)}/monthly/${start}/${end}`;

  let body;
  try { body = await readJson(fetch, url); }
  catch (error) { return { items: [], series: [], status: failedStatus(error) }; }

  const points = (body?.items || []).map((entry) => ({
    at: `${String(entry.timestamp).slice(0, 4)}-${String(entry.timestamp).slice(4, 6)}`,
    value: Number(entry.views),
  })).filter((point) => Number.isFinite(point.value));

  if (!points.length) return { items: [], series: [], status: failedStatus(new Error("the series was empty"), { note: `${query.article} had no views in this window` }) };

  return {
    items: [],
    series: [{
      id: `wikimedia:${project}:${query.article}`,
      label: `Pageviews · ${query.article.replaceAll("_", " ")}`,
      unit: "views",
      tier: "platform",
      url: `https://pageviews.wmcloud.org/?project=${project}&pages=${encodeURIComponent(query.article)}`,
      source: "wikimedia",
      points,
    }],
    status: okStatus(points.length),
  };
}

// Historical capture lookup for backtests. Wayback is a capture lookup, not a
// full-text search engine: callers must supply a known public source URL.

import { htmlToText } from "../../discover.mjs";
import { isPolicyRestrictedSourceUrl } from "../source-policy.mjs";
import { scrubText } from "../scrub.mjs";
import { vetUrl } from "../safety.mjs";

const MAX_URLS_PER_RUN = 3;
const clean = (value, max = 500) => String(value || "").replace(/\s+/g, " ").trim().slice(0, max);

function strictCutoff(value) {
  const text = String(value || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const end = Date.parse(`${text}T23:59:59.999Z`);
  return Number.isFinite(end) && new Date(end).toISOString().slice(0, 10) === text ? { text, end } : null;
}

function captureDate(value, cutoffEnd) {
  const timestamp = String(value || "");
  if (!/^\d{14}$/.test(timestamp)) return "";
  const date = new Date(Date.UTC(
    Number(timestamp.slice(0, 4)), Number(timestamp.slice(4, 6)) - 1,
    Number(timestamp.slice(6, 8)), Number(timestamp.slice(8, 10)),
    Number(timestamp.slice(10, 12)), Number(timestamp.slice(12, 14)),
  ));
  if (!Number.isFinite(date.getTime()) || date.toISOString().replace(/[-:TZ.]/g, "").slice(0, 14) !== timestamp || date.getTime() > cutoffEnd) return "";
  return date.toISOString().replace(".000Z", "Z");
}

function sameTarget(requested, archived) {
  try {
    const left = vetUrl(requested);
    const right = vetUrl(archived);
    return left.protocol === right.protocol
      && left.hostname.toLowerCase() === right.hostname.toLowerCase()
      && left.port === right.port
      && left.pathname === right.pathname
      && left.search === right.search;
  } catch { return false; }
}

function cdxUrl(original, cutoff) {
  const url = new URL("https://web.archive.org/cdx/search/cdx");
  url.searchParams.set("url", original);
  url.searchParams.set("from", "19960101");
  url.searchParams.set("to", cutoff.replaceAll("-", ""));
  url.searchParams.append("filter", "statuscode:200");
  url.searchParams.append("filter", "mimetype:text/html");
  url.searchParams.set("fl", "timestamp,original,mimetype,statuscode,digest");
  url.searchParams.set("limit", "-1");
  url.searchParams.set("fastLatest", "true");
  url.searchParams.set("output", "json");
  url.searchParams.set("gzip", "false");
  return url.toString();
}

function parseCaptures(body) {
  let parsed;
  try { parsed = JSON.parse(String(body || "")); } catch { return []; }
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((row) => Array.isArray(row) && row.length >= 4 && row[0] !== "timestamp");
}

async function readResponse(fetch, url) {
  const response = await fetch(url);
  if (response.status < 200 || response.status >= 300) return null;
  return response;
}

async function archiveOne(item, cutoff, cutoffEnd, fetch) {
  const original = vetUrl(item.url).toString();
  if (isPolicyRestrictedSourceUrl(original)) return null;

  const indexResponse = await readResponse(fetch, cdxUrl(original, cutoff));
  if (!indexResponse) return null;
  const captures = parseCaptures(indexResponse.body)
    .map(([timestamp, archivedUrl, mime, status]) => ({
      timestamp: String(timestamp), archivedUrl: String(archivedUrl), mime: String(mime).toLowerCase(), status: String(status),
      publishedAt: captureDate(timestamp, cutoffEnd),
    }))
    .filter((row) => row.publishedAt && row.status === "200" && row.mime === "text/html"
      && sameTarget(original, row.archivedUrl) && !isPolicyRestrictedSourceUrl(row.archivedUrl))
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  const selected = captures[0];
  if (!selected) return null;

  const snapshotUrl = `https://web.archive.org/web/${selected.timestamp}id_/${selected.archivedUrl}`;
  const page = await readResponse(fetch, snapshotUrl);
  if (!page) return null;
  const contentType = String(page.headers?.["content-type"] || page.headers?.["Content-Type"] || "").toLowerCase();
  if (contentType && !contentType.includes("text/html")) return null;
  const text = scrubText(htmlToText(page.body || ""), { maxLength: 10_000 }).text;
  if (!text) return null;

  return {
    tier: "press",
    url: snapshotUrl,
    title: clean(item.title, 200) || new URL(original).hostname,
    text,
    quoteEligible: true,
    source: "internet-archive-wayback",
    sourceType: "historical_archive",
    at: selected.publishedAt,
    publishedAt: selected.publishedAt,
    collectedAt: new Date().toISOString(),
    themes: Array.isArray(item.themes) ? item.themes.slice(0, 4) : [],
  };
}

export const meta = Object.freeze({
  id: "internet-archive-wayback",
  tier: "B",
  kind: "historical_archive",
  needs: [],
  kinds: ["item"],
  terms: "https://github.com/internetarchive/wayback/blob/master/wayback-cdx-server/README.md",
  rateLimit: { perMinute: 6 },
  ttlHours: 24,
});

/** Retrieve at most three dated captures for sources whose search date is absent or too late. */
export async function collect(query = {}, { fetch, cache = null } = {}) {
  if (typeof fetch !== "function") throw new Error("Wayback needs the guarded fetch.");
  const cutoff = strictCutoff(query.cutoff);
  if (!cutoff) return { items: [], series: [], status: { ok: false, fetched: 0, skipped: 0, note: "A strict historical cutoff is required." } };

  const candidates = [];
  const seenUrls = new Set();
  let skipped = 0;
  for (const item of Array.isArray(query.items) ? query.items : []) {
    let original;
    try { original = vetUrl(item?.url).toString(); } catch { skipped += 1; continue; }
    if (isPolicyRestrictedSourceUrl(original)) { skipped += 1; continue; }
    if (seenUrls.has(original)) { skipped += 1; continue; }
    seenUrls.add(original);
    const published = Date.parse(String(item?.publishedAt || ""));
    if (Number.isFinite(published) && published <= cutoff.end) { skipped += 1; continue; }
    candidates.push({ ...item, url: original });
  }

  const items = [];
  for (const candidate of candidates.slice(0, MAX_URLS_PER_RUN)) {
    const key = `wayback-evidence-v1:${cutoff.text}:${candidate.url}`;
    const produce = () => archiveOne(candidate, cutoff.text, cutoff.end, fetch);
    const cached = cache?.cached ? await cache.cached(key, async () => ({ item: await produce() })) : null;
    const result = cached ? cached.value.item : await produce();
    if (result) items.push(result);
  }
  skipped += Math.max(0, candidates.length - MAX_URLS_PER_RUN);
  return {
    items,
    series: [],
    status: { ok: true, fetched: items.length, skipped, note: items.length ? "" : "No eligible historical captures were found for the supplied sources." },
  };
}

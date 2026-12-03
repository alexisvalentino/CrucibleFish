import { vetUrl } from "./safety.mjs";

const TIERS = new Set(["primary", "platform", "press", "community", "founder_supplied", "model_inferred"]);
const MAX_SOURCES = 20;

function text(value, max) {
  return String(value || "").trim().slice(0, max);
}

function badRequest(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

function sourceUrl(value, index) {
  const raw = text(value, 2000);
  let url;
  try { url = vetUrl(raw); } catch {
    throw badRequest(`Source ${index + 1} needs a safe public web link.`);
  }
  return url.href;
}

/** Keeps a small, citable source snapshot apart from simulated customer data. */
export function makeResearchSnapshot(body = {}, { now = () => new Date() } = {}) {
  if (body.demo === true) throw badRequest("Example sources cannot be added to a saved report.");
  const search = text(body.search, 300);
  if (!search) throw badRequest("Add the search phrase before saving these sources.");
  if (!Array.isArray(body.items) || !body.items.length) throw badRequest("There are no live sources to add to this report.");
  if (body.items.length > MAX_SOURCES) throw badRequest(`Add no more than ${MAX_SOURCES} sources to one report.`);

  const sources = body.items.map((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) throw badRequest(`Source ${index + 1} is not valid.`);
    if (item.demo === true) throw badRequest("Example sources cannot be added to a saved report.");
    const title = text(item.title, 220);
    const source = text(item.source, 80);
    if (!title || !source) throw badRequest(`Source ${index + 1} needs a title and publisher.`);
    if (!TIERS.has(item.tier)) throw badRequest(`Source ${index + 1} has an unknown source type.`);
    return {
      source,
      tier: item.tier,
      title,
      url: sourceUrl(item.url, index),
      sourceDate: text(item.at, 80) || null,
      text: text(item.text, 600),
    };
  });

  return { version: 1, collectedAt: now().toISOString(), search, sources };
}

// The query plan. Contract: P2-08.
//
// Collection never starts from a brief directly. It starts from a plan — the
// terms, the articles, the store fronts — because a plan can be read and
// corrected by the founder before anything is fetched. A wrong term is cheap to
// fix here and expensive to discover in a brief.
//
// The deterministic path needs no model, so the plan exists even with no key.

const STOPWORDS = new Set([
  "the", "a", "an", "and", "or", "for", "to", "of", "in", "on", "with", "that", "this", "is", "are",
  "we", "our", "your", "you", "from", "by", "at", "as", "how", "why", "what", "who", "it", "its",
  "they", "their", "them", "be", "can", "will", "not", "but", "so", "if", "than", "then", "into",
  "using", "use", "used", "make", "makes", "made", "get", "gets", "one", "two", "each", "every",
]);

const CURRENCY_COUNTRY = { PHP: "ph", USD: "us", SGD: "sg", EUR: "de", GBP: "gb", INR: "in", AUD: "au", MYR: "my", IDR: "id", THB: "th" };

/** The meaningful words of a brief, longest first, without duplicates. */
export function termsFrom(brief = {}, { limit = 8 } = {}) {
  const text = [brief.oneLinePitch, brief.targetCustomer, brief.currentFeatures?.map?.((feature) => feature?.name).join(" ")]
    .filter(Boolean).join(" ").toLowerCase();
  const words = text.replace(/[^a-z0-9\s-]/g, " ").split(/\s+/).filter((word) => word.length > 3 && !STOPWORDS.has(word));
  const counts = new Map();
  for (const word of words) counts.set(word, (counts.get(word) || 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([word]) => word);
}

/** Two-word phrases carry more meaning than single words for a search query. */
export function phrasesFrom(brief = {}, { limit = 4 } = {}) {
  const text = [brief.oneLinePitch, brief.targetCustomer].filter(Boolean).join(" ").toLowerCase();
  const words = text.replace(/[^a-z0-9\s-]/g, " ").split(/\s+/).filter(Boolean);
  const phrases = [];
  for (let index = 0; index < words.length - 1; index += 1) {
    const [first, second] = [words[index], words[index + 1]];
    if (STOPWORDS.has(first) || STOPWORDS.has(second) || first.length < 4 || second.length < 4) continue;
    phrases.push(`${first} ${second}`);
  }
  return [...new Set(phrases)].slice(0, limit);
}

/** "Metro Manila, Philippines" → "Philippines"; a country, for indicators. */
export function countryFrom(geography = "") {
  const text = String(geography);
  const match = text.match(/\b(Philippines|Singapore|Indonesia|Malaysia|Thailand|Vietnam|India|Australia|United Kingdom|United States|Japan|South Korea|Germany|France|Spain|Brazil|Mexico|Canada)\b/i);
  return match ? match[1] : "";
}

export const COUNTRY_CODES = Object.freeze({
  Philippines: "PH", Singapore: "SG", Indonesia: "ID", Malaysia: "MY", Thailand: "TH", Vietnam: "VN",
  India: "IN", Australia: "AU", "United Kingdom": "GB", "United States": "US", Japan: "JP",
  "South Korea": "KR", Germany: "DE", France: "FR", Spain: "ES", Brazil: "BR", Mexico: "MX", Canada: "CA",
});

/**
 * Builds the plan. Deterministic, cacheable and editable; a model may refine it
 * later, but nothing waits for one.
 */
export function buildQueryPlan(brief = {}, { maxArticles = 3 } = {}) {
  const terms = termsFrom(brief);
  const phrases = phrasesFrom(brief);
  const country = countryFrom(brief.targetGeography);
  const currency = (String(brief.proposedPricing || "").match(/\b(PHP|USD|SGD|EUR|GBP|INR|AUD|MYR|IDR|THB)\b/i) || [])[1];
  const storefront = CURRENCY_COUNTRY[String(currency || "").toUpperCase()] || COUNTRY_CODES[country]?.toLowerCase() || "us";

  const articles = [...new Set([...phrases.map(toArticle), ...terms.slice(0, 2).map(toArticle)].filter(Boolean))].slice(0, maxArticles);

  return {
    id: `plan:${terms.slice(0, 3).join("-") || "empty"}`,
    terms,
    phrases,
    search: phrases.length ? phrases[0] : terms.slice(0, 2).join(" "),
    storefront,
    country,
    countryCode: COUNTRY_CODES[country] || "",
    articles,
    locales: [...new Set([storefront, "us"])],
    builtAt: null,
    note: terms.length ? "" : "the brief had too few meaningful words to plan a search",
  };
}

/** "mobile payments" → "Mobile_payments", which is how Wikipedia names pages. */
function toArticle(phrase) {
  const words = String(phrase || "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "";
  return words.map((word) => word[0].toUpperCase() + word.slice(1)).join("_");
}

/** A plan is shown for editing; this is what an edit is allowed to change. */
export function editQueryPlan(plan, changes = {}) {
  const next = { ...plan };
  if (Array.isArray(changes.terms)) next.terms = changes.terms.map((term) => String(term).trim()).filter(Boolean).slice(0, 12);
  if (Array.isArray(changes.articles)) next.articles = changes.articles.map((article) => String(article).trim().replace(/\s+/g, "_")).filter(Boolean).slice(0, 6);
  if (typeof changes.storefront === "string" && /^[a-z]{2}$/.test(changes.storefront)) next.storefront = changes.storefront;
  if (typeof changes.search === "string" && changes.search.trim()) next.search = changes.search.trim().slice(0, 120);
  next.edited = true;
  return next;
}

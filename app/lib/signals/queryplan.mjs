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

const QUERY_NOISE = new Set([
  ...STOPWORDS,
  "ai", "app", "apps", "business", "client", "community", "controls", "digital", "feature", "features",
  "first", "getting", "guided", "manual", "mobile", "network", "new", "platform", "product", "software",
  "ready", "solution", "started", "support", "useful", "help", "helps", "helped", "find", "finds",
  "finding", "reduce", "reduces", "reducing", "allow", "allows", "enable", "enables", "offer", "offers",
  "provide", "provides", "create", "creates", "build", "builds", "today", "currently", "through", "high",
  "keep", "keeps", "keeping", "already", "join", "joins", "offline", "event", "events",
]);

const CURRENCY_COUNTRY = { PHP: "ph", USD: "us", SGD: "sg", EUR: "de", GBP: "gb", INR: "in", AUD: "au", MYR: "my", IDR: "id", THB: "th" };

function queryWords(text, { minimumLength = 4 } = {}) {
  return String(text || "").toLowerCase().replace(/[^a-z0-9\s-]/g, " ").replace(/-/g, " ")
    .split(/\s+/).filter((word) => word.length >= minimumLength && !QUERY_NOISE.has(word));
}

/** The meaningful words of a brief, prioritizing the problem and customer. */
export function termsFrom(brief = {}, { limit = 8 } = {}) {
  const fields = [
    [brief.oneLinePitch, 4],
    [brief.targetCustomer, 3],
    [brief.currentWorkaround, 2],
    [brief.currentPlan, 1],
    [brief.currentFeatures?.map?.((feature) => feature?.name).join(" "), 1],
  ];
  const scores = new Map();
  let order = 0;
  for (const [text, weight] of fields) {
    for (const word of queryWords(text)) {
      const current = scores.get(word) || { score: 0, count: 0, order: order++ };
      current.score += weight;
      current.count += 1;
      scores.set(word, current);
    }
  }
  return [...scores.entries()]
    .sort((a, b) => b[1].score - a[1].score || b[1].count - a[1].count || b[0].length - a[0].length || a[1].order - b[1].order)
    .slice(0, limit)
    .map(([word]) => word);
}

/** Two-word phrases carry more meaning than single words for a search query. */
export function phrasesFrom(brief = {}, { limit = 4 } = {}) {
  const phrases = [];
  for (const text of [brief.oneLinePitch, brief.targetCustomer, brief.currentWorkaround, brief.currentPlan]) {
    const words = queryWords(text);
    for (let index = 0; index < words.length - 1; index += 1) phrases.push(`${words[index]} ${words[index + 1]}`);
  }
  return [...new Set(phrases)].slice(0, limit);
}

function currentPlanItems(brief = {}) {
  const listed = Array.isArray(brief.currentFeatures)
    ? brief.currentFeatures.map((feature) => feature?.name)
    : [];
  const written = typeof brief.currentPlan === "string" ? brief.currentPlan.split(/\r?\n|;|\u2022/) : [];
  return [...listed, ...written].map((item) => String(item || "").trim()).filter(Boolean);
}

function relatedWord(left, right) {
  if (left === right) return true;
  const singular = (word) => word.length > 4 ? word.replace(/ies$/, "y").replace(/s$/, "") : word;
  const a = singular(left); const b = singular(right);
  if (a === b || a.startsWith(b) || b.startsWith(a)) return true;
  let prefix = 0;
  while (prefix < Math.min(a.length, b.length) && a[prefix] === b[prefix]) prefix += 1;
  return prefix >= 6 && a.length >= 7 && b.length >= 7;
}

function productSearch(brief = {}, terms = []) {
  const pitchWords = queryWords(brief.oneLinePitch);
  const geographyWords = new Set(queryWords(brief.targetGeography, { minimumLength: 3 }));
  const audienceWords = queryWords(brief.targetCustomer).filter((word) => !geographyWords.has(word));
  const workaroundWords = queryWords(brief.currentWorkaround);
  const contexts = [
    [pitchWords, 4],
    [queryWords(brief.firstUsefulTask), 3],
    [workaroundWords, 2],
    [audienceWords, 1],
  ];
  const candidates = currentPlanItems(brief)
    .map((text, index) => {
      const words = [...new Set(queryWords(text, { minimumLength: 3 }))];
      const matches = contexts.map(([context, weight]) => words.filter((word) => context.some((candidate) => relatedWord(word, candidate))).length * weight);
      return { text, words, index, pitchMatches: matches[0] / 4, audienceMatches: matches[3], score: matches.reduce((sum, value) => sum + value, 0) };
    })
    .filter((candidate) => candidate.words.length)
    .sort((a, b) => b.score - a.score || a.index - b.index);
  const selected = [];
  const append = (words, maximum = Infinity) => {
    let added = 0;
    for (const word of words) {
      if (selected.some((existing) => relatedWord(word, existing))) continue;
      selected.push(word);
      added += 1;
      if (added >= maximum) break;
    }
  };
  const anchor = candidates[0];
  // A feature can anchor the search only when the founder's problem or
  // customer description independently points to it.
  if (anchor && (anchor.pitchMatches >= 2 || anchor.audienceMatches >= 2)) append(anchor.words, 4);
  append(pitchWords, selected.length ? 4 : 6);
  append(audienceWords, selected.length ? 2 : 3);
  if (selected.length < 4) append(workaroundWords, 4 - selected.length);
  if (selected.length < 4) append(candidates[0]?.words || terms, 4 - selected.length);
  return selected.slice(0, 8).join(" ");
}

function searchForWeb(search, audience = "", geography = "", workaround = "") {
  const locationWords = new Set(queryWords(geography, { minimumLength: 3 }));
  const audienceWords = String(audience || "").replace(/[.,;]+/g, " ").split(/\s+/).filter(Boolean);
  const scopedWords = [];
  for (const word of audienceWords) {
    if (locationWords.has(word.toLowerCase())) {
      if (["in", "at", "from", "of"].includes(scopedWords.at(-1)?.toLowerCase())) scopedWords.pop();
      continue;
    }
    scopedWords.push(word);
  }
  const scopedAudience = scopedWords.join(" ").trim();
  const context = [search, scopedAudience && `for ${scopedAudience}`, geography && `in ${geography}`, workaround && `alternatives to ${String(workaround).slice(0, 90)}`]
    .filter(Boolean).join(" ");
  const suffix = "customer complaints reviews pricing";
  return `${context.slice(0, 420 - suffix.length - 1)} ${suffix}`.trim();
}

function isMobileProduct(brief = {}) {
  const product = [brief.oneLinePitch, brief.currentPlan].filter(Boolean).join(" ");
  return /\b(mobile|iphone|ipad|android|ios)\b.{0,32}\bapp\b/i.test(product);
}

function searchForStore(search, brief = {}) {
  if (!search) return "";
  return isMobileProduct(brief) && !/\bapp\b/i.test(search) ? `${search} app` : search;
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

  const search = productSearch(brief, terms) || (phrases.length ? phrases[0] : terms.slice(0, 2).join(" "));
  const painTerms = [...new Set([
    ...phrases,
    ...termsFrom({ oneLinePitch: brief.currentWorkaround, targetCustomer: brief.targetCustomer }, { limit: 5 }),
  ])].slice(0, 8);
  const alternativeTerms = [...new Set(currentPlanItems(brief).map((item) => item.slice(0, 100)))].slice(0, 5);
  const articles = search ? [toArticle(search)].filter(Boolean).slice(0, maxArticles) : [];
  const audience = String(brief.targetCustomer || "").trim();
  const geography = String(brief.targetGeography || country || "").trim();
  const workaround = String(brief.currentWorkaround || "").trim();
  const webSearch = searchForWeb(search, audience, geography, workaround);

  return {
    id: `plan:${terms.slice(0, 3).join("-") || "empty"}`,
    terms,
    phrases,
    search,
    sourceSearch: search,
    painTerms,
    alternativeTerms,
    storeQuery: searchForStore(search, brief),
    storeSearchEnabled: isMobileProduct(brief),
    webSearch,
    audience,
    geography,
    workaround,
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
export function editQueryPlan(plan, changes = {}, brief = null) {
  const next = { ...plan };
  if (Array.isArray(changes.terms)) next.terms = changes.terms.map((term) => String(term).trim()).filter(Boolean).slice(0, 12);
  if (Array.isArray(changes.articles)) next.articles = changes.articles.map((article) => String(article).trim().replace(/\s+/g, "_")).filter(Boolean).slice(0, 6);
  if (typeof changes.storefront === "string" && /^[a-z]{2}$/.test(changes.storefront)) next.storefront = changes.storefront;
  if (typeof changes.search === "string") {
    next.search = changes.search.trim().replace(/\s+/g, " ").slice(0, 120);
    const initialSearch = String(plan.sourceSearch || plan.search || "");
    const phraseChanged = next.search !== initialSearch;
    if (!Array.isArray(changes.terms)) next.terms = next.search.split(/\s+/).filter(Boolean).slice(0, 12);
    if (!next.search) {
      next.articles = [];
      next.storeQuery = "";
      next.webSearch = "";
      next.note = "Add a search phrase before collecting public information.";
    } else if (phraseChanged) {
      next.articles = [toArticle(next.search)];
      next.storeQuery = searchForStore(next.search, brief || {
        oneLinePitch: /\bapp\b/i.test(String(plan.storeQuery || "")) ? "mobile app" : "",
      });
      next.webSearch = searchForWeb(next.search, brief?.targetCustomer || plan.audience || "", brief?.targetGeography || plan.geography || plan.country || "", brief?.currentWorkaround || plan.workaround || "");
      next.note = "";
    }
  }
  next.edited = true;
  return next;
}

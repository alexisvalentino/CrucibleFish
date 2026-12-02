const NOISE = new Set([
  "a", "an", "and", "app", "apps", "for", "from", "in", "into", "of", "on", "or", "the", "to", "with",
  "business", "feature", "features", "mobile", "product", "software",
]);

function variants(word) {
  const forms = new Set([word]);
  if (word.length > 4 && word.endsWith("s")) forms.add(word.slice(0, -1));
  if (word.length > 6 && word.endsWith("ing")) {
    let base = word.slice(0, -3);
    if (/(.)\1$/.test(base)) base = base.slice(0, -1);
    forms.add(base);
  }
  if (word.length > 5 && word.endsWith("ed")) forms.add(word.slice(0, -2));
  return forms;
}

function wordsIn(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/<[^>]*>/g, " ")
    .replace(/&(?:amp|quot|#39|lt|gt);/g, " ")
    .match(/[a-z0-9]+/g)
    ?.filter((word) => word.length > 2 && !NOISE.has(word)) || [];
}

/** A phrase should match two meaningful words, or its only meaningful word. */
export function isSearchRelevant(search, candidate) {
  const queryWords = [...new Set(wordsIn(search))];
  if (!queryWords.length) return true;
  const candidateForms = new Set(wordsIn(candidate).flatMap((word) => [...variants(word)]));
  const matched = queryWords.filter((word) => [...variants(word)].some((form) => candidateForms.has(form)));
  return matched.length >= Math.min(2, queryWords.length);
}

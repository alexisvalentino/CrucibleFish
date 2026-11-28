// What the brief says about price, and what that means for the odds of paying.
//
// It exists because a simulation that ignores the price is not testing the idea:
// tripling the price must not raise the paying share (V4), and the only way to
// earn that result is to read the number. This is a calibration constant, not a
// measurement — P4-08 replaces the reference bands with cited base rates.

const CURRENCY_SYMBOLS = { "₱": "PHP", $: "USD", "€": "EUR", "£": "GBP", "₹": "INR" };
const CURRENCY_WORDS = ["PHP", "USD", "SGD", "EUR", "GBP", "INR", "AUD", "MYR", "IDR", "THB"];

/**
 * A typical monthly consumer price in each currency. Used only as the pivot of
 * a ratio, so it does not need to be exact — it needs to be the same everywhere.
 */
export const REFERENCE_MONTHLY = Object.freeze({ PHP: 500, USD: 10, SGD: 15, EUR: 9, GBP: 8, INR: 300, AUD: 15, MYR: 40, IDR: 150000, THB: 350 });

const NUMBER = /(?:([₱$€£₹])\s?([0-9][0-9,]*(?:\.[0-9]+)?))|(?:([A-Z]{3})\s?([0-9][0-9,]*(?:\.[0-9]+)?))|(?:([0-9][0-9,]*(?:\.[0-9]+)?)\s?([₱$€£₹]|PHP|USD|SGD|EUR|GBP|INR|AUD|MYR|IDR|THB))/i;

/**
 * Reads the first price in a brief's pricing text. Returns null when there is no
 * number, so "TBD" is honestly untested rather than silently free.
 */
export function parsePrice(text) {
  const source = String(text || "");
  const match = source.match(NUMBER);
  if (!match) return null;
  const rawSymbol = match[1] || match[6] || "";
  const rawCode = match[3] || "";
  const rawAmount = match[2] || match[4] || match[5];
  const amount = Number(String(rawAmount).replaceAll(",", ""));
  if (!Number.isFinite(amount) || amount <= 0) return null;

  let currency = "PHP";
  const symbol = CURRENCY_SYMBOLS[rawSymbol];
  const code = String(rawCode || rawSymbol).toUpperCase();
  if (symbol) currency = symbol;
  else if (CURRENCY_WORDS.includes(code)) currency = code;

  const cadence = /one[-\s]?time|once\b|upfront|up front|setup fee/i.test(source)
    ? "one-time"
    : /\b(?:per|a|each)\s*(?:year|annum)|\/\s*(?:yr|year|y)|annual/i.test(source)
      ? "year"
      : /\b(?:per|a|each)\s*month|\/\s*(?:mo|month)|monthly/i.test(source)
        ? "month"
        : "month";

  return { amount, currency, cadence };
}

/** One-time fees are amortised over half a year so they are comparable to a subscription. */
export function monthlyEquivalent(price) {
  if (!price) return null;
  if (price.cadence === "year") return price.amount / 12;
  if (price.cadence === "one-time") return price.amount / 6;
  return price.amount;
}

/**
 * A multiplier on the odds of paying, in [0.25, 1.1]. 1 means the brief has no
 * readable price at all: the run then knows nothing about price and says so.
 */
export function priceFit(price, { reference = null } = {}) {
  const monthly = monthlyEquivalent(price);
  if (!monthly || monthly <= 0) return 1;
  const pivot = reference ?? REFERENCE_MONTHLY[price.currency] ?? REFERENCE_MONTHLY.PHP;
  const ratio = pivot / monthly;
  const fit = ratio ** 0.3;
  return Math.min(1.1, Math.max(0.25, Number(fit.toFixed(3))));
}

/** Convenience: the multiplier for a whole brief. */
export function briefPriceFit(brief) {
  return priceFit(parsePrice(brief?.proposedPricing));
}

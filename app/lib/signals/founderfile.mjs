// Founder files. Contract: P2-07.
//
// The one input that replaces a guessed band with a measurement. A founder has
// the numbers nobody publishes: how many of their trials convert, how many of
// their actives pay. This module reads a file they hand over and returns two
// things — evidence items the brief may cite, and rates that may narrow a band.
//
// Deliberately narrow: text, markdown, CSV and JSON only, no network, no PDF or
// Office parsing (D1). Anything it does not understand is reported as a note
// rather than guessed at, because a made-up rate is worse than a wide band that
// admits it is an assumption.

import { scrubText } from "./scrub.mjs";

export const MAX_FILE_BYTES = 512 * 1024;
export const FILE_KINDS = Object.freeze(["text", "markdown", "csv", "json"]);

/** Band keys, and the words a founder might use for the same thing. */
export const RATE_ALIASES = Object.freeze({
  awareness: ["awareness", "aware", "reached", "reach", "heard"],
  trial: ["trial", "trials", "signup", "signups", "signed_up", "activation", "activated"],
  retention: ["retention", "retained", "week4", "week_4", "four_week_retention", "monthly_retention"],
  paid: ["paid", "paying", "paid_rate", "conversion", "converted", "payer", "payers", "pay_rate"],
});

const RATE_LABELS = Object.freeze({
  awareness: "hearing about the idea",
  trial: "trying it",
  retention: "continuing to use it",
  paid: "paying for it",
});

const ALIAS_TO_KEY = new Map(Object.entries(RATE_ALIASES).flatMap(([key, aliases]) => aliases.map((alias) => [alias, key])));

/** The kind of a file from its name, or null when it is not one we read. */
export function kindOf(name) {
  const lower = String(name || "").toLowerCase();
  if (lower.endsWith(".csv") || lower.endsWith(".tsv")) return "csv";
  if (lower.endsWith(".json")) return "json";
  if (lower.endsWith(".md") || lower.endsWith(".markdown")) return "markdown";
  if (lower.endsWith(".txt") || lower.endsWith(".text") || lower.endsWith(".log")) return "text";
  return null;
}

/**
 * A rate as a fraction in [0, 1], or null. "4%" is 0.04, "0.04" is 0.04, and
 * "4" is 4% because a bare 4 in a rate column means percent far more often than
 * it means four hundred percent. Anything else returns null and is reported.
 */
export function parseRate(raw) {
  const text = String(raw ?? "").trim();
  if (!text) return null;
  const percent = text.includes("%");
  const number = Number(text.replaceAll("%", "").replaceAll(",", "").trim());
  if (!Number.isFinite(number)) return null;
  const value = percent || number > 1 ? number / 100 : number;
  if (!(value >= 0 && value <= 1)) return null;
  return value;
}

/** One row of cells from CSV or TSV, respecting simple quoting. */
export function parseDelimited(text, delimiter = ",") {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') { cell += '"'; index += 1; }
      else if (char === '"') quoted = false;
      else cell += char;
      continue;
    }
    if (char === '"') { quoted = true; continue; }
    if (char === delimiter) { row.push(cell); cell = ""; continue; }
    if (char === "\n") { row.push(cell.replace(/\r$/, "")); rows.push(row); row = []; cell = ""; continue; }
    cell += char;
  }
  row.push(cell.replace(/\r$/, ""));
  if (row.some((value) => value.trim())) rows.push(row);
  return rows.filter((entry) => entry.some((value) => String(value).trim()));
}

const normaliseHeader = (value) => String(value || "").trim().toLowerCase().replace(/[\s-]+/g, "_");

/**
 * Rates out of tabular rows: find the metric column and the value column, then
 * read every row that names one of the four rates.
 */
export function ratesFromRows(rows, { notes = [] } = {}) {
  const rates = {};
  if (!rows.length) return rates;

  const header = rows[0].map(normaliseHeader);
  const metricIndex = header.findIndex((cell) => ALIAS_TO_KEY.has(cell) || ["metric", "name", "measure", "kpi"].includes(cell));
  const valueIndex = header.findIndex((cell) => ["value", "rate", "percent", "fraction", "share", "result"].includes(cell));
  const hasHeader = metricIndex >= 0 && valueIndex >= 0;
  const body = hasHeader ? rows.slice(1) : rows;
  const metricColumn = hasHeader ? metricIndex : 0;
  const valueColumn = hasHeader ? valueIndex : 1;

  for (const row of body) {
    const rawLabel = String(row[metricColumn] ?? "").trim();
    const label = normaliseHeader(rawLabel);
    const key = ALIAS_TO_KEY.get(label);
    if (!key) {
      if (rawLabel && !["", "total", "overall"].includes(label)) notes.push(`Skipped the row named "${rawLabel}" because CrucibleFish only reads percentages for hearing about, trying, continuing to use, or paying for the product.`);
      continue;
    }
    const rate = parseRate(row[valueColumn]);
    if (rate === null) {
      notes.push(`Could not use the number for ${RATE_LABELS[key] || key}. Enter a percentage from 0 to 100.`);
      continue;
    }
    rates[key] = rate;
  }
  return rates;
}

/** Rates out of a JSON document: an object of rates, or rows we can read. */
export function ratesFromJson(text, { notes = [] } = {}) {
  let body;
  try { body = JSON.parse(text); }
  catch { notes.push("This file is named .json but its contents are not valid JSON, so no number could be read from it."); return {}; }

  if (Array.isArray(body)) return ratesFromRows([...body].map((row) => (Array.isArray(row) ? row : Object.values(row))), { notes });

  if (body && typeof body === "object") {
    const source = body.rates && typeof body.rates === "object" ? body.rates : body;
    const rates = {};
    for (const [rawKey, rawValue] of Object.entries(source)) {
      const key = ALIAS_TO_KEY.get(normaliseHeader(rawKey));
      if (!key) continue;
      const rate = parseRate(rawValue);
      if (rate === null) notes.push(`Could not use the number for ${RATE_LABELS[key] || key}. Enter a percentage from 0 to 100.`);
      else rates[key] = rate;
    }
    if (Object.keys(rates).length) return rates;
    notes.push("This JSON file did not include a usable percentage for hearing about, trying, continuing to use, or paying for the product.");
  }
  return {};
}

/** The excerpt of a free-text file that becomes evidence. */
function excerpt(text) {
  const flat = String(text || "").replace(/\s+/g, " ").trim();
  if (!flat) return "";
  return scrubText(flat.slice(0, 4000), { maxLength: 4000 }).text;
}

/**
 * Reads one founder file.
 *
 * @param {object} options
 * @param {string} options.name     the file name, which decides the kind
 * @param {string} options.text     the file's text
 * @returns {{kind:string, items:Array, rates:object, notes:Array}}
 */
export function parseFounderFile({ name = "", text = "" } = {}) {
  const kind = kindOf(name);
  const notes = [];
  const source = String(text || "");
  if (!kind) {
    return { kind: null, items: [], rates: {}, notes: [`Only .txt, .md, .csv, and .json files can be read here. ${name ? `"${name.slice(0, 60)}" is another file type.` : "No file name was given."}`] };
  }
  if (!source.trim()) return { kind, items: [], rates: {}, notes: ["That file is empty, so it added nothing."] };

  const items = [];
  let rates = {};

  if (kind === "csv") {
    rates = ratesFromRows(parseDelimited(source, source.includes("\t") ? "\t" : ","), { notes });
  } else if (kind === "json") {
    rates = ratesFromJson(source, { notes });
  }

  const body = excerpt(source);
  if (body) {
    items.push({
      tier: "founder_supplied",
      url: "",
      title: String(name).slice(0, 160),
      text: body,
      source: "founder-file",
      themes: Object.keys(rates),
      proof: { kind, rates: { ...rates } },
    });
  }

  for (const [key, rate] of Object.entries(rates)) {
    items.push({
      tier: "founder_supplied",
      url: "",
      title: `${RATE_LABELS[key] || key}: ${Math.round(rate * 1000) / 10}%`,
      text: `Your file reports ${Math.round(rate * 1000) / 10}% for ${RATE_LABELS[key] || key}. CrucibleFish has not checked this number.`,
      source: "founder-file",
      themes: [RATE_LABELS[key] || key],
      proof: { kind: "rate", metric: key, value: rate },
    });
  }

  if (kind === "text" || kind === "markdown") {
    notes.push("No rate was taken from this text file. It was added as background notes; add a CSV or JSON percentage to replace a starting estimate.");
  }
  if (!body) notes.push("No readable text was found in the file.");
  return { kind, items, rates, notes };
}

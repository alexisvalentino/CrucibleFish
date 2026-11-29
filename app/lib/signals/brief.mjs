// The signal brief. Contract: P2-12.
//
// This is the one artefact everything downstream reads: the world builder, the
// analyst, the report. It is compact on purpose, and every line in it carries
// evidence IDs — a claim without an ID is either dropped or labelled
// `model_inferred`, which the interface must style differently.
//
// The brief states its own coverage. A thin brief that admits it is thin is more
// useful than a confident one built from two data points.

import { detectTrend, trendSentence } from "./trends.mjs";
import { evidenceDigest } from "./store.mjs";
import { safeQuote } from "./scrub.mjs";

export const BRIEF_BUDGET_CHARS = 6000;

const TIER_WEIGHT = { primary: 0, platform: 1, press: 2, community: 3, founder_supplied: 4, model_inferred: 5 };

/** Items the brief is allowed to cite as evidence of the world. */
function citable(item) {
  return item && item.tier !== "model_inferred" && (item.url || item.tier === "founder_supplied");
}

/** Groups items into themes by their own labels, keeping the strongest tier. */
export function themesFrom(items) {
  const byTheme = new Map();
  for (const item of items.filter(citable)) {
    const labels = item.themes?.length ? item.themes : ["untagged"];
    for (const label of labels) {
      if (!byTheme.has(label)) byTheme.set(label, { theme: label, count: 0, evidenceIds: [], tiers: new Set() });
      const entry = byTheme.get(label);
      entry.count += 1;
      entry.evidenceIds.push(item.id);
      entry.tiers.add(item.tier);
    }
  }
  return [...byTheme.values()]
    .map((entry) => ({
      theme: entry.theme,
      count: entry.count,
      evidenceIds: entry.evidenceIds.slice(0, 8),
      tier: [...entry.tiers].sort((a, b) => TIER_WEIGHT[a] - TIER_WEIGHT[b])[0],
    }))
    .sort((a, b) => b.count - a.count || a.theme.localeCompare(b.theme));
}

/** Incumbents named by evidence, with the prices the evidence gave, if any. */
export function incumbentsFrom(items) {
  const byName = new Map();
  for (const item of items.filter(citable)) {
    // Only an item that names a competitor is one. Falling back to the headline
    // put discussion threads in the incumbent list, which is a different claim.
    const name = String(item.proof?.incumbent || "").trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (!byName.has(key)) byName.set(key, { name, evidenceIds: [], prices: [], tier: item.tier });
    const entry = byName.get(key);
    entry.evidenceIds.push(item.id);
    if (Number.isFinite(item.proof?.price)) entry.prices.push({ amount: item.proof.price, currency: item.proof.currency || "" });
  }
  return [...byName.values()].slice(0, 12);
}

/** Trend cards, one per series, each with its own coverage statement. */
export function trendCards(series) {
  return (series || []).map((entry) => {
    const trend = detectTrend(entry.points || []);
    return {
      id: entry.id,
      label: entry.label,
      unit: entry.unit || "value",
      tier: entry.tier || "platform",
      evidenceIds: [entry.id],
      url: entry.url || "",
      source: entry.source || "",
      points: (entry.points || []).length,
      label_short: trend.label,
      slope: trend.slope,
      confidence: trend.confidence,
      sentence: trendSentence(trend, { unit: entry.unit || "value" }),
    };
  });
}

function coverage(items, series, sourcesTried, demo = false) {
  const counts = {};
  for (const item of items) counts[item.tier] = (counts[item.tier] || 0) + 1;
  const distinctSources = new Set(items.map((item) => item.source || item.url).filter(Boolean));
  const usable = items.filter(citable).length;
  const statements = [];
  if (!usable && !series?.length) statements.push("No evidence was collected: every claim in this run is an assumption.");
  else {
    statements.push(`${usable} cited items from ${distinctSources.size} source${distinctSources.size === 1 ? "" : "s"}, and ${series?.length || 0} series.`);
    if (!counts.primary) statements.push("No founder-supplied data: awareness, trial and retention are reference-class assumptions, not measurements.");
    if (usable < 5) statements.push("Coverage is thin (fewer than five items), so themes are indicative only.");
  }
  // A demonstration set must not be readable as a collection. The caveat is in
  // the brief's own text, so it travels with the brief and not only with a screen.
  if (demo) {
    statements.unshift("Demonstration tape: the queries below are real, the responses are not captured from live sources, and every link points at example.com by design. Run a collection with a network to replace them.");
  }
  if (sourcesTried?.length) {
    const failed = sourcesTried.filter((source) => !source.ok);
    if (failed.length) statements.push(`${failed.length} of ${sourcesTried.length} sources were unavailable (${failed.map((source) => source.id).join(", ")}); the brief is complete without them.`);
  }
  return { citable: usable, items: items.length, series: series?.length || 0, byTier: counts, distinctSources: distinctSources.size, statements };
}

/**
 * Builds the brief.
 *
 * @param {object} options
 * @param {object} options.brief        the founder's brief
 * @param {Array}  [options.items]      evidence items
 * @param {Array}  [options.series]     series
 * @param {Array}  [options.sources]    source status rows
 * @param {object} [options.plan]       the query plan that produced them
 */
export function buildSignalBrief({ brief = {}, items = [], series = [], sources = [], plan = null, demo = false } = {}) {
  const themes = themesFrom(items);
  const incumbents = incumbentsFrom(items);
  const trends = trendCards(series);
  const cov = coverage(items, series, sources, demo);

  const quotes = items
    .filter((item) => citable(item) && item.tier === "community")
    .slice(0, 5)
    .map((item) => ({ text: safeQuote(item.text, { maxLength: 180 }), evidenceIds: [item.id], tier: item.tier }));

  const result = {
    brief: {
      startupName: brief.startupName || "",
      oneLinePitch: brief.oneLinePitch || "",
      targetCustomer: brief.targetCustomer || "",
      targetGeography: brief.targetGeography || "",
    },
    plan,
    themes,
    incumbents,
    trends,
    quotes,
    coverage: cov,
    evidenceDigest: evidenceDigest(items, series),
    demo: Boolean(demo),
    assumptionOnly: cov.citable === 0 && (series?.length || 0) === 0,
  };
  const markdown = renderBrief(result);
  return { ...result, markdown, withinBudget: markdown.length <= BRIEF_BUDGET_CHARS, size: markdown.length };
}

/** The brief as the text a prompt or a page shows. Every line cites something. */
export function renderBrief(brief) {
  const lines = [];
  lines.push(`# Signal brief · ${brief.brief.startupName || "untitled"}`);
  lines.push("");
  lines.push(`> ${brief.coverage.statements.join(" ")}`);
  lines.push("");
  if (brief.incumbents.length) {
    lines.push("## Incumbents named by evidence");
    for (const incumbent of brief.incumbents) {
      const price = incumbent.prices.length ? `, from ${incumbent.prices[0].amount} ${incumbent.prices[0].currency}` : "";
      lines.push(`- ${incumbent.name}${price} [${incumbent.tier}] — ${incumbent.evidenceIds.slice(0, 3).join(", ")}`);
    }
    lines.push("");
  }
  if (brief.themes.length) {
    lines.push("## Themes");
    for (const theme of brief.themes.slice(0, 10)) {
      lines.push(`- ${theme.theme} ×${theme.count} [${theme.tier}] — ${theme.evidenceIds.slice(0, 4).join(", ")}`);
    }
    lines.push("");
  }
  if (brief.trends.length) {
    lines.push("## Trends");
    for (const trend of brief.trends) {
      lines.push(`- ${trend.label}: ${trend.sentence} [${trend.tier}] — ${trend.evidenceIds.join(", ")}`);
    }
    lines.push("");
  }
  if (brief.quotes.length) {
    lines.push("## What people said, quoted from evidence");
    for (const quote of brief.quotes) lines.push(`- “${quote.text}” [${quote.tier}] — ${quote.evidenceIds.join(", ")}`);
    lines.push("");
  }
  if (!brief.incumbents.length && !brief.themes.length && !brief.trends.length) {
    lines.push("_No evidence was collected. Every number downstream is an assumption._");
    lines.push("");
  }
  lines.push(`_Evidence digest ${brief.evidenceDigest}._`);
  return lines.join("\n");
}

/**
 * V6 · the share of displayed claims that carry evidence. A model-inferred claim
 * counts as unevidenced, because that is what it is.
 */
export function evidenceShare(items = [], { extra = [] } = {}) {
  const all = [...items, ...extra];
  if (!all.length) return { total: 0, withEvidence: 0, share: 0, unevidenced: [] };
  const withEvidence = all.filter((item) => citable(item));
  const unevidenced = all.filter((item) => !citable(item)).map((item) => ({ id: item.id || null, tier: item.tier || "unknown", text: String(item.text || "").slice(0, 120) }));
  return { total: all.length, withEvidence: withEvidence.length, share: withEvidence.length / all.length, unevidenced };
}

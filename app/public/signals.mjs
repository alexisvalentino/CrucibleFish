// The Signals screen.
//
// Three things happen here, in this order, because the pipeline has that order:
// a plan is shown before anything is fetched, a collection reports what each
// source did, and a brief states its own coverage. The screen never shows a
// claim without the tier and the id behind it.
//
// Everything that decides what a line means is a pure function, so it is tested
// rather than clicked through.

import { el } from "./lens.mjs";

const TIER_LABEL = {
  primary: "primary",
  platform: "platform",
  press: "press",
  community: "community",
  founder_supplied: "founder",
  model_inferred: "inferred",
};

export function tierLabel(tier) {
  return TIER_LABEL[tier] || String(tier || "unrated");
}

/** Points to an SVG path, so a trend is a picture and not only a sentence. */
export function sparklinePath(points, { width = 132, height = 26, pad = 2 } = {}) {
  const values = (points || []).map((point) => Number(point?.value)).filter(Number.isFinite);
  if (values.length < 2) return "";
  const low = Math.min(...values);
  const high = Math.max(...values);
  const span = high - low || 1;
  return values.map((value, index) => {
    const x = pad + (index / (values.length - 1)) * (width - pad * 2);
    const y = pad + (1 - (value - low) / span) * (height - pad * 2);
    return (index === 0 ? "M" : "L") + x.toFixed(1) + "," + y.toFixed(1);
  }).join(" ");
}

function sparkline(points) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("class", "sig-spark");
  svg.setAttribute("viewBox", "0 0 132 26");
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", sparklinePath(points));
  svg.append(path);
  return svg;
}

/** The plan as a reader sees it: what will be searched, for what, in which store. */
export function planLines(plan) {
  // A plan that has not loaded yet is null, not an empty object: default
  // parameters do not catch null, and the screen renders before the fetch lands.
  const source = plan || {};
  return [
    { label: "Terms", value: (source.terms || []).join(", ") || "none — the brief was too thin to plan a search" },
    { label: "Search", value: source.search || "—" },
    { label: "Articles", value: (source.articles || []).join(", ") || "—" },
    { label: "Store front", value: (source.storefront || "us") + (source.country ? " · " + source.country : "") },
  ];
}

function tierBadge(tier) {
  return el("span", "sig-tier " + tier, tierLabel(tier));
}

function section(title, note) {
  const box = el("section", "sig-section");
  const head = el("div", "sig-head");
  head.append(el("h2", null, title));
  if (note) head.append(el("p", null, note));
  box.append(head);
  return box;
}

/** A tiny renderer for the brief's own markdown: headings, bullets, quotes. */
export function renderBriefText(markdown) {
  const wrap = el("div", "sig-brief");
  for (const raw of String(markdown || "").split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("## ")) wrap.append(el("h3", null, line.slice(3)));
    else if (line.startsWith("# ")) wrap.append(el("h2", null, line.slice(2)));
    else if (line.startsWith("> ")) wrap.append(el("p", "sig-quote", line.slice(2)));
    else if (line.startsWith("- ")) wrap.append(el("p", "sig-item", line.slice(2)));
    else if (line.startsWith("_") && line.endsWith("_")) wrap.append(el("p", "sig-hint", line.slice(1, -1)));
    else wrap.append(el("p", null, line));
  }
  return wrap;
}

function planCard(plan, handlers) {
  const box = section("Plan", "Nothing has been fetched yet. A wrong term is cheap to fix here and expensive to discover in a brief.");
  if (!plan) {
    box.append(el("p", "sig-hint", "Building the plan for this run's brief…"));
    return box;
  }
  const list = el("dl", "fact-list");
  for (const line of planLines(plan)) {
    const row = el("div", "fact");
    row.append(el("dt", null, line.label), el("dd", null, line.value));
    list.append(row);
  }
  box.append(list);

  const actions = el("div", "sig-actions");
  const collect = el("button", "button secondary", "Collect from sources");
  collect.type = "button";
  collect.addEventListener("click", () => handlers.onCollect?.());
  actions.append(collect);
  box.append(actions);
  box.append(el("p", "sig-hint", "Collection needs a network. Without one, use a demonstration below: it runs the same pipeline against a recorded tape."));
  return box;
}

function demoCard(result, handlers) {
  const box = section("Demonstration", "The real plan, the real connectors and the real brief, replayed from a tape instead of a socket.");
  if (result) {
    box.append(el("p", "sig-hint", "Replaying " + (result.label || result.example) + ". Nothing was saved, and every link points at example.com."));
    return box;
  }
  const row = el("div", "sig-actions");
  for (const tape of handlers.tapes || []) {
    const button = el("button", "button secondary", "Load " + tape.label);
    button.type = "button";
    button.addEventListener("click", () => handlers.onDemo?.(tape.key));
    row.append(button);
  }
  box.append(row);
  box.append(el("p", "sig-hint", "Every item is marked demo, and every link points at example.com, a reserved domain. Nothing is saved."));
  return box;
}

function sourcesCard(sources) {
  const list0 = sources || [];
  const box = section("Sources", list0.filter((source) => source.ok).length + " of " + list0.length + " answered.");
  const list = el("div", "sig-sources");
  for (const source of list0) {
    const row = el("div", "sig-source " + (source.ok ? "ok" : "failed"));
    row.append(el("span", "sig-source-id", source.id));
    row.append(el("span", "sig-source-state", source.ok ? source.fetched + " items" : "unavailable"));
    if (source.skipped) row.append(el("span", "sig-source-note", source.skipped + " skipped as unrelated"));
    if (source.note) row.append(el("span", "sig-source-note", source.note));
    list.append(row);
  }
  box.append(list);
  return box;
}

function coverageCard(brief) {
  const coverage = (brief && brief.coverage) || { statements: [] };
  const box = section("Coverage", "What this brief rests on, in its own words.");
  for (const statement of coverage.statements) box.append(el("p", "sig-statement", statement));
  const facts = el("div", "sig-facts");
  const add = (label, value) => {
    const cell = el("div", "sig-fact");
    cell.append(el("b", null, String(value)), el("small", null, label));
    facts.append(cell);
  };
  add("cited items", coverage.citable ?? 0);
  add("series", coverage.series ?? 0);
  add("sources", coverage.distinctSources ?? 0);
  add("inferred", (coverage.byTier && coverage.byTier.model_inferred) ?? 0);
  box.append(facts);
  return box;
}

function trendsCard(trends) {
  const list = trends || [];
  const box = section("Trends", "One series, one slope, one confidence. A slope with no confidence invites you to trust four points.");
  if (!list.length) {
    box.append(el("p", "sig-hint", "No series were returned, so no trend is claimed."));
    return box;
  }
  const grid = el("div", "sig-trends");
  for (const trend of list) {
    const card = el("div", "sig-trend");
    const head = el("div", "sig-trend-head");
    head.append(el("strong", null, trend.label), el("span", "sig-trend-chip " + trend.label_short, trend.label_short));
    card.append(head);
    if (trend.points_data && trend.points_data.length) card.append(sparkline(trend.points_data));
    card.append(el("p", "sig-sentence", trend.sentence || ""));
    const meta = el("div", "sig-trend-meta");
    meta.append(el("span", null, trend.points + " points"));
    meta.append(el("span", null, "confidence " + Math.round((trend.confidence || 0) * 100) + "%"));
    meta.append(tierBadge(trend.tier || "platform"));
    card.append(meta);
    grid.append(card);
  }
  box.append(grid);
  return box;
}

function themesCard(themes, incumbents) {
  const themeList = themes || [];
  const incumbentList = incumbents || [];
  const box = section("Themes and incumbents", "Grouped by the labels on the evidence, strongest tier first.");
  if (!themeList.length && !incumbentList.length) {
    box.append(el("p", "sig-hint", "No themes survived the relevance filter."));
    return box;
  }
  const grid = el("div", "sig-two");
  if (incumbentList.length) {
    const left = el("div");
    left.append(el("h3", null, "Incumbents named by evidence"));
    const list = el("div", "sig-incumbents");
    for (const incumbent of incumbentList) {
      const row = el("div", "sig-incumbent");
      const prices = incumbent.prices || [];
      row.append(el("strong", null, incumbent.name));
      row.append(el("span", null, prices.length ? " · " + prices[0].amount + " " + prices[0].currency : ""));
      row.append(tierBadge(incumbent.tier));
      list.append(row);
    }
    left.append(list);
    grid.append(left);
  }
  if (themeList.length) {
    const right = el("div");
    right.append(el("h3", null, "Themes"));
    const list = el("div", "sig-themes");
    for (const theme of themeList.slice(0, 10)) {
      const row = el("div", "sig-theme");
      row.append(el("span", "sig-theme-name", theme.theme));
      row.append(el("span", "sig-theme-count", "x" + theme.count));
      row.append(tierBadge(theme.tier));
      list.append(row);
    }
    right.append(list);
    grid.append(right);
  }
  box.append(grid);
  return box;
}

function evidenceCard(items, handlers) {
  const rows = items || [];
  const box = section("Evidence", "One claim per row, with its tier and where it came from.");
  if (!rows.length) {
    box.append(el("p", "sig-hint", "No items were collected."));
    return box;
  }
  const list = el("div", "sig-evidence");
  for (const item of rows.slice(0, 60)) {
    const row = el("button", "sig-evidence-row");
    row.type = "button";
    row.addEventListener("click", () => handlers.onSelectEvidence && handlers.onSelectEvidence(item));

    const head = el("span", "sig-evidence-head");
    head.append(tierBadge(item.tier));
    if (item.demo) head.append(el("span", "sig-tier demo", "demo"));
    head.append(el("strong", null, item.title || String(item.text || "").slice(0, 80)));
    row.append(head);
    row.append(el("span", "sig-evidence-text", String(item.text || "").slice(0, 220)));

    const foot = el("span", "sig-evidence-foot");
    foot.append(el("span", null, item.source || "unknown source"));
    foot.append(el("span", null, item.demo ? "example.com" : (item.url || "")));
    row.append(foot);
    list.append(row);
  }
  box.append(list);
  return box;
}

function briefCard(brief) {
  const size = (brief && brief.size) || 0;
  const within = brief && brief.withinBudget;
  const box = section("Brief", "The one artefact everything downstream reads. " + size + " characters, " + (within ? "within" : "over") + " budget.");
  box.append(renderBriefText((brief && brief.markdown) || ""));
  return box;
}

/**
 * The whole screen, from state.
 *
 * @param {object} state     the studio state; only state.signals is read
 * @param {object} handlers  onCollect, onDemo, tapes, onSelectEvidence
 */
export function renderSignals(state, handlers) {
  const options = handlers || {};
  const wrap = el("div", "sig");
  const data = (state && state.signals) || {};
  const result = data.result || null;

  const head = el("header", "sig-header");
  const title = el("div");
  title.append(el("h1", null, "Signals"));
  title.append(el("p", null, result && result.demo
    ? "A demonstration collection: the real pipeline, a recorded tape instead of a socket."
    : "Real-world evidence, collected through the guarded fetch, for the run you have open."));
  head.append(title);
  if (result) {
    head.append(el("span", "sig-mode " + (result.demo ? "demo" : "live"), result.demo ? "demonstration" : "collected"));
  }
  wrap.append(head);

  if (data.error) wrap.append(el("div", "inline-error", data.error));
  if (data.loading) wrap.append(el("p", "sig-hint", "Working..."));
  if (result && result.demo) wrap.append(el("div", "sig-banner", result.note || "Demonstration data."));
  if (data.selected) wrap.append(evidenceDetail(data.selected));

  if (result) {
    wrap.append(sourcesCard(result.sources));
    wrap.append(coverageCard(result.brief));
    const seriesById = new Map((result.series || []).map((entry) => [entry.id, entry]));
    const trends = ((result.brief && result.brief.trends) || []).map((trend) => ({
      ...trend,
      points_data: (seriesById.get(trend.id) || {}).points || [],
    }));
    wrap.append(trendsCard(trends));
    wrap.append(themesCard(result.brief && result.brief.themes, result.brief && result.brief.incumbents));
    const quotes = (result.brief && result.brief.quotes) || [];
    if (quotes.length) {
      const box = section("What people said", "Quotes taken from evidence, already scrubbed of names and contact details.");
      for (const quote of quotes) box.append(el("p", "sig-quote", quote.text));
      wrap.append(box);
    }
    wrap.append(evidenceCard(result.items, options));
    wrap.append(briefCard(result.brief));
  } else if (!data.loading) {
    wrap.append(planCard(data.plan, options));
  }

  wrap.append(demoCard(result && result.demo ? result : null, options));
  return wrap;
}

function evidenceDetail(item) {
  const box = section("Selected evidence", "One item, whole. Nothing here is summarised.");
  const head = el("div", "sig-evidence-head");
  head.append(tierBadge(item.tier));
  if (item.demo) head.append(el("span", "sig-tier demo", "demo"));
  head.append(el("strong", null, item.title || "Untitled item"));
  box.append(head);
  box.append(el("p", "sig-evidence-text", String(item.text || "")));
  const foot = el("dl", "fact-list");
  const add = (label, value) => {
    const row = el("div", "fact");
    row.append(el("dt", null, label), el("dd", null, value));
    foot.append(row);
  };
  add("id", item.id || "—");
  add("source", item.source || "—");
  add("tier", item.tier || "—");
  add("at", item.at || "—");
  add("themes", (item.themes || []).join(", ") || "—");
  if (item.proof && item.proof.incumbent) add("incumbent", item.proof.incumbent + (item.proof.price ? " · " + item.proof.price + " " + (item.proof.currency || "") : ""));
  box.append(foot);
  if (item.url) {
    const link = el("p", "sig-hint", item.url);
    box.append(link);
  }
  return box;
}

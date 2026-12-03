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

const TIER_COPY = {
  primary: "Firsthand source",
  platform: "Public source",
  press: "Article or website",
  community: "Community post",
  founder_supplied: "Your notes",
  model_inferred: "AI estimate",
};

const SOURCE_COPY = {
  wikimedia: "Wikipedia",
  "itunes-search": "Apple App Store",
  hackernews: "Hacker News",
  "web-search": "Wider web search",
  firecrawl: "Wider web search",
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
    { label: "Search phrase", value: source.search || "—" },
    { label: "Wikipedia pages to check", value: (source.articles || []).map((article) => article.replaceAll("_", " ")).join(", ") || "—" },
    ...(source.storeSearchEnabled ? [{ label: "App Store country", value: source.country || String(source.storefront || "us").toUpperCase() }] : []),
  ];
}

function tierBadge(tier, sample = false) {
  return el("span", sample ? "sig-tier demo" : "sig-tier " + tier, sample ? "Example" : (TIER_COPY[tier] || "Source type unknown"));
}

function sourceName(id) {
  return SOURCE_COPY[id] || String(id || "Other source").replace(/[-_]+/g, " ");
}

function publisherName(source) {
  if (!source || source === "founder-file") return source ? "Your file" : "Source not listed";
  return sourceName(source);
}

function displayDate(value) {
  if (!value) return "Not recorded";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat("en", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(date);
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
  const box = section("Before searching", "Review the search phrase and App Store country, if shown. Nothing is searched until you choose Search.");
  if (!plan) {
    box.append(el("p", "sig-hint", "Preparing a search for this idea…"));
    return box;
  }
  const list = el("dl", "fact-list");
  for (const line of planLines(plan)) {
    const row = el("div", "fact");
    row.append(el("dt", null, line.label));
    if (line.label === "Search phrase") {
      const input = document.createElement("input");
      input.type = "search";
      input.maxLength = 120;
      input.minLength = 2;
      input.required = true;
      input.value = line.value === "—" ? "" : line.value;
      input.setAttribute("aria-label", "Search phrase");
      input.addEventListener("input", (event) => handlers.onSearchChange?.(event.target.value));
      row.append(input);
    } else row.append(el("dd", null, line.value));
    list.append(row);
  }
  box.append(list);

  const aiSearch = el("label", "sig-ai-search");
  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.checked = Boolean(handlers.useWebSearch);
  checkbox.disabled = !handlers.webSearchAvailable;
  checkbox.setAttribute("aria-label", "Search the wider web; may cost money");
  checkbox.addEventListener("change", (event) => handlers.onWebSearchChange?.(event.target.checked));
  aiSearch.append(checkbox, el("span", null, "Search the wider web (may cost money)"));
  box.append(aiSearch);
  box.append(el("p", "sig-hint", handlers.webSearchAvailable
    ? handlers.webSearchProvider === "firecrawl"
      ? "Optional: Search a few related pages across the wider web. Results include links and dates. Free public sources still work too."
      : "Optional: Add a wider web search for more products, alternatives, and pricing pages. This may cost money. Free public sources still work too."
    : "Wider web search isn't set up here. You can still search free public sources."));

  const actions = el("div", "sig-actions");
  const collect = el("button", "button secondary", "Search public sources");
  collect.type = "button";
  collect.addEventListener("click", () => handlers.onCollect?.());
  actions.append(collect);
  box.append(actions);
  box.append(el("p", "sig-hint", "Live search needs an internet connection. You can load a sample to explore this page instead."));
  return box;
}

function demoCard(result, handlers) {
  const box = section("Sample search", "Explore this page without searching the internet. Sample results are not live information.");
  if (result) {
    box.append(el("p", "sig-hint", "Showing " + (result.label || result.example) + ". This sample was not saved; its results and links are examples."));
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
  box.append(el("p", "sig-hint", "Sample information is marked clearly and is not saved."));
  return box;
}

function sourcesCard(sources, sample = false) {
  const list0 = sources || [];
  const box = section(
    sample ? "Example sources" : "Sources checked",
    sample
      ? "These sources are shown as examples; no live search was run."
      : list0.filter((source) => source.ok).length + " of " + list0.length + " " + (list0.length === 1 ? "source" : "sources") + " checked successfully.",
  );
  const list = el("div", "sig-sources");
  for (const source of list0) {
    const fetched = Number.isFinite(Number(source.fetched)) ? Number(source.fetched) : 0;
    const countUnit = fetched === 1 ? "item" : "items";
    const row = el("div", "sig-source " + (sample ? "demo" : (source.ok ? "ok" : "failed")));
    row.append(el("span", "sig-source-id", sourceName(source.id)));
    row.append(el("span", "sig-source-state", sample
      ? `${fetched} example ${countUnit}`
      : (source.ok ? `${fetched} ${countUnit} found` : "Could not check")));
    if (source.skipped && !source.note && !sample) row.append(el("span", "sig-source-note", source.skipped + " results left out"));
    if (source.note && !sample) row.append(el("span", "sig-source-note", source.note));
    list.append(row);
  }
  box.append(list);
  return box;
}

function coverageCard(brief, sample = false) {
  const coverage = (brief && brief.coverage) || { statements: [] };
  const box = section(
    sample ? "Example search summary" : "Search summary",
    sample ? "These counts describe the sample, not a live search." : "See what information we found and what was missing.",
  );
  if (!sample) for (const statement of coverage.statements) box.append(el("p", "sig-statement", statement));
  const facts = el("div", "sig-facts");
  const countLabel = (count, one, many) => Number(count) === 1 ? one : many;
  const add = (label, value) => {
    const cell = el("div", "sig-fact");
    cell.append(el("b", null, String(value)), el("small", null, label));
    facts.append(cell);
  };
  const citable = coverage.citable ?? 0;
  const trends = coverage.series ?? 0;
  const sources = coverage.distinctSources ?? 0;
  add(sample
    ? countLabel(citable, "example item", "example items")
    : countLabel(citable, "item linked to a source", "items linked to sources"), citable);
  add(sample
    ? countLabel(trends, "example trend", "example trends")
    : countLabel(trends, "trend", "trends"), trends);
  add(sample
    ? countLabel(sources, "different source", "different sources")
    : countLabel(sources, "different source", "different sources"), sources);
  if (!sample && coverage.byTier?.model_inferred) add("AI estimates", coverage.byTier.model_inferred);
  box.append(facts);
  return box;
}

function trendsCard(trends, sample = false) {
  const list = trends || [];
  const box = section(
    sample ? "Example changes over time" : "Changes over time",
    sample ? "Illustrative values only; these do not show real search activity." : "We show a trend only when there is enough information to support it.",
  );
  if (!list.length) {
    box.append(el("p", "sig-hint", "No information over time was found, so we cannot show a trend."));
    return box;
  }
  const grid = el("div", "sig-trends");
  for (const trend of list) {
    const card = el("div", "sig-trend");
    const head = el("div", "sig-trend-head");
    const label = String(trend.label || "Information").replace(/pageviews?/ig, (word) => word[0] === word[0].toUpperCase() ? "Page views" : "page views");
    const direction = {
      rising: ["rose", "Higher over time"],
      falling: ["fell", "Lower over time"],
      flat: ["stayed about the same", "About the same"],
      spike: ["had a one-day jump", "One-day jump"],
      "change-point": ["shifted part-way through", "Midway shift"],
      insufficient: ["is unclear from the available information", "Need more information"],
    }[trend.label_short] || ["changed over time", "Change over time"];
    head.append(el("strong", null, label), el("span", "sig-trend-chip " + trend.label_short, sample ? "Example" : direction[1]));
    card.append(head);
    if (trend.points_data && trend.points_data.length) card.append(sparkline(trend.points_data));
    card.append(el("p", "sig-sentence", sample
      ? `Example only: the sample values ${direction[0]}.`
      : `The available information ${direction[0]}.`));
    const meta = el("div", "sig-trend-meta");
    meta.append(el("span", null, trend.points + (sample ? " example dates" : " dates")));
    if (sample) meta.append(el("span", null, "Example data"));
    meta.append(tierBadge(trend.tier || "platform", sample));
    card.append(meta);
    grid.append(card);
  }
  box.append(grid);
  return box;
}

function themesCard(themes, incumbents, sample = false) {
  const themeList = themes || [];
  const incumbentList = incumbents || [];
  const box = section(sample ? "Example topics and products" : "Topics and other products", "Grouped by what the sources mention.");
  if (!themeList.length && !incumbentList.length) {
    box.append(el("p", "sig-hint", "This search did not find clear topics or other products to show."));
    return box;
  }
  const grid = el("div", "sig-two");
  if (incumbentList.length) {
    const left = el("div");
    left.append(el("h3", null, "Other products named"));
    const list = el("div", "sig-incumbents");
    for (const incumbent of incumbentList) {
      const row = el("div", "sig-incumbent");
      const prices = incumbent.prices || [];
      row.append(el("strong", null, incumbent.name));
      row.append(el("span", null, prices.length ? " · " + prices[0].amount + " " + prices[0].currency : ""));
      row.append(tierBadge(incumbent.tier, sample));
      list.append(row);
    }
    left.append(list);
    grid.append(left);
  }
  if (themeList.length) {
    const right = el("div");
    right.append(el("h3", null, "Topics"));
    const list = el("div", "sig-themes");
    for (const theme of themeList.slice(0, 10)) {
      const row = el("div", "sig-theme");
      const count = Number(theme.count) || 0;
      row.append(el("span", "sig-theme-name", theme.theme));
      row.append(el("span", "sig-theme-count", `mentioned ${count} ${count === 1 ? "time" : "times"}`));
      row.append(tierBadge(theme.tier, sample));
      list.append(row);
    }
    right.append(list);
    grid.append(right);
  }
  box.append(grid);
  return box;
}

function evidenceCard(items, handlers, sample = false) {
  const rows = items || [];
  const box = section(
    sample ? "Example information" : "Information we found",
    sample ? "These example items were not collected from live sources." : "Check who published each item. Open the original source when a link is available.",
  );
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
    head.append(tierBadge(item.tier, sample || item.demo));
    head.append(el("strong", null, item.title || String(item.text || "").slice(0, 80)));
    row.append(head);
    row.append(el("span", "sig-evidence-text", String(item.text || "").slice(0, 220)));

    const foot = el("span", "sig-evidence-foot");
    foot.append(el("span", null, publisherName(item.source)));
    foot.append(el("span", null, sample || item.demo ? "Example source" : (item.url || "")));
    row.append(foot);
    list.append(row);
  }
  box.append(list);
  return box;
}

function savedResearchCard(research) {
  const box = section("Sources already in this report", "These links add public context. They are not customer feedback and do not change the simulation.");
  box.append(el("p", "sig-hint", `Search: ${research.search || "not recorded"} · Saved ${displayDate(research.collectedAt)}`));
  const list = el("ul", "sig-saved-list");
  for (const item of research.sources || []) {
    const row = el("li", "sig-saved-source");
    let linkUrl = "";
    try {
      const url = new URL(String(item.url || ""));
      const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
      const localHost = host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal") || host.endsWith(".local");
      const ipLiteral = host.includes(":") || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host);
      if (["http:", "https:"].includes(url.protocol) && !url.username && !url.password && !localHost && !ipLiteral) linkUrl = url.href;
    } catch { /* A broken citation stays readable without becoming a link. */ }
    if (linkUrl) {
      const link = el("a", "sig-saved-title", item.title || "Untitled source");
      link.href = linkUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      row.append(link);
    } else row.append(el("strong", "sig-saved-title", item.title || "Untitled source"));
    row.append(el("span", "sig-saved-meta", `${sourceName(item.source)} · ${TIER_COPY[item.tier] || "Source type not recorded"}${item.sourceDate ? ` · date in source ${displayDate(item.sourceDate)}` : ""}`));
    list.append(row);
  }
  box.append(list);
  return box;
}

function briefCard(brief) {
  const box = section("More about this search", "Open the full notes for source coverage and details.");
  const details = el("details", "sig-details");
  details.append(el("summary", null, "See the full search notes"));
  details.append(renderBriefText((brief && brief.markdown) || ""));
  box.append(details);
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
  title.append(el("h1", null, "Public information"));
  title.append(el("p", null, result && result.demo
    ? "These example results help you explore the page. They were not collected from live sources."
    : result
      ? "Review public information collected for this idea, and check each source before relying on it."
      : "Search public sources for information about this idea. Review each source before relying on it."));
  head.append(title);
  if (result) {
    head.append(el("span", "sig-mode " + (result.demo ? "demo" : "live"), result.demo ? "sample" : "collected"));
  }
  wrap.append(head);

  if (result) {
    const actions = el("div", "sig-actions");
    const searchAgain = el("button", "button secondary", "Search again");
    searchAgain.type = "button";
    searchAgain.addEventListener("click", () => options.onEditSearch?.());
    actions.append(searchAgain);
    wrap.append(actions);
    if (!result.demo) {
      const attached = state.view?.publicResearch;
      const citationNote = el("div", "sig-citation-note");
      citationNote.append(el("p", null, result.items?.length > 20
        ? `This search found ${result.items.length} sources. Narrow the search phrase before adding sources; one report can include up to 20.`
        : attached?.sources?.length
          ? `Your report includes ${attached.sources.length} public sources, saved ${displayDate(attached.collectedAt)}. They add context; they do not change simulated customer behavior or count as customer feedback.`
          : "Public information adds context. It does not change simulated customer behavior or count as customer feedback."));
      const canAttach = Boolean(state.view?.id && state.view.status === "complete" && !state.view.demo && !state.view.fixture && result.items?.length && result.items.length <= 20);
      if (canAttach) {
        const attach = el("button", "button secondary", data.attachingResearch ? "Adding sources…" : attached?.sources?.length ? "Update sources in report" : "Include sources in report");
        attach.type = "button";
        attach.disabled = Boolean(data.attachingResearch);
        attach.setAttribute("aria-busy", String(Boolean(data.attachingResearch)));
        attach.addEventListener("click", () => options.onAttachResearch?.());
        citationNote.append(attach);
      } else if (state.view?.id && state.view.status !== "complete") {
        citationNote.append(el("p", "sig-hint", "Finish the simulation before adding sources to its report."));
      }
      wrap.append(citationNote);
    }
  }

  if (data.error) wrap.append(el("div", "inline-error", data.error));
  if (data.loading) wrap.append(el("p", "sig-hint", "Searching public sources…"));
  if (!result && state.view?.publicResearch?.sources?.length) wrap.append(savedResearchCard(state.view.publicResearch));
  if (result && result.demo) wrap.append(el("div", "sig-banner", result.note || "Example data only. These results, figures, comments, and links were not captured from live sources."));
  if (data.selected) wrap.append(evidenceDetail(data.selected, Boolean(result && result.demo)));

  if (result) {
    const sample = Boolean(result.demo);
    wrap.append(sourcesCard(result.sources, sample));
    wrap.append(coverageCard(result.brief, sample));
    const seriesById = new Map((result.series || []).map((entry) => [entry.id, entry]));
    const trends = ((result.brief && result.brief.trends) || []).map((trend) => ({
      ...trend,
      points_data: (seriesById.get(trend.id) || {}).points || [],
    }));
    wrap.append(trendsCard(trends, sample));
    wrap.append(themesCard(result.brief && result.brief.themes, result.brief && result.brief.incumbents, sample));
    const quotes = (result.brief && result.brief.quotes) || [];
    if (quotes.length) {
      const box = section(
        sample ? "Example comments" : "Comments in public sources",
        sample ? "These comments are examples, not feedback collected from real customers." : "Comments from public sources may not represent all customers. Check the original source.",
      );
      for (const quote of quotes) box.append(el("p", "sig-quote", quote.text));
      wrap.append(box);
    }
    wrap.append(evidenceCard(result.items, options, sample));
    wrap.append(briefCard(result.brief));
  } else if (!data.loading) {
    wrap.append(planCard(data.plan, {
      ...options,
      webSearchAvailable: data.webSearchAvailable,
      webSearchProvider: data.webSearchProvider,
      useWebSearch: data.useWebSearch,
    }));
  }

  wrap.append(demoCard(result && result.demo ? result : null, options));
  return wrap;
}

function evidenceDetail(item, fromSample = false) {
  const sample = Boolean(fromSample || item.demo);
  const box = section(sample ? "Example source details" : "Source details", sample
    ? "This is example information, not a source collected from the web."
    : "See where this information came from before relying on it.");
  const head = el("div", "sig-evidence-head");
  head.append(tierBadge(item.tier, sample));
  head.append(el("strong", null, item.title || "Untitled item"));
  box.append(head);
  box.append(el("p", "sig-evidence-text", String(item.text || "")));
  const foot = el("dl", "fact-list");
  const add = (label, value) => {
    const row = el("div", "fact");
    row.append(el("dt", null, label), el("dd", null, value));
    foot.append(row);
  };
  add("Published by", publisherName(item.source));
  add("Kind of source", TIER_COPY[item.tier] || "Source type unknown");
  add(sample ? "Example date" : "Date collected", displayDate(item.at));
  add("Topics", (item.themes || []).join(", ") || "—");
  if (item.proof && item.proof.incumbent) add("Product named", item.proof.incumbent + (item.proof.price ? " · " + item.proof.price + " " + (item.proof.currency || "") : ""));
  box.append(foot);
  if (sample) {
    box.append(el("p", "sig-hint", "This example does not link to a live source."));
  } else if (item.url) {
    try {
      const url = new URL(item.url);
      if (url.protocol === "http:" || url.protocol === "https:") {
        const link = el("a", "sig-source-link", "Open the original source");
        link.href = url.href;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        box.append(link);
      }
    } catch {
      // Keep invalid source addresses visible as text, but never make them clickable.
      box.append(el("p", "sig-hint", "This source does not have a usable web address."));
    }
  }
  return box;
}

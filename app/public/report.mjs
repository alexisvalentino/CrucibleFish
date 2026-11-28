// Print-ready report, built from the same view model the studio reads.
// No model call, no extra provider cost.

import { STAGES, STAGE_LABELS, STAGE_STYLE, stageAt, stageCountsAt } from "./lens.mjs";

const $ = (selector) => (typeof document === "undefined" ? null : document.querySelector(selector));
const params = typeof location === "undefined" ? new URLSearchParams() : new URLSearchParams(location.search);
const runId = params.get("run");

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function section(title, note) {
  const node = el("section", "rep-section");
  node.append(el("h2", null, title));
  if (note) node.append(el("p", "rep-note", note));
  return node;
}

function table(caption, head, rows, foot) {
  const node = el("table", "rep-table");
  node.append(el("caption", null, caption));
  const thead = el("thead");
  const headRow = el("tr");
  for (const label of head) headRow.append(el("th", null, label));
  thead.append(headRow);
  node.append(thead);
  const tbody = el("tbody");
  for (const row of rows) {
    const tr = el("tr");
    for (const value of row) tr.append(el("td", null, String(value)));
    tbody.append(tr);
  }
  if (foot) {
    const tr = el("tr", "rep-total");
    for (const value of foot) tr.append(el("td", null, String(value)));
    tbody.append(tr);
  }
  node.append(tbody);
  return node;
}

function keyFigure(label, value, note) {
  const box = el("div", "rep-figure");
  box.append(el("strong", null, String(value)), el("span", null, label));
  if (note) box.append(el("small", null, note));
  return box;
}

function render(view, tick) {
  const root = $("#reportRoot");
  if (!root) throw new Error("The report page has no root element.");
  document.title = `${view.startupName} — CrucibleFish report`;
  root.textContent = "";
  root.setAttribute("aria-busy", "false");

  const counts = stageCountsAt(view, tick);
  const active = counts.active + counts.paying;
  const total = view.agents.length;
  const lastTick = Math.max(0, (view.ticks?.completed || view.series.length || 1) - 1);

  // Header
  const head = el("header", "rep-head");
  head.append(el("p", "rep-kicker", view.fixture ? "Generated fixture run" : view.legacy ? "Converted legacy run" : view.demo ? "Demo run" : "Live run"));
  head.append(el("h1", null, view.startupName));
  head.append(el("p", "rep-pitch", view.brief.oneLinePitch || "No pitch recorded."));
  const facts = el("dl", "rep-facts");
  for (const [label, value] of [
    ["Customer", view.brief.targetCustomer],
    ["Geography", view.brief.targetGeography],
    ["Payer", view.brief.businessModel],
    ["Price", view.brief.proposedPricing],
    ["Run id", view.id],
    ["Seed", view.seed ?? "—"],
    ["Days", view.ticks?.planned],
    ["Events", view.eventCount],
    ["Read at day", `${tick} of ${lastTick}`],
  ]) {
    if (!value && value !== 0) continue;
    const row = el("div");
    row.append(el("dt", null, label), el("dd", null, String(value)));
    facts.append(row);
  }
  head.append(facts);
  root.append(head);

  // Limits
  const limits = section("What this is, and what it is not");
  limits.append(el("p", "rep-note", "These are synthetic customers produced by a model or by simple rules. No real person was observed or interviewed. Nothing here is a forecast, a revenue projection, verified market sizing, or evidence of investor interest. Use it to design real tests, not to replace them."));
  const caveat = view.summary?.cleanliness;
  if (caveat && caveat.consistent === false) {
    limits.append(el("p", "rep-caveat", caveat.note || "This run contains returns to activity with no recorded cause."));
  }
  if (view.fixture) {
    limits.append(el("p", "rep-caveat", "This run is a fixture: a deterministic rule simulation used to demonstrate the instrument. It contains no model output."));
  }
  root.append(limits);

  // Key numbers
  const numbers = section("The run at a glance", `Measured on day ${tick}.`);
  const figures = el("div", "rep-figures");
  figures.append(
    keyFigure("active", active, `${Math.round((active / Math.max(1, total)) * 100)}% of ${total}`),
    keyFigure("paying", counts.paying, "customers"),
    keyFigure("churned", counts.churned, "customers"),
  );
  const peak = view.series.reduce((best, entry) => (entry.activeShare > (best?.activeShare ?? -1) ? entry : best), null);
  if (peak) figures.append(keyFigure("peak day", peak.tick, `${Math.round(peak.activeShare * 100)}% active`));
  numbers.append(figures);
  const friction = view.summary?.topFrictions?.[0];
  if (friction && friction.count >= 5) {
    numbers.append(el("p", "rep-note", `Most common friction: ${friction.theme} (${friction.count} customers).`));
  } else {
    numbers.append(el("p", "rep-note", "This run does not support a single main friction: the complaints are too scattered to name one."));
  }
  numbers.append(el("p", "rep-note", "Figures are single runs. Ranges across replicates arrive with the ensemble work; treat one run as an anecdote with a shape."));
  root.append(numbers);

  // Stage table
  const stages = section("Population by segment and stage", `Day ${tick}.`);
  const rows = (view.segments.length ? view.segments : [{ id: "all", name: "All agents" }]).map((segment) => {
    const members = view.agents.filter((agent) => segment.id === "all" || agent.segmentId === segment.id);
    const stageCounts = Object.fromEntries(STAGES.map((stage) => [stage, 0]));
    for (const agent of members) stageCounts[stageAt(agent, tick)] += 1;
    return [segment.name, members.length, ...STAGES.map((stage) => stageCounts[stage]), stageCounts.active + stageCounts.paying];
  });
  stages.append(table(
    "Synthetic customers by segment and stage",
    ["Segment", "Agents", ...STAGES.map((stage) => STAGE_LABELS[stage]), "Active"],
    rows,
    ["All", total, ...STAGES.map((stage) => counts[stage]), active],
  ));
  stages.append(el("p", "rep-note", "Stage definitions: unaware has not heard of it; aware knows and has not tried; trial is testing; active uses it; paying is active and charged; lapsed has stopped but not rejected it; churned is gone."));
  root.append(stages);

  // Timeline
  const timeline = section("Stage membership by day");
  timeline.append(table(
    "Every recorded day",
    ["Day", "Active", "Paying", "Lapsed", "Churned"],
    view.series.map((entry) => {
      const dayCounts = stageCountsAt(view, entry.tick);
      return [`Day ${entry.tick}`, dayCounts.active + dayCounts.paying, dayCounts.paying, dayCounts.lapsed, dayCounts.churned];
    }),
  ));
  root.append(timeline);

  // Legacy extras
  if (view.threads?.length) {
    const threads = section("Recorded threads", "Written before the population existed, so they are seed evidence rather than observed behaviour.");
    const list = el("ul", "rep-list");
    for (const thread of view.threads) {
      const item = el("li");
      item.append(el("strong", null, thread.postTitleOrHook || thread.threadId));
      item.append(el("span", null, ` — round ${thread.round}, ${thread.authorName}, ${thread.sentiment}`));
      if (thread.postBody) item.append(el("p", null, thread.postBody));
      list.append(item);
    }
    threads.append(list);
    root.append(threads);
  }

  if (view.critique?.executiveDiagnosis) {
    const critique = section("Model critique", "Model-generated. Verify every claim independently.");
    critique.append(el("p", "rep-note", view.critique.executiveDiagnosis));
    if (view.critique.recommendedGodsEyePivotSummary) {
      critique.append(el("p", "rep-caveat", `Suggested change, not tested: ${view.critique.recommendedGodsEyePivotSummary}`));
    }
    root.append(critique);
  }

  const provenance = el("footer", "rep-foot");
  provenance.append(el("p", null, `Generated locally by CrucibleFish from run ${view.id}. No model call was made to build this report.`));
  provenance.append(el("p", null, `Population ${total} · days ${view.ticks?.planned} · events ${view.eventCount} · seed ${view.seed ?? "—"}.`));
  root.append(provenance);

  const print = $("#printReportBtn");
  if (print) print.disabled = false;
}

async function boot() {
  const root = $("#reportRoot");
  const print = $("#printReportBtn");
  if (print) print.addEventListener("click", () => window.print());
  if (!root) return;
  if (!runId) {
    root.setAttribute("aria-busy", "false");
    root.textContent = "";
    root.append(el("p", "rep-note", "No run selected. Open a run in the studio and choose Report."));
    return;
  }
  try {
    const response = await fetch(`/api/runs/${encodeURIComponent(runId)}/view`);
    if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || "That run could not be read.");
    const view = await response.json();
    const requested = Number(params.get("tick"));
    const tick = Number.isInteger(requested) ? Math.max(0, Math.min(requested, Math.max(0, view.series.length - 1))) : Math.max(0, view.series.length - 1);
    render(view, tick);
  } catch (error) {
    root.setAttribute("aria-busy", "false");
    root.textContent = "";
    root.append(el("p", "rep-caveat", error.message));
  }
}

// Only boot in a browser; the renderer itself is importable for tests.
if (typeof document !== "undefined" && typeof location !== "undefined") boot();

export { render, table, keyFigure };

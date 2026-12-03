// Table equivalents for the world lenses.
//
// Every visual lens has a table a screen reader and a keyboard can use. Same
// numbers, same day, no separate source.

import { STAGES, STAGE_LABELS, stageAt, stageCountsAt, el } from "./lens.mjs";

const pct = (count, total) => `${Math.round((count / Math.max(1, total)) * 100)}%`;

function table(caption, head, body, foot) {
  const node = el("table", "lens-table");
  const cap = el("caption", null, caption);
  node.append(cap);
  const thead = el("thead");
  const headRow = el("tr");
  for (const label of head) {
    const th = el("th", null, label);
    th.scope = "col";
    headRow.append(th);
  }
  thead.append(headRow);
  node.append(thead);

  const tbody = el("tbody");
  for (const row of body) {
    const tr = el("tr");
    for (const [index, value] of row.entries()) {
      const cell = el(index === 0 ? "th" : "td", null, String(value));
      if (index === 0) cell.scope = "row";
      tr.append(cell);
    }
    tbody.append(tr);
  }
  if (foot) {
    const tr = el("tr", "total");
    for (const [index, value] of foot.entries()) {
      const cell = el(index === 0 ? "th" : "td", null, String(value));
      if (index === 0) cell.scope = "row";
      tr.append(cell);
    }
    tbody.append(tr);
  }
  node.append(tbody);
  return node;
}

export function segmentsTable(view, state) {
  const wrap = el("div", "lens-table-wrap");
  const total = view.agents.length;
  const repeatedDay = view.ensemble?.cohortTicks?.find((entry) => entry.tick === state.tick);
  const rangeText = (id) => {
    if (!view.ensemble?.count) return "Repeat the run to compare";
    const cohort = repeatedDay?.cohorts?.find((entry) => entry.id === id);
    if (!cohort?.stillUsing?.n) return "Not available";
    const countRange = (range) => `${Math.floor(range.low)}–${Math.ceil(range.high)}`;
    return `${countRange(cohort.stillUsing)} using; ${countRange(cohort.paying)} paying (${view.ensemble.count} runs)`;
  };
  const rows = view.segments.length
    ? view.segments.map((segment) => {
      const members = view.agents.filter((agent) => agent.segmentId === segment.id);
      const counts = Object.fromEntries(STAGES.map((stage) => [stage, 0]));
      for (const agent of members) counts[stageAt(agent, state.tick)] += 1;
      const using = counts.active + counts.paying;
      return [segment.name, members.length, ...STAGES.map((stage) => counts[stage]), `${using} of ${members.length} (${pct(using, members.length)})`, rangeText(segment.id)];
    })
    : [["All customers", total, ...STAGES.map((stage) => stageCountsAt(view, state.tick)[stage]), `${stageCountsAt(view, state.tick).active + stageCountsAt(view, state.tick).paying} of ${total} (${pct(stageCountsAt(view, state.tick).active + stageCountsAt(view, state.tick).paying, total)})`, rangeText("all")]];

  const totals = stageCountsAt(view, state.tick);
  wrap.append(table(
    `Computer-made customer status by group on day ${state.tick + 1}, from ${total} profiles`,
    ["Group", "Profiles", ...STAGES.map((stage) => STAGE_LABELS[stage]), "Still using", "Variation across repeats"],
    rows,
    ["All groups", total, ...STAGES.map((stage) => totals[stage]), `${totals.active + totals.paying} of ${total} (${pct(totals.active + totals.paying, total)})`, rangeText("all")],
  ));
  wrap.append(el("p", "lens-table-note", "Counts show this group of computer-made profiles, not a survey. Repeat ranges show how outcomes varied between simulation runs."));
  return wrap;
}

export function timelineTable(view, state) {
  const wrap = el("div", "lens-table-wrap");
  // The same markers the drawn timeline carries, as text in the same table.
  const markers = new Map();
  for (const finding of view.findings || []) {
    if (!Number.isInteger(finding?.tick)) continue;
    if (!markers.has(finding.tick)) markers.set(finding.tick, []);
    markers.get(finding.tick).push(finding);
  }
  const rows = (view.series || []).map((entry) => {
    const counts = stageCountsAt(view, entry.tick);
    return [
      `Day ${entry.tick}`,
      counts.active + counts.paying,
      counts.paying,
      counts.lapsed,
      counts.churned,
      pct(counts.active + counts.paying, view.agents.length),
      (markers.get(entry.tick) || []).map((finding) => finding.title).join("; ") || "—",
    ];
  });
  wrap.append(table(
    `Customer status by day. You are viewing day ${state.tick}. The last column lists what the app found on each day.`,
    ["Day", "Still using it", "Paying", "Stopped for now", "Left for good", "Share using it", "What happened"],
    rows,
  ));
  return wrap;
}

export function networkTable(view, state) {
  const wrap = el("div", "lens-table-wrap");
  if (!view.capabilities.network) {
    wrap.append(el("div", "empty-state", "This run has no customer connections to show."));
    return wrap;
  }
  const degree = new Map();
  for (const edge of view.graph?.edges || []) {
    degree.set(edge.source, (degree.get(edge.source) || 0) + 1);
    degree.set(edge.target, (degree.get(edge.target) || 0) + 1);
  }
  const rows = [...view.agents]
    .sort((a, b) => (degree.get(b.id) || 0) - (degree.get(a.id) || 0))
    .slice(0, 25)
    .map((agent) => [agent.name, agent.segmentName, degree.get(agent.id) || 0, STAGE_LABELS[stageAt(agent, state.tick)]]);
  wrap.append(table(
    `The 25 customers with the most connections on day ${state.tick}. ${view.graph?.edgeCount || 0} connections in total.`,
    ["Customer", "Group", "Connections", "What they are doing"],
    rows,
  ));
  return wrap;
}

export function lensTable(view, state) {
  if (state.lens === "flow") return timelineTable(view, state);
  if (state.lens === "network") return networkTable(view, state);
  return segmentsTable(view, state);
}

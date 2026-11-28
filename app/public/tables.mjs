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
  const rows = view.segments.length
    ? view.segments.map((segment) => {
      const members = view.agents.filter((agent) => agent.segmentId === segment.id);
      const counts = Object.fromEntries(STAGES.map((stage) => [stage, 0]));
      for (const agent of members) counts[stageAt(agent, state.tick)] += 1;
      return [segment.name, members.length, ...STAGES.map((stage) => counts[stage]), counts.active + counts.paying];
    })
    : [["All agents", total, ...STAGES.map((stage) => stageCountsAt(view, state.tick)[stage]), stageCountsAt(view, state.tick).active + stageCountsAt(view, state.tick).paying]];

  const totals = stageCountsAt(view, state.tick);
  wrap.append(table(
    `Population by segment and stage on day ${state.tick}, out of ${total} agents`,
    ["Segment", "Agents", ...STAGES.map((stage) => STAGE_LABELS[stage]), "Active"],
    rows,
    ["All segments", total, ...STAGES.map((stage) => totals[stage]), totals.active + totals.paying],
  ));
  return wrap;
}

export function timelineTable(view, state) {
  const wrap = el("div", "lens-table-wrap");
  const rows = (view.series || []).map((entry) => {
    const counts = stageCountsAt(view, entry.tick);
    return [
      `Day ${entry.tick}`,
      counts.active + counts.paying,
      counts.paying,
      counts.lapsed,
      counts.churned,
      pct(counts.active + counts.paying, view.agents.length),
    ];
  });
  wrap.append(table(
    `Stage membership by day. Current day is ${state.tick}.`,
    ["Day", "Active", "Paying", "Lapsed", "Churned", "Active share"],
    rows,
  ));
  return wrap;
}

export function networkTable(view, state) {
  const wrap = el("div", "lens-table-wrap");
  if (!view.capabilities.network) {
    wrap.append(el("div", "empty-state", "This run has no ties to tabulate. It was written in a single pass."));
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
    `The 25 most connected agents on day ${state.tick}. ${view.graph?.edgeCount || 0} ties in total.`,
    ["Agent", "Segment", "Ties", "Stage"],
    rows,
  ));
  return wrap;
}

export function lensTable(view, state) {
  if (state.lens === "flow") return timelineTable(view, state);
  if (state.lens === "network") return networkTable(view, state);
  return segmentsTable(view, state);
}

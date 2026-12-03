// World lenses. Pure renderers: given a view model and a tick, return DOM or SVG.
// No lens invents data a run does not contain.

export const STAGES = ["unaware", "aware", "trial", "active", "paying", "lapsed", "churned"];

export const STAGE_LABELS = {
  unaware: "Hasn't heard yet",
  aware: "Heard about it",
  trial: "Trying it",
  active: "Using it",
  paying: "Paying",
  lapsed: "Stopped for now",
  churned: "Left for good",
};

/** Colour is never the only cue: each stage also carries a glyph. */
export const STAGE_STYLE = {
  unaware: { color: "#3d4d60", mark: "·" },
  aware: { color: "#5f9dff", mark: "a" },
  trial: { color: "#4ed6e3", mark: "t" },
  active: { color: "#ffb02e", mark: "A" },
  paying: { color: "#3ad29b", mark: "$" },
  lapsed: { color: "#c9a227", mark: "l" },
  churned: { color: "#6b7887", mark: "×" },
};

/** The accent the timeline and cursors draw with. One value, in one place. */
export const ACCENT = "#ffb02e";

/** The stage an agent was in at the end of a given tick. */
export function stageAt(agent, tick) {
  let stage = agent?.initialStage || "unaware";
  for (const change of agent.changes || []) {
    if (change.tick > tick) break;
    stage = change.stage;
  }
  return stage;
}

export function stageCountsAt(view, tick) {
  const counts = Object.fromEntries(STAGES.map((stage) => [stage, 0]));
  for (const agent of view.agents) counts[stageAt(agent, tick)] += 1;
  return counts;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function legend() {
  return STAGES.map((stage) => ({ stage, ...STAGE_STYLE[stage] }));
}

// ── Segments lens ───────────────────────────────────────────────────────────

export function renderSegments(view, state) {
  const wrap = el("div", "seg-grid");
  const hasRepeats = Boolean(view.ensemble?.count);
  const hasGroupRanges = Boolean(view.ensemble?.cohortTicks?.length);
  wrap.append(el("p", "seg-evidence-note", hasGroupRanges
    ? "These customer groups are computer-made examples, not a survey. Repeating the same setup shows how much results can vary for each group."
    : hasRepeats
      ? "These saved repeats do not include results by customer group. Repeat the scenario to compare groups."
    : "These are computer-made profiles, not a real customer sample. Repeat the run to see how outcomes vary."));
  const segments = view.segments.length
    ? view.segments
    : [{ id: "all", name: "All customers", members: view.agents.length }];
  const dots = [];

  for (const segment of segments) {
    const card = el("section", `seg-card${state.selectedSegmentId === segment.id ? " selected" : ""}`);
    card.dataset.segment = segment.id;

    const head = el("div", "seg-head");
    head.append(el("strong", null, segment.name));
    const members = view.agents.filter((agent) => segment.id === "all" || agent.segmentId === segment.id);
    head.append(el("small", null, `${members.length} customers`));
    card.append(head);

    const counts = Object.fromEntries(STAGES.map((stage) => [stage, 0]));
    for (const agent of members) counts[stageAt(agent, state.tick)] += 1;
    const using = counts.active + counts.paying;
    const share = Math.round((using / Math.max(1, members.length)) * 100);
    card.append(el("p", "seg-status", `Day ${state.tick + 1}: ${using} of ${members.length} still using (${share}%), ${counts.paying} paying.`));

    const cohortDay = view.ensemble?.cohortTicks?.find((entry) => entry.tick === state.tick);
    const repeated = cohortDay?.cohorts?.find((entry) => entry.id === segment.id);
    if (repeated && view.ensemble?.count) {
      const countRange = (range, action) => {
        const low = Math.floor(range.low);
        const high = Math.ceil(range.high);
        if (low === 0 && high === 0) return `no one ${action} in any repeat run`;
        if (low === high) return `${low} of ${members.length} ${action} in all ${view.ensemble.count} repeat runs`;
        return `${low}–${high} of ${members.length} ${action}`;
      };
      card.append(el("p", "seg-repeat", `Across ${view.ensemble.count} repeat runs: ${countRange(repeated.stillUsing, "still used it")}; ${countRange(repeated.paying, "paid")}.`));
    } else if (view.ensemble?.count) {
      card.append(el("p", "seg-repeat", "Group range unavailable for this day."));
    }

    if (typeof segment.share === "number") {
      const mix = el("div", "seg-mix");
      for (const stage of STAGES) {
        if (!counts[stage]) continue;
        const bar = document.createElement("i");
        bar.style.background = STAGE_STYLE[stage].color;
        bar.style.width = `${(counts[stage] / Math.max(1, members.length)) * 100}%`;
        bar.title = `${STAGE_LABELS[stage]}: ${counts[stage]}`;
        mix.append(bar);
      }
      card.append(mix);
    }

    const body = el("div", "seg-body");
    for (const agent of members) {
      const stage = stageAt(agent, state.tick);
      const dot = el("button", `agent-dot${state.selectedAgentId === agent.id ? " selected" : ""}`);
      dot.type = "button";
      dot.dataset.agent = agent.id;
      dot.style.background = STAGE_STYLE[stage].color;
      dot.title = `${agent.name} · ${STAGE_LABELS[stage]}`;
      dot.setAttribute("aria-label", `${agent.name}, ${STAGE_LABELS[stage]}, ${agent.segmentName}`);
      dot.append(el("span", "mark", STAGE_STYLE[stage].mark));
      body.append(dot);
      dots.push(dot);
    }
    card.append(body);
    wrap.append(card);
  }

  // Roving tabindex: one dot is in the sequential tab order, arrows move within
  // the population instead of forcing 100 tab stops.
  const focusId = dots.some((dot) => dot.dataset.agent === state.gridFocusId) ? state.gridFocusId : dots[0]?.dataset.agent;
  for (const dot of dots) dot.tabIndex = dot.dataset.agent === focusId ? 0 : -1;

  const move = (from, key) => {
    const index = dots.findIndex((dot) => dot.dataset.agent === from);
    if (index < 0) return null;
    if (key === "Home") return dots[0];
    if (key === "End") return dots.at(-1);
    const delta = key === "ArrowRight" || key === "ArrowDown" ? 1 : -1;
    return dots[(index + delta + dots.length) % dots.length];
  };

  wrap.addEventListener("keydown", (event) => {
    if (!["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const current = event.target.closest("[data-agent]");
    if (!current) return;
    event.preventDefault();
    const next = move(current.dataset.agent, event.key);
    if (!next) return;
    for (const dot of dots) dot.tabIndex = dot === next ? 0 : -1;
    next.focus();
    wrap.dispatchEvent(new CustomEvent("focus-agent", { detail: next.dataset.agent, bubbles: true }));
  });

  return { node: wrap, legend: legend() };
}

// ── Flow lens ───────────────────────────────────────────────────────────────

/** A strip label, so both strips speak in the same voice. */
function flowLabel(ns, x, y, text, anchor = "start") {
  const node = document.createElementNS(ns, "text");
  node.setAttribute("class", "flow-label");
  node.setAttribute("x", String(x));
  node.setAttribute("y", String(y));
  node.setAttribute("text-anchor", anchor);
  node.textContent = text;
  return node;
}

/** Stacked stage bands across the whole run, with the current tick marked. */
export function renderFlow(view, state) {
  const ticks = view.series.length ? view.series.map((entry) => entry.tick) : [0];
  const width = 1000;
  // Anything below the stack gets its own labelled strip and its own axis.
  // Two scales sharing one area is how a chart starts lying.
  const ensemble = Array.isArray(view.ensemble?.ticks) && view.ensemble.ticks.length ? view.ensemble : null;
  const comparison = state?.compare?.on && Array.isArray(state.compare.data?.series) && state.compare.data.series.length
    ? state.compare.data
    : null;
  const strips = (ensemble ? 1 : 0) + (comparison ? 1 : 0);
  const height = 260 + strips * 70;
  const pad = { top: 8, bottom: 22, left: 8, right: 8 };
  const plotH = 260 - pad.top - pad.bottom;
  const columnW = (width - pad.left - pad.right) / Math.max(1, ticks.length - 1);

  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("class", "flow-svg");
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "How customer status changes over time");

  const series = ticks.map((tick) => stageCountsAt(view, tick));
  const total = Math.max(1, view.agents.length);

  // Cumulative bands, drawn bottom-up in stage order.
  const baseline = new Array(ticks.length).fill(0);
  for (const stage of STAGES) {
    const top = series.map((counts, index) => baseline[index] + counts[stage] / total);
    const points = [
      ...series.map((counts, index) => `${pad.left + index * columnW},${pad.top + plotH * (1 - baseline[index])}`),
      ...series.map((counts, index) => `${pad.left + index * columnW},${pad.top + plotH * (1 - top[index])}`).reverse(),
    ];
    const poly = document.createElementNS(ns, "polygon");
    poly.setAttribute("points", points.join(" "));
    poly.setAttribute("fill", STAGE_STYLE[stage].color);
    poly.setAttribute("class", "flow-band");
    poly.append(Object.assign(document.createElementNS(ns, "title"), { textContent: `${STAGE_LABELS[stage]} — current ${series.at(-1)[stage]}` }));
    svg.append(poly);
    for (let index = 0; index < top.length; index += 1) baseline[index] = top[index];
  }

  const cursorX = pad.left + Math.min(state.tick, ticks.length - 1) * columnW;
  const cursor = document.createElementNS(ns, "line");
  cursor.setAttribute("x1", cursorX);
  cursor.setAttribute("x2", cursorX);
  cursor.setAttribute("y1", pad.top);
  cursor.setAttribute("y2", pad.top + plotH);
  cursor.setAttribute("stroke", ACCENT);
  cursor.setAttribute("stroke-width", "1.5");
  cursor.setAttribute("stroke-dasharray", "3 3");
  svg.append(cursor);

  for (const [index, value] of ["day 0", `day ${ticks.length - 1}`].entries()) {
    svg.append(flowLabel(ns, index === 0 ? pad.left : width - pad.right, 254, value, index === 0 ? "start" : "end"));
  }

﻿  let strip = 0;
  const pct = (value) => `${Math.round(value * 100)}%`;

  /**
   * A strip's axis, computed from its own data and then declared in its caption.
   * A tight band on a 0–100% axis is a hairline; a zoomed axis that does not say
   * where it starts is a lie. This does the first and says so.
   */
  const stripAxis = (values) => {
    const list = (values || []).map(Number).filter(Number.isFinite);
    const min = list.length ? Math.min(...list) : 0;
    const max = list.length ? Math.max(...list) : 1;
    const span = max - min || 0.02;
    const low = Math.max(0, min - span * 0.2);
    const high = Math.min(1, max + span * 0.2);
    return { low, high: high - low < 0.005 ? Math.min(1, low + 0.005) : high };
  };

  const stripGuide = (y) => {
    const line = document.createElementNS(ns, "line");
    line.setAttribute("x1", String(pad.left));
    line.setAttribute("x2", String(width - pad.right));
    line.setAttribute("y1", String(y));
    line.setAttribute("y2", String(y));
    line.setAttribute("class", "flow-guide");
    return line;
  };

  if (ensemble) {
    const top = 276 + strip * 70;
    const stripH = 40;
    strip += 1;
    const bandTicks = ensemble.ticks;
    const bandW = (width - pad.left - pad.right) / Math.max(1, bandTicks.length - 1);
    const axis = stripAxis(bandTicks.flatMap((entry) => [entry.activeShare.low, entry.activeShare.high]));
    const place = (value) => top + stripH * (1 - (Math.min(axis.high, Math.max(axis.low, Number(value) || 0)) - axis.low) / (axis.high - axis.low));
    const at = (index, value) => `${pad.left + index * bandW},${place(value)}`;

    const ribbon = document.createElementNS(ns, "polygon");
    ribbon.setAttribute("points", [
      ...bandTicks.map((entry, index) => at(index, entry.activeShare.high)),
      ...bandTicks.map((entry, index) => at(index, entry.activeShare.low)).reverse(),
    ].join(" "));
    ribbon.setAttribute("class", "flow-range");
    ribbon.append(Object.assign(document.createElementNS(ns, "title"), {
      textContent: `Customer use across ${ensemble.count} repeat runs. The shaded band covers most results.`,
    }));
    svg.append(stripGuide(top), stripGuide(top + stripH), ribbon);

    const median = document.createElementNS(ns, "polyline");
    median.setAttribute("points", bandTicks.map((entry, index) => at(index, entry.activeShare.median)).join(" "));
    median.setAttribute("class", "flow-median");
    svg.append(median);

    svg.append(flowLabel(ns, pad.left, top + stripH + 12, `${ensemble.count} repeat runs · shaded band covers most results · scale ${pct(axis.low)}–${pct(axis.high)}`));
  }

  if (comparison) {
    const top = 276 + strip * 70;
    const stripH = 40;
    const rows = comparison.series;
    const step = (width - pad.left - pad.right) / Math.max(1, rows.length - 1);
    // The two levels are near-identical by construction, so plotting both says
    // nothing. What a desk wants is the spread: branch minus baseline, in points.
    const deltas = rows
      .map((row) => (Number.isFinite(row.base) && Number.isFinite(row.variant) ? row.variant - row.base : null));
    const axis = stripAxis([0, ...deltas.map((value) => value ?? 0)]);
    const place = (value) => top + stripH * (1 - (Math.min(axis.high, Math.max(axis.low, value)) - axis.low) / (axis.high - axis.low));
    const points = deltas.map((value, index) => (value === null ? null : { x: pad.left + index * step, y: place(value) })).filter(Boolean);

    svg.append(stripGuide(top), stripGuide(top + stripH));
    const zero = document.createElementNS(ns, "line");
    zero.setAttribute("x1", String(pad.left));
    zero.setAttribute("x2", String(width - pad.right));
    zero.setAttribute("y1", String(place(0)));
    zero.setAttribute("y2", String(place(0)));
    zero.setAttribute("class", "flow-zero");
    svg.append(zero);

    if (points.length > 1) {
      const area = document.createElementNS(ns, "polygon");
      area.setAttribute("points", [
        ...points.map((point) => `${point.x},${place(0)}`),
        ...points.map((point) => `${point.x},${point.y}`).reverse(),
      ].join(" "));
      area.setAttribute("class", "flow-delta-area");
      svg.append(area);

      const line = document.createElementNS(ns, "polyline");
      line.setAttribute("points", points.map((point) => `${point.x},${point.y}`).join(" "));
      line.setAttribute("class", "flow-delta");
      line.append(Object.assign(document.createElementNS(ns, "title"), {
        textContent: `Difference in customers still using it between ${comparison.variant.startupName} and ${comparison.base.startupName}.`,
      }));
      svg.append(line);
    }

    const finish = deltas.filter((value) => value !== null).at(-1) ?? 0;
    const sign = finish > 0 ? "+" : "";
    svg.append(flowLabel(ns, pad.left, top + stripH + 12,
      `Difference in customers still using it · scale ${pct(axis.low)}–${pct(axis.high)} · last day ${sign}${(finish * 100).toFixed(1)} percentage points`));
  }

  return { node: svg, legend: legend() };
}

// ── Network lens ─────────────────────────────────────────────────────────────

/**
 * Deterministic force layout, run once per render. Positions are seeded from the
 * agent order so the graph does not jump between renders.

/**
 * Deterministic force layout, run once per render. Positions are seeded from the
 * agent order so the graph does not jump between renders.
 */
export function layoutNetwork(view, { width = 900, height = 420, iterations = 220 } = {}) {
  const agents = view.agents;
  const index = new Map(agents.map((agent, at) => [agent.id, at]));
  const nodes = agents.map((agent, at) => {
    const angle = (at / agents.length) * Math.PI * 2;
    const radius = 0.36 * Math.min(width, height);
    return {
      id: agent.id,
      x: width / 2 + Math.cos(angle) * radius * (0.6 + ((at * 37) % 40) / 100),
      y: height / 2 + Math.sin(angle) * radius * (0.6 + ((at * 53) % 40) / 100),
      vx: 0, vy: 0,
    };
  });
  const edges = (view.graph?.edges || []).filter((edge) => index.has(edge.source) && index.has(edge.target));
  const at = (id) => nodes[index.get(id)];

  for (let step = 0; step < iterations; step += 1) {
    const cooling = 1 - step / iterations;
    for (const node of nodes) { node.vx = 0; node.vy = 0; }
    for (let a = 0; a < nodes.length; a += 1) {
      for (let b = a + 1; b < nodes.length; b += 1) {
        const dx = nodes[b].x - nodes[a].x;
        const dy = nodes[b].y - nodes[a].y;
        const distance2 = dx * dx + dy * dy + 0.01;
        if (distance2 > 40000) continue;
        const force = 900 / distance2;
        const distance = Math.sqrt(distance2);
        const fx = (dx / distance) * force;
        const fy = (dy / distance) * force;
        nodes[a].vx -= fx; nodes[a].vy -= fy;
        nodes[b].vx += fx; nodes[b].vy += fy;
      }
    }
    for (const edge of edges) {
      const source = at(edge.source);
      const target = at(edge.target);
      const dx = target.x - source.x;
      const dy = target.y - source.y;
      const distance = Math.sqrt(dx * dx + dy * dy) + 0.01;
      const force = (distance - 46) * 0.012;
      const fx = (dx / distance) * force;
      const fy = (dy / distance) * force;
      source.vx += fx; source.vy += fy;
      target.vx -= fx; target.vy -= fy;
    }
    for (const node of nodes) {
      node.vx += (width / 2 - node.x) * 0.0016;
      node.vy += (height / 2 - node.y) * 0.0016;
      node.x += node.vx * cooling;
      node.y += node.vy * cooling;
      node.x = Math.min(width - 8, Math.max(8, node.x));
      node.y = Math.min(height - 8, Math.max(8, node.y));
    }
  }
  return { nodes, edges, width, height };
}

export function renderNetwork(view, state, layout) {
  if (!view.capabilities.network) {
    const empty = el("div", "empty-stage");
    empty.append(el("strong", null, "No graph in this run"));
    empty.append(el("span", null, "This run was written in a single pass, so there are no ties to draw. Runs produced by the engine have a graph."));
    return { node: empty, legend: legend() };
  }
  const wrap = el("div", "net-wrap");
  const canvas = el("canvas", "net-canvas");
  const hint = el("span", "net-hint", "Drag to pan · click a node to inspect");
  wrap.append(canvas, hint);

  const draw = () => {
    const ratio = globalThis.devicePixelRatio || 1;
    const box = wrap.getBoundingClientRect();
    const width = Math.max(240, box.width);
    const height = Math.max(220, box.height);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    const context = canvas.getContext("2d");
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);

    const scaleX = width / layout.width;
    const scaleY = height / layout.height;
    const position = new Map(layout.nodes.map((node) => [node.id, { x: node.x * scaleX, y: node.y * scaleY }]));

    context.strokeStyle = "rgba(122,148,178,.45)";
    context.lineWidth = 0.6;
    context.beginPath();
    for (const edge of layout.edges) {
      const from = position.get(edge.source);
      const to = position.get(edge.target);
      if (!from || !to) continue;
      context.moveTo(from.x, from.y);
      context.lineTo(to.x, to.y);
    }
    context.stroke();

    for (const agent of view.agents) {
      const point = position.get(agent.id);
      if (!point) continue;
      const stage = stageAt(agent, state.tick);
      const selected = state.selectedAgentId === agent.id;
      context.beginPath();
      context.arc(point.x, point.y, selected ? 6 : 3.4, 0, Math.PI * 2);
      context.fillStyle = STAGE_STYLE[stage].color;
      context.fill();
      if (selected) {
        context.strokeStyle = "#ffb02e";
        context.lineWidth = 1.6;
        context.stroke();
      }
    }
    canvas.dataset.ready = "1";
  };

  canvas.addEventListener("click", (event) => {
    const box = canvas.getBoundingClientRect();
    const scaleX = layout.width / box.width;
    const scaleY = layout.height / box.height;
    const x = (event.clientX - box.left) * scaleX;
    const y = (event.clientY - box.top) * scaleY;
    let best = null;
    let bestDistance = 18;
    for (const node of layout.nodes) {
      const distance = Math.hypot(node.x - x, node.y - y);
      if (distance < bestDistance) { best = node.id; bestDistance = distance; }
    }
    if (best) canvas.dispatchEvent(new CustomEvent("pick-agent", { detail: best, bubbles: true }));
  });

  // The caller appends the node and then calls redraw, because a canvas measured
  // before it is mounted reports zero size.
  return { node: wrap, legend: legend(), redraw: draw };
}

export { el };

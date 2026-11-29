// World lenses. Pure renderers: given a view model and a tick, return DOM or SVG.
// No lens invents data a run does not contain.

export const STAGES = ["unaware", "aware", "trial", "active", "paying", "lapsed", "churned"];

export const STAGE_LABELS = {
  unaware: "Unaware",
  aware: "Aware",
  trial: "Trial",
  active: "Active",
  paying: "Paying",
  lapsed: "Lapsed",
  churned: "Churned",
};

/** Colour is never the only cue: each stage also carries a glyph. */
export const STAGE_STYLE = {
  unaware: { color: "#c3cfdd", mark: "·" },
  aware: { color: "#9dc0f5", mark: "a" },
  trial: { color: "#16879b", mark: "t" },
  active: { color: "#155eef", mark: "A" },
  paying: { color: "#19734f", mark: "$" },
  lapsed: { color: "#c8891a", mark: "l" },
  churned: { color: "#9aa6b5", mark: "×" },
};

/** The stage an agent was in at the end of a given tick. */
export function stageAt(agent, tick) {
  let stage = "unaware";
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
  const segments = view.segments.length
    ? view.segments
    : [{ id: "all", name: "All agents", members: view.agents.length }];
  const dots = [];

  for (const segment of segments) {
    const card = el("section", `seg-card${state.selectedSegmentId === segment.id ? " selected" : ""}`);
    card.dataset.segment = segment.id;

    const head = el("div", "seg-head");
    head.append(el("strong", null, segment.name));
    const members = view.agents.filter((agent) => segment.id === "all" || agent.segmentId === segment.id);
    head.append(el("small", null, `${members.length} agents`));
    card.append(head);

    if (typeof segment.share === "number") {
      const mix = el("div", "seg-mix");
      const counts = Object.fromEntries(STAGES.map((stage) => [stage, 0]));
      for (const agent of members) counts[stageAt(agent, state.tick)] += 1;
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

/** Stacked stage bands across the whole run, with the current tick marked. */
export function renderFlow(view, state) {
  const ticks = view.series.length ? view.series.map((entry) => entry.tick) : [0];
  const width = 1000;
  // A run with an ensemble needs room for a second, separately labelled axis.
  const hasRange = Array.isArray(view.ensemble?.ticks) && view.ensemble.ticks.length > 0;
  const height = hasRange ? 330 : 260;
  const pad = { top: 8, bottom: 22, left: 8, right: 8 };
  const plotH = 260 - pad.top - pad.bottom;
  const columnW = (width - pad.left - pad.right) / Math.max(1, ticks.length - 1);

  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("class", "flow-svg");
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "Stage membership over time");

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
  cursor.setAttribute("stroke", "#12233d");
  cursor.setAttribute("stroke-width", "1.5");
  cursor.setAttribute("stroke-dasharray", "3 3");
  svg.append(cursor);

  for (const [index, value] of ["day 0", `day ${ticks.length - 1}`].entries()) {
    const label = document.createElementNS(ns, "text");
    label.setAttribute("class", "flow-label");
    label.setAttribute("x", index === 0 ? pad.left : width - pad.right);
    label.setAttribute("y", height - 6);
    label.setAttribute("text-anchor", index === 0 ? "start" : "end");
    label.textContent = value;
    svg.append(label);
  }

﻿  // An ensemble is drawn as its own strip under the stack, on its own axis.
  // Overlaying a share-of-population band on a stacked chart would be two scales
  // in one area, which is how a chart starts lying.
  const ensemble = Array.isArray(view.ensemble?.ticks) && view.ensemble.ticks.length ? view.ensemble : null;
  if (ensemble) {
    const stripTop = 276;
    const stripH = 30;
    const bandTicks = ensemble.ticks;
    const bandW = (width - pad.left - pad.right) / Math.max(1, bandTicks.length - 1);
    const share = (value) => stripTop + stripH * (1 - Math.min(1, Math.max(0, Number(value) || 0)));
    const at = (index, value) => `${pad.left + index * bandW},${share(value)}`;

    const ribbon = document.createElementNS(ns, "polygon");
    ribbon.setAttribute("points", [
      ...bandTicks.map((entry, index) => at(index, entry.activeShare.high)),
      ...bandTicks.map((entry, index) => at(index, entry.activeShare.low)).reverse(),
    ].join(" "));
    ribbon.setAttribute("class", "flow-range");
    ribbon.append(Object.assign(document.createElementNS(ns, "title"), {
      textContent: `Active share across ${ensemble.count} runs, 10th to 90th percentile`,
    }));
    svg.append(ribbon);

    const median = document.createElementNS(ns, "polyline");
    median.setAttribute("points", bandTicks.map((entry, index) => at(index, entry.activeShare.median)).join(" "));
    median.setAttribute("class", "flow-median");
    svg.append(median);

    const caption = document.createElementNS(ns, "text");
    caption.setAttribute("class", "flow-label");
    caption.setAttribute("x", pad.left);
    caption.setAttribute("y", stripTop + stripH + 14);
    caption.textContent = `${ensemble.count} runs · active share, median with p10–p90`;
    svg.append(caption);
  }

  return { node: svg, legend: legend() };
}

// ── Network lens ────────────────────────────────────────────────────────────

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
    empty.append(el("span", null, "This run was written in a single pass, so there are no ties to draw. The fixture and engine runs have one."));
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

    context.strokeStyle = "rgba(148,170,196,.5)";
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
        context.strokeStyle = "#12233d";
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

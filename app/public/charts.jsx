import React from "react";
import { createRoot } from "react-dom/client";
import { STAGES, STAGE_STYLE, stageCountsAt } from "./lens.mjs";

const h = React.createElement;

function flowGeometry(view, state, width, baseHeight) {
  const ticks = view.series.length ? view.series.map((entry) => entry.tick) : [0];
  const ensemble = Array.isArray(view.ensemble?.ticks) && view.ensemble.ticks.length ? view.ensemble : null;
  const comparison = state?.compare?.on && Array.isArray(state.compare.data?.series) && state.compare.data.series.length
    ? state.compare.data
    : null;
  const strips = (ensemble ? 1 : 0) + (comparison ? 1 : 0);
  const height = baseHeight + strips * 48;
  const pad = { top: 22, bottom: 26, left: 46, right: 12 };
  const plotH = Math.max(80, height - pad.top - pad.bottom - strips * 48);
  const plotW = width - pad.left - pad.right;
  const columnW = plotW / Math.max(1, ticks.length - 1);
  const series = ticks.map((tick) => stageCountsAt(view, tick));
  const total = Math.max(1, view.agents.length);
  const bands = [];
  const baseline = new Array(ticks.length).fill(0);

  for (const stage of STAGES) {
    const top = series.map((counts, index) => baseline[index] + counts[stage] / total);
    const points = [
      ...series.map((_, index) => `${pad.left + index * columnW},${pad.top + plotH * (1 - baseline[index])}`),
      ...series.map((_, index) => `${pad.left + index * columnW},${pad.top + plotH * (1 - top[index])}`).reverse(),
    ];
    bands.push({ stage, points: points.join(" ") });
    for (let index = 0; index < top.length; index += 1) baseline[index] = top[index];
  }

  const cursorX = pad.left + Math.min(state.tick, ticks.length - 1) * columnW;
  const stripsData = [];
  let stripIndex = 0;
  const axisFor = (values) => {
    const list = (values || []).map(Number).filter(Number.isFinite);
    const min = list.length ? Math.min(...list) : 0;
    const max = list.length ? Math.max(...list) : 1;
    const span = max - min || 0.02;
    const low = Math.max(0, min - span * 0.2);
    const high = Math.min(1, max + span * 0.2);
    return { low, high: high - low < 0.005 ? Math.min(1, low + 0.005) : high };
  };
  const pct = (value) => `${Math.round(value * 100)}%`;

  if (ensemble) {
    const top = pad.top + plotH + 16 + stripIndex * 48;
    stripIndex += 1;
    const stripH = 26;
    const bandTicks = ensemble.ticks;
    const step = plotW / Math.max(1, bandTicks.length - 1);
    const axis = axisFor(bandTicks.flatMap((entry) => [entry.activeShare.low, entry.activeShare.high]));
    const place = (value) => top + stripH * (1 - (Math.min(axis.high, Math.max(axis.low, Number(value) || 0)) - axis.low) / (axis.high - axis.low));
    const point = (index, value) => `${pad.left + index * step},${place(value)}`;
    stripsData.push({
      key: "ensemble",
      top,
      height: stripH,
      band: [
        ...bandTicks.map((entry, index) => point(index, entry.activeShare.high)),
        ...bandTicks.map((entry, index) => point(index, entry.activeShare.low)).reverse(),
      ].join(" "),
      line: bandTicks.map((entry, index) => point(index, entry.activeShare.median)).join(" "),
      axis,
      label: `${ensemble.count} repeat runs · shaded band covers most results · scale ${pct(axis.low)}–${pct(axis.high)}`,
    });
  }

  if (comparison) {
    const top = pad.top + plotH + 16 + stripIndex * 48;
    const stripH = 26;
    const rows = comparison.series;
    const step = plotW / Math.max(1, rows.length - 1);
    const deltas = rows.map((row) => (Number.isFinite(row.base) && Number.isFinite(row.variant) ? row.variant - row.base : null));
    const axis = axisFor([0, ...deltas.map((value) => value ?? 0)]);
    const place = (value) => top + stripH * (1 - (Math.min(axis.high, Math.max(axis.low, value)) - axis.low) / (axis.high - axis.low));
    const points = deltas.map((value, index) => (value === null ? null : { x: pad.left + index * step, y: place(value) })).filter(Boolean);
    const finish = deltas.filter((value) => value !== null).at(-1) ?? 0;
    const sign = finish > 0 ? "+" : "";
    stripsData.push({
      key: "comparison",
      top,
      height: stripH,
      zero: place(0),
      line: points.map((point) => `${point.x},${point.y}`).join(" "),
      area: [
        ...points.map((point) => `${point.x},${place(0)}`),
        ...points.map((point) => `${point.x},${point.y}`).reverse(),
      ].join(" "),
      axis,
      label: `Difference in customers still using it · scale ${pct(axis.low)}–${pct(axis.high)} · last day ${sign}${(finish * 100).toFixed(1)} percentage points`,
    });
  }

  return { ticks, width, height, pad, plotH, plotW, series, bands, cursorX, stripsData, total };
}

function FlowChart({ view, state }) {
  const hostRef = React.useRef(null);
  const [width, setWidth] = React.useState(720);
  React.useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver((entries) => {
      const next = Math.round(entries[0]?.contentRect.width || 0);
      if (next > 0) setWidth(next);
    });
    observer.observe(host);
    return () => observer.disconnect();
  }, []);
  const strips = (view.ensemble?.ticks?.length ? 1 : 0) + (state?.compare?.on && state.compare.data?.series?.length ? 1 : 0);
  const baseHeight = Math.max(210, Math.min(320, width * 0.4));
  const data = flowGeometry(view, state, width, baseHeight);
  const titleId = React.useId();
  const descId = React.useId();
  const counts = stageCountsAt(view, state.tick);
  const using = counts.active + counts.paying;
  const current = `Day ${state.tick} of ${Math.max(0, data.ticks.length - 1)} · ${using} using it · ${counts.paying} paying · ${counts.churned} left for good`;
  const gridLines = [0, 0.25, 0.5, 0.75, 1];

  return h("figure", { className: "react-flow-chart", ref: hostRef },
    h("div", { className: "chart-readout" },
      h("span", { className: "chart-live-label" }, "Customer status over time"),
      h("strong", null, current)),
    h("svg", {
      className: "flow-svg react-flow-svg",
      viewBox: `0 0 ${data.width} ${data.height}`,
      role: "img",
      "aria-labelledby": titleId,
      "aria-describedby": descId,
      preserveAspectRatio: "none",
    },
    h("title", { id: titleId }, "Customer status over the run"),
    h("desc", { id: descId }, `${data.total} example customers shown by their status each day. The amber line marks day ${state.tick}. The day selector below the chart changes the selected day.`),
    gridLines.map((fraction) => {
      const y = data.pad.top + data.plotH * (1 - fraction);
      return h(React.Fragment, { key: fraction },
        h("line", { className: "flow-grid", x1: data.pad.left, x2: data.width - data.pad.right, y1: y, y2: y }),
        h("text", { className: "flow-axis-label", x: data.pad.left - 8, y: y + 4, textAnchor: "end" }, `${Math.round(fraction * 100)}%`));
    }),
    data.bands.map((band) => h("polygon", {
      key: band.stage,
      className: "flow-band",
      points: band.points,
      fill: STAGE_STYLE[band.stage].color,
      opacity: 0.92,
    })),
    h("line", {
      className: "flow-cursor",
      x1: data.cursorX,
      x2: data.cursorX,
      y1: data.pad.top,
      y2: data.pad.top + data.plotH,
    }),
    h("text", { className: "flow-axis-label", x: data.pad.left, y: data.pad.top + data.plotH + 18 }, "Day 0"),
    h("text", { className: "flow-axis-label", x: data.width - data.pad.right, y: data.pad.top + data.plotH + 18, textAnchor: "end" }, `Day ${data.ticks.length - 1}`),
    data.stripsData.map((strip) => h("g", { key: strip.key, className: `chart-strip chart-strip-${strip.key}` },
      h("line", { className: "flow-guide", x1: data.pad.left, x2: data.width - data.pad.right, y1: strip.top, y2: strip.top }),
      h("line", { className: "flow-guide", x1: data.pad.left, x2: data.width - data.pad.right, y1: strip.top + strip.height, y2: strip.top + strip.height }),
      strip.key === "ensemble" && h("polygon", { className: "flow-range", points: strip.band }),
      strip.key === "comparison" && h("line", { className: "flow-zero", x1: data.pad.left, x2: data.width - data.pad.right, y1: strip.zero, y2: strip.zero }),
      strip.area && h("polygon", { className: "flow-delta-area", points: strip.area }),
      h("polyline", { className: strip.key === "ensemble" ? "flow-median" : "flow-delta", points: strip.line }))),
    ),
    data.stripsData.length > 0 && h("ul", { className: "chart-extra" }, data.stripsData.map((strip) => h("li", { key: strip.key }, strip.label))),
    h("figcaption", { className: "chart-caption" }, "Computer-made customer choices in this practice run; this is not interview feedback or a sales forecast."));
}

function TimelineChart({ view, state, onTick }) {
  const maxTick = Math.max(0, (view.ticks?.completed || view.series.length || 1) - 1);
  const markers = new Map();
  for (const finding of view.findings || []) {
    if (!Number.isInteger(finding?.tick) || finding.tick < 0) continue;
    const entries = markers.get(finding.tick) || [];
    entries.push(finding);
    markers.set(finding.tick, entries);
  }
  const counts = stageCountsAt(view, state.tick);
  const total = Math.max(1, view.agents.length);
  const totalMarked = [...markers.values()].reduce((sum, list) => sum + list.length, 0);
  const using = counts.active + counts.paying;

  return h("figure", { className: "react-timeline-chart" },
    h("figcaption", { className: "tl-head" },
      h("strong", null, "Customer activity by day"),
      h("span", null, `Day ${state.tick} · ${using} using it · ${counts.paying} paying · ${counts.churned} left for good${totalMarked ? ` · ${totalMarked} patterns marked` : ""}`)),
    h("div", { className: "tl-track", role: "group", "aria-label": "Choose a day from the customer activity chart" },
      Array.from({ length: maxTick + 1 }, (_, tick) => {
        const atTick = stageCountsAt(view, tick);
        const dayFindings = markers.get(tick) || [];
        const heading = `Day ${tick}: ${atTick.active + atTick.paying} using it, ${atTick.paying} paying`;
        const label = dayFindings.length
          ? `${heading}; ${dayFindings.length} pattern${dayFindings.length === 1 ? "" : "s"} stood out`
          : heading;
        return h("button", {
          key: tick,
          type: "button",
          className: `tl-col${tick > state.tick ? " past" : ""}${dayFindings.length ? " marked" : ""}${tick === state.tick ? " current" : ""}`,
          title: label,
          "aria-label": label,
          "aria-current": tick === state.tick ? "date" : undefined,
          onClick: () => onTick(tick),
        },
        dayFindings.length > 0 && h("span", { className: "tl-mark", "aria-hidden": "true" }, String(dayFindings.length)),
        STAGES.map((stage) => atTick[stage] > 0 && h("i", {
          key: stage,
          style: { background: STAGE_STYLE[stage].color, height: `${(atTick[stage] / total) * 100}%` },
          "aria-hidden": "true",
        })));
      })),
    h("input", {
      className: "tl-scrub",
      type: "range",
      min: 0,
      max: maxTick,
      value: state.tick,
      "aria-label": "Choose a day",
      onChange: (event) => onTick(Number(event.target.value)),
    }));
}

const roots = new WeakMap();

function render(host, component) {
  let root = roots.get(host);
  if (!root) {
    root = createRoot(host);
    roots.set(host, root);
  }
  root.render(component);
}

window.CrucibleCharts = {
  renderFlow(host, props) { render(host, h(FlowChart, props)); },
  renderTimeline(host, props) { render(host, h(TimelineChart, props)); },
  unmount(host) {
    const root = roots.get(host);
    if (root) {
      root.unmount();
      roots.delete(host);
    }
  },
};

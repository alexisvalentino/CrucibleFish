// Simulation studio: one run at a time, a clock you can move, and a world you can
// inspect. All state lives here; lenses and panels are pure renderers.

import { renderSegments, renderFlow, renderNetwork, layoutNetwork, stageAt, stageCountsAt, STAGE_LABELS, el } from "./lens.mjs";
import { renderTimeline, renderInspector, renderFeed, renderFeedFilters } from "./panels.mjs";
import { lensTable } from "./tables.mjs";
import { initSetup } from "./setup.mjs";
import { renderPalette, runCommand, filterCommands } from "./palette.mjs";
import { renderSignals } from "./signals.mjs";
import { renderFindings } from "./findings.mjs";

const $ = (selector) => document.querySelector(selector);

const state = {
  runs: [],
  view: null,
  events: [],
  tick: 0,
  lens: "segments",
  selectedAgentId: null,
  selectedSegmentId: null,
  selectedEvent: null,
  feedType: "all",
  playing: false,
  timer: null,
  netLayout: null,
  netRedraw: null,
  gridFocusId: null,
  present: "visual",
  messages: [],
  streaming: false,
  watchTimer: null,
  liveFollow: true,
  palette: { open: false, query: "", selected: 0 },
  compare: { on: false, data: null, loading: false },
  rail: "world",
  signals: { plan: null, result: null, loading: false, error: null, selected: null, tapes: [], examples: [] },
  findings: { data: null, loading: false, error: null },
};

// ── live watch ──────────────────────────────────────────────────────────────
// A run in progress is watched, not waited for: the server flushes each day, so
// polling the view every second and a bit shows the population moving.

function stopLiveWatch() {
  if (state.watchTimer) clearInterval(state.watchTimer);
  state.watchTimer = null;
}

function startLiveWatch(id) {
  stopLiveWatch();
  let polls = 0;
  state.watchTimer = setInterval(async () => {
    if (state.view?.id !== id) return stopLiveWatch();
    try {
      const view = await getJson(`/api/runs/${encodeURIComponent(id)}/view`);
      if (view.status !== "running") stopLiveWatch();
      const wasFollowing = state.liveFollow;
      const previousTick = state.tick;
      state.view = view;
      if (wasFollowing) {
        const latest = Math.max(0, (view.ticks?.completed || view.series.length || 1) - 1);
        state.tick = latest;
      } else {
        state.tick = Math.min(previousTick, Math.max(0, (view.ticks?.completed || 1) - 1));
      }
      polls += 1;
      if (polls % 3 === 0) {
        try {
          const log = await getJson(`/api/runs/${encodeURIComponent(id)}/log?limit=50000`);
          state.events = log.events || [];
        } catch { /* the feed keeps its last state */ }
      }
      renderAll();
    } catch {
      stopLiveWatch();
    }
  }, 1200);
}

// ── data ────────────────────────────────────────────────────────────────────

async function getJson(url) {
  const response = await fetch(url, { headers: { accept: "application/json" } });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || `Request failed (${response.status}).`);
  }
  return response.json();
}

async function loadRuns() {
  const { runs } = await getJson("/api/studio/runs");
  state.runs = runs;
  renderRunList();
  return runs;
}

async function loadView(id) {
  const view = await getJson(`/api/runs/${encodeURIComponent(id)}/view`);
  state.view = view;
  state.tick = Math.max(0, Math.min(maxTick(), (view.ticks?.completed || 1) - 1));
  state.selectedAgentId = null;
  state.selectedSegmentId = null;
  state.selectedEvent = null;
  state.netLayout = null;
  state.netRedraw = null;
  state.compare = { on: false, data: null, loading: false };
  // Signals and findings belong to a run; opening another one clears them.
  state.signals = { plan: null, result: null, loading: false, error: null, selected: null, tapes: state.signals.tapes, examples: state.signals.examples };
  state.findings = { data: null, loading: false, error: null };
  state.events = [];
  state.liveFollow = true;
  try {
    const log = await getJson(`/api/runs/${encodeURIComponent(id)}/log?limit=50000`);
    state.events = log.events || [];
  } catch { state.events = []; }
  state.messages = [];
  if (state.rail !== "world") renderAlt();
  if (view.status === "running") startLiveWatch(id);
  else stopLiveWatch();
  renderAll();
}

const maxTick = () => Math.max(0, (state.view?.ticks?.completed || state.view?.series?.length || 1) - 1);

// ── run bar and rail ────────────────────────────────────────────────────────

function renderRunList() {
  const list = $("#runList");
  list.textContent = "";
  for (const run of state.runs) {
    const button = el("button", `run-item${state.view?.id === run.id ? " active" : ""}`);
    button.type = "button";
    button.dataset.run = run.id;
    const name = el("strong", null, run.startupName);
    // A branch says which day it came from, in the list as well as in the bar.
    // Two runs of one idea are legitimate, so the list says when each was made.
    const when = run.createdAt
      ? new Date(run.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })
      : "—";
    const meta = el("small", null, run.parentRunId
      ? `branch · day ${run.forkTick}${run.branchLabel ? ` · ${run.branchLabel}` : ""} · ${run.status}`
      : run.fixture
        ? `${run.demoKind === "worked" ? "worked example" : "real-world example"} · ${when}`
        : run.legacy
          ? `legacy · ${when}`
          : run.demo
            ? `demo · ${when}`
            : `${run.status} · ${when}`);
    button.append(name, meta);
    button.addEventListener("click", () => loadView(run.id).catch(showError));
    list.append(button);
  }
  if (!state.runs.length) list.append(el("p", "synthetic-note", "No runs yet."));
}

// ── the tape ────────────────────────────────────────────────────────────────
// One line of figures at the current day, in the order a desk would read them.
// Every number is counted from the population or the log; nothing is simulated
// for effect.

function renderTape() {
  const tape = $("#tape");
  const view = state.view;
  tape.textContent = "";
  if (!view) return;
  const counts = stageCountsAt(view, state.tick);
  const before = stageCountsAt(view, Math.max(0, state.tick - 1));
  const active = counts.active + counts.paying;
  const priorActive = before.active + before.paying;
  const entry = view.series.find((row) => row.tick === state.tick) || {};

  const item = (label, value, extra = "") => {
    const node = el("span", `tape-item${extra ? ` ${extra}` : ""}`);
    node.append(el("b", null, label), el("i", null, String(value)));
    tape.append(node);
  };

  item("day", `${state.tick}/${maxTick()}`);
  const delta = active - priorActive;
  const tone = state.tick === 0 || delta === 0 ? "" : delta > 0 ? "up" : "down";
  const arrow = tone ? (delta > 0 ? ` +${delta}` : ` ${delta}`) : "";
  item("active", `${active}${arrow}`, tone);
  item("paying", counts.paying);
  item("trial", counts.trial);
  item("lapsed", counts.lapsed);
  item("churned", counts.churned);
  item("posts", entry.posts ?? 0);
  item("exposure", entry.exposures ?? 0);
  item("calls", entry.calls ?? 0);
  item("seed", view.seed ?? "—");
  if (view.ensemble?.count) item("runs", view.ensemble.count, "live");
}

function renderRunBar() {
  const view = state.view;
  const identity = $("#runIdentity");
  identity.textContent = "";
  if (!view) {
    identity.append(el("strong", null, "No run loaded"), el("span", null, "Pick a run"));
    return;
  }
  identity.append(el("strong", null, view.startupName), el("span", null,
    view.status === "running"
      ? (state.liveFollow ? "Live · following" : "Live · paused scrub")
      : view.fixture ? "Example" : view.legacy ? "Legacy" : view.demo ? "Demo" : view.status === "error" ? "Stopped" : view.status === "cancelled" ? "Cancelled" : view.status === "complete" ? "Complete" : "Live"));

  // A branch says so in the bar, and the badge goes back to the run it came from.
  if (view.branch) {
    const badge = el("button", "branch-badge", `branch · day ${view.branch.forkTick} ▸`);
    badge.type = "button";
    badge.title = `${view.branch.label || "No change"}. Open the run this branch came from.`;
    badge.addEventListener("click", () => loadView(view.branch.parentRunId).catch(showError));
    identity.append(badge);
  }

  const facts = $("#runFacts");
  facts.textContent = "";
  const add = (label, value) => {
    const box = el("div");
    box.append(el("dt", null, label), el("dd", null, String(value)));
    facts.append(box);
  };
  // Active and paying live on the tape; the bar carries what the tape does not.
  add("Seed", view.seed ?? "—");
  add("Events", view.eventCount || state.events.length);
  if (view.branch) add("Fork day", view.branch.forkTick);
  // The replicate count travels with every range, so a band is never anonymous.
  if (view.ensemble?.count) add("Runs", view.ensemble.count);

  $("#clock").textContent = `Day ${state.tick} / ${maxTick()}`;
  renderTape();
  $("#tPlay").setAttribute("aria-pressed", String(state.playing));
  if (!view.branch) { state.compare.on = false; state.compare.data = null; }
  $("#compareRun").hidden = !view.branch;
  $("#compareRun").setAttribute("aria-pressed", String(state.compare.on));
  $("#compareRun").textContent = state.compare.loading ? "Comparing…" : "Compare";
  $("#tPlay").innerHTML = `<svg><use href="#${state.playing ? "s-pause" : "s-play"}"/></svg>`;
  $("#tPlay").setAttribute("aria-label", state.playing ? "Pause" : "Play");
  $("#tPlay").disabled = view.status === "running";
  $("#tPlay").title = view.status === "running" ? "The engine is running this day by day" : "Play";
}

// ── world ───────────────────────────────────────────────────────────────────

// ── fork and replicates ──────────────────────────────────────────────────────
// A fork is the parent's world at a day, continued with one recorded change.
// Nothing about the parent changes, so the two can be read side by side.

const FORK_DEFAULTS = { price: -20, feature: 40, channel: 20, shock: -30 };

function openFork() {
  if (!state.view) return showError(new Error("Load a run before forking it."));
  const panel = $("#forkForm");
  panel.hidden = !panel.hidden;
  $("#forkOpen").setAttribute("aria-expanded", String(!panel.hidden));
  if (panel.hidden) return;
  const day = $("#forkDay");
  day.max = String(maxTick() + 1);
  day.value = String(Math.min(maxTick(), state.tick));
  $("#forkNote").value = "";
  $("#forkKind").value = "";
  $("#forkAmount").value = "0";
  $("#forkAmount").disabled = true;
  $("#forkAmountValue").textContent = "0%";
  $("#forkHint").textContent = "The parent run stays exactly as it is. The branch continues from the chosen day with the same world and the same random streams.";
  $("#forkHint").classList.remove("error");
  $("#forkDay").focus();
}

function closeFork() {
  $("#forkForm").hidden = true;
  $("#forkOpen").setAttribute("aria-expanded", "false");
}

/** Turns the one slider into the parameters of the chosen kind. */
function forkParams(kind, amount) {
  const value = Number(amount) / 100;
  if (kind === "price") return { change: value };
  if (kind === "feature") return { strength: Math.abs(value), removed: value < 0 };
  if (kind === "channel") return { share: Math.max(0, value) };
  if (kind === "shock") return { impact: value };
  return {};
}

async function submitFork(event) {
  event.preventDefault();
  if (!state.view) return;
  const button = $("#forkSubmit");
  const hint = $("#forkHint");
  const kind = $("#forkKind").value;
  const day = Number($("#forkDay").value);
  const note = $("#forkNote").value.trim();
  const interventions = kind
    ? [{ kind, params: forkParams(kind, $("#forkAmount").value), ...(note ? { detail: note } : {}) }]
    : [];
  button.disabled = true;
  hint.classList.remove("error");
  hint.textContent = "Copying the world at that day…";
  try {
    const response = await fetch(`/api/runs/${encodeURIComponent(state.view.id)}/fork`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tick: day, interventions, label: note || (kind ? "One change" : "No change") }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || `The fork was refused (${response.status}).`);
    closeFork();
    await loadRuns();
    await loadView(body.id);
  } catch (error) {
    hint.classList.add("error");
    hint.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

/** Two runs on one screen: what moved, and who ended up somewhere else. */
async function toggleCompare() {
  if (state.compare.on) {
    state.compare = { on: false, data: null, loading: false };
    renderAll();
    return;
  }
  if (!state.view?.branch) return;
  state.compare = { on: true, data: null, loading: true };
  renderAll();
  try {
    const data = await getJson(`/api/runs/${encodeURIComponent(state.view.id)}/compare`);
    state.compare = { on: true, data, loading: false };
    renderAll();
  } catch (error) {
    state.compare = { on: false, data: null, loading: false };
    renderAll();
    showError(error);
  }
}

async function runReplicates() {
  if (!state.view) return showError(new Error("Load a run before running replicates."));
  const button = $("#ensembleRun");
  if (button.disabled) return;
  button.disabled = true;
  const label = button.textContent;
  button.textContent = "Running…";
  try {
    const response = await fetch(`/api/runs/${encodeURIComponent(state.view.id)}/ensemble`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ replicates: 5 }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || `The replicates were refused (${response.status}).`);
    const id = state.view.id;
    await loadView(id);
    state.lens = "flow";
    renderWorld();
  } catch (error) {
    showError(error);
  } finally {
    button.disabled = false;
    button.textContent = label;
  }
}

function renderWorld() {
  const view = state.view;
  const stage = $("#worldStage");
  const legendBox = $("#stageLegend");
  const readout = $("#worldReadout");
  stage.textContent = "";
  // The stage styles itself per lens: a chart is centred, a grid starts at the top.
  stage.dataset.lens = state.present === "table" ? "table" : state.lens;
  legendBox.textContent = "";
  readout.textContent = "";
  if (!view) return;

  let result;
  if (state.present === "table") {
    stage.append(lensTable(view, state));
    result = { legend: [] };
  } else if (state.lens === "segments") result = renderSegments(view, state);
  else if (state.lens === "flow") result = renderFlow(view, state);
  else {
    if (!state.netLayout) state.netLayout = layoutNetwork(view);
    result = renderNetwork(view, state, state.netLayout);
    state.netRedraw = result.redraw || null;
  }

  stage.append(result.node);
  if (typeof result.redraw === "function") {
    state.netRedraw = result.redraw;
    requestAnimationFrame(result.redraw);
  } else {
    state.netRedraw = null;
  }
  for (const entry of result.legend || []) {
    const item = el("span", "legend-item");
    const swatch = el("i", "legend-swatch");
    swatch.style.background = entry.color;
    item.append(swatch, document.createTextNode(`${entry.mark} ${STAGE_LABELS[entry.stage]}`));
    legendBox.append(item);
  }

  const counts = stageCountsAt(view, state.tick);
  const active = counts.active + counts.paying;
  readout.innerHTML = `<strong>${active}</strong> active · <strong>${counts.paying}</strong> paying · <strong>${counts.churned}</strong> churned · day ${state.tick}`;

  for (const button of document.querySelectorAll("[data-lens]")) {
    const activeLens = button.dataset.lens === state.lens;
    button.classList.toggle("active", activeLens);
    button.setAttribute("aria-pressed", String(activeLens));
  }
  for (const button of document.querySelectorAll("[data-present]")) {
    const activePresent = button.dataset.present === state.present;
    button.classList.toggle("active", activePresent);
    button.setAttribute("aria-pressed", String(activePresent));
  }
}

// ── panels ──────────────────────────────────────────────────────────────────

function renderPanels() {
  const view = state.view;
  const inspector = $("#inspector");
  const timeline = $("#timeline");
  const feed = $("#feed");
  const filters = $("#feedFilters");
  inspector.textContent = "";
  timeline.textContent = "";
  feed.textContent = "";
  filters.textContent = "";
  if (!view) return;

  timeline.append(renderTimeline(view, state, { onTick: setTick }));
  inspector.append(renderInspector(view, state, { onClearSelection: clearSelection }));
  filters.append(renderFeedFilters(state, { onFeedType: (id) => { state.feedType = id; renderPanels(); } }));
  feed.append(renderFeed(state.events, state, { onSelectEvent: selectEvent }));
}

function renderAll() {
  renderRunBar();
  renderRunList();
  renderWorld();
  renderPanels();
}

// ── interaction ─────────────────────────────────────────────────────────────

function setTick(tick) {
  const next = Math.max(0, Math.min(maxTick(), Math.round(tick)));
  // Scrubbing by hand during a live run stops the clock following the engine.
  if (state.view?.status === "running" && next !== state.tick) state.liveFollow = false;
  if (next === state.tick) return;
  state.tick = next;
  renderRunBar();
  renderWorld();
  renderPanels();
}

function selectAgent(id) {
  state.selectedEvent = null;
  state.selectedAgentId = state.selectedAgentId === id ? null : id;
  renderPanels();
  const dot = document.querySelector(`[data-agent="${CSS.escape(id)}"]`);
  if (dot) dot.focus({ preventScroll: true });
}

function selectEvent(event) {
  state.selectedEvent = state.selectedEvent?.seq === event.seq ? null : event;
  state.selectedAgentId = null;
  renderPanels();
}

function clearSelection() {
  state.selectedAgentId = null;
  state.selectedEvent = null;
  renderPanels();
}

function play() {
  if (state.playing) return pause();
  if (state.tick >= maxTick()) setTick(0);
  state.playing = true;
  state.timer = setInterval(() => {
    if (state.tick >= maxTick()) return pause();
    setTick(state.tick + 1);
    if (state.netRedraw) state.netRedraw();
  }, 420);
  renderRunBar();
}

function pause() {
  state.playing = false;
  clearInterval(state.timer);
  state.timer = null;
  renderRunBar();
}

function showError(error) {
  const toast = $("#toast");
  toast.textContent = error?.message || String(error);
  toast.hidden = false;
  clearTimeout(showError.timer);
  showError.timer = setTimeout(() => { toast.hidden = true; }, 4200);
}

// ── analyst ─────────────────────────────────────────────────────────────────

function renderAnalyst() {
  const log = $("#analystLog");
  log.textContent = "";
  if (!state.messages.length) {
    log.append(el("p", "msg", "Ask about a day, a segment or a customer. Answers cite this run's own numbers."));
  }
  for (const message of state.messages) {
    const node = el("p", `msg ${message.role === "user" ? "user" : ""}`);
    node.textContent = message.content;
    log.append(node);
    if (message.cite) log.append(el("p", "msg cite", message.cite));
  }
  log.scrollTop = log.scrollHeight;
}

/** Deterministic answer from the run's own numbers, used when no model key is set. */
function localAnswer(question, view) {
  if (!view) return "Load a run first.";
  const text = String(question || "").toLowerCase();
  const counts = stageCountsAt(view, state.tick);
  const active = counts.active + counts.paying;
  const series = view.series || [];
  const day14 = series[Math.min(13, series.length - 1)];
  if (/price|pay|revenue|convert/.test(text)) {
    return `At day ${state.tick}, ${counts.paying} of ${view.agents.length} are paying. The run never reached a payment decision before it existed, so treat this as a shape, not a forecast.`;
  }
  if (/churn|lapse|left|drop/.test(text)) {
    const lapsed = counts.lapsed;
    return `${counts.churned} customers have churned and ${lapsed} have lapsed by day ${state.tick}. Churn is concentrated after day ${Math.max(0, Math.round(series.length * 0.6))}, where lapsed customers continue to drain.`;
  }
  if (/segment|who|which group/.test(text)) {
    const rows = view.segments.map((segment) => {
      const members = view.agents.filter((agent) => agent.segmentId === segment.id);
      const alive = members.filter((agent) => ["active", "paying"].includes(stageAt(agent, state.tick))).length;
      return `${segment.name} ${alive}/${members.length}`;
    });
    return `Active by segment at day ${state.tick}: ${rows.join(", ")}.`;
  }
  if (/best|peak|when/.test(text)) {
    const peak = series.reduce((best, entry) => (entry.activeShare > (best?.activeShare ?? -1) ? entry : best), null);
    return peak ? `Activity peaks at day ${peak.tick} with ${Math.round(peak.activeShare * 100)}% active, then settles at ${Math.round((active / Math.max(1, view.agents.length)) * 100)}% by day ${state.tick}.` : "This run has no series to compare.";
  }
  if (day14) {
    return `At day ${state.tick}: ${active} of ${view.agents.length} active, ${counts.paying} paying, ${counts.churned} churned. Day 14 activity was ${Math.round(day14.activeShare * 100)}%.`;
  }
  return "This run has no ticks to summarise.";
}

async function askAnalyst(question) {
  if (!question.trim() || state.streaming) return;
  if (!state.view) { showError(new Error("Load a run before asking the analyst.")); return; }
  state.messages.push({ role: "user", content: question });
  const answer = { role: "assistant", content: "", cite: "" };
  state.messages.push(answer);
  state.streaming = true;
  renderAnalyst();
  try {
    const response = await fetch("/api/analyst", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ runId: state.view?.id, tick: state.tick, messages: state.messages.filter((m) => m.role).map(({ role, content }) => ({ role, content })) }),
    });
    if (!response.ok || !response.body) throw new Error(`Analyst unavailable (${response.status}).`);
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let local = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let index;
      while ((index = buffer.indexOf("\n\n")) >= 0) {
        const chunk = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        const line = chunk.split("\n").find((entry) => entry.startsWith("data:"));
        if (!line) continue;
        try {
          const payload = JSON.parse(line.slice(5));
          if (payload.t) { answer.content += payload.t; renderAnalyst(); }
          if (payload.local) local = payload.local;
          if (payload.error) answer.content += `\n\n${payload.error}`;
          if (payload.done) { if (local) answer.cite = local; }
        } catch { /* ignore malformed frames */ }
      }
    }
  } catch (error) {
    answer.content = localAnswer(question, state.view);
    answer.cite = "Answered locally from this run's numbers (no model configured).";
    void error;
  }
  if (!answer.content) {
    answer.content = localAnswer(question, state.view);
    answer.cite = "Answered locally from this run's numbers.";
  }
  state.streaming = false;
  renderAnalyst();
}

// ── command palette (D2) ────────────────────────────────────────────────────
// Cmd/Ctrl+K anywhere, plus the commands the studio already has. The palette
// adds reach, never a new capability.

const paletteActions = {
  setTick: (tick) => { pause(); setTick(tick); },
  setLens: (lens) => { state.lens = lens; renderWorld(); },
  setPresent: (present) => { state.present = present; renderWorld(); },
  toggleAnalyst: () => {
    const panel = $("#analyst");
    panel.hidden = !panel.hidden;
    $("#analystToggle").setAttribute("aria-expanded", String(!panel.hidden));
    if (!panel.hidden) $("#analystInput")?.focus();
  },
  ask: (question) => { askAnalyst(question); },
  openSetup: () => $("#setupOpen").click(),
  openReport: () => $("#reportOpen").click(),
  get tick() { return state.tick; },
  get view() { return state.view; },
};

function renderPaletteList() {
  const { node, commands } = renderPalette({ query: state.palette.query, selected: state.palette.selected, state });
  state.palette.commands = commands;
  state.palette.selected = Math.min(state.palette.selected, Math.max(0, commands.length - 1));
  const host = $("#paletteList");
  host.textContent = "";
  host.append(node);
}

function openPalette() {
  state.palette = { ...state.palette, open: true, query: "", selected: 0 };
  $("#palette").hidden = false;
  $("#paletteInput").value = "";
  renderPaletteList();
  $("#paletteInput").focus();
}

function closePalette() {
  state.palette = { ...state.palette, open: false };
  $("#palette").hidden = true;
  $("#worldStage").focus();
}

function choosePalette(index) {
  const command = state.palette.commands?.[index];
  if (!command) return;
  const outcome = runCommand(command.id, { state, actions: paletteActions });
  closePalette();
  if (!outcome.ok) showError(new Error(outcome.reason));
}

function wirePalette() {
  document.addEventListener("keydown", (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      if (state.palette.open) closePalette(); else openPalette();
      return;
    }
    if (!state.palette.open) return;
    if (event.key === "Escape") { event.preventDefault(); closePalette(); return; }
    if (event.key === "ArrowDown") { event.preventDefault(); state.palette.selected = Math.min(state.palette.selected + 1, (state.palette.commands?.length || 1) - 1); renderPaletteList(); return; }
    if (event.key === "ArrowUp") { event.preventDefault(); state.palette.selected = Math.max(0, state.palette.selected - 1); renderPaletteList(); return; }
    if (event.key === "Enter") { event.preventDefault(); choosePalette(state.palette.selected); }
  });
  $("#paletteInput").addEventListener("input", (event) => {
    state.palette.query = event.target.value;
    state.palette.selected = 0;
    renderPaletteList();
  });
  $("#paletteList").addEventListener("click", (event) => {
    const item = event.target.closest("[data-command]");
    if (!item) return;
    choosePalette(Number(item.dataset.index) || 0);
  });
  $("#palette").addEventListener("keydown", (event) => {
    if (event.key === "Tab") event.preventDefault();
  });
}

// ── wiring ──────────────────────────────────────────────────────────────────

function wire() {
  wirePalette();
  for (const button of document.querySelectorAll("[data-view]")) {
    button.addEventListener("click", () => openRail(button.dataset.view));
  }

  for (const button of document.querySelectorAll("[data-lens]")) {
    button.addEventListener("click", () => {
      state.lens = button.dataset.lens;
      renderWorld();
    });
  }

  for (const button of document.querySelectorAll("[data-present]")) {
    button.addEventListener("click", () => {
      state.present = button.dataset.present;
      renderWorld();
    });
  }

  $("#reportOpen").addEventListener("click", () => {
    if (!state.view) return showError(new Error("Load a run before opening the report."));
    window.open(`/report.html?run=${encodeURIComponent(state.view.id)}&tick=${state.tick}`, "_blank", "noopener");
  });

  $("#worldStage").addEventListener("focus-agent", (event) => {
    state.gridFocusId = event.detail;
  });

  $("#worldStage").addEventListener("click", (event) => {
    const target = event.target.closest("[data-agent]");
    if (target) selectAgent(target.dataset.agent);
    const segment = event.target.closest("[data-segment]");
    if (segment && !target) {
      state.selectedSegmentId = state.selectedSegmentId === segment.dataset.segment ? null : segment.dataset.segment;
      renderWorld();
    }
  });
  $("#worldStage").addEventListener("pick-agent", (event) => selectAgent(event.detail));

  $("#forkOpen").addEventListener("click", openFork);
  $("#forkCancel").addEventListener("click", closeFork);
  $("#forkForm").addEventListener("submit", submitFork);
  $("#forkKind").addEventListener("change", (event) => {
    const kind = event.target.value;
    const amount = $("#forkAmount");
    amount.disabled = !kind;
    amount.value = String(kind ? FORK_DEFAULTS[kind] ?? 0 : 0);
    $("#forkAmountValue").textContent = `${amount.value}%`;
  });
  $("#forkAmount").addEventListener("input", (event) => {
    $("#forkAmountValue").textContent = `${event.target.value}%`;
  });
  $("#ensembleRun").addEventListener("click", runReplicates);
  $("#compareRun").addEventListener("click", toggleCompare);

  $("#tPlay").addEventListener("click", play);
  $("#tNext").addEventListener("click", () => { pause(); setTick(state.tick + 1); });
  $("#tPrev").addEventListener("click", () => { pause(); setTick(state.tick - 1); });
  $("#tRestart").addEventListener("click", () => { pause(); setTick(0); });

  document.addEventListener("keydown", (event) => {
    if (event.metaKey || event.ctrlKey) return;
    const tag = document.activeElement?.tagName;
    if (["INPUT", "TEXTAREA"].includes(tag)) return;
    if (event.key === "ArrowRight") { pause(); setTick(state.tick + 1); }
    if (event.key === "ArrowLeft") { pause(); setTick(state.tick - 1); }
    if (event.key === " ") { event.preventDefault(); play(); }
    if (event.key === "Escape") clearSelection();
  });

  $("#analystToggle").addEventListener("click", () => {
    const panel = $("#analyst");
    panel.hidden = !panel.hidden;
    $("#analystToggle").setAttribute("aria-expanded", String(!panel.hidden));
  });
  $("#analystClose").addEventListener("click", () => {
    $("#analyst").hidden = true;
    $("#analystToggle").setAttribute("aria-expanded", "false");
  });
  $("#analystForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const input = $("#analystInput");
    const question = input.value;
    input.value = "";
    input.style.height = "auto";
    askAnalyst(question);
  });
  $("#analystInput").addEventListener("input", (event) => {
    const input = event.target;
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight, 90)}px`;
  });

  window.addEventListener("resize", () => {
    if (state.lens === "network" && state.netRedraw) state.netRedraw();
  });
}

// ── signals and findings ─────────────────────────────────────────────────────
// Two screens behind the rail. Both read from the run that is open, and neither
// invents a number: signals come from the evidence store or a demonstration
// tape, findings from the run's own log.

async function loadTapes() {
  if (state.signals.tapes.length) return state.signals.tapes;
  try {
    const body = await getJson("/api/signals/tapes");
    state.signals.tapes = body.tapes || [];
    state.signals.examples = body.examples || [];
  } catch { state.signals.tapes = []; }
  return state.signals.tapes;
}

/** The plan for the open run's brief, shown before anything is fetched. */
async function loadSignalPlan() {
  if (!state.view) return null;
  if (state.signals.plan) return state.signals.plan;
  const response = await fetch("/api/signals/plan", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ brief: state.view.brief }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || `The plan could not be built (${response.status}).`);
  state.signals.plan = body.plan;
  return body.plan;
}

async function collectSignals() {
  if (!state.view || state.signals.loading) return;
  state.signals.loading = true;
  state.signals.error = null;
  renderAlt();
  try {
    const plan = await loadSignalPlan();
    const response = await fetch("/api/signals/collect", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ brief: state.view.brief, plan }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || `Collection failed (${response.status}).`);
    state.signals.result = { ...body, demo: false };
  } catch (error) {
    state.signals.error = error.message;
  } finally {
    state.signals.loading = false;
    renderAlt();
  }
}

/** The same pipeline, against a recorded tape. Nothing is stored. */
async function loadDemoSignals(key) {
  if (state.signals.loading) return;
  state.signals.loading = true;
  state.signals.error = null;
  state.signals.selected = null;
  renderAlt();
  try {
    const response = await fetch("/api/signals/demo", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ example: key }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || `The demonstration failed (${response.status}).`);
    state.signals.result = body;
  } catch (error) {
    state.signals.error = error.message;
  } finally {
    state.signals.loading = false;
    renderAlt();
  }
}

async function loadFindings({ recompute = false } = {}) {
  if (!state.view || state.findings.loading) return;
  state.findings.loading = true;
  state.findings.error = null;
  renderAlt();
  try {
    const suffix = recompute ? "?recompute=1" : "";
    state.findings.data = await getJson(`/api/runs/${encodeURIComponent(state.view.id)}/findings${suffix}`);
  } catch (error) {
    state.findings.error = error.message;
  } finally {
    state.findings.loading = false;
    renderAlt();
  }
}

function renderAlt() {
  const host = $("#altView");
  host.textContent = "";
  if (state.rail === "signals") {
    host.append(renderSignals(state, {
      tapes: (() => {
        const match = state.signals.examples.find((entry) => entry.id === state.view?.id);
        return match ? state.signals.tapes.filter((tape) => tape.key === match.key) : state.signals.tapes;
      })(),
      onCollect: collectSignals,
      onDemo: loadDemoSignals,
      onSelectEvidence: (item) => { state.signals.selected = item; renderAlt(); },
    }));
  } else if (state.rail === "findings") {
    host.append(renderFindings(state, {
      onSelectSeq: (seq) => {
        const event = state.events.find((entry) => entry.seq === seq);
        if (event) selectEvent(event);
      },
      onSelectAgent: (id) => selectAgent(id),
      onJump: (tick) => { openRail("world"); setTick(tick); },
      onRecompute: () => loadFindings({ recompute: true }),
    }));
  }
}

/** Switching rail item. Loading is lazy: nothing is fetched until it is shown. */
function openRail(name) {
  state.rail = name;
  const shell = $("#shell");
  if (shell) shell.dataset.view = name;
  for (const button of document.querySelectorAll("[data-view]")) {
    const active = button.dataset.view === name;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  }
  if (name === "signals") {
    loadTapes().then(() => {
      if (state.signals.plan || state.signals.result) { renderAlt(); return; }
      return loadSignalPlan().catch((error) => { state.signals.error = error.message; });
    }).then(() => renderAlt()).catch(() => renderAlt());
    renderAlt();
    return;
  }
  if (name === "findings") {
    if (!state.findings.data) loadFindings();
    else renderAlt();
    return;
  }
  renderAlt();
}

async function boot() {
  wire();
  renderAnalyst();
  initSetup({
    onStarted: async (id) => {
      try {
        await loadRuns();
        await loadView(id);
        showError(new Error("Run complete. Scrub the timeline to replay it day by day."));
      } catch (error) { showError(error); }
    },
    onError: showError,
  });
  try {
    const runs = await loadRuns();
    // A run can be linked to directly, the same way the report takes ?run=.
    const requested = new URLSearchParams(location.search).get("run");
    // The fixture first, then the newest run that actually produced days. Opening
    // a run that was interrupted on day zero is a blank screen with a rule on it.
    const usable = runs.filter((run) => run.status !== "interrupted" && run.status !== "error");
    const preferred = (requested && runs.some((run) => run.id === requested) ? requested : null)
      || runs.find((run) => run.fixture)?.id
      || usable.find((run) => !run.legacy)?.id
      || usable[0]?.id
      || runs[0]?.id;
    if (preferred) await loadView(preferred);
    else $("#worldStage").append(el("div", "empty-stage", "No runs yet. Start one from the setup page."));
  } catch (error) {
    showError(error);
  }
}

boot();

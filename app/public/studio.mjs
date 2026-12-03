// Simulation studio: one run at a time, a clock you can move, and a world you can
// inspect. All state lives here; lenses and panels are pure renderers.

import { renderSegments, renderNetwork, layoutNetwork, stageAt, stageCountsAt, STAGE_LABELS, STAGE_STYLE, STAGES, el } from "./lens.mjs";
import { DEFAULT_FEED_TYPE, renderInspector, renderFeed, renderFeedFilters } from "./panels.mjs";
import { lensTable } from "./tables.mjs";
import { initSetup } from "./setup.mjs";
import { renderPalette, runCommand, filterCommands } from "./palette.mjs";
import { renderSignals } from "./signals.mjs";
import { renderFindings } from "./findings.mjs";
import { selectInitialRun, selectCompletedFallback } from "./run-selection.mjs";

const $ = (selector) => document.querySelector(selector);
let setupController = null;
let activeViewRequest = 0;

function aiSearchSettings() {
  return {
    apiKey: $("#apiKey")?.value.trim() || "",
    model: $("#model")?.value.trim() || "",
    fastModel: $("#fastModel")?.value.trim() || "",
    baseUrl: $("#baseUrl")?.value.trim() || "",
  };
}

const state = {
  runs: [],
  view: null,
  events: [],
  tick: 0,
  lens: "flow",
  selectedAgentId: null,
  selectedSegmentId: null,
  selectedEvent: null,
  feedType: DEFAULT_FEED_TYPE,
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
  mobilePane: "world",
  flowHost: null,
  compare: { on: false, data: null, loading: false },
  rail: "world",
  signals: { plan: null, result: null, loading: false, attachingResearch: false, error: null, selected: null, tapes: [], examples: [], webSearchAvailable: false, webSearchProvider: "", useWebSearch: false },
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
      const justFinished = state.view.status === "running" && view.status !== "running";
      if (view.status !== "running") stopLiveWatch();
      const wasFollowing = state.liveFollow;
      const previousTick = state.tick;
      state.view = view;
      if (justFinished) {
        state.findings = { data: null, loading: false, error: null };
        state.triage = { data: null, loading: false, error: null };
      }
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
      if (justFinished && state.rail === "findings") {
        void loadFindings();
        void loadTriage();
      }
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
  const requestId = ++activeViewRequest;
  const row = state.runs.find((run) => run.id === id);
  if (row && row.status !== "complete") {
    setupController?.resume(row);
    return;
  }
  let view;
  try {
    view = await getJson(`/api/runs/${encodeURIComponent(id)}/view`);
  } catch (error) {
    if (requestId !== activeViewRequest) return;
    throw error;
  }
  if (requestId !== activeViewRequest) return;
  if (view.status !== "complete") {
    setupController?.resume({ id, startupName: view.startupName, status: view.status, ticks: view.ticks });
    return;
  }
  let events = [];
  try {
    const log = await getJson(`/api/runs/${encodeURIComponent(id)}/log?limit=50000`);
    events = log.events || [];
  } catch { events = []; }
  if (requestId !== activeViewRequest) return;

  state.view = view;
  const latestTick = Math.max(0, (view.ticks?.completed || view.series?.length || 1) - 1);
  state.tick = latestTick;
  state.selectedAgentId = null;
  state.selectedSegmentId = null;
  state.selectedEvent = null;
  state.feedType = DEFAULT_FEED_TYPE;
  state.netLayout = null;
  state.netRedraw = null;
  state.compare = { on: false, data: null, loading: false };
  // Signals and findings belong to a run; opening another one clears them.
  state.signals = { plan: null, result: null, loading: false, attachingResearch: false, error: null, selected: null, tapes: state.signals.tapes, examples: state.signals.examples, webSearchAvailable: false, webSearchProvider: "", useWebSearch: false };
  state.findings = { data: null, loading: false, error: null };
  state.triage = { data: null, loading: false, error: null };
  state.events = events;
  state.liveFollow = true;
  state.messages = [];
  if (view.status === "running") startLiveWatch(id);
  else stopLiveWatch();
  renderAll();
  // Run-specific side panels are reset above. Reopen the active one so it
  // requests evidence for this run instead of showing an empty stale panel.
  if (state.rail !== "world") openRail(state.rail);
}

const maxTick = () => Math.max(0, (state.view?.ticks?.completed || state.view?.series?.length || 1) - 1);

// ── run bar and rail ────────────────────────────────────────────────────────

function runStatusLabel(status) {
  return ({
    running: "In progress",
    complete: "Finished",
    cancelled: "Stopped",
    error: "Stopped with an error",
    interrupted: "Stopped early",
  })[status] || "Saved";
}

function renderRunList() {
  const list = $("#runList");
  list.textContent = "";
  const select = $("#runSelect");
  select.textContent = "";
  select.setAttribute("aria-label", "Choose a saved run or start a demo");
  const placeholder = el("option", null, state.runs.length ? "Runs or demo…" : "Choose a demo to begin");
  placeholder.value = "";
  select.append(placeholder);
  const demoModes = [
    { value: "demo:rules", label: "Rule-only · PawsMatch", meta: "Open the 30-day sample", action: () => loadView("fixture-pawsmatch").catch(showError) },
    { value: "demo:customer-data", label: "Customer data · PawsMatch", meta: "20 fictional JSON rows", action: () => setupController?.openDemo("customer-data") },
    { value: "demo:ai", label: "AI-assisted · Tallyline", meta: "Uses your AI provider", action: () => setupController?.openDemo("model") },
  ];
  list.append(el("div", "rail-label", "Try a demo"));
  for (const demo of demoModes) {
    const button = el("button", "run-item");
    button.type = "button";
    button.dataset.demo = demo.value;
    button.setAttribute("aria-label", `${demo.label}. ${demo.meta}.`);
    button.title = `${demo.label}. ${demo.meta}.`;
    button.append(el("strong", null, demo.label), el("small", null, demo.meta));
    button.addEventListener("click", demo.action);
    list.append(button);
  }
  const demoOptions = document.createElement("optgroup");
  demoOptions.label = "Try a demo";
  for (const demo of demoModes) {
    const option = el("option", null, demo.label);
    option.value = demo.value;
    demoOptions.append(option);
  }
  select.append(demoOptions);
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
      ? `changed from day ${run.forkTick + 1}${run.branchLabel ? ` · ${run.branchLabel}` : ""} · ${runStatusLabel(run.status)}`
      : run.fixture
        ? `sample run · ${when}`
        : run.legacy
          ? `older run · ${when}`
          : run.demo
            ? `sample run · ${when}`
            : `${run.inputMode === "customer-data" ? "customer data · " : ""}${runStatusLabel(run.status)} · ${when}`);
    button.append(name, meta);
    button.addEventListener("click", () => loadView(run.id).catch(showError));
    list.append(button);
    const option = el("option", null, `${run.startupName} · ${runStatusLabel(run.status)}`);
    option.value = run.id;
    option.selected = state.view?.id === run.id;
    select.append(option);
  }
  if (!state.runs.length) list.append(el("p", "synthetic-note", "No saved scenarios yet."));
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

  item("day", `${state.tick + 1}/${maxTick() + 1}`);
  const delta = active - priorActive;
  const tone = state.tick === 0 || delta === 0 ? "" : delta > 0 ? "up" : "down";
  const arrow = tone ? (delta > 0 ? ` +${delta}` : ` ${delta}`) : "";
  item("using it", `${active}${arrow}`, tone);
  item("paying", counts.paying);
  item("trying it", counts.trial);
  item("stopped for now", counts.lapsed);
  item("left for good", counts.churned);
  item("messages", entry.posts ?? 0);
  item("people reached", entry.exposures ?? 0);
  if (entry.calls) item("AI requests", entry.calls);
  if (view.ensemble?.count) item("repeat runs", view.ensemble.count, "live");
}

function renderRunBar() {
  const view = state.view;
  const identity = $("#runIdentity");
  identity.textContent = "";
  if (!view) {
    identity.append(el("strong", null, "No scenario open"), el("span", null, "Choose one from the list"));
    return;
  }
  identity.append(el("strong", null, view.startupName), el("span", null,
    view.status === "running"
      ? (state.liveFollow ? "Updating as it runs" : "Browsing earlier days")
      : view.fixture ? "Sample run" : view.legacy ? "Older run" : view.demo ? "Sample run" : runStatusLabel(view.status)));

  // A branch says so in the bar, and the badge goes back to the run it came from.
  if (view.branch) {
    const badge = el("button", "branch-badge", `Changed from day ${view.branch.forkTick + 1} ▸`);
    badge.type = "button";
    badge.title = `${view.branch.label || "No change"}. Open the original run.`;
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
  // Customer activity is on the tape; the bar carries the remaining run details.
  add("Activity updates", view.eventCount || state.events.length);
  if (view.branch) add("Started from day", view.branch.forkTick + 1);
  if (view.ensemble?.count) add("Repeat runs", view.ensemble.count);

  $("#clock").textContent = `Day ${state.tick + 1} / ${maxTick() + 1}`;
  renderTape();
  $("#tPlay").setAttribute("aria-pressed", String(state.playing));
  if (!view.branch) { state.compare.on = false; state.compare.data = null; }
  $("#compareRun").hidden = !view.branch;
  $("#compareRun").setAttribute("aria-pressed", String(state.compare.on));
  $("#compareRun").textContent = state.compare.loading ? "Comparing…" : "Compare runs";
  $("#tPlay").innerHTML = `<svg><use href="#${state.playing ? "s-pause" : "s-play"}"/></svg>`;
  $("#tPlay").setAttribute("aria-label", state.playing ? "Pause" : "Play");
  $("#tPlay").disabled = view.status === "running";
  $("#tPlay").title = view.status === "running" ? "The run is still in progress" : "Play";
}

// ── world ───────────────────────────────────────────────────────────────────

// ── fork and replicates ──────────────────────────────────────────────────────
// A fork is the parent's world at a day, continued with one recorded change.
// Nothing about the parent changes, so the two can be read side by side.

const FORK_DEFAULTS = { price: -20, feature: 40, channel: 20, shock: -30 };

function openFork() {
  if (!state.view) return showError(new Error("Choose a scenario before trying a change."));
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
  $("#forkHint").textContent = "Your original run stays unchanged. This copy starts on the day you chose and applies the change you enter.";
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
  hint.textContent = "Starting a copy from that day…";
  try {
    const response = await fetch(`/api/runs/${encodeURIComponent(state.view.id)}/fork`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tick: day, interventions, label: note || (kind ? "One change" : "No change") }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || "Could not start this change. Try again.");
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
  if (!state.view) return showError(new Error("Choose a scenario before repeating it."));
  const button = $("#ensembleRun");
  if (button.disabled) return;
  button.disabled = true;
  const label = button.textContent;
  button.textContent = "Repeating…";
  try {
    const response = await fetch(`/api/runs/${encodeURIComponent(state.view.id)}/ensemble`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ replicates: 5 }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || "Could not repeat this scenario. Try again.");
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
  const wantsFlow = Boolean(view && state.present !== "table" && state.lens === "flow");
  if (state.flowHost && !wantsFlow) {
    window.CrucibleCharts?.unmount(state.flowHost);
    state.flowHost = null;
  }
  if (!wantsFlow || !state.flowHost) stage.textContent = "";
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
  else if (state.lens === "flow") {
    if (!state.flowHost) {
      state.flowHost = document.createElement("div");
      state.flowHost.className = "flow-react-host";
      stage.append(state.flowHost);
    }
    window.CrucibleCharts?.renderFlow(state.flowHost, { view, state });
    result = { node: null, legend: STAGES.map((stage) => ({ stage, ...STAGE_STYLE[stage] })) };
  }
  else {
    if (!state.netLayout) state.netLayout = layoutNetwork(view);
    result = renderNetwork(view, state, state.netLayout);
    state.netRedraw = result.redraw || null;
  }

  if (result.node) stage.append(result.node);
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
  readout.innerHTML = `<strong>${active}</strong> using it · <strong>${counts.paying}</strong> paying · <strong>${counts.churned}</strong> left for good · day ${state.tick + 1}`;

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
  feed.textContent = "";
  filters.textContent = "";
  if (!view) {
    window.CrucibleCharts?.unmount(timeline);
    timeline.textContent = "";
    return;
  }

  window.CrucibleCharts?.renderTimeline(timeline, { view, state, onTick: setTick });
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
  const closing = !state.selectedEvent && state.selectedAgentId === id;
  state.selectedEvent = null;
  state.selectedAgentId = state.selectedAgentId === id ? null : id;
  const agent = state.view?.agents.find((entry) => entry.id === id);
  $("#inspectorStatus").textContent = closing ? "Customer details closed." : `${agent?.name || "Customer"} details shown.`;
  renderPanels();
  const dot = document.querySelector(`[data-agent="${CSS.escape(id)}"]`);
  if (dot) dot.focus({ preventScroll: true });
}

function selectEvent(event) {
  const closing = state.selectedEvent?.seq === event.seq;
  state.selectedEvent = state.selectedEvent?.seq === event.seq ? null : event;
  state.selectedAgentId = null;
  const type = String(event.type || "Activity").replace(/[._-]+/g, " ");
  $("#inspectorStatus").textContent = closing ? "Activity details closed." : `${type}, day ${event.tick}; details shown.`;
  renderPanels();
}

function clearSelection() {
  state.selectedAgentId = null;
  state.selectedEvent = null;
  $("#inspectorStatus").textContent = "Customer details closed.";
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
    log.append(el("p", "msg", "Ask what happened on a day, to a customer, or across a group. Answers use the numbers from this scenario."));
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
  if (!view) return "Choose a scenario first.";
  const text = String(question || "").toLowerCase();
  const counts = stageCountsAt(view, state.tick);
  const active = counts.active + counts.paying;
  const series = view.series || [];
  const day14 = series[Math.min(13, series.length - 1)];
  if (/price|pay|revenue|convert/.test(text)) {
    return `By day ${state.tick + 1}, ${counts.paying} of ${view.agents.length} customers were paying in this practice run. This is a rough scenario, not a sales forecast.`;
  }
  if (/churn|lapse|left|drop/.test(text)) {
    const lapsed = counts.lapsed;
    const exitDays = view.agents
      .map((agent) => agent.changes?.find((change) => change.stage === "churned" && change.tick <= state.tick)?.tick)
      .filter(Number.isInteger)
      .sort((a, b) => a - b);
    const middleExitDay = exitDays.length ? exitDays[Math.floor((exitDays.length - 1) / 2)] : null;
    const when = middleExitDay === null ? "No customers had left for good in this run." : `For customers who left, the middle exit day was day ${middleExitDay + 1}.`;
    return `By day ${state.tick + 1}, ${counts.churned} customers had left for good and ${lapsed} had stopped using it for now. ${when}`;
  }
  if (/segment|who|which group/.test(text)) {
    const rows = view.segments.map((segment) => {
      const members = view.agents.filter((agent) => agent.segmentId === segment.id);
      const alive = members.filter((agent) => ["active", "paying"].includes(stageAt(agent, state.tick))).length;
      return `${segment.name} ${alive}/${members.length}`;
    });
    return `Customers still using it by group on day ${state.tick + 1}: ${rows.join(", ")}.`;
  }
  if (/best|peak|when/.test(text)) {
    const peak = series.reduce((best, entry) => (entry.activeShare > (best?.activeShare ?? -1) ? entry : best), null);
    return peak ? `Most customers were still using it on day ${peak.tick + 1} (${Math.round(peak.activeShare * 100)}%). By day ${state.tick + 1}, ${Math.round((active / Math.max(1, view.agents.length)) * 100)}% were still using it.` : "There are no day-by-day results to compare in this scenario.";
  }
  if (day14) {
    return `On day ${state.tick + 1}, ${active} of ${view.agents.length} customers were still using it, ${counts.paying} were paying, and ${counts.churned} had left for good. On day 14, ${Math.round(day14.activeShare * 100)}% were still using it.`;
  }
  return "This run has no day-by-day results to summarize.";
}

async function askAnalyst(question) {
  if (!question.trim() || state.streaming) return;
  if (!state.view) { showError(new Error("Choose a scenario before asking a question.")); return; }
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
    if (!response.ok || !response.body) throw new Error("The run guide could not answer just now. Try again.");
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
    answer.cite = "Answered on this computer using this scenario's numbers.";
    void error;
  }
  if (!answer.content) {
    answer.content = localAnswer(question, state.view);
    answer.cite = "Answered on this computer using this scenario's numbers.";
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
  if (!$("#setupPage").hidden) $("#startupName").focus();
  else $("#worldStage").focus();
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
  for (const button of document.querySelectorAll("button[data-view]")) {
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

  for (const button of document.querySelectorAll("[data-pane]")) {
    button.addEventListener("click", () => {
      state.mobilePane = button.dataset.pane;
      $("#shell").dataset.pane = state.mobilePane;
      if (state.mobilePane === "ask") $("#analyst").hidden = false;
      for (const tab of document.querySelectorAll("[data-pane]")) {
        const active = tab === button;
        tab.classList.toggle("active", active);
        tab.setAttribute("aria-pressed", String(active));
      }
    });
  }

  $("#runSelect").addEventListener("change", (event) => {
    const value = event.target.value;
    if (value === "demo:rules") {
      loadView("fixture-pawsmatch").catch(showError);
      return;
    }
    if (value === "demo:customer-data") {
      setupController?.openDemo("customer-data");
      return;
    }
    if (value === "demo:ai") {
      setupController?.openDemo("model");
      return;
    }
    if (value) loadView(value).catch(showError);
  });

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
    $("#forkHint").textContent = kind === "feature"
      ? "This is not a real feature test. The simulation does not know what this feature does, so it cannot tell you whether customers will use it. The slider only moves the model's overall response up or down. Your original run stays unchanged. Ask five real customers to try it and record whether they finish the main task."
      : "Your original run stays unchanged. This copy starts on the day you chose and applies the change you enter.";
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
    if (!panel.hidden && matchMedia("(max-width: 1060px)").matches) {
      document.querySelector('[data-pane="ask"]')?.click();
      $("#analystInput").focus();
    }
  });
  $("#analystClose").addEventListener("click", () => {
    $("#analyst").hidden = true;
    $("#analystToggle").setAttribute("aria-expanded", "false");
    if (matchMedia("(max-width: 1060px)").matches) document.querySelector('[data-pane="world"]')?.click();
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
    body: JSON.stringify({ brief: state.view.brief, settings: aiSearchSettings() }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "Could not prepare a search. Try again.");
  state.signals.plan = body.plan;
  state.signals.webSearchAvailable = Boolean(body.webSearchAvailable);
  state.signals.webSearchProvider = body.webSearchProvider || "";
  return body.plan;
}

async function collectSignals() {
  if (!state.view || state.signals.loading) return;
  if (!String(state.signals.plan?.search || "").trim()) {
    state.signals.error = "Add a search phrase before searching public information.";
    renderAlt();
    return;
  }
  state.signals.loading = true;
  state.signals.error = null;
  renderAlt();
  try {
    const plan = await loadSignalPlan();
    const response = await fetch("/api/signals/collect", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        brief: state.view.brief,
        plan,
        useWebSearch: state.signals.useWebSearch,
        ...(state.signals.useWebSearch ? { settings: aiSearchSettings() } : {}),
      }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || "Could not search public information. Check your internet connection and try again.");
    state.signals.result = { ...body, demo: false };
  } catch (error) {
    state.signals.error = error.message;
  } finally {
    state.signals.loading = false;
    renderAlt();
  }
}

async function attachResearchToRun() {
  const view = state.view;
  const result = state.signals.result;
  if (!view || view.status !== "complete" || view.demo || view.fixture || result?.demo || !result?.items?.length || state.signals.attachingResearch) return;
  state.signals.attachingResearch = true;
  state.signals.error = null;
  renderAlt();
  try {
    const response = await fetch(`/api/runs/${encodeURIComponent(view.id)}/research`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ search: state.signals.plan?.search || result.plan?.search || "", items: result.items, demo: false }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || "Could not add public sources to the report. Try again.");
    if (state.view?.id === view.id) state.view = { ...state.view, publicResearch: body.research };
  } catch (error) {
    state.signals.error = error.message;
  } finally {
    state.signals.attachingResearch = false;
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
    if (!response.ok) throw new Error(body.error || "Could not load this sample. Try again.");
    state.signals.result = body;
  } catch (error) {
    state.signals.error = error.message;
  } finally {
    state.signals.loading = false;
    renderAlt();
  }
}

async function editSignalSearch() {
  state.signals.result = null;
  state.signals.selected = null;
  state.signals.error = null;
  renderAlt();
  if (!state.signals.plan) {
    try {
      await loadSignalPlan();
    } catch (error) {
      state.signals.error = error.message;
    }
    renderAlt();
  }
}

async function loadFindings({ recompute = false } = {}) {
  if (!state.view || state.findings.loading) return;
  const runId = state.view.id;
  const requestState = state.findings;
  requestState.loading = true;
  requestState.error = null;
  renderAlt();
  try {
    const suffix = recompute ? "?recompute=1" : "";
    const data = await getJson(`/api/runs/${encodeURIComponent(runId)}/findings${suffix}`);
    if (state.view?.id === runId && state.findings === requestState) requestState.data = data;
  } catch (error) {
    if (state.view?.id === runId && state.findings === requestState) requestState.error = error.message;
  } finally {
    if (state.view?.id === runId && state.findings === requestState) {
      requestState.loading = false;
      if (recompute) state.triage = { data: null, loading: false, error: null };
      renderAlt();
    }
  }
  if (recompute && state.view?.id === runId && state.findings === requestState) await loadTriage();
}

async function loadTriage() {
  if (!state.view || state.triage?.loading || state.triage?.data) return;
  const runId = state.view.id;
  const requestState = { data: null, loading: true, error: null };
  state.triage = requestState;
  try {
    const data = await getJson(`/api/runs/${encodeURIComponent(runId)}/triage`);
    if (state.view?.id === runId && state.triage === requestState) {
      state.triage = { data, loading: false, error: null };
    }
  } catch (error) {
    if (state.view?.id === runId && state.triage === requestState) {
      state.triage = { data: null, loading: false, error: error.message };
    }
  }
  if (state.view?.id === runId && state.rail === "findings") renderAlt();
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
      onAttachResearch: attachResearchToRun,
      onDemo: loadDemoSignals,
      onEditSearch: editSignalSearch,
      onSearchChange: (value) => {
        if (!state.signals.plan) return;
        state.signals.plan.search = value;
        state.signals.plan.terms = value.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 12);
      },
      onWebSearchChange: (checked) => {
        state.signals.useWebSearch = Boolean(checked);
        renderAlt();
      },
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
  for (const button of document.querySelectorAll("button[data-view]")) {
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
    if (!state.triage?.data) loadTriage();
    if (!state.findings.data) loadFindings();
    else renderAlt();
    return;
  }
  renderAlt();
}

async function boot() {
  wire();
  renderAnalyst();
  setupController = initSetup({
    onStarted: async (id) => {
      await loadRuns();
      await loadView(id);
    },
    onStopped: () => loadRuns(),
    onError: showError,
  });
  try {
    const runs = await loadRuns();
    // A run can be linked to directly, the same way the report takes ?run=.
    const requested = new URLSearchParams(location.search).get("run");
    const preferred = selectInitialRun(runs, requested);
    if (preferred) {
      const selected = runs.find((run) => run.id === preferred);
      if (selected && ["interrupted", "error", "cancelled"].includes(selected.status)) {
        const fallback = selectCompletedFallback(runs, preferred);
        if (fallback) await loadView(fallback);
      }
      await loadView(preferred);
    }
    else $("#worldStage").append(el("div", "empty-stage", "No scenarios yet. Select New idea to get started."));
  } catch (error) {
    showError(error);
  }
}

boot();

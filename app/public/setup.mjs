// Setup page: a short path first, optional context when the founder has it.

import { CUSTOMER_DATA_MAX_BYTES, customerFeatureLabels, parseCustomerCsv, parseCustomerJson, validateCustomerSummary } from "./customer-data.mjs";
import {
  CUSTOMER_JSON_DEMO_NOTE,
  PAWSMATCH_CUSTOMER_JSON_DEMO,
  PAWSMATCH_DEMO_BRIEF,
  TALLYLINE_AI_DEMO_BRIEF,
} from "./demo-samples.mjs";

const $ = (selector) => document.querySelector(selector);

const FIELDS = {
  startupName: "#startupName",
  targetCustomer: "#targetCustomer",
  firstUsefulTask: "#firstUsefulTask",
  buyerRole: "#buyerRole",
  currentWorkaround: "#currentWorkaround",
  oneLinePitch: "#oneLinePitch",
  websiteUrl: "#websiteUrl",
  seedMaterial: "#seedMaterial",
  businessModel: "#businessModel",
  proposedPricing: "#proposedPricing",
  targetGeography: "#targetGeography",
  currentPlan: "#currentPlan",
  futurePlan: "#futurePlan",
  realWorldTestRule: "#realWorldTestRule",
};

const CORE = ["startupName", "targetCustomer", "oneLinePitch"];
const MAX_CURRENT_PLAN_ITEMS = 5;
const MAX_FUTURE_PLAN_ITEMS = 2;
const MAX_PLAN_ITEM_LENGTH = 200;
const RATE_NAMES = {
  awareness: "people hearing about the idea",
  trial: "people trying it",
  retention: "people continuing to use it",
  paid: "people paying for it",
};

// Rates read from a founder file, held until the run is started. Empty means
// every band stays an assumption, and the run says so.
let founderRates = {};
let customerArchetypes = null;
let customerFileReadToken = 0;
let customerDataDemo = false;

export function missingInputNote(input = {}) {
  const has = (key) => Boolean(String(input?.[key] ?? "").trim());
  const limits = [];
  const optionalDetails = [];
  const hasCurrentFeatures = countPlanItems(input?.currentPlan) > 0;
  const hasNextIdea = countPlanItems(input?.futurePlan) > 0;

  if (input?.decisionFocus === "features" && !hasCurrentFeatures) {
    limits.push("For a feature review, add at least one thing customers can use today.");
  }
  if (input?.decisionFocus === "pivot" && (!hasCurrentFeatures || !hasNextIdea)) {
    const missing = [];
    if (!hasCurrentFeatures) missing.push("a feature customers can use today");
    if (!hasNextIdea) missing.push("an idea you might try next");
    limits.push(`To compare a new idea, add ${missing.join(" and ")}.`);
  }

  if (!has("businessModel")) optionalDetails.push("how the business makes money");
  if (!has("proposedPricing")) optionalDetails.push("a price");
  if (!has("realWorldTestRule")) optionalDetails.push("what would count as success");
  if (!has("targetGeography")) optionalDetails.push("where your customers are");
  if (!has("currentWorkaround")) optionalDetails.push("how customers solve this today");

  const notes = [...limits];
  if (optionalDetails.length) {
    const last = optionalDetails.at(-1);
    const list = optionalDetails.length > 1
      ? `${optionalDetails.slice(0, -1).join(", ")}, and ${last}`
      : last;
    notes.push(`For more specific advice, add ${list}.`);
  }
  if (!has("firstUsefulTask")) notes.push("Without a first customer task, the suggested check stays general.");

  if (!notes.length) return "";
  const start = limits.length
    ? "Complete the required details before starting this run."
    : "You can run now.";
  return `${start} ${notes.join(" ")} Blank details remain assumptions.`;
}

function settings() {
  return {
    apiKey: $("#apiKey").value.trim(),
    model: $("#model").value.trim(),
    fastModel: $("#fastModel").value.trim(),
    baseUrl: $("#baseUrl").value.trim(),
  };
}

export function looksLikeCustomerRows(file, content) {
  const extension = String(file?.name || "").split(".").at(-1)?.toLowerCase();
  if (extension === "json" || String(content).trimStart().startsWith("{")) {
    try {
      const parsed = JSON.parse(content);
      if (Array.isArray(parsed)) return parsed.some((row) => row && typeof row === "object");
      return ["customers", "users", "people", "contacts", "profiles"].some((key) => Array.isArray(parsed?.[key]));
    } catch { return false; }
  }
  if (!["csv", "tsv"].includes(extension)) return false;
  const header = String(content || "").split(/\r?\n/, 1)[0];
  const columns = header.split(extension === "tsv" ? "\t" : ",").map((value) => value.trim().toLowerCase().replace(/\s+/g, "_"));
  const customerFields = new Set(["id", "customer_id", "user_id", "name", "first_name", "last_name", "email", "phone", "address", "age", "age_band", "ageband", "region", "status", "active_days_last30"]);
  return columns.some((column) => customerFields.has(column));
}

function collect() {
  return {
    ...Object.fromEntries(Object.entries(FIELDS).map(([key, selector]) => [key, $(selector).value.trim()])),
    decisionFocus: document.querySelector('input[name="decisionFocus"]:checked')?.value || "idea",
  };
}

function showError(message) {
  const box = $("#setupError");
  box.textContent = message || "";
  box.hidden = !message;
}

function runMode() {
  const selected = document.querySelector('input[name="runMode"]:checked')?.value;
  return ["model", "customer-data"].includes(selected) ? selected : "rules";
}

function syncAISettings() {
  const connection = $("#aiSetupInline");
  if (connection) connection.hidden = runMode() !== "model";
  const customerData = $("#customerDataSetup");
  if (customerData) customerData.hidden = runMode() !== "customer-data";
  const button = $("#setupStart");
  if (button) button.textContent = runMode() === "model"
    ? "Start AI-assisted run"
    : runMode() === "customer-data"
      ? customerDataDemo ? "Run sample scenario" : "Start from my data"
      : "Start practice run";
}

/** How many plan items a textarea holds, using the same split the triage uses. */
function countPlanItems(text) {
  return String(text || "")
    .split(/\r?\n|;|\u2022/)
    .map((part) => part.replace(/^\s*(?:[-*+\u2022]|\d+[.)])\s*/, "").trim())
    .filter((part) => part.length >= 3).length;
}

export function decisionFocusRequirements(focus) {
  const selected = ["features", "pivot"].includes(focus) ? focus : "idea";
  const currentRequired = selected === "features" || selected === "pivot";
  const futureRequired = selected === "pivot";
  return {
    current: currentRequired ? "Required for this choice" : "Optional",
    future: futureRequired ? "Required for this choice" : "Optional",
    task: currentRequired ? "Required for this choice" : "Recommended",
  };
}

function syncDecisionFocus() {
  const focus = document.querySelector('input[name="decisionFocus"]:checked')?.value || "idea";
  const requirements = decisionFocusRequirements(focus);
  const currentRequired = requirements.current !== "Optional";
  const futureRequired = requirements.future !== "Optional";
  const taskRequired = requirements.task !== "Recommended";
  const current = $("#currentPlan");
  const future = $("#futurePlan");
  const currentBadge = $("#currentPlanRequirement");
  const futureBadge = $("#futurePlanRequirement");
  const task = $("#firstUsefulTask");
  const taskBadge = $("#firstUsefulTaskRequirement");
  if (current) current.setAttribute("aria-required", String(currentRequired));
  if (future) future.setAttribute("aria-required", String(futureRequired));
  if (task) task.setAttribute("aria-required", String(taskRequired));
  if (currentBadge) currentBadge.textContent = requirements.current;
  if (futureBadge) futureBadge.textContent = requirements.future;
  if (taskBadge) taskBadge.textContent = requirements.task;
  const help = $("#decisionFocusHelp");
  if (help) {
    help.textContent = focus === "features"
      ? "Add the first useful customer task and at least one feature people can use today. A possible next idea is optional."
      : focus === "pivot"
        ? "Add the first useful customer task, one current feature, and one new idea so the report can guide a real comparison."
        : "Start with the idea overall. Add features or a new idea only if you want them reviewed.";
  }
}

/**
 * What the pivot block will do, said before the run rather than after it. An
 * empty block is a complete answer: a new idea, and nothing to compare.
 */
function pivotLine() {
  const current = countPlanItems($("#currentPlan")?.value);
  const future = countPlanItems($("#futurePlan")?.value);
  if (current > MAX_CURRENT_PLAN_ITEMS) return `Choose your top ${MAX_CURRENT_PLAN_ITEMS} current features before starting.`;
  if (future > MAX_FUTURE_PLAN_ITEMS) return `Choose up to ${MAX_FUTURE_PLAN_ITEMS} ideas to try next.`;
  if (!current && !future) return "No features or ideas added. The run can still explore your main idea, but the report will not review features one by one.";
  return `${current} current feature${current === 1 ? "" : "s"} and ${future} next idea${future === 1 ? "" : "s"} saved. The report compares them with computer-made customer activity and suggests what to keep, improve, or check with real people. These suggestions do not prove that a feature caused a result; next ideas are not tested directly.`;
}

async function renderPlan() {
  syncDecisionFocus();
  const missingNote = $("#setupAssumptionNote");
  if (missingNote) {
    missingNote.textContent = missingInputNote(collect());
    missingNote.hidden = !missingNote.textContent;
  }
  const facts = $("#planFacts");
  facts.textContent = "";
  const add = (label, value) => {
    const row = document.createElement("div");
    const dt = document.createElement("dt");
    dt.textContent = label;
    const dd = document.createElement("dd");
    dd.textContent = value;
    row.append(dt, dd);
    facts.append(row);
  };
  const mode = runMode();
  const policy = mode === "model" ? "llm" : "rule";
  let plan = null;
  try {
    if (mode !== "customer-data") plan = await (await fetch(`/api/runs/plan?preset=standard&policy=${policy}`)).json();
  } catch { plan = null; }

  if (mode === "model") {
    add("Customers", `${plan?.agents ?? 100} example customers created by a computer, over ${plan?.ticks ?? 30} days`);
    add("AI requests", plan ? `About ${plan.estimatedCalls}; no more than ${plan.ceiling}. Simple rules finish the run if AI stops or reaches its limit.` : "Estimate unavailable");
    add("Cost", "Your AI provider sets the price. This app cannot estimate the dollar cost.");
    add("Customer groups", "General groups for now; your research and public information do not change them.");
    $("#setupCost").textContent = plan ? `About ${plan.estimatedCalls} AI requests · provider may charge · ${plan.ticks} days` : "AI requests · provider may charge";
    const hasKey = Boolean($("#apiKey").value.trim() || plan?.providerReady);
    $("#aiSetupStatus").textContent = hasKey
      ? "An AI key is available. Your provider may charge for requests."
      : "No AI key is set up yet. Add one here, or switch to the free practice run.";
  } else if (mode === "customer-data") {
    add("Starting mix", customerArchetypes
      ? `100 fictional profiles shaped by grouped data from ${customerArchetypes.recordCount} of your customers`
      : "Choose your customer JSON file to set the starting mix");
    add("What carries forward", "Starting customer status and recent activity. Age and broad region label groups only.");
    add("How it runs", "Simple rules for 30 days; no AI requests");
    add("Data saved", "Only grouped counts. The original customer rows are not kept.");
    add("Cost", "Free");
    $("#setupCost").textContent = customerArchetypes
      ? `${customerArchetypes.recordCount} customer records summarized · 30 days · no AI`
      : "Customer JSON needed · 30 days · no AI";
  } else {
    add("Customers", "100 example customers created by a computer, over 30 days");
    add("How it works", "Simple rules; no AI requests");
    add("Cost", "Free");
    add("Customer groups", "General groups for now; your research and public information do not change them.");
    $("#setupCost").textContent = "Free · 30 days · no AI key needed";
  }
  add("Result", "A practice scenario to help plan real-world tests, not a sales forecast.");
  add("Features and ideas", pivotLine());
  add("First useful task", $("#firstUsefulTask")?.value.trim() || "Not entered");
  add("Buyer or approver", $("#buyerRole")?.value.trim() || "Not entered");
  add("Starting numbers", Object.keys(founderRates).length
    ? `Your file supplied numbers for ${Object.keys(founderRates).map((key) => RATE_NAMES[key] || key).join(", ")}; the others are still estimates`
    : "Starting numbers are estimates unless you add your own");
}

export function initSetup({ onStarted, onStopped, onError }) {
  const page = $("#setupPage");
  const progress = $("#simulationProgress");
  let source = null;
  let opener = null;
  let progressRunning = false;
  let starting = false;
  let statusTimer = null;
  let statusAttempts = 0;
  let handlingCompletion = false;
  // The setup page is itself the dialog; inert only the content behind it.
  // Including `page` here made the visible form unreachable to keyboard and
  // assistive technology users.
  const background = [$(".skip-link"), $(".runbar"), $("#tape"), $("#shell"), $("#palette")].filter(Boolean);
  const priorInert = new Map(background.map((node) => [node, node.inert]));

  const setBackgroundInert = (value) => {
    for (const node of background) node.inert = value ? true : (priorInert.get(node) || false);
  };

  const open = () => {
    showError("");
    syncAISettings();
    renderPlan();
    const active = document.activeElement;
    opener = active?.closest("#palette") ? $("#setupOpen") : active;
    page.hidden = false;
    setBackgroundInert(true);
    $("#startupName").focus();
  };
  const openDemo = (mode) => {
    customerFileReadToken += 1;
    const brief = mode === "model" ? TALLYLINE_AI_DEMO_BRIEF : PAWSMATCH_DEMO_BRIEF;
    for (const [key, selector] of Object.entries(FIELDS)) {
      const field = $(selector);
      if (field) field.value = brief[key] || "";
    }
    founderRates = {};
    customerArchetypes = null;
    customerDataDemo = false;
    $("#customerDataFile").value = "";
    $("#customerDataConsent").checked = false;
    $("#customerDataConsent").closest("label").hidden = false;
    if (mode === "customer-data") {
      customerArchetypes = parseCustomerJson(JSON.stringify(PAWSMATCH_CUSTOMER_JSON_DEMO), {
        currentFeatures: customerFeatureLabels(brief.currentPlan),
      }).summary;
      customerDataDemo = true;
      $("#customerDataConsent").closest("label").hidden = true;
      const status = $("#customerDataStatus");
      status.dataset.state = "ready";
      status.textContent = CUSTOMER_JSON_DEMO_NOTE;
    }
    for (const radio of document.querySelectorAll('input[name="runMode"]')) {
      radio.checked = radio.value === mode;
    }
    for (const radio of document.querySelectorAll('input[name="decisionFocus"]')) {
      radio.checked = radio.value === (brief.decisionFocus || "idea");
    }
    if (mode !== "customer-data") {
      const status = $("#customerDataStatus");
      status.dataset.state = "";
      status.textContent = "Choose a CSV or JSON file with at least 10 customer rows. Download a template to see the format.";
    }
    open();
  };
  const close = () => {
    if (starting) return;
    page.hidden = true;
    setBackgroundInert(false);
    if (opener?.isConnected) opener.focus();
  };

  page.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.key !== "Tab") return;
    const focusable = [...page.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])')]
      .filter((node) => node.getClientRects().length > 0 && !node.closest("[hidden]"));
    if (!focusable.length) { event.preventDefault(); page.focus(); return; }
    const first = focusable[0];
    const last = focusable.at(-1);
    if (event.shiftKey && (document.activeElement === first || !page.contains(document.activeElement))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (document.activeElement === last || !page.contains(document.activeElement))) {
      event.preventDefault();
      first.focus();
    }
  });

  const focusableIn = (container) => [...container.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])')]
    .filter((node) => node.getClientRects().length > 0 && !node.closest("[hidden]"));

  const stopWatch = () => {
    if (source) { source.close(); source = null; }
    if (statusTimer) { clearTimeout(statusTimer); statusTimer = null; }
  };

  const closeProgress = () => {
    if (progressRunning) return;
    progress.hidden = true;
    setBackgroundInert(false);
    if (opener?.isConnected) opener.focus();
    else $("#setupOpen")?.focus();
  };

  const stopProgress = (message, { unavailable = false } = {}) => {
    progressRunning = false;
    progress.classList.add("is-stopped");
    $("#simulationProgressKickerText").textContent = "Run stopped";
    $("#simulationProgressTitle").textContent = "Simulation stopped early";
    $("#simulationProgressDescription").textContent = `${message} No finished result is available from this run.`;
    $("#simulationProgressStatus").textContent = "The full simulation did not finish.";
    if (unavailable) {
      $("#simulationProgressBar").hidden = true;
      $("#simulationProgressCount").textContent = "Not completed";
    }
    $("#simulationCancel").hidden = true;
    $("#simulationClose").hidden = false;
    $("#simulationClose").focus();
  };

  function openProgress({ id, startupName, mode, total = 30 }) {
    progress.hidden = false;
    progress.classList.remove("is-stopped");
    $("#simulationProgressKickerText").textContent = "Practice run in progress";
    progress.dataset.runId = id;
    progressRunning = true;
    $("#simulationProgressTitle").textContent = "Finishing your simulation";
    $("#simulationProgressStartup").textContent = startupName || "Your startup idea";
    $("#simulationProgressMode").textContent = mode === "model"
      ? "AI-assisted practice run"
      : mode === "customer-data" ? "Starting mix from your data · no AI"
        : mode === "rules" ? "Free practice run" : "Simulation in progress";
    $("#simulationProgressDescription").textContent = mode === "customer-data"
      ? `Your data sets the starting mix. We’re simulating what those groups may do over the next ${total} days; your actual customers are not replayed.`
      : `We’re simulating ${total} days of activity from example customers. Your results will appear when the run is complete.`;
    $("#simulationProgressBar").max = total;
    $("#simulationProgressBar").value = 0;
    $("#simulationProgressBar").hidden = false;
    $("#simulationProgressCount").textContent = `0 / ${total} days`;
    $("#simulationProgressStatus").textContent = "Preparing the first day…";
    $("#simulationCancel").hidden = false;
    $("#simulationCancel").disabled = false;
    $("#simulationCancel").textContent = "Cancel simulation";
    $("#simulationClose").hidden = true;
    $("#simulationClose").textContent = "Close";
    delete $("#simulationClose").dataset.reload;
    setBackgroundInert(true);
    $("#simulationCancel").focus();
  }

  progress.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeProgress();
      return;
    }
    if (event.key !== "Tab") return;
    const focusable = focusableIn(progress);
    if (!focusable.length) { event.preventDefault(); progress.focus(); return; }
    const first = focusable[0];
    const last = focusable.at(-1);
    if (event.shiftKey && (document.activeElement === first || !progress.contains(document.activeElement))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (document.activeElement === last || !progress.contains(document.activeElement))) {
      event.preventDefault();
      first.focus();
    }
  });

  function watch(runId, mode = "rules", total = 30, startupName = "Your startup idea") {
    openProgress({ id: runId, mode, total, startupName });
    source = new EventSource(`/api/runs/${encodeURIComponent(runId)}/events`);
    statusAttempts = 0;
    handlingCompletion = false;
    const finish = () => {
      if (handlingCompletion) return;
      handlingCompletion = true;
      source?.onmessage?.({ data: JSON.stringify({ phase: "complete" }) });
    };
    const reconcile = async () => {
      statusTimer = null;
      if (!source || handlingCompletion) return;
      statusAttempts += 1;
      try {
        // This in-memory route checks only this server process. The shared run
        // index can settle runs owned by another local server as interrupted.
        const response = await fetch("/api/runs/" + encodeURIComponent(runId));
        if (!response.ok) throw new Error("The run status is not available from this server.");
        const run = await response.json();
        if (run.status === "complete") { finish(); return; }
        if (["cancelled", "interrupted", "error"].includes(run.status)) {
          stopWatch();
          stopProgress(run.status === "cancelled"
            ? "This run was cancelled before all days finished."
            : run.status === "interrupted"
              ? "The server stopped before this run finished."
              : "This run encountered an error before all days finished.", { unavailable: true });
          Promise.resolve(onStopped?.()).catch(() => {});
          return;
        }
        $("#simulationProgressStatus").textContent = "The run is still working. Checking again…";
      } catch {
        if (statusAttempts >= 3) {
          $("#simulationProgressStatus").textContent = "The connection is unavailable. Reload to check the run status.";
          $("#simulationClose").textContent = "Reload to check status";
          $("#simulationClose").dataset.reload = "true";
          $("#simulationClose").hidden = false;
          $("#simulationClose").focus();
        } else {
          $("#simulationProgressStatus").textContent = "Connection paused. Checking whether the run is still active…";
          statusTimer = setTimeout(reconcile, 1500);
        }
        return;
      }
      statusTimer = setTimeout(reconcile, statusAttempts < 3 ? 1500 : 5000);
    };
    source.onmessage = (message) => {
      statusAttempts = 0;
      if (statusTimer) { clearTimeout(statusTimer); statusTimer = null; }
      let payload;
      try { payload = JSON.parse(message.data); } catch { return; }
      if (payload.phase === "error") {
        stopWatch();
        stopProgress(payload.error || "The run could not finish.");
        Promise.resolve(onStopped?.()).catch(() => {});
        return;
      }
      if (payload.completed !== undefined) {
        const days = payload.total || total;
        $("#simulationProgressBar").max = days;
        $("#simulationProgressBar").value = payload.completed || 0;
        $("#simulationProgressCount").textContent = `${payload.completed || 0} / ${days} days`;
      }
      if (payload.label) $("#simulationProgressStatus").textContent = payload.label;
      if (payload.phase === "complete") {
        handlingCompletion = true;
        stopWatch();
        $("#simulationProgressKickerText").textContent = "Simulation complete";
        $("#simulationProgressTitle").textContent = "Simulation complete";
        $("#simulationProgressDescription").textContent = "All days are finished. Opening your full results now…";
        $("#simulationProgressStatus").textContent = "Preparing your results…";
        $("#simulationCancel").hidden = true;
        progress.focus();
        Promise.resolve().then(() => onStarted(runId)).then(() => {
          progressRunning = false;
          progress.hidden = true;
          setBackgroundInert(false);
          $("#world")?.focus();
        }).catch(() => {
          progressRunning = false;
          progress.classList.add("is-stopped");
          $("#simulationProgressTitle").textContent = "Simulation complete, results not loaded";
          $("#simulationProgressDescription").textContent = "The run finished, but its results could not be opened. Reload the page to try again.";
          $("#simulationProgressStatus").textContent = "The completed results could not be loaded.";
          $("#simulationProgressBar").hidden = true;
          $("#simulationProgressCount").textContent = "Run finished";
          $("#simulationClose").textContent = "Reload results";
          $("#simulationClose").dataset.reload = "true";
          $("#simulationClose").hidden = false;
          $("#simulationClose").focus();
        });
      }
    };
    source.onerror = () => {
      // EventSource retries by itself. Keep the run visible while it reconnects.
      if (!source) return;
      $("#simulationProgressStatus").textContent = "Connection paused. Reconnecting…";
      if (!statusTimer) statusTimer = setTimeout(reconcile, 1500);
    };
  }

  const resume = (run) => {
    if (run.status === "running") {
      const mode = run.inputMode === "customer-data" ? "customer-data" : run.policy === "llm" || run.policy === "hybrid" ? "model" : run.policy === "rule" ? "rules" : null;
      return watch(run.id, mode, run.ticks?.planned || 30, run.startupName);
    }
    const reason = run.status === "cancelled"
      ? "This run was cancelled before all days finished."
      : run.status === "interrupted"
        ? "The server stopped before this run finished."
        : "This run encountered an error before all days finished.";
    openProgress({ id: run.id, mode: null, total: 30, startupName: run.startupName });
    stopWatch();
    stopProgress(reason, { unavailable: true });
  };

  $("#setupOpen").addEventListener("click", open);
  $("#setupClose").addEventListener("click", close);
  $("#setupCancel").addEventListener("click", close);
  $("#simulationCancel").addEventListener("click", async () => {
    const id = progress.dataset.runId;
    if (!id) return;
    const button = $("#simulationCancel");
    button.disabled = true;
    button.textContent = "Stopping…";
    $("#simulationProgressStatus").textContent = "Asking the simulation to stop…";
    try {
      const response = await fetch(`/api/runs/${encodeURIComponent(id)}/cancel`, { method: "POST" });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error || "The simulation could not be stopped.");
      }
    } catch (error) {
      button.disabled = false;
      button.textContent = "Cancel simulation";
      $("#simulationProgressStatus").textContent = error.message;
    }
  });
  $("#simulationClose").addEventListener("click", () => {
    if ($("#simulationClose").dataset.reload === "true") { location.reload(); return; }
    closeProgress();
  });

  // A founder's own file. Read in the browser and posted as text: no binary
  // upload, no parser on the server beyond the four kinds it understands.
  $("#founderFile")?.addEventListener("change", async (event) => {
    const status = $("#founderFileStatus");
    const file = event.target.files?.[0];
    if (!file) { founderRates = {}; return; }
    if (file.size > 512 * 1024) {
      status.textContent = "That file is too large. Choose one under 512 KB.";
      event.target.value = "";
      founderRates = {};
      return;
    }
    status.textContent = "Reading the file…";
    try {
      const content = await file.text();
      if (looksLikeCustomerRows(file, content)) {
        status.textContent = "That file looks like individual customer rows. Use “Use existing customer data” above; it summarizes the file in your browser before the run starts.";
        event.target.value = "";
        founderRates = {};
        renderPlan();
        return;
      }
      const response = await fetch("/api/intake/file", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: file.name, content }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "That file could not be read.");
      founderRates = body.rates || {};
      const named = Object.entries(founderRates).map(([key, rate]) => `${RATE_NAMES[key] || key}: ${Math.round(rate * 1000) / 10}%`);
      status.textContent = named.length
        ? `Numbers read from ${file.name}: ${named.join(", ")}. ${body.notes.length ? body.notes.join(" ") : ""}These replace the starting estimates for these measures; the others remain estimates. We have not checked your numbers.`
        : `${body.notes.length ? body.notes.join(" ") : body.note}`;
      renderPlan();
    } catch (error) {
      status.textContent = error.message;
      founderRates = {};
    }
  });

  $("#customerDataFile")?.addEventListener("change", async (event) => {
    const status = $("#customerDataStatus");
    const file = event.target.files?.[0];
    const readToken = ++customerFileReadToken;
    customerArchetypes = null;
    customerDataDemo = false;
    $("#customerDataConsent").closest("label").hidden = false;
    if (!file) {
      status.dataset.state = "";
      status.textContent = "Choose a file with at least 10 customer rows. Download the example to see the format.";
      renderPlan();
      return;
    }
    if (file.size > CUSTOMER_DATA_MAX_BYTES) {
      status.dataset.state = "error";
      status.textContent = "That file is over 1 MB. Choose a smaller CSV or JSON file.";
      event.target.value = "";
      renderPlan();
      return;
    }
    status.dataset.state = "";
    status.textContent = "Checking the file on this device…";
    try {
      const content = await file.text();
      if (readToken !== customerFileReadToken) return;
      const currentFeatures = customerFeatureLabels(collect().currentPlan);
      const parsed = /\.csv$/i.test(file.name)
        ? parseCustomerCsv(content, { currentFeatures })
        : /\.json$/i.test(file.name)
          ? parseCustomerJson(content, { currentFeatures })
          : (() => { throw new Error("Choose a CSV or JSON file. The CSV template also opens in Excel."); })();
      customerArchetypes = parsed.summary;
      status.dataset.state = "ready";
      status.textContent = `${parsed.summary.recordCount} customer rows summarized. Uses ${parsed.fieldsUsed.join(", ")}. ${parsed.warnings.join(" ")} The original rows stay in this browser.`;
      event.target.value = "";
    } catch (error) {
      if (readToken !== customerFileReadToken) return;
      customerArchetypes = null;
      status.dataset.state = "error";
      status.textContent = error.message || "That file could not be read. Download a CSV or JSON template and try again.";
      event.target.value = "";
    }
    renderPlan();
  });

  $("#discoverBtn").addEventListener("click", async () => {
    const status = $("#discoverStatus");
    const websiteUrl = $("#websiteUrl").value.trim();
    if (!websiteUrl) { status.textContent = "Enter the website address first."; return; }
    status.textContent = "Reading the website…";
    try {
      const response = await fetch("/api/intake/discover", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: $("#startupName").value.trim(), websiteUrl, settings: settings() }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "That page could not be read.");
      let filled = 0;
      for (const [key, value] of Object.entries(body.fields || {})) {
        const selector = FIELDS[key];
        if (!selector || !value) continue;
        const input = $(selector);
        if (input.value.trim()) continue;
        input.value = value;
        filled += 1;
      }
      status.textContent = filled ? `${body.notes} Filled ${filled} field${filled === 1 ? "" : "s"}.` : body.notes;
    } catch (error) {
      status.textContent = error.message;
    }
  });

  $("#setupForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    showError("");
    const input = collect();
    for (const key of CORE) {
      if (!input[key]) { showError(`Complete the ${key === "oneLinePitch" ? "one-line pitch" : key === "targetCustomer" ? "first customer" : "startup name"} field before running.`); $(FIELDS[key]).focus(); return; }
    }
    if (input.oneLinePitch.length < 20) { showError("Add a little more detail about the idea (at least 20 characters)."); $("#oneLinePitch").focus(); return; }
    if (["features", "pivot"].includes(input.decisionFocus) && !countPlanItems(input.currentPlan)) {
      showError("Add at least one feature customers can use today for this review.");
      $("#currentPlan").focus();
      return;
    }
    if (["features", "pivot"].includes(input.decisionFocus) && !input.firstUsefulTask) {
      showError("Describe the first useful thing a customer should do for this feature or pivot review.");
      $("#firstUsefulTask").focus();
      return;
    }
    if (input.decisionFocus === "pivot" && !countPlanItems(input.futurePlan)) {
      showError("Add at least one new idea to compare with the current version.");
      $("#futurePlan").focus();
      return;
    }
    const mode = runMode();
    if (mode === "customer-data" && !customerArchetypes) {
      showError("Choose a valid customer JSON file before running.");
      $("#customerDataFile").focus();
      return;
    }
    if (mode === "customer-data") {
      try {
        validateCustomerSummary(customerArchetypes, { currentFeatures: customerFeatureLabels(input.currentPlan) });
      } catch (error) {
        showError(`${error.message} Choose the file again after updating your current features.`);
        $("#customerDataFile").focus();
        return;
      }
    }
    if (mode === "customer-data" && !customerDataDemo && !$("#customerDataConsent").checked) {
      showError("Confirm that you have permission to use this customer data for a local simulation.");
      $("#customerDataConsent").focus();
      return;
    }
    for (const key of ["currentPlan", "futurePlan"]) {
      const maxItems = key === "currentPlan" ? MAX_CURRENT_PLAN_ITEMS : MAX_FUTURE_PLAN_ITEMS;
      const items = input[key].split(/\r?\n|;|\u2022/)
        .map((part) => part.replace(/^\s*(?:[-*+\u2022]|\d+[.)])\s*/, "").trim())
        .filter((part) => part.length >= 3);
      if (items.length > maxItems) {
        showError(`List up to ${maxItems} ${key === "currentPlan" ? "current features" : "possible changes"}. Remove the extras before starting.`);
        $(FIELDS[key]).focus();
        return;
      }
      if (items.some((item) => item.length > MAX_PLAN_ITEM_LENGTH)) {
        showError(`Keep each ${key === "currentPlan" ? "feature" : "possible change"} to ${MAX_PLAN_ITEM_LENGTH} characters or fewer.`);
        $(FIELDS[key]).focus();
        return;
      }
    }

    const button = $("#setupStart");
    if (starting) return;
    const startLabel = button.textContent;
    starting = true;
    button.disabled = true;
    $("#setupClose").disabled = true;
    $("#setupCancel").disabled = true;
    page.setAttribute("aria-busy", "true");
    button.textContent = "Starting…";
    try {
      if (mode === "model" && !settings().apiKey) {
        const planResponse = await fetch("/api/runs/plan?preset=standard&policy=llm");
        const plan = planResponse.ok ? await planResponse.json() : null;
        if (!plan?.providerReady) {
          showError("Add an AI service key above, or choose the free practice run.");
          $("#apiKey").focus();
          return;
        }
      }
      const payload = {
        brief: { ...input, founderRates },
        settings: mode === "model" ? settings() : {},
        config: mode === "model"
          ? { ticks: 30, agents: 100, policy: "llm", inputMode: "synthetic", decisionBatch: 30, ceiling: 100, initialReach: 0.14 }
          : mode === "customer-data"
            ? { ticks: 30, agents: 100, policy: "rule", inputMode: "customer-data", initialReach: 0 }
            : { ticks: 30, agents: 100, policy: "rule", inputMode: "synthetic", initialReach: 0.14 },
        ...(mode === "customer-data" ? { customerArchetypes } : {}),
      };
      const response = await fetch("/api/runs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "The run could not start.");
      page.hidden = true;
      setBackgroundInert(false);
      watch(body.id, mode, body.ticks || 30, input.startupName);
    } catch (error) {
      showError(error.message);
    } finally {
      starting = false;
      button.disabled = false;
      button.textContent = startLabel;
      $("#setupClose").disabled = false;
      $("#setupCancel").disabled = false;
      page.setAttribute("aria-busy", "false");
    }
  });

  for (const radio of document.querySelectorAll('input[name="runMode"]')) {
    radio.addEventListener("change", () => {
      syncAISettings();
      renderPlan();
    });
  }
  for (const radio of document.querySelectorAll('input[name="decisionFocus"]')) {
    radio.addEventListener("change", () => renderPlan());
  }
  $("#apiKey")?.addEventListener("input", () => {
    if (runMode() === "model") renderPlan();
  });

  // Typing a plan item changes what the run will return, so the estimate says so
  // before the button is pressed rather than after the money is spent.
  for (const selector of ["#currentPlan", "#futurePlan", "#firstUsefulTask"]) {
    $(selector)?.addEventListener("input", renderPlan);
  }
  for (const selector of ["#businessModel", "#buyerRole", "#proposedPricing", "#targetGeography", "#realWorldTestRule", "#currentWorkaround"]) {
    $(selector)?.addEventListener("input", renderPlan);
  }

  return { open, openDemo, close, resume };
}

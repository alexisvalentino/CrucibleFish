// Setup page: five steps, one submit, and an honest estimate before any spend.

const $ = (selector) => document.querySelector(selector);

const FIELDS = {
  startupName: "#startupName",
  targetCustomer: "#targetCustomer",
  oneLinePitch: "#oneLinePitch",
  websiteUrl: "#websiteUrl",
  seedMaterial: "#seedMaterial",
  businessModel: "#businessModel",
  proposedPricing: "#proposedPricing",
  targetGeography: "#targetGeography",
};

const CORE = ["startupName", "targetCustomer", "oneLinePitch"];

function settings() {
  return {
    apiKey: $("#apiKey").value.trim(),
    model: $("#model").value.trim(),
    fastModel: $("#fastModel").value.trim(),
    baseUrl: $("#baseUrl").value.trim(),
  };
}

function collect() {
  return Object.fromEntries(Object.entries(FIELDS).map(([key, selector]) => [key, $(selector).value.trim()]));
}

function showError(message) {
  const box = $("#setupError");
  box.textContent = message || "";
  box.hidden = !message;
}

function runMode() {
  return document.querySelector('input[name="runMode"]:checked')?.value === "model" ? "model" : "rules";
}

async function renderPlan() {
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
    plan = await (await fetch(`/api/runs/plan?preset=standard&policy=${policy}`)).json();
  } catch { plan = null; }

  if (mode === "model") {
    add("Population", `${plan?.agents ?? 100} synthetic customers on a ${plan?.ticks ?? 30}-day clock`);
    add("Engine", "Day by day, model policy");
    add("Batches", `up to ${plan?.callsPerTick ?? "a few"} model calls per day`);
    add("Estimated calls", plan ? `${plan.estimatedCalls} of a ${plan.ceiling} cap${plan.capped ? " — the cap will stop it early" : ""}` : "unknown");
    add("If the cap is reached", "the rest of the run is inactive and the log says so");
    $("#setupCost").textContent = plan ? `About ${plan.estimatedCalls} model calls · ${plan.ticks} days` : "Model calls · 30 days";
  } else {
    add("Population", "100 synthetic customers on a 30-day clock");
    add("Engine", "Day by day, rule policy, no model call");
    add("Cost", "Free. Nothing leaves this machine.");
    add("Caveat", "Segments are a neutral placeholder, not yet built from evidence");
    $("#setupCost").textContent = "No model calls · 30 days · free";
  }
  add("Output", "Synthetic hypotheses, never customer research");
}

export function initSetup({ onStarted, onError }) {
  const page = $("#setupPage");
  const strip = $("#runStrip");
  let source = null;

  const open = () => {
    showError("");
    renderPlan();
    page.hidden = false;
    $("#startupName").focus();
  };  const close = () => {
    page.hidden = true;
    if (source) { source.close(); source = null; }
    strip.hidden = true;
  };

  const stopWatch = () => {
    if (source) { source.close(); source = null; }
    strip.hidden = true;
  };

  function watch(runId, mode = "rules", total = 30) {
    // Both modes run the same day-by-day engine, so progress is counted in days.
    strip.hidden = false;
    $("#runStripLabel").textContent = mode === "model" ? "Starting the model run" : "Starting day 0";
    $("#runStripBar").value = 0;
    $("#runStripBar").max = total;
    $("#runStripCount").textContent = `0 / ${total} days`;
    source = new EventSource(`/api/runs/${encodeURIComponent(runId)}/events`);
    source.onmessage = (message) => {
      let payload;
      try { payload = JSON.parse(message.data); } catch { return; }
      if (payload.phase === "error") {
        $("#runStripLabel").textContent = payload.error || "The run stopped.";
        $("#runStripLabel").classList.add("strip-error");
        stopWatch();
        onError(new Error(payload.error || "The run stopped."));
        return;
      }
      if (payload.completed !== undefined) {
        const days = payload.total || total;
        $("#runStripBar").max = days;
        $("#runStripBar").value = payload.completed || 0;
        $("#runStripCount").textContent = `${payload.completed || 0} / ${days} days`;
      }
      if (payload.label) $("#runStripLabel").textContent = payload.label;
      if (payload.phase === "complete") {
        stopWatch();
        onStarted(runId);
      }
    };
    source.onerror = () => {
      // The stream closes on completion; only report if we never finished.
      if (!source) return;
      stopWatch();
    };
  }

  $("#setupOpen").addEventListener("click", open);
  $("#setupClose").addEventListener("click", close);
  $("#setupCancel").addEventListener("click", close);
  $("#runStripCancel").addEventListener("click", async () => {
    const id = $("#runStrip").dataset.runId;
    if (!id) return;
    try {
      await fetch(`/api/runs/${encodeURIComponent(id)}/cancel`, { method: "POST" });
      $("#runStripLabel").textContent = "Cancelled. The engine stops after the current day; the days already run are kept.";
    } catch { /* the marker is best-effort */ }
  });

  $("#discoverBtn").addEventListener("click", async () => {
    const status = $("#discoverStatus");
    const websiteUrl = $("#websiteUrl").value.trim();
    if (!websiteUrl) { status.textContent = "Add a website URL first."; return; }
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
    if (input.oneLinePitch.length < 20) { showError("Describe the idea in at least 20 characters."); $("#oneLinePitch").focus(); return; }

    const button = $("#setupStart");
    button.disabled = true;
    const mode = runMode();
    try {
      const payload = {
        brief: input,
        settings: settings(),
        config: mode === "model"
          ? { ticks: 30, agents: 100, policy: "llm", decisionBatch: 30, ceiling: 100, initialReach: 0.14 }
          : { ticks: 30, agents: 100, policy: "rule", initialReach: 0.14 },
      };
      const response = await fetch("/api/runs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "The run could not start.");
      page.hidden = true;
      strip.dataset.runId = body.id;
      strip.dataset.mode = mode;
      watch(body.id, mode, body.ticks || 30);
    } catch (error) {
      showError(error.message);
    } finally {
      button.disabled = false;
    }
  });

  for (const radio of document.querySelectorAll('input[name="runMode"]')) {
    radio.addEventListener("change", renderPlan);
  }

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !page.hidden) close();
  });

  return { open, close };
}

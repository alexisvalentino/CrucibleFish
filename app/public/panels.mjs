// Inspector, timeline and event feed.

import { STAGES, STAGE_LABELS, STAGE_STYLE, stageAt, stageCountsAt, el } from "./lens.mjs";

const FEED_TYPES = [
  { id: "all", label: "All" },
  { id: "agent.state_changed", label: "Moves" },
  { id: "post.created", label: "Posts" },
  { id: "agent.exposed", label: "Exposure" },
];

function pct(value) {
  return `${Math.round((Number(value) || 0) * 100)}%`;
}

const oneDecimal = (value) => (Number.isFinite(Number(value)) ? Math.round(Number(value) * 10) / 10 : "—");

/** A median with its own spread, in the form a reader can check against the count. */
function rangeValue(entry) {
  if (!entry || !entry.n || !Number.isFinite(entry.median)) return "—";
  return `${oneDecimal(entry.median)} [${oneDecimal(entry.low)}–${oneDecimal(entry.high)}]`;
}

// ── Timeline ────────────────────────────────────────────────────────────────

export function renderTimeline(view, state, handlers = {}) {
  const maxTick = Math.max(0, (view.ticks?.completed || view.series.length || 1) - 1);
  const track = el("div", "tl-track");

  for (let tick = 0; tick <= maxTick; tick += 1) {
    const counts = stageCountsAt(view, tick);
    const total = Math.max(1, view.agents.length);
    const column = el("button", `tl-col${tick > state.tick ? " past" : ""}`);
    column.type = "button";
    column.dataset.tick = String(tick);
    column.title = `Day ${tick}: ${counts.active + counts.paying} active, ${counts.paying} paying`;
    column.setAttribute("aria-label", `Go to day ${tick}`);
    for (const stage of STAGES) {
      if (!counts[stage]) continue;
      const band = document.createElement("i");
      band.style.background = STAGE_STYLE[stage].color;
      band.style.height = `${(counts[stage] / total) * 100}%`;
      column.append(band);
    }
    column.addEventListener("click", () => handlers.onTick?.(tick));
    track.append(column);
  }

  const cursor = el("div", "tl-cursor");
  const width = track.clientWidth || 1;
  cursor.style.left = `${(state.tick / Math.max(1, maxTick)) * 100}%`;
  void width;
  track.append(cursor);

  const head = el("div", "tl-head");
  head.append(el("strong", null, "Timeline"));
  const counts = stageCountsAt(view, state.tick);
  head.append(el("span", null, `Day ${state.tick} · ${counts.active + counts.paying} active · ${counts.paying} paying · ${counts.churned} churned`));

  const scrub = document.createElement("input");
  scrub.type = "range";
  scrub.className = "tl-scrub";
  scrub.min = "0";
  scrub.max = String(maxTick);
  scrub.value = String(state.tick);
  scrub.setAttribute("aria-label", "Scrub to a day");
  scrub.addEventListener("input", () => handlers.onTick?.(Number(scrub.value)));

  const fragment = document.createDocumentFragment();
  fragment.append(head, track, scrub);
  return fragment;
}

// ── Inspector ───────────────────────────────────────────────────────────────

function metric(label, value) {
  const box = el("div", "metric");
  box.append(el("strong", null, String(value)), el("small", null, label));
  return box;
}

function fact(label, value) {
  const row = el("div", "fact");
  row.append(el("dt", null, label), el("dd", null, value === undefined || value === null || value === "" ? "—" : String(value)));
  return row;
}

function runSummary(view, state) {
  const wrap = el("div");
  const counts = stageCountsAt(view, state.tick);
  const active = counts.active + counts.paying;

  const section = el("section", "insp-section");
  const row = el("div", "metric-row");
  row.append(
    metric("Active", active),
    metric("Paying", counts.paying),
    metric("Churned", counts.churned),
  );
  section.append(row);
  section.append(el("p", "insp-hint", `At day ${state.tick}: ${active} of ${view.agents.length} are active. Select an agent in the world to read its record.`));
  section.append(el("p", "insp-hint", "Synthetic population. Not customer research, a forecast, or verified market data."));

  const caveat = view.summary?.cleanliness;
  if (caveat && caveat.consistent === false) {
    section.append(el("div", "insp-caveat", caveat.note || "This run contains returns to activity with no recorded cause."));
  }
  if (view.assumptionOnly) {
    section.append(el("div", "insp-caveat", "Segments are a neutral placeholder, not evidence. The signal layer replaces them with segments derived from real sources."));
  }
  if (view.fixture) {
    section.append(el("div", "insp-caveat", "This is a generated example: simple rules, no model call. It shows the instrument working on a world you can fork, not a finding about the market."));
  }
  wrap.append(section);

  const facts = el("section", "insp-section");
  const list = el("dl", "fact-list");
  list.append(
    fact("Idea", view.brief.oneLinePitch),
    fact("Customer", view.brief.targetCustomer),
    fact("Geography", view.brief.targetGeography),
    fact("Payer", view.brief.businessModel),
    fact("Price", view.brief.proposedPricing),
    fact("Seed", view.seed),
    fact("Events", view.eventCount),
    fact("Ticks", view.ticks?.planned),
  );
  facts.append(el("div", "insp-head"), list);
  wrap.append(facts);

  if (view.branch) {
    const branch = el("section", "insp-section");
    branch.append(el("h3", null, "Branch"));
    const lineage = el("dl", "fact-list");
    const interventions = view.branch.interventions || [];
    lineage.append(
      fact("Continues from", `Day ${view.branch.forkTick}`),
      fact("Parent run", view.branch.parentRunId),
      // With no recorded change, the label is the whole story. With one, the
      // change itself is listed below and repeating it here would say it twice.
      ...(interventions.length ? [] : [fact("Change", view.branch.label || "None")]),
    );
    for (const intervention of interventions) {
      lineage.append(fact(intervention.kind, intervention.detail || intervention.label));
    }
    branch.append(lineage);
    branch.append(el("p", "insp-hint", "Everything before the fork day is the parent's record. Everything after it is this branch's own, so a difference is the change and not the dice."));
    wrap.append(branch);
  }

  if (view.ensemble?.count) {
    const range = el("section", "insp-section");
    range.append(el("h3", null, `Range across ${view.ensemble.count} runs`));
    const headline = view.ensemble.headline || {};
    const table = el("dl", "fact-list");
    table.append(
      fact("Active, day 1", rangeValue(headline.day1Adoption)),
      fact("Active, day 14", rangeValue(headline.day14Active)),
      fact("Active, last day", rangeValue(headline.day30Active)),
      fact("Paying, last day", rangeValue(headline.day30Paying)),
    );
    range.append(table);
    range.append(el("p", "insp-hint", `Median, with the 10th to 90th percentile across ${view.ensemble.count} runs of the same world. A move inside that spread is not an effect.`));
    wrap.append(range);
  }

  if (state.compare?.on) {
    const section = el("section", "insp-section");
    section.append(el("h3", null, "Compare"));
    const data = state.compare.data;
    if (!data) {
      section.append(el("p", "insp-hint", "Loading the other run's numbers…"));
    } else {
      const LABELS = {
        day1Adoption: "Active, day 1",
        day14Active: "Active, day 14",
        day30Active: "Active, last day",
        day30Paying: "Paying, last day",
      };
      const table = el("dl", "fact-list");
      for (const row of data.metrics) {
        const sign = row.delta > 0 ? "+" : "";
        const tone = row.delta === 0 ? "" : row.delta > 0 ? " delta-up" : " delta-down";
        const line = el("div", "fact");
        const value = el("dd", null);
        value.append(el("span", `delta${tone}`, `${row.variant} (${sign}${row.delta})`));
        line.append(el("dt", null, LABELS[row.metric] || row.metric), value);
        table.append(line);
      }
      section.append(table);
      section.append(el("p", "insp-hint", `${data.variant.startupName} against ${data.base.startupName}. Everything before day ${data.forkTick} is identical by construction, so a difference from there is the change.`));

      const differing = data.differingAgents || [];
      const head = el("h3", null, `Who ended somewhere else · ${data.differingCount}`);
      section.append(head);
      if (!differing.length) {
        section.append(el("p", "insp-hint", "No agent finished in a different stage. The change moved the rates, not the roster."));
      } else {
        for (const row of differing.slice(0, 10)) {
          const item = el("div", "memory-item");
          item.append(el("b", null, row.name));
          item.append(el("p", null, `${data.base.startupName}: ${STAGE_LABELS[row.baseStage]} → ${data.variant.startupName}: ${STAGE_LABELS[row.variantStage]}`));
          section.append(item);
        }
        if (data.differingCount > 10) {
          section.append(el("p", "insp-hint", `${data.differingCount - 10} more are in the log.`));
        }
      }
    }
    wrap.append(section);
  }

  if (view.segments.length) {
    const segments = el("section", "insp-section");
    segments.append(el("h3", null, "Segments"));
    const list2 = el("dl", "fact-list");
    for (const segment of view.segments) {
      list2.append(fact(segment.name, `${segment.members} agents`));
    }
    segments.append(list2);
    wrap.append(segments);
  }
  return wrap;
}

function agentDetail(agent, view, state) {
  const wrap = el("div");
  const head = el("div", "insp-head");
  const avatar = el("span", "insp-avatar", String(agent.name || "?").charAt(0).toUpperCase());
  const title = el("div", "insp-title");
  title.append(el("strong", null, agent.name), el("small", null, `${agent.segmentName} · ${agent.city || "unknown city"}`));
  head.append(avatar, title);

  const section = el("section", "insp-section");
  section.append(head);
  const list = el("dl", "fact-list");
  list.append(
    fact("Stage today", STAGE_LABELS[stageAt(agent, state.tick)]),
    fact("Occupation", agent.occupation),
    fact("Budget", agent.budgetBand),
    fact("Incumbents", (agent.incumbents || []).join(" · ")),
    fact("Price sensitivity", agent.traits?.priceSensitivity ?? "—"),
    fact("Skepticism", agent.traits?.skepticism ?? "—"),
    fact("Influence", agent.traits?.influence ?? "—"),
  );
  section.append(list);
  if (agent.voice) section.append(el("p", "insp-hint", agent.voice));
  wrap.append(section);

  const history = (agent.changes || []).filter((change) => change.tick <= state.tick);
  const trail = el("section", "insp-section");
  trail.append(el("h3", null, "Recorded moves"));
  if (!history.length) {
    trail.append(el("p", "insp-hint", "No state change recorded up to this day."));
  } else {
    for (const change of history.slice(-8)) {
      const item = el("div", "memory-item");
      item.append(el("b", null, `Day ${change.tick}`), el("p", null, `${STAGE_LABELS[change.stage]}`));
      trail.append(item);
    }
  }
  wrap.append(trail);
  void view;
  return wrap;
}

function eventDetail(event, view) {
  const wrap = el("div");
  const head = el("div", "insp-head");
  const title = el("div", "insp-title");
  title.append(el("strong", null, event.type), el("small", null, `Day ${event.tick} · seq ${event.seq}`));
  head.append(el("span", "insp-avatar", "#"), title);

  const section = el("section", "insp-section");
  section.append(head);
  const list = el("dl", "fact-list");
  list.append(fact("Actor", event.actor || "—"), fact("Channel", event.channel || "—"));
  for (const [key, value] of Object.entries(event.payload || {})) {
    if (["synthesised", "fixture"].includes(key)) continue;
    list.append(fact(key, typeof value === "object" ? JSON.stringify(value) : value));
  }
  if (event.cause?.length) list.append(fact("Caused by", event.cause.join(", ")));
  section.append(list);

  if (event.cause?.length) {
    section.append(el("p", "insp-hint", "Causes point at earlier events in this run; open the feed to follow the chain."));
  }
  wrap.append(section);

  if (event.actor) {
    const agent = view.agents.find((entry) => entry.id === event.actor);
    if (agent) {
      const more = el("section", "insp-section");
      more.append(el("h3", null, "Actor"));
      const inner = el("dl", "fact-list");
      inner.append(fact("Name", agent.name), fact("Segment", agent.segmentName), fact("Stage now", STAGE_LABELS[stageAt(agent, event.tick)]));
      more.append(inner);
      wrap.append(more);
    }
  }
  return wrap;
}

export function renderInspector(view, state, handlers = {}) {
  const container = el("div");
  if (state.selectedEvent) return eventDetail(state.selectedEvent, view);
  const agent = view.agents.find((entry) => entry.id === state.selectedAgentId);
  if (agent) {
    container.append(agentDetail(agent, view, state));
    const actions = el("section", "insp-section");
    const back = el("button", "button secondary", "Back to run summary");
    back.type = "button";
    back.addEventListener("click", () => handlers.onClearSelection?.());
    actions.append(back);
    container.append(actions);
    return container;
  }
  return runSummary(view, state);
}

// ── Feed ────────────────────────────────────────────────────────────────────

export function renderFeedFilters(state, handlers = {}) {
  const wrap = document.createDocumentFragment();
  for (const filter of FEED_TYPES) {
    const chip = el("button", `chip${state.feedType === filter.id ? " active" : ""}`, filter.label);
    chip.type = "button";
    chip.addEventListener("click", () => handlers.onFeedType?.(filter.id));
    wrap.append(chip);
  }
  return wrap;
}

export function renderFeed(events, state, handlers = {}) {
  const list = document.createDocumentFragment();
  const filtered = events
    .filter((event) => event.tick <= state.tick)
    .filter((event) => state.feedType === "all" || event.type === state.feedType)
    .filter((event) => !(state.selectedSegmentId && event.actor && !event.actor.startsWith("a")))
    .slice(-160)
    .reverse();

  if (!filtered.length) {
    const empty = el("li", "feed-empty", "No events match this filter up to the current day.");
    list.append(empty);
    return list;
  }

  for (const event of filtered) {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    const selected = state.selectedEvent?.seq === event.seq;
    if (selected) button.className = "selected";
    const body = event.type === "agent.state_changed"
      ? `${event.payload?.from} → ${event.payload?.to}`
      : event.type === "post.created"
        ? String(event.payload?.text || "").slice(0, 90)
        : event.type === "agent.decided"
          ? `${event.payload?.action} (${event.payload?.reason})`
          : event.type === "agent.exposed"
            ? `exposed via ${event.payload?.channel || "tie"}`
            : event.type;
    button.append(
      el("span", "f-day", `d${event.tick}`),
      el("span", "f-type", event.type.replace("agent.", "").replace("post.", "")),
      el("span", "f-body", body),
    );
    button.addEventListener("click", () => handlers.onSelectEvent?.(event));
    item.append(button);
    list.append(item);
  }
  return list;
}

export { FEED_TYPES };

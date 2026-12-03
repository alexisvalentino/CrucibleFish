// Inspector, timeline and event feed.

import { STAGES, STAGE_LABELS, STAGE_STYLE, stageAt, stageCountsAt, el } from "./lens.mjs";

export const DEFAULT_FEED_TYPE = "agent.state_changed";

const FEED_TYPES = [
  { id: "agent.state_changed", label: "Status changes" },
  { id: "all", label: "All updates" },
  { id: "agent.state_initialized", label: "Starting status" },
  { id: "post.created", label: "Messages" },
  { id: "agent.exposed", label: "Heard about it" },
];

const EVENT_LABELS = {
  "tick.started": "Day started",
  "tick.ended": "Day ended",
  "agent.exposed": "Heard about it",
  "agent.decided": "Customer choice",
  "agent.state_changed": "Status changed",
  "agent.state_initialized": "Starting status",
  "agent.reflected": "What they thought",
  "post.created": "Message shared",
  "signal.injected": "Information added",
  "intervention.applied": "Change applied",
  "policy.degraded": "Run update",
  "run.forked": "Changed run started",
};

const ACTION_LABELS = {
  engage: "Noticed the idea",
  trial: "Tried it",
  adopt: "Started using it",
  pay: "Paid",
  lapse: "Stopped for now",
  churn: "Left for good",
  ignore: "No change",
};

function readableValue(value) {
  const text = String(value ?? "").trim();
  if (!text) return "—";
  const lower = text.toLowerCase().replace(/[.!?]+$/, "");
  return STAGE_LABELS[lower] || ACTION_LABELS[lower] || text.replace(/[_-]+/g, " ");
}

function eventLabel(type) {
  return EVENT_LABELS[type] || String(type || "Update").replace(/[._-]+/g, " ");
}

function eventSummary(event) {
  const payload = event.payload || {};
  if (event.type === "tick.started") return "A new day began.";
  if (event.type === "tick.ended") return "The day's activity is complete.";
  if (event.type === "agent.state_changed") return `${readableValue(payload.from)} → ${readableValue(payload.to)}`;
  if (event.type === "agent.state_initialized") return `Started this run as ${readableValue(payload.stage)} based on grouped customer data.`;
  if (event.type === "agent.decided") {
    const action = ACTION_LABELS[String(payload.action || "").toLowerCase()] || readableValue(payload.action);
    const reason = readableValue(payload.reason);
    if (String(payload.action || "").toLowerCase() === "ignore" && (reason === "Left for good" || reason === "inert" || reason === "—")) return "Nothing changed today.";
    return [action, reason].filter((value) => value !== "—").join(" · ");
  }
  if (event.type === "post.created") return String(payload.text || "Shared a message").slice(0, 90);
  if (event.type === "agent.exposed") {
    const channel = payload.channel || event.channel;
    const channelName = channel ? readableValue(channel) : "";
    return channelName ? `Heard about it through ${channelName.toLowerCase()}` : "Heard about the idea";
  }
  if (event.type === "agent.reflected") return String(payload.text || "Thought about the idea").slice(0, 90);
  if (event.type === "signal.injected") return String(payload.label || payload.text || "New information was added").slice(0, 90);
  if (event.type === "intervention.applied") return String(payload.detail || payload.label || "A change was applied").slice(0, 90);
  if (event.type === "policy.degraded") {
    const reason = String(payload.reason || "");
    if (reason.includes("AI service unavailable")) return "The AI service stopped responding, so simple rules finished the run.";
    if (reason.includes("AI request limit reached")) return "The AI request limit was reached, so simple rules finished the run.";
    if (reason.includes("AI message writing unavailable")) return "AI could not write some customer messages, so simple messages were kept.";
    if (reason.includes("AI response incomplete") && reason.includes("call budget reached")) {
      return "The AI reply was incomplete and its request limit was reached; some customers were left unchanged.";
    }
    if (reason.includes("AI response incomplete")) return "The AI reply was incomplete; some customers were left unchanged.";
    if (reason.includes("call budget reached")) return "The run reached its AI request limit.";
    return "The simulation used an incomplete AI reply; some customers were left unchanged.";
  }
  if (event.type === "run.forked") return "A changed run started from an earlier day.";
  return eventLabel(event.type);
}

function pct(value) {
  return `${Math.round((Number(value) || 0) * 100)}%`;
}

const oneDecimal = (value) => (Number.isFinite(Number(value)) ? Math.round(Number(value) * 10) / 10 : "—");

/** A median with its spread and units, in the form a reader can check. */
function rangeValue(entry, { suffix = "", total = null } = {}) {
  if (!entry || !entry.n || !Number.isFinite(entry.median)) return "—";
  const middle = `${oneDecimal(entry.median)}${suffix}`;
  const low = `${oneDecimal(entry.low)}${suffix}`;
  const high = `${oneDecimal(entry.high)}${suffix}`;
  if (total !== null) return `Middle: ${oneDecimal(entry.median)} of ${total} · most runs: ${oneDecimal(entry.low)}–${oneDecimal(entry.high)}`;
  return `Middle: ${middle} · most runs: ${low}–${high}`;
}

function groupRepeatValue(entry, total, action, repeats) {
  if (!entry?.n || !Number.isFinite(entry.low) || !Number.isFinite(entry.high)) return "range unavailable";
  const low = Math.floor(entry.low);
  const high = Math.ceil(entry.high);
  if (low === 0 && high === 0) return `no one ${action} in any of the ${repeats} repeat runs`;
  if (low === high) return `${low} of ${total} ${action} in all ${repeats} repeat runs`;
  return `${low}–${high} of ${total} ${action}`;
}

function pairedDifferenceText(entry, unit) {
  if (!entry?.n || !Number.isFinite(entry.median)) return "Not enough comparisons using the same example customers to show a range";
  const signed = (value) => `${value > 0 ? "+" : ""}${Math.round(value)}`;
  const withUnit = (value) => `${signed(value)} ${Math.abs(Math.round(value)) === 1 ? unit : `${unit}s`}`;
  return `${withUnit(entry.median)}; observed range ${withUnit(entry.low)} to ${withUnit(entry.high)}`;
}

// ── Timeline ────────────────────────────────────────────────────────────────

/**
 * The run's findings grouped by the day each one happened. A finding that
 * cannot name a day is not drawn, because a marker in the wrong place is worse
 * than no marker: it says a thing happened on a day it did not.
 */
export function findingsByTick(view) {
  const byTick = new Map();
  for (const finding of view?.findings || []) {
    if (!Number.isInteger(finding?.tick) || finding.tick < 0) continue;
    if (!byTick.has(finding.tick)) byTick.set(finding.tick, []);
    byTick.get(finding.tick).push(finding);
  }
  return byTick;
}

export function renderTimeline(view, state, handlers = {}) {
  const maxTick = Math.max(0, (view.ticks?.completed || view.series.length || 1) - 1);
  const track = el("div", "tl-track");
  const markers = findingsByTick(view);

  for (let tick = 0; tick <= maxTick; tick += 1) {
    const counts = stageCountsAt(view, tick);
    const total = Math.max(1, view.agents.length);
    const dayFindings = markers.get(tick) || [];
    const column = el("button", `tl-col${tick > state.tick ? " past" : ""}${dayFindings.length ? " marked" : ""}`);
    column.type = "button";
    column.dataset.tick = String(tick);
    const heading = `Day ${tick}: ${counts.active + counts.paying} using it, ${counts.paying} paying`;
    column.title = dayFindings.length
      ? `${heading} · ${dayFindings.length} finding${dayFindings.length === 1 ? "" : "s"}: ${dayFindings.map((finding) => finding.title).join("; ")}`
      : heading;
    column.setAttribute("aria-label", dayFindings.length
      ? `Show day ${tick}; ${dayFindings.length} pattern${dayFindings.length === 1 ? "" : "s"} stood out`
      : `Show day ${tick}`);
    // A finding is drawn as a hairline at the top of its day, in cyan, which
    // this instrument already uses for an identity and never for an action.
    if (dayFindings.length) {
      const mark = el("span", "tl-mark", String(dayFindings.length));
      mark.setAttribute("aria-hidden", "true");
      column.append(mark);
    }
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
  head.append(el("strong", null, "Customer activity by day"));
  const counts = stageCountsAt(view, state.tick);
  const totalMarked = [...markers.values()].reduce((sum, list) => sum + list.length, 0);
  const markedNote = totalMarked
    ? ` · ${totalMarked} things stood out across ${markers.size} day${markers.size === 1 ? "" : "s"}`
    : "";
  head.append(el("span", null, `Day ${state.tick} · ${counts.active + counts.paying} using it · ${counts.paying} paying · ${counts.churned} left for good${markedNote}`));

  const scrub = document.createElement("input");
  scrub.type = "range";
  scrub.className = "tl-scrub";
  scrub.min = "0";
  scrub.max = String(maxTick);
  scrub.value = String(state.tick);
  scrub.setAttribute("aria-label", "Choose a day");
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
  const text = value === undefined || value === null || value === "" ? "—" : String(value);
  const row = el("div", text.length > 40 ? "fact fact-long" : "fact");
  row.append(el("dt", null, label), el("dd", null, text));
  return row;
}

function runSummary(view, state) {
  const wrap = el("div");
  const counts = stageCountsAt(view, state.tick);
  const active = counts.active + counts.paying;

  const section = el("section", "insp-section");
  const row = el("div", "metric-row");
  row.append(
    metric("Using it", active),
    metric("Paying", counts.paying),
    metric("Left for good", counts.churned),
  );
  section.append(row);
  section.append(el("p", "insp-hint", `On day ${state.tick}, ${active} of ${view.agents.length} example customers are still using the idea. Select one to see what happened.`));
  section.append(el("p", "insp-hint", view.fixture
    ? "Computer-made customers, not interviewees. This example uses simple rules."
    : "These are computer-made examples, not people we interviewed. Use the run to plan what to check with real people."));
  if (view.customerData) {
    section.append(el("p", "insp-hint", `Their starting status and activity use grouped data from ${view.customerData.recordCount} existing customers. Later choices are simulated with rules; no AI was used.`));
  }

  const caveat = view.summary?.cleanliness;
  if (caveat && caveat.consistent === false) {
    section.append(el("div", "insp-caveat", caveat.note || "Some customers became active again, but this run does not show why."));
  }
  if (view.assumptionOnly) section.append(el("p", "insp-hint", "The customer groups are examples; adding research does not change this run yet."));
  wrap.append(section);

  const facts = el("section", "insp-section");
  const list = el("dl", "fact-list");
  list.append(
    fact("Idea", view.brief.oneLinePitch),
    fact("First customer", view.brief.targetCustomer),
    fact("First useful task", view.brief.firstUsefulTask),
    fact("What they do today", view.brief.currentWorkaround),
    fact("Where", view.brief.targetGeography),
    fact("Buyer or approver", view.brief.buyerRole),
    fact("How the business makes money", view.brief.businessModel),
    fact("Price", view.brief.proposedPricing),
    fact("Updates recorded", view.eventCount),
    fact("Days in this run", view.ticks?.planned),
  );
  if (view.customerData) {
    list.append(
      fact("Customer records used", view.customerData.recordCount),
      fact("Fields used", (view.customerData.fields || []).join(", ")),
      fact("Run mode", "Simple rules · no AI"),
    );
  }
  facts.append(el("div", "insp-head"), list);
  wrap.append(facts);

  if (view.branch) {
    const branch = el("section", "insp-section");
    branch.append(el("h3", null, "Changed run"));
    const lineage = el("dl", "fact-list");
    const interventions = view.branch.interventions || [];
    lineage.append(
      fact("Starts from day", view.branch.forkTick),
      // With no recorded change, the label is the whole story. With one, the
      // change itself is listed below and repeating it here would say it twice.
      ...(interventions.length ? [] : [fact("Change", view.branch.label || "None")]),
    );
    const changeLabels = { price: "Price change", feature: "Product change", channel: "Paid promotion", shock: "Something changes in the market" };
    for (const intervention of interventions) {
      lineage.append(fact(changeLabels[intervention.kind] || "Change", intervention.detail || intervention.label));
    }
    branch.append(lineage);
    branch.append(el("p", "insp-hint", "The days before this point come from the original run. After this day, the run includes your change. Repeat it to see how much results vary."));
    wrap.append(branch);
  }

  if (view.ensemble?.count) {
    const range = el("section", "insp-section");
    range.append(el("h3", null, `How results varied across ${view.ensemble.count} repeats`));
    const headline = view.ensemble.headline || {};
    const table = el("dl", "fact-list");
    table.append(
      fact("Using it, day 1", rangeValue(headline.day1Adoption, { suffix: "%" })),
      fact("Using it, day 14", rangeValue(headline.day14Active, { suffix: "%" })),
      fact("Using it, last day", rangeValue(headline.day30Active, { suffix: "%" })),
      fact("Paying, last day", rangeValue(headline.day30Paying, { total: view.agents.length })),
    );
    range.append(table);
    range.append(el("p", "insp-hint", "Each row shows the middle result and the range that covers most repeat runs. Small differences inside that range may be random."));
    const paired = view.ensemble.pairedComparison;
    if (paired?.count) {
      const pairedTable = el("dl", "fact-list");
      pairedTable.append(
        fact("Still using it, change from original", pairedDifferenceText(paired.metrics?.day30Active, "percentage point")),
        fact("Paying, change from original", pairedDifferenceText(paired.metrics?.day30Paying, "customer")),
      );
      range.append(el("h4", null, `Compared with the original in ${paired.count} comparisons using the same example customers`));
      range.append(pairedTable);
      range.append(el("p", "insp-hint", "Both versions used the same computer-made customers and starting conditions. This is evidence from the model, not proof about the market."));
    } else if (view.ensemble.scenario?.interventions?.length) {
      range.append(el("p", "insp-hint", "These repeat runs include only the changed version. The original was not run with those same example customers, so this report cannot compare the two."));
    }
    wrap.append(range);
  }

  if (state.compare?.on) {
    const section = el("section", "insp-section");
      section.append(el("h3", null, "Compare runs"));
    const data = state.compare.data;
    if (!data) {
      section.append(el("p", "insp-hint", "Loading the other run's numbers…"));
    } else {
      const LABELS = {
        day1Adoption: "Using it, day 1",
        day14Active: "Using it, day 14",
        day30Active: "Using it, last day",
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
      section.append(el("p", "insp-hint", `${data.variant.startupName} compared with ${data.base.startupName}. The runs match through day ${data.forkTick}; after that, the second run includes your change.`));

      const differing = data.differingAgents || [];
      const head = el("h3", null, `Customers with a different result · ${data.differingCount}`);
      section.append(head);
      if (!differing.length) {
        section.append(el("p", "insp-hint", "The same customers ended in the same status. The overall numbers changed, but no individual customer's status did."));
      } else {
        for (const row of differing.slice(0, 10)) {
          const item = el("div", "memory-item");
          item.append(el("b", null, row.name));
          item.append(el("p", null, `${data.base.startupName}: ${STAGE_LABELS[row.baseStage]} → ${data.variant.startupName}: ${STAGE_LABELS[row.variantStage]}`));
          section.append(item);
        }
        if (data.differingCount > 10) {
          section.append(el("p", "insp-hint", `${data.differingCount - 10} more customers had a different result.`));
        }
      }
    }
    wrap.append(section);
  }

  if (view.segments.length) {
    const segments = el("section", "insp-section");
    segments.append(el("h3", null, "Customer groups"));
    segments.append(el("p", "insp-hint", "These customer groups are computer-made examples, not a survey. Repeating the same setup shows how much results can vary for each group."));
    const list2 = el("dl", "fact-list");
    const repeatedDay = view.ensemble?.cohortTicks?.find((entry) => entry.tick === state.tick);
    for (const segment of view.segments) {
      const members = view.agents.filter((agent) => agent.segmentId === segment.id);
      const counts = Object.fromEntries(STAGES.map((stage) => [stage, 0]));
      for (const agent of members) counts[stageAt(agent, state.tick)] += 1;
      const using = counts.active + counts.paying;
      const share = Math.round(using / Math.max(1, members.length) * 100);
      let value = `${members.length} profiles · Day ${state.tick + 1}: ${using} of ${members.length} still using (${share}%), ${counts.paying} paying`;
      const repeated = repeatedDay?.cohorts?.find((entry) => entry.id === segment.id);
      if (repeated && view.ensemble?.count) {
        value += `. Across ${view.ensemble.count} repeat runs: ${groupRepeatValue(repeated.stillUsing, members.length, "still using it", view.ensemble.count)}; ${groupRepeatValue(repeated.paying, members.length, "paying", view.ensemble.count)}.`;
      } else if (view.ensemble?.count) {
        value += view.ensemble.cohortTicks?.length
          ? ". No group range is available for this day."
          : ". These saved repeats do not include results by group.";
      } else {
        value += ". Repeat this run to see how the group results change.";
      }
      list2.append(fact(segment.name, value));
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
  const place = agent.region ? `Region: ${agent.region.replaceAll("-", " ")}` : agent.city || "Market not specified";
  title.append(el("strong", null, agent.name), el("small", null, `${agent.segmentName} · ${place}`));
  head.append(avatar, title);

  const section = el("section", "insp-section");
  section.append(head);
  const list = el("dl", "fact-list");
  list.append(
    fact("Current status", STAGE_LABELS[stageAt(agent, state.tick)]),
    fact("Customer type", agent.customerType || agent.occupation || "Not specified"),
    fact("Likely budget", agent.budgetBand),
    fact("Alternatives they use", (agent.incumbents || []).join(" · ")),
  );
  section.append(list);
  if (agent.voice) section.append(el("p", "insp-hint", agent.voice));
  wrap.append(section);

  const history = (agent.changes || []).filter((change) => change.tick <= state.tick);
  const trail = el("section", "insp-section");
  trail.append(el("h3", null, "Customer history"));
  if (!history.length) {
    trail.append(el("p", "insp-hint", "No status change was recorded by this day."));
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
  title.append(el("strong", null, eventLabel(event.type)), el("small", null, `Day ${event.tick}`));
  head.append(el("span", "insp-avatar", "#"), title);

  const section = el("section", "insp-section");
  section.append(head);
  const list = el("dl", "fact-list");
  const agent = event.actor ? view.agents.find((entry) => entry.id === event.actor) : null;
  if (agent) list.append(fact("Customer", agent.name), fact("Customer group", agent.segmentName));
  const payload = event.payload || {};
  if (event.type === "agent.state_changed") {
    list.append(fact("Before", readableValue(payload.from)), fact("After", readableValue(payload.to)));
  } else if (event.type === "agent.decided") {
    list.append(fact("Choice", ACTION_LABELS[String(payload.action || "").toLowerCase()] || readableValue(payload.action)));
    if (payload.reason) list.append(fact("Reason", readableValue(payload.reason)));
  } else if (event.type === "agent.exposed") {
    const channel = payload.channel || event.channel;
    list.append(fact("How they heard about it", channel ? readableValue(channel) : "Through someone they know"));
  } else if (event.type === "post.created") {
    list.append(fact("Message", payload.text || "—"));
  } else if (event.type === "agent.reflected") {
    list.append(fact("Thought", payload.text || "—"));
  } else {
    list.append(fact("What happened", eventSummary(event)));
  }
  if (event.cause?.length) list.append(fact("Why this appeared", "It followed earlier updates in this run."));
  section.append(list);

  if (event.cause?.length) {
    section.append(el("p", "insp-hint", "This update was linked to earlier changes in the run."));
  }
  wrap.append(section);

  if (agent) {
    const more = el("section", "insp-section");
    more.append(el("h3", null, "Customer at the time"));
    const inner = el("dl", "fact-list");
    inner.append(fact("Status", STAGE_LABELS[stageAt(agent, event.tick)]));
    more.append(inner);
    wrap.append(more);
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
    .slice(-(state.feedType === DEFAULT_FEED_TYPE ? 40 : 160))
    .reverse();

  if (!filtered.length) {
    const message = state.feedType === DEFAULT_FEED_TYPE
      ? "No customer status changes yet. Choose All updates to see other activity."
      : "No updates match this filter up to the current day.";
    const empty = el("li", "feed-empty", message);
    list.append(empty);
    return list;
  }

  for (const event of filtered) {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    const selected = state.selectedEvent?.seq === event.seq;
    if (selected) button.className = "selected";
    button.append(
      el("span", "f-day", `Day ${event.tick}`),
      el("span", "f-type", eventLabel(event.type)),
      el("span", "f-body", eventSummary(event)),
    );
    button.addEventListener("click", () => handlers.onSelectEvent?.(event));
    item.append(button);
    list.append(item);
  }
  return list;
}

export { FEED_TYPES };

// The Findings screen.
//
// A finding is a pattern in the log with the events behind it. This screen shows
// the cards, and for each one the sequence numbers that would have to be looked
// at to disagree with it. Selecting a number opens that event in the inspector,
// so a claim and its evidence are one click apart.
//
// A run with a flat log shows nothing here, and says why.

import { el } from "./lens.mjs";
import { renderTriage } from "./triage.mjs";

const INITIAL_FINDING_LIMIT = 3;

export const FINDING_LABELS = Object.freeze({
  cascade: "Word spread",
  "tipping-point": "Sudden jump",
  "segment-divergence": "Customer groups responded differently",
  friction: "Reason for stopping",
});

export function findingLabel(kind) {
  return FINDING_LABELS[kind] || String(kind || "finding");
}

/** Counts by kind, for the header. Pure, so it is tested. */
export function findingsByKind(findings) {
  const counts = new Map();
  for (const finding of findings || []) {
    const kind = finding.kind || "other";
    counts.set(kind, (counts.get(kind) || 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([kind, count]) => ({ kind, label: findingLabel(kind), count }));
}

/** The earliest day a finding points at, so the world can be moved to it. */
export function firstTickOf(finding, events) {
  const bySeq = new Map((events || []).map((event) => [event.seq, event]));
  const ticks = (finding?.eventSeqs || []).map((seq) => bySeq.get(seq)?.tick).filter(Number.isInteger);
  return ticks.length ? Math.min(...ticks) : null;
}

function seqChips(finding, handlers) {
  const row = el("div", "find-seqs");
  row.append(el("span", "find-label", "Related activity"));
  for (const [index, seq] of (finding.eventSeqs || []).slice(0, 12).entries()) {
    const number = index + 1;
    const chip = el("button", "find-seq", "Activity " + number);
    chip.type = "button";
    chip.title = `See related activity item ${number}`;
    chip.setAttribute("aria-label", `See related activity item ${number}`);
    chip.addEventListener("click", () => handlers.onSelectSeq && handlers.onSelectSeq(seq));
    row.append(chip);
  }
  if ((finding.eventSeqs || []).length > 12) row.append(el("span", "find-more", "+" + (finding.eventSeqs.length - 12)));
  return row;
}

function agentChips(finding, state, handlers) {
  const agents = (finding.agentIds || []).slice(0, 8);
  if (!agents.length) return null;
  const row = el("div", "find-seqs");
  row.append(el("span", "find-label", "Customers"));
  for (const id of agents) {
    const customer = state?.view?.agents?.find((agent) => agent.id === id);
    const chip = el("button", "find-agent", customer?.name || "Customer");
    chip.type = "button";
    chip.title = customer ? "Open customer details" : "Open customer";
    chip.addEventListener("click", () => handlers.onSelectAgent && handlers.onSelectAgent(id));
    row.append(chip);
  }
  if ((finding.agentIds || []).length > agents.length) row.append(el("span", "find-more", "+" + (finding.agentIds.length - agents.length)));
  return row;
}

export function renderFinding(finding, state, handlers) {
  const card = el("article", "find-card");
  const head = el("div", "find-head");
  head.append(el("span", "find-kind " + (finding.kind || "other"), findingLabel(finding.kind)));
  head.append(el("h2", null, finding.title || "Untitled finding"));
  card.append(head);
  card.append(el("p", "find-detail", finding.detail || ""));

  const tick = firstTickOf(finding, state.events);
  const actions = el("div", "find-actions");
  if (Number.isInteger(tick)) {
    const jump = el("button", "button secondary", "See day " + (tick + 1));
    jump.type = "button";
    jump.addEventListener("click", () => handlers.onJump && handlers.onJump(tick));
    actions.append(jump);
  }
  card.append(actions);

  const references = el("details", "find-references");
  const referenceParts = [];
  const activity = seqChips(finding, handlers);
  if (finding.eventSeqs?.length) referenceParts.push(`${finding.eventSeqs.length} linked activity items shown`);
  const agents = agentChips(finding, state, handlers);
  if (agents) {
    referenceParts.push(`${Math.min(finding.agentIds.length, 8)} customers`);
  }
  if (referenceParts.length) {
    references.append(el("summary", null, `See related activity and customers · ${referenceParts.join(" · ")}`));
    if (finding.eventSeqs?.length) references.append(activity);
    if (agents) references.append(agents);
    card.append(references);
  }

  if (finding.nextTest) {
    const test = el("div", "find-test");
    test.append(el("b", null, "Next customer check"));
    test.append(el("p", null, finding.nextTest));
    if (finding.measure || finding.decisionRule) {
      const guide = el("details", "find-guide");
      guide.append(el("summary", null, "What to track and how to decide"));
      if (finding.measure) {
        guide.append(el("b", "find-guide-label", "What to track"));
        guide.append(el("p", null, finding.measure));
      }
      if (finding.decisionRule) {
        guide.append(el("b", "find-guide-label", "Decide before testing"));
        guide.append(el("p", null, finding.decisionRule));
      }
      test.append(guide);
    }
    card.append(test);
  }
  return card;
}

/**
 * @param {object} state     state.findings holds { data, loading, error }
 * @param {object} handlers  onSelectSeq, onSelectAgent, onJump, onRecompute
 */
export function renderFindings(state, handlers) {
  const options = handlers || {};
  const data = (state && state.findings) || {};
  const wrap = el("div", "find");
  const payload = data.data || null;
  const findings = (payload && payload.findings) || [];

  if (payload?.provisional) {
    wrap.append(el("p", "find-provisional", "This run is still in progress. These clues may change as more days are added."));
  }

  const head = el("header", "find-header");
  const title = el("div");
  title.append(el("h1", null, "Patterns in this run"));
  const view = state && state.view;
  const demo = view && view.fixture;
  title.append(el("p", null, payload
    ? findings.length > INITIAL_FINDING_LIMIT
      ? `${findings.length} patterns found. The three clearest patterns appear first; open the rest for more.`
      : findings.length + " pattern" + (findings.length === 1 ? "" : "s") + " found in this practice run"
    : "See what stood out in the run and open the activity behind each pattern."));
  head.append(title);

  const actions = el("div", "find-actions");
  const recompute = el("button", "button secondary", "Recheck patterns");
  recompute.type = "button";
  recompute.disabled = Boolean(data.loading);
  recompute.addEventListener("click", () => options.onRecompute && options.onRecompute());
  actions.append(recompute);
  head.append(actions);
  wrap.append(head);

  if (data.error) wrap.append(el("div", "inline-error", data.error));
  if (data.loading) wrap.append(el("p", "sig-hint", "Looking for clear patterns in what happened…"));
  if (demo) wrap.append(el("div", "sig-banner", "This example uses computer-made customers and simple rules. Its patterns are not real customer feedback or proof of market demand."));

  // The triage belongs above the cards: it is the founder's own question, and
  // the cards are the evidence it is read from.
  if (state.triage?.data) wrap.append(renderTriage(state.triage.data, {
    onJump: options.onJump,
    decisionRule: view?.brief?.realWorldTestRule || "",
    example: Boolean(view?.fixture),
    segmentNames: Object.fromEntries((view?.segments || []).map((segment) => [String(segment.id).toLowerCase(), segment.name])),
  }));
  else if (state.triage?.error) wrap.append(el("div", "inline-error", state.triage.error));
  else if (state.triage?.loading) wrap.append(el("p", "sig-hint", "Putting together your next-step guide…"));

  if (payload && findings.length) {
    const counts = findingsByKind(findings);
    const bar = el("div", "find-kinds");
    for (const entry of counts) {
      const chip = el("span", "find-kind-chip " + entry.kind, entry.label + " " + entry.count);
      bar.append(chip);
    }
    wrap.append(bar);
    const visible = findings.slice(0, INITIAL_FINDING_LIMIT);
    for (const finding of visible) wrap.append(renderFinding(finding, state, options));
    const remaining = findings.slice(INITIAL_FINDING_LIMIT);
    if (remaining.length) {
      const more = el("details", "find-more-patterns");
      more.append(el("summary", null, `Show ${remaining.length} more pattern${remaining.length === 1 ? "" : "s"}`));
      for (const finding of remaining) more.append(renderFinding(finding, state, options));
      wrap.append(more);
    }
  } else if (payload && !data.loading) {
    const empty = el("div", "find-empty");
    empty.append(el("strong", null, "No clear patterns showed up in this run."));
    empty.append(el("p", null, "That does not mean the idea will work or fail. This run did not show a strong signal. Talk with real customers or try a small real-world test before deciding."));
    wrap.append(empty);
  }

  return wrap;
}

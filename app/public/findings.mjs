// The Findings screen.
//
// A finding is a pattern in the log with the events behind it. This screen shows
// the cards, and for each one the sequence numbers that would have to be looked
// at to disagree with it. Selecting a number opens that event in the inspector,
// so a claim and its evidence are one click apart.
//
// A run with a flat log shows nothing here, and says why.

import { el } from "./lens.mjs";

export const FINDING_LABELS = Object.freeze({
  cascade: "cascade",
  "tipping-point": "tipping point",
  "segment-divergence": "segment divergence",
  friction: "friction",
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
  row.append(el("span", "find-label", "events"));
  for (const seq of (finding.eventSeqs || []).slice(0, 12)) {
    const chip = el("button", "find-seq", String(seq));
    chip.type = "button";
    chip.title = "Open this event in the inspector";
    chip.addEventListener("click", () => handlers.onSelectSeq && handlers.onSelectSeq(seq));
    row.append(chip);
  }
  if ((finding.eventSeqs || []).length > 12) row.append(el("span", "find-more", "+" + (finding.eventSeqs.length - 12)));
  return row;
}

function agentChips(finding, handlers) {
  const agents = (finding.agentIds || []).slice(0, 8);
  if (!agents.length) return null;
  const row = el("div", "find-seqs");
  row.append(el("span", "find-label", "agents"));
  for (const id of agents) {
    const chip = el("button", "find-agent", id);
    chip.type = "button";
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
    const jump = el("button", "button secondary", "Show day " + tick);
    jump.type = "button";
    jump.addEventListener("click", () => handlers.onJump && handlers.onJump(tick));
    actions.append(jump);
  }
  if (finding.weight !== undefined) actions.append(el("span", "find-weight", "weight " + Number(finding.weight).toFixed(1)));
  card.append(actions);

  card.append(seqChips(finding, handlers));
  const agents = agentChips(finding, handlers);
  if (agents) card.append(agents);

  if (finding.nextTest) {
    const test = el("div", "find-test");
    test.append(el("b", null, "What would settle it"));
    test.append(el("p", null, finding.nextTest));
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

  const head = el("header", "find-header");
  const title = el("div");
  title.append(el("h1", null, "Findings"));
  const view = state && state.view;
  const demo = view && view.fixture;
  title.append(el("p", null, payload
    ? findings.length + " pattern" + (findings.length === 1 ? "" : "s") + " in " + payload.eventCount + " events"
      + (demo ? ", from a generated example." : ".")
    : "Patterns the log actually supports, each with the events behind it."));
  head.append(title);

  const actions = el("div", "find-actions");
  const recompute = el("button", "button secondary", "Recompute");
  recompute.type = "button";
  recompute.disabled = Boolean(data.loading);
  recompute.addEventListener("click", () => options.onRecompute && options.onRecompute());
  actions.append(recompute);
  head.append(actions);
  wrap.append(head);

  if (data.error) wrap.append(el("div", "inline-error", data.error));
  if (data.loading) wrap.append(el("p", "sig-hint", "Detectors are walking the log..."));
  if (demo) wrap.append(el("div", "sig-banner", "This run is a generated example. The detectors describe its log faithfully, and that log is a rule policy, so these are findings about the example and not about a market."));

  if (payload && findings.length) {
    const counts = findingsByKind(findings);
    const bar = el("div", "find-kinds");
    for (const entry of counts) {
      const chip = el("span", "find-kind-chip " + entry.kind, entry.label + " " + entry.count);
      bar.append(chip);
    }
    wrap.append(bar);
    for (const finding of findings) wrap.append(renderFinding(finding, state, options));
  } else if (payload && !data.loading) {
    const empty = el("div", "find-empty");
    empty.append(el("strong", null, "No findings."));
    empty.append(el("p", null, "The log is flat: no cascade, no step change, no segment apart from the rest, and no repeated reason for leaving. A detector that fires on nothing is the same failure in code as a story invented in prose, so this is the honest answer for this run."));
    wrap.append(empty);
  }

  return wrap;
}

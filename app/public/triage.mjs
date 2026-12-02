// The feature and pivot review makes each recommendation, reason and real-world
// next step visible without presenting simulation clues as customer proof.

import { el } from "./lens.mjs";
import { featureVerdictLabel } from "./decision-copy.mjs";

const NOTE = "This run did not test each feature separately or try next ideas. Use these results to plan checks with real customers.";

function decisionCard(decision = {}, { direction = null, decisionRule = "", example = false } = {}) {
  const box = el("section", "tri-decision");
  const head = el("div", "tri-decision-head");
  head.append(el("h3", null, "Direction for now"));
  head.append(el("span", "tri-decision-word", direction?.word || decision.word || "TEST"));
  box.append(head);
  box.append(el("strong", "tri-decision-title", direction?.title || decision.title || "Test the idea with real customers before committing."));
  box.append(el("p", "tri-decision-why", direction?.reason || decision.reason || "This run can help you choose a real-world check, but it cannot prove what customers will do."));
  if (direction && decision.reason) {
    const basis = el("div", "tri-decision-next");
    basis.append(el("b", null, "What the run shows"), el("p", null, decision.reason));
    box.append(basis);
  }
  const next = el("div", "tri-decision-next");
  next.append(el("b", null, "Next step"), el("p", null, decision.next || "Show the idea to five real customers and watch them try the main task."));
  box.append(next);
  if (decision.measure) {
    const measure = el("div", "tri-decision-next");
    measure.append(el("b", null, "What to track"), el("p", null, decision.measure));
    box.append(measure);
  }
  const rule = el("div", "tri-decision-next");
  const ruleText = decisionRule || decision.decisionRule || "Before testing, write down what result would make you keep, change, or pause this idea.";
  rule.append(
    el("b", null, decisionRule ? (example ? "Example pass rule" : "Your pass rule") : "Decide before testing"),
    el("p", null, ruleText),
  );
  box.append(rule);
  return box;
}

function itemSection(title, note, lines, emptyText) {
  const box = el("section", "tri-sec");
  const head = el("div", "tri-head");
  head.append(el("h3", null, title));
  head.append(el("span", "tri-count", String(lines.length)));
  box.append(head);
  box.append(el("p", "tri-note", note));
  if (!lines.length) {
    box.append(el("p", "tri-empty", emptyText));
    return box;
  }

  const list = el("ul", "tri-list");
  for (const line of lines) {
    const item = el("li", "tri-item");
    const itemHead = el("div", "tri-item-head");
    itemHead.append(el("strong", null, line.text));
    itemHead.append(el("span", "tri-verdict", featureVerdictLabel(line.verdict)));
    item.append(itemHead);
    const rationale = el("div", "tri-rationale");
    rationale.append(el("b", null, "Why we suggest this"));
    rationale.append(el("p", null, line.rationale || line.why || "The run does not give a clear answer for this feature."));
    item.append(rationale);

    if (line.clue) {
      const evidence = el("div", "tri-evidence");
      evidence.append(el("b", null, "What happened in this run"));
      evidence.append(el("p", null, line.clue.title || line.clue.detail || "A related pattern appeared in the run."));
      if (line.clue.detail && line.clue.title) evidence.append(el("p", "tri-evidence-detail", line.clue.detail));
      item.append(evidence);
    }

    const next = el("div", "tri-next");
    next.append(el("b", null, "Next step"), el("p", null, line.nextStep || "Check this with real customers before deciding."));
    item.append(next);
    if (line.measure) {
      const measure = el("div", "tri-next");
      measure.append(el("b", null, "What to track"), el("p", null, line.measure));
      item.append(measure);
    }
    if (line.decisionRule) {
      const rule = el("div", "tri-next");
      rule.append(el("b", null, "How to decide"), el("p", null, line.decisionRule));
      item.append(rule);
    }
    list.append(item);
  }
  box.append(list);
  return box;
}

function legacyPlanReview(triage) {
  const current = [...(triage?.keep || []), ...(triage?.narrow || [])].filter((line) => line.source === "current").map((line) => ({
    text: line.text,
    verdict: "TEST BEFORE CUTTING",
    rationale: line.why,
    nextStep: "Ask five real target customers to try this feature before deciding what to keep or remove.",
  }));
  const proposed = (triage?.remove || []).filter((line) => line.source === "future").map((line) => ({
    text: line.text,
    verdict: "NOT TESTED",
    rationale: line.why,
    nextStep: "Compare this change with your current version using real customers.",
  }));
  return { current, proposed };
}

/**
 * @param {object} triage the payload from `/api/runs/:id/triage`
 */
export function renderTriage(triage, context = {}) {
  const wrap = el("div", "tri");
  wrap.append(decisionCard(triage?.decision, { ...context, direction: triage?.direction }));
  const review = triage?.planReview || legacyPlanReview(triage);
  const hasCurrent = Boolean(String(triage?.current || "").trim()) || (review.current || []).length > 0;
  const hasProposed = Boolean(String(triage?.future || "").trim()) || (review.proposed || []).length > 0;
  const hasPlan = Boolean(triage?.hasPivot || hasCurrent || hasProposed);
  const title = hasCurrent && !hasProposed
    ? "Current feature review"
    : hasCurrent && hasProposed
      ? "Current features and proposed change"
      : hasProposed
        ? "Proposed idea review"
        : "Feature and idea suggestions";
  const head = el("header", "tri-header");
  head.append(el("h2", null, title));
  head.append(el("p", "tri-intro", hasPlan ? (triage?.sentence || NOTE) : "Add current features or future ideas when you start a run to get suggestions about what to keep, improve, or check with real customers."));
  wrap.append(head);

  if (!hasPlan) {
    wrap.append(el("p", "tri-empty", "No features or new ideas were added for this run. Add them before the next run to get suggestions about what to keep, improve, or check with real customers."));
    return wrap;
  }

  const simulatedChange = (review.proposed || []).some((item) => item.verdict === "SCENARIO ONLY");
  if (hasCurrent || hasProposed) {
    wrap.append(itemSection(
      "What customers can use today",
      "A clue in the run can point to something worth checking. It cannot prove that a feature caused a result.",
      review.current || [],
      "No current features were listed.",
    ));
  }
  if (hasProposed) {
    wrap.append(itemSection(
      hasCurrent ? "Change to compare" : "Proposed idea",
      simulatedChange
        ? "This what-if changed general customer-response assumptions; it did not model the feature itself. Compare it with the original, then check with customers."
        : "This change was not tested in the run. Compare it with today's offer before deciding to build it.",
      review.proposed || [],
      "No proposed change was listed.",
    ));
  }
  wrap.append(el("p", "tri-note tri-caveat", "This run alone is not enough reason to remove a feature. Check it with real customers before deciding."));
  return wrap;
}

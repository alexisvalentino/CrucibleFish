// Keep founder-facing feature verdicts identical in the live review and PDF.
export const FEATURE_VERDICT_LABELS = Object.freeze({
  "FIX FIRST": "FIX FIRST",
  "CHECK FIRST": "CHECK WITH CUSTOMERS FIRST",
  "FOCUS NEXT": "FOCUS NEXT",
  "CHECK WITH CUSTOMERS": "TEST WITH PEOPLE",
  "TEST BEFORE CUTTING": "DON'T CUT YET",
  "SCENARIO ONLY": "WHAT-IF ONLY",
  "NOT TESTED": "NOT TESTED",
});

export const DECISION_FOCUS_LABELS = Object.freeze({
  idea: "Check the whole idea",
  features: "Review current features",
  pivot: "Compare a possible pivot",
});

export function featureVerdictLabel(verdict) {
  return FEATURE_VERDICT_LABELS[verdict] || verdict || "CHECK WITH CUSTOMERS";
}

export function decisionFocusLabel(value) {
  return DECISION_FOCUS_LABELS[value] || DECISION_FOCUS_LABELS.idea;
}

export const DECISIONS_MODEL = "gpt-6-luna";

const short = (value, limit = 240) => String(value || "").replace(/\s+/g, " ").trim().slice(0, limit);

function compactNumbers(summary = {}) {
  return Object.fromEntries(Object.entries(summary)
    .filter(([, value]) => ["string", "number", "boolean"].includes(typeof value))
    .slice(0, 24));
}

/** Small, aggregate-only input for a second opinion. Raw customer files and agent records are excluded. */
export function decisionReviewInput(run, triage) {
  const brief = run?.brief || {};
  const findings = Array.isArray(triage?.findings) ? triage.findings : (run?.findings?.findings || []);
  const featureList = (items) => (Array.isArray(items) ? items : []).slice(0, 8).map((item) => ({
    feature: short(item.text, 140),
    verdict: short(item.verdict, 40),
    reason: short(item.reason || item.rationale, 220),
    nextStep: short(item.nextStep, 220),
  }));
  const summary = run?.metrics?.summary || {};
  const day = run?.metrics?.ticks?.at(-1) || {};
  return {
    product: {
      name: short(brief.startupName || run?.manifest?.startupName, 100),
      pitch: short(brief.oneLinePitch, 240),
      focus: short(brief.decisionFocus, 40),
      targetCustomer: short(brief.targetCustomer, 160),
      firstUsefulTask: short(brief.firstUsefulTask, 200),
      currentOffer: short(brief.currentPlan, 420),
      possibleChange: short(brief.futurePlan, 240),
      price: short(brief.proposedPricing, 100),
      realWorldTestRule: short(brief.realWorldTestRule, 200),
    },
    simulation: {
      status: short(run?.manifest?.status, 30),
      mode: short(run?.manifest?.inputMode || run?.manifest?.config?.inputMode || "synthetic", 40),
      policy: short(run?.manifest?.config?.policy, 30),
      customerCount: Number(run?.population?.agents?.length || run?.manifest?.config?.agents || 0),
      completedDays: Number(run?.manifest?.ticks?.completed || run?.metrics?.ticks?.length || 0),
      endingCounts: day.stageCounts || {},
      aggregateResults: compactNumbers(summary),
      decision: {
        word: short(triage?.decision?.word, 50),
        title: short(triage?.decision?.title, 220),
        reason: short(triage?.decision?.reason, 360),
        nextStep: short(triage?.decision?.next, 300),
      },
      currentFeatureActions: featureList(triage?.planReview?.current),
      proposedChangeActions: featureList(triage?.planReview?.proposed),
      repeatedPatterns: findings.slice(0, 6).map((finding) => ({
        title: short(finding.title || finding.label, 140),
        meaning: short(finding.meaning || finding.detail || finding.note, 220),
      })),
    },
    limits: [
      "The customers are computer-generated or seeded from aggregate counts, not people observed in this run.",
      "The output is a scenario, not a forecast or proof of market demand.",
      "Review only whether the advice fits the saved inputs and aggregate run record.",
    ],
  };
}

export const DECISION_REVIEW_QUESTIONS = Object.freeze([
  {
    type: "choice",
    name: "recommendation_fit",
    instructions: "Does the existing recommendation fit the supplied brief and aggregate simulation record? Judge internal consistency only. Do not treat simulated people as real customer evidence.",
    choices: [
      { value: "fits_record", description: "The recommendation matches the supplied inputs and simulated results, and stays within their limits." },
      { value: "needs_review", description: "Important details are missing, unclear, or point in different directions." },
      { value: "overstates_record", description: "The recommendation claims more than the supplied simulated results can support." },
    ],
  },
  {
    type: "score",
    name: "next_step_actionability",
    instructions: "Rate whether the proposed next step gives a founder a concrete action they can perform with real customers.",
    levels: [
      { label: "Unclear", description: "The next step is vague or not something a founder can carry out." },
      { label: "Specific", description: "The action is clear, but the customer, measure, or pass/fail rule is missing." },
      { label: "Ready to try", description: "The action names who to test with and what result would count as success." },
    ],
  },
  {
    type: "score",
    name: "input_coverage",
    instructions: "Rate whether the supplied startup details are specific enough for this simulation's chosen decision focus. Do not penalize optional fields that are irrelevant to that focus.",
    levels: [
      { label: "Key gaps", description: "A core input for the selected decision is missing or too vague." },
      { label: "Some gaps", description: "The decision is reviewable but one or more useful details remain unclear." },
      { label: "Good coverage", description: "The customer, task, offer, and any relevant price or proposed change are clear." },
    ],
  },
  {
    type: "predicate",
    name: "real_world_claim_risk",
    instructions: "Is there a claim in the supplied recommendation that says or implies real customer demand, observed behavior, a sales forecast, or proven feature impact, based only on this synthetic run?",
  },
]);

const ALLOWED = {
  recommendation_fit: new Set(["fits_record", "needs_review", "overstates_record"]),
};

function boundedProbability(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.min(1, number)) : null;
}

/** Store only the typed answers the report needs; provider text is never rendered as HTML. */
export function normalizeDecisionReview(response, reviewedAt = new Date().toISOString()) {
  const answers = new Map((Array.isArray(response?.answers) ? response.answers : []).map((answer) => [answer.name, answer]));
  const fit = answers.get("recommendation_fit");
  const actionability = answers.get("next_step_actionability");
  const inputs = answers.get("input_coverage");
  const claim = answers.get("real_world_claim_risk");
  if (!fit || !actionability || !inputs || !claim || [fit, actionability, inputs, claim].some((answer) => answer.type === "refusal")) {
    const error = new Error("The AI review did not return all expected checks. The simulation verdict is unchanged.");
    error.status = 502;
    throw error;
  }
  if (fit.type !== "choice" || !ALLOWED.recommendation_fit.has(fit.choice)
    || actionability.type !== "score" || inputs.type !== "score" || claim.type !== "predicate") {
    const error = new Error("The AI review returned an unexpected answer format. The simulation verdict is unchanged.");
    error.status = 502;
    throw error;
  }
  const actionabilityScore = Number(actionability.score);
  const inputCoverageScore = Number(inputs.score);
  const claimRisk = boundedProbability(claim.probability);
  if (!Number.isFinite(actionabilityScore) || actionabilityScore < 0 || actionabilityScore > 2
    || !Number.isFinite(inputCoverageScore) || inputCoverageScore < 0 || inputCoverageScore > 2
    || claimRisk === null) {
    const error = new Error("The AI review returned incomplete score details. The simulation verdict is unchanged.");
    error.status = 502;
    throw error;
  }
  return {
    version: 1,
    provider: "OpenAI Decisions",
    model: DECISIONS_MODEL,
    reviewedAt,
    checks: {
      recommendationFit: fit.choice,
      actionability: actionabilityScore,
      inputCoverage: inputCoverageScore,
      realWorldClaimRisk: claimRisk,
    },
    note: "A separate AI consistency check. It does not change the simulation or prove what real customers will do.",
  };
}

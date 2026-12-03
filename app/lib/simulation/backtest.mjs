const DIRECTIONS = new Set(["positive", "negative"]);
const VERDICTS = new Set(["Go test it", "Fix this first", "Change the offer", "Not enough signal"]);

function indexUnique(items, getId, label) {
  if (!Array.isArray(items)) throw new Error(`${label} must be an array.`);
  const indexed = new Map();
  for (const item of items) {
    const id = getId(item);
    if (typeof id !== "string" || id.trim() === "") throw new Error(`${label} contains an item without an ID.`);
    if (indexed.has(id)) throw new Error(`${label} contains duplicate ID: ${id}.`);
    indexed.set(id, item);
  }
  return indexed;
}

function validatePriceRange(range, caseId) {
  if (range == null) return null;
  if (
    !Number.isFinite(range.lower) ||
    !Number.isFinite(range.upper) ||
    range.lower < 0 ||
    range.upper < range.lower ||
    typeof range.currency !== "string" ||
    range.currency.trim() === "" ||
    typeof range.cadence !== "string" ||
    range.cadence.trim() === ""
  ) {
    throw new Error(`Prediction for ${caseId} has an invalid price range.`);
  }
  return range;
}

/**
 * Compare frozen simulator predictions with a separately maintained outcome key.
 * Only "Go test it" predicts a positive outcome; every other fixed verdict is
 * treated as the conservative negative direction. Price comparisons require an
 * explicit numeric interval and matching currency and cadence.
 */
export function scoreBacktest({ cases, outcomes, predictions } = {}) {
  const caseById = indexUnique(cases, (item) => item?.id, "Cases");
  const outcomeByCase = indexUnique(outcomes, (item) => item?.caseId, "Outcomes");
  const predictionByCase = indexUnique(predictions, (item) => item?.caseId, "Predictions");

  for (const caseId of caseById.keys()) {
    if (!outcomeByCase.has(caseId)) throw new Error(`Missing outcome for case ${caseId}.`);
    if (!predictionByCase.has(caseId)) throw new Error(`Missing prediction for case ${caseId}.`);
  }
  for (const caseId of outcomeByCase.keys()) {
    if (!caseById.has(caseId)) throw new Error(`Outcome references unknown case ${caseId}.`);
  }
  for (const caseId of predictionByCase.keys()) {
    if (!caseById.has(caseId)) throw new Error(`Prediction references unknown case ${caseId}.`);
  }

  const rows = [];
  let directionHits = 0;
  let baselineHits = 0;
  let priceEligible = 0;
  let priceScored = 0;
  let priceHits = 0;

  for (const [caseId, caseInfo] of caseById) {
    const outcome = outcomeByCase.get(caseId);
    const prediction = predictionByCase.get(caseId);
    if (!DIRECTIONS.has(outcome.direction)) throw new Error(`Outcome for ${caseId} has an invalid direction.`);
    if (typeof prediction.runId !== "string" || prediction.runId.trim() === "") {
      throw new Error(`Prediction for ${caseId} must include a saved runId.`);
    }
    if (!VERDICTS.has(prediction.verdict)) throw new Error(`Prediction for ${caseId} has an invalid verdict.`);

    const predictedDirection = prediction.verdict === "Go test it" ? "positive" : "negative";
    const directionHit = predictedDirection === outcome.direction;
    if (directionHit) directionHits++;
    if (outcome.direction === "negative") baselineHits++;

    const benchmark = caseInfo.priceBenchmark;
    const priceRange = validatePriceRange(prediction.priceRange, caseId);
    let priceHit = null;
    if (benchmark) {
      priceEligible++;
      if (priceRange) {
        priceScored++;
        priceHit =
          priceRange.currency === benchmark.currency &&
          priceRange.cadence === benchmark.cadence &&
          benchmark.amount >= priceRange.lower &&
          benchmark.amount <= priceRange.upper;
        if (priceHit) priceHits++;
      }
    }

    rows.push({
      caseId,
      runId: prediction.runId,
      verdict: prediction.verdict,
      predictedDirection,
      actualDirection: outcome.direction,
      directionHit,
      priceBenchmark: benchmark ?? null,
      priceRange,
      priceHit,
    });
  }

  const total = rows.length;
  const misses = rows.filter((row) => !row.directionHit).map(({ caseId, verdict, predictedDirection, actualDirection }) => ({
    caseId,
    verdict,
    predictedDirection,
    actualDirection,
  }));
  return {
    schemaVersion: 1,
    cases: rows,
    direction: {
      total,
      hits: directionHits,
      accuracy: total ? directionHits / total : null,
      baseline: "always negative",
      baselineHits,
      baselineAccuracy: total ? baselineHits / total : null,
      beatsBaseline: total ? directionHits > baselineHits : false,
      misses,
    },
    priceCompatibility: {
      eligible: priceEligible,
      scored: priceScored,
      hits: priceHits,
      accuracy: priceScored ? priceHits / priceScored : null,
      coverage: priceEligible ? priceScored / priceEligible : null,
      misses: rows.filter((row) => row.priceHit === false).map(({ caseId, priceBenchmark, priceRange }) => ({ caseId, priceBenchmark, priceRange })),
    },
  };
}

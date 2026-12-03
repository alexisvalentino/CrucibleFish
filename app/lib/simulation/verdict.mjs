export const VERDICT_RULES = Object.freeze([
  {
    verdict: "Not enough signal",
    when: ({ coverage, stable, priceFit }) => coverage !== "enough" || !stable || priceFit === null,
    reason: ({ coverage, stable, priceFit }) => coverage !== "enough"
      ? `Evidence coverage is ${coverage}; the evidence threshold is not met.`
      : !stable ? "The decision changed across seeded persona-reaction replicates." : "There is not enough price evidence to judge the offer.",
  },
  {
    verdict: "Fix this first",
    when: ({ dominantObjection, intent, comprehension }) => dominantObjection >= 0.3 || intent < 0.22 || comprehension < 0.45,
    reason: ({ dominantObjection, intent, comprehension, topObjection }) => dominantObjection >= 0.3
      ? `One sourced objection appears in ${Math.round(dominantObjection * 100)}% of reactions: ${String(topObjection || "review the linked objections").replace(/[.!?]+$/, "")}.`
      : intent < 0.22 ? "Behavior-adjusted try intent is below the 22% rule threshold." : "Comprehension is below the 45% rule threshold.",
  },
  {
    verdict: "Change the offer",
    when: ({ priceFit, coreFeatureBottomHalf }) => priceFit < 0.45 || coreFeatureBottomHalf,
    reason: ({ priceFit, coreFeatureBottomHalf }) => priceFit < 0.45
      ? `Only ${Math.round(priceFit * 100)}% of simulated price responses include the proposed price.`
      : "The first listed feature ranks in the bottom half of the simulated feature ranking.",
  },
  {
    verdict: "Go test it",
    when: ({ intent, priceFit }) => intent >= 0.4 && priceFit >= 0.45,
    reason: ({ intent, priceFit }) => `Behavior-adjusted try intent is ${Math.round(intent * 100)}% and simulated price fit is ${Math.round(priceFit * 100)}%. Validate with a real-world test before building further.`,
  },
  {
    verdict: "Fix this first",
    when: () => true,
    reason: () => "The evidence is sufficient, but simulated intent is below the Go test it threshold. Address the leading weakness before a real-world test.",
  },
]);

function primaryMetrics(aggregate) {
  const top = aggregate.topObjections?.[0];
  const rank = aggregate.features?.findIndex((row) => row.feature === aggregate.coreFeature) ?? -1;
  const maxRank = Math.max(0, (aggregate.features?.length || 1) - 1);
  return {
    dominantObjection: top?.weightedShare ?? 0,
    topObjection: top?.text || "",
    intent: Number(aggregate.behaviorAdjustedTryIntent) || 0,
    comprehension: Number.isFinite(aggregate.comprehension) ? aggregate.comprehension : 1,
    priceFit: Number.isFinite(aggregate.priceFit) ? aggregate.priceFit : null,
    coreFeatureBottomHalf: rank >= 0 && rank > maxRank / 2,
  };
}

function classify(metrics) {
  const rule = VERDICT_RULES.find((row) => row.when(metrics));
  return { label: rule.verdict, reason: rule.reason(metrics), rule: rule.verdict };
}

export function decideVerdict({ aggregate, replicates = [], coverage = "insufficient", stabilityThreshold = 0.08 } = {}) {
  const segmentRows = aggregate?.segments || [];
  const totalResponses = segmentRows.reduce((sum, row) => sum + row.reactionCount, 0);
  const expectedSources = aggregate?.sourceCount || 0;
  const objectionRows = aggregate?.topObjections || [];
  const dominantObjection = objectionRows[0]?.weightedShare || 0;
  const weightedComprehension = segmentRows.reduce((sum, row) => sum + (row.meanComprehension || 0) * row.segmentShare, 0);
  const features = aggregate?.features || [];
  const coreFeature = aggregate?.coreFeature || "";
  const featureOrderRank = features.findIndex((feature) => feature.feature === coreFeature);
  const coreRank = segmentRows.length
    ? segmentRows.reduce((sum, row) => sum + (row.coreFeatureRank || features.length + 1) * row.segmentShare, 0)
    : features.length + 1;
  const maxRank = Math.max(1, features.length);
  const baseMetrics = {
    coverage,
    stable: true,
    priceFit: Number.isFinite(aggregate?.priceFit) ? aggregate.priceFit : null,
    dominantObjection,
    intent: Number(aggregate?.behaviorAdjustedTryIntent) || 0,
    comprehension: weightedComprehension,
    topObjection: objectionRows[0]?.text || "",
    coreFeatureBottomHalf: Boolean(features.length && featureOrderRank > Math.floor((features.length - 1) / 2)),
  };
  const replicateLabels = replicates.map((replicate) => classify({ ...primaryMetrics(replicate), coverage: "enough", stable: true }).label);
  const stable = replicateLabels.length < 2 || new Set(replicateLabels).size === 1;
  const verdict = classify({ ...baseMetrics, stable });
  return {
    ...verdict,
    metrics: {
      coverage,
      sourceCount: expectedSources,
      responseCount: totalResponses,
      behaviorAdjustedTryIntent: baseMetrics.intent,
      priceFit: baseMetrics.priceFit,
      dominantObjectionShare: dominantObjection,
      comprehension: weightedComprehension,
      coreFeature,
      coreFeatureRank: coreRank,
      stable,
      replicateVerdicts: replicateLabels,
      stabilityThreshold,
    },
    wording: "",
    authority: "deterministic-rules-table",
  };
}

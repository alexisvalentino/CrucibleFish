// A v1-shaped session, built in code so the migration and conversion tests do
// not depend on files in data/sessions (which is gitignored and machine-local).
//
// This is the shape the single-pass pipeline used to write. It exists only so
// the converter can be tested with something real to convert.

const FIRST = ["Paolo", "Cheska", "Miguel", "Andrea", "Luis", "Beatriz", "Gabriel", "Rafael", "Sofia", "Diego"];
const LAST = ["Santos", "Cruz", "Ramos", "Garcia", "Lim"];
const ARCHETYPES = ["HAIR_ON_FIRE_POWER_USER", "PRAGMATIC_URBAN_MAINSTREAM", "SKEPTICAL_INCUMBENT_LOYALIST", "PRICE_SENSITIVE_FREE_RIDER", "B2B_SUPPLY_SIDE_PARTNER"];

function persona(id) {
  const archetype = ARCHETYPES[id % ARCHETYPES.length];
  const bounced = id % 7 === 0;
  const activeAt14 = !bounced && id % 3 !== 0;
  const churned = id % 4 === 0;
  const paying = !churned && id % 5 === 0;
  const day1 = bounced ? "BOUNCE_IMMEDIATELY" : "ADOPT_PASSIVELY";
  const day14 = bounced ? "BOUNCE_IMMEDIATELY" : activeAt14 ? "ADOPT_PASSIVELY" : "INFLUENCED_TO_CHURN";
  const day30 = churned ? "INFLUENCED_TO_CHURN" : paying ? "CONVERT_TO_PAID" : "ADOPT_PASSIVELY";
  const status = churned ? "CHURNED_PERMANENTLY" : paying ? "PAYING_CHAMPION" : "FREE_ACTIVE_DATA_CONTRIBUTOR";
  return {
    id,
    name: id === 7 ? "Jasmine Aquino" : `${FIRST[id % FIRST.length]} ${LAST[id % LAST.length]}`,
    age: 24 + (id % 30),
    locationCity: ["Quezon City", "Makati", "Cebu City"][id % 3],
    occupation: ["Designer", "Nurse", "Teacher", "Engineer"][id % 4],
    monthlyDisposableBudgetLocal: `PHP ${2000 + (id % 5) * 500}`,
    archetype,
    socialInfluenceRole: id % 9 === 0 ? "VOCAL_KOL" : id % 3 === 0 ? "ACTIVE_COMMENTER" : "SILENT_LURKER",
    specificIdentityContext: `Test persona ${id} with a specific situation.`,
    incumbentToolsUsed: ["Paper booklet", "Message group"],
    round1Day1Action: day1,
    round1ReactionNote: `Day 1 note for ${id}.`,
    round2Day14ActionRawIdea: day14,
    round2SocialContagionNote: `Day 14 note for ${id}.`,
    round3Day30Action: day30,
    round3Day30ReactionNote: `Day 30 note for ${id}.`,
    episodicMemoryLog: [`Day 1: opening for ${id}.`, `Day 14: middle for ${id}.`, `Day 30: closing for ${id}.`],
    favoriteFeature: id % 2 ? "The record" : "The check-in",
    mostHatedFeature: id % 3 === 0 ? "Repeated typing" : id % 5 === 0 ? "N/A" : "Empty community",
    willingnessToPayMonthlyUsdDay14: paying ? 4 : 0,
    willingnessToPayMonthlyUsdDay30: paying ? 6 : 0,
    finalLifecycleStatus: status,
  };
}

/** One legacy session with `count` personas, three rounds and six threads. */
export function createLegacySession({ id = "legacy-session-1", count = 20 } = {}) {
  const personas = Array.from({ length: count }, (_, index) => persona(index + 1));
  return {
    id,
    demo: false,
    createdAt: "2026-11-01T00:00:00.000Z",
    seed: 0,
    baselineMode: "unchanged",
    pivotHistory: [],
    input: {
      startupName: "Legacy Co",
      oneLinePitch: "A legacy single-pass run kept so the converter has something real to convert.",
      targetCustomer: "Pet owners who keep a paper booklet.",
      targetGeography: "Metro Manila",
      businessModel: "Clinics pay",
      proposedPricing: "PHP 299",
      websiteUrl: "", currentTraction: "", unfairAdvantages: "", seedMaterial: "Founder notes.",
      currentFeatures: [], plannedRoadmapFeatures: [],
    },
    personas,
    telemetry: {
      customerCount: count,
      day1Adoption: 70, day14Active: 55, day30Active: 48, retentionLift: -7,
      day14Paying: 2, day30Paying: 4, day14StatedWtpMonthly: 8, day30StatedWtpMonthly: 24,
      topChurnTrigger: { feature: "Repeated typing", count: 3, share: 0.3, confident: false },
      topViralHook: { feature: "The check-in", count: 5, confident: false },
      topFrictions: [], frictionCoverage: { distinct: 3, usable: 15, unusable: 5 },
      cleanliness: { consistent: false, reactivatedCount: 2, reactivatedIds: [2, 6], note: "Legacy run." },
      statusCounts: { PAYING_CHAMPION: 4, FREE_ACTIVE_DATA_CONTRIBUTOR: 11, SAVED_BY_GODS_EYE_PIVOT: 0, CHURNED_PERMANENTLY: 5 },
      rawPaying: 2, pivotedPaying: 4, rawMonthlyGmv: 8, pivotedMonthlyGmv: 24,
      day14MonthlyGmv: 8, day30MonthlyGmv: 24,
    },
    ontology: {
      knowledgeGraph: { nodes: [{ id: "n1", label: "The record", nodeType: "FEATURE_CURRENT", effortOrFrictionScore: 2, standaloneValueScore: 8, notes: "Core." }], edges: [] },
      socialThreads: Array.from({ length: 6 }, (_, index) => ({
        threadId: `t${index + 1}`,
        round: (index % 3) + 1,
        channel: index % 2 ? "COMMUNITY_REDDIT_FB_GROUP" : "SHORT_FORM_TIKTOK_X",
        authorPersonaId: (index * 3) + 1,
        authorName: "Mismatched Name",
        authorArchetype: "HAIR_ON_FIRE_POWER_USER",
        postTitleOrHook: `Legacy thread ${index + 1}`,
        postBody: "Written before the population existed.",
        upvotes: 10 + index,
        replyCount: index,
        sentiment: index % 2 ? "SKEPTICAL_CRITIQUE" : "VIRAL_PRAISE",
        triggeredByFeature: "The record",
        influencedPersonaIds: [2, 4],
      })),
    },
    ventureCritic: {
      executiveDiagnosis: "Legacy critique.",
      overallViabilityScoreRaw: 40,
      overallViabilityScorePivoted: 60,
      recommendedGodsEyePivotSummary: "Remove the repeated typing.",
      featureTriageMatrix: [],
      fourStageDataFlywheel: [],
      ninetyDayActionPlan: [],
      marketResearch: { metrics: [], regionalCompetitors: [], globalBenchmarks: [], unfairLocalEdge: "" },
      vcPipeline: [],
    },
  };
}

// Validity fixtures. Deliberately unlike each other so leakage and sensitivity
// are measurable. None of these is a real business.

const shared = {
  businessModel: "", targetGeography: "Metro Manila, Philippines", currentTraction: "",
  unfairAdvantages: "", proposedPricing: "", seedMaterial: "", currentFeatures: [], plannedRoadmapFeatures: [],
};

export const STRONG = {
  ...shared,
  startupName: "SplitBook",
  oneLinePitch: "Splits a restaurant's shared bills between diners without anyone opening a calculator.",
  targetCustomer: "Diners in Metro Manila who eat out in groups of four or more every week.",
  currentTraction: "Founder-supplied pilot: 40 tables in three restaurants over two weeks.",
  businessModel: "Restaurants pay a monthly fee per table; diners never pay.",
  proposedPricing: "PHP 900 per month per branch",
};

export const WEAK = {
  ...shared,
  startupName: "SynergyHub",
  oneLinePitch: "A platform that connects people to other people to unlock their full productivity potential.",
  targetCustomer: "Everyone who wants to be more productive.",
  businessModel: "Subscription, amount to be decided",
};

export const PLACEBO_INTERVENTION = {
  kind: "message",
  detail: "Change the logo colour from blue to green.",
  freeText: "Change the logo colour from blue to green.",
};

export const PRICE_INTERVENTION = {
  kind: "price",
  detail: "Triple the price to PHP 2700 per month per branch.",
  freeText: "Triple the price to PHP 2700 per month per branch.",
};

/** Briefs whose subject matter has nothing to do with the others. */
export const UNRELATED = [
  {
    ...shared,
    startupName: "LedgerLine",
    oneLinePitch: "Reconciles a small accounting firm's client bank statements into one worksheet overnight.",
    targetCustomer: "Owner-operators of accounting firms with fewer than twenty clients.",
    businessModel: "Monthly licence per firm",
    targetGeography: "Singapore",
  },
  {
    ...shared,
    startupName: "GrainRoute",
    oneLinePitch: "Books grain haulage capacity for small millers who cannot fill a whole truck.",
    targetCustomer: "Independent grain mills buying under ten tonnes per week.",
    businessModel: "Commission per booked load",
    targetGeography: "Cebu, Philippines",
  },
];

export const FIXTURES = {
  strong: STRONG,
  weak: WEAK,
  unrelated: UNRELATED,
  placeboIntervention: PLACEBO_INTERVENTION,
  priceIntervention: PRICE_INTERVENTION,
};

/**
 * Planned model calls for one pass over every check, using the same arithmetic
 * as the server's estimate: each day sends at most ceil(agents × activation /
 * batch) calls, and an intervention is a whole re-run.
 */
export function plannedCallCount({ seeds = [1, 2, 3], ticks = 30, agents = 100, batchSize = 30, activationShare = 0.35 } = {}) {
  const s = seeds.length;
  const runs = 2 * s   // V1 strong + weak
    + s                // V2 stability
    + 2 * s            // V3 baseline + placebo
    + 2 * s            // V4 baseline + tripled price
    + 1                // V5 integrity
    + 3;               // V7 strong + two unrelated briefs
  const callsPerTick = Math.max(1, Math.ceil((agents * activationShare) / batchSize));
  const callsPerRun = ticks * callsPerTick;
  return { runs, calls: runs * callsPerRun, callsPerRun, callsPerTick, ticks, agents };
}

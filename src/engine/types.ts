import type { MarketInputs } from './market'

export const STATES = ['unaware', 'heard', 'trying', 'using', 'paying', 'stopped', 'left'] as const
export type State = (typeof STATES)[number]

/** Daily transitions the rule engine models. Each has a base daily probability. */
export const TRANSITIONS = [
  'aware', // unaware -> heard
  'try', // heard -> trying
  'adopt', // trying -> using
  'dropTrial', // trying -> stopped
  'pay', // using -> paying
  'lapse', // using -> stopped
  'churn', // paying -> stopped
  'leave', // stopped -> left
  'winback', // stopped -> trying
] as const
export type Transition = (typeof TRANSITIONS)[number]

/** Peer-signal channels used by the word-of-mouth layer (log-odds per signal). */
export type SignalKey = 'womPositive' | 'womFriction'
export type EffectKey = Transition | SignalKey

export type RunMode = 'rule' | 'ai' | 'customer_data'
export type DepthTier = 5 | 10 | 15
export type Verdict = 'WAIT BEFORE PIVOT' | 'TEST FIRST' | 'PROTOTYPE' | 'TRIM' | 'HOLD'

export interface Brief {
  ideaName: string
  targetUsers: string
  coreOffer: string
  currentWorkaround: string
  websiteUrl?: string
  notes?: string
  currentOffering?: string
  proposedChange?: string
  /** Where the idea launches first. Empty or missing means global. */
  region?: string
  /** Structured answers that drive the model. Optional so older saved runs still load. */
  market?: MarketInputs
  /**
   * The founder's own pass marks for the real test, out of `people` (`PEOPLE` when missing). When missing,
   * the plan suggests marks from the model's range. Frozen into the saved run at publish.
   */
  passRule?: { goAt: number; stopBelow: number; people?: number }
  /**
   * The founder's business numbers for a break-even pass mark: what reaching one person costs, and
   * how many months a paying customer stays. When set and no own marks are given, the pass rule
   * comes from these instead of the model. Same currency as the price.
   */
  economics?: { costPerPerson: number; monthsKept?: number }
  /**
   * Stable identity for this idea's tests, set when it is first published and kept through
   * renames. Missing on runs saved before it existed; those are grouped by name.
   */
  experimentId?: string
}


/**
 * Correction from the founder's own logged tests of this idea: one log-odds shift on the
 * trial-to-use rate, fitted so the model's prediction moves by the observed/predicted factor.
 */
export interface Correction {
  /** Log-odds added to the `adopt` transition. */
  adoptShift: number
  /** Median observed ÷ predicted across the tests, clamped to 0.25–4. */
  factor: number
  /** Number of measured tests behind the factor. */
  tests: number
  /**
   * Factor the run's own day-14 median actually moved by. The simulation moves in steps
   * of whole profiles, so this can differ from `factor`; the UI shows both when it does.
   */
  reached?: number
}

/** Smallest, median and largest per-seed value. A range of model variation, not a confidence interval. */
export interface SeedRange {
  n: number
  min: number
  median: number
  max: number
}

/** Reduced, privacy-safe cohort priors produced in the browser from customer JSON. */
export interface CohortPriors {
  rowCount: number
  /** Initial share per state (sums to 1). */
  stateShares: Record<State, number>
  /** 3-way joint cells that passed n>=5: status × activity band × feature band. */
  joint3: Array<{ status: State; activity: ActivityBand; features: FeatureBand; count: number }>
  suppressedRows: number
}

export type ActivityBand = '0' | '1-7' | '8-15' | '16-30'
export type FeatureBand = '0' | '1-2' | '3+'

export interface RunConfig {
  mode: RunMode
  depth: DepthTier
  seeds: number
  profiles: number
  days: number
  baseSeed: number
  /** Driver id -> sensitivity multiplier (0 = neutralised, 1 = default, 2 = doubled). */
  sensitivity: Record<string, number>
  priors?: CohortPriors
  /** Structured market inputs from the brief. Missing means the neutral defaults. */
  market?: MarketInputs
  /** AI-assisted per-segment log-odds adjustments, bounded to ±1. Applied as fixed inputs so runs stay reproducible. */
  segmentAdjust?: SegmentAdjust
  /** Correction fitted from the founder's logged tests. Missing means the hand-set rates. */
  correction?: Correction
}

export type SegmentAdjust = Partial<Record<Segment, Partial<Record<Transition, number>>>>

export interface ProfileTraits {
  id: string
  segment: Segment
  need: number
  priceSensitivity: number
  trustNeed: number
  connectedness: number
  engagement: number
}

export const SEGMENTS = ['Core Urban', 'Power User', 'Budget', 'Late Majority'] as const
export type Segment = (typeof SEGMENTS)[number]

export interface TransitionLog {
  day: number
  from: State
  to: State
  /** Positive / friction peer signals present when the move happened. */
  peers: { positive: number; friction: number }
}

export interface ProfileRecord extends ProfileTraits {
  initial: State
  final: State
  log: TransitionLog[]
  /**
   * The 6 contacts whose states feed this profile's word of mouth, in network order. A contact
   * can appear twice, and counts twice, as in the simulation. Missing on runs saved before it existed.
   */
  contacts?: string[]
}

export interface ContagionEvent {
  day: number
  profileId: string
  kind: 'positive' | 'friction'
  to: State
  signals: number
}

export interface SingleRun {
  seed: number
  /** counts[day][stateIndex], day 0 is the initial state. */
  counts: number[][]
  conversions: number[]
  churn: number[]
  womMoves: number[]
  /** Two-sided marketplaces only: providers signed up, per day. */
  providers?: number[]
  /** Per segment on the last day: profiles, active (using or paying) and active at the start. */
  segments: Record<Segment, { n: number; active: number; initialActive: number }>
  profiles?: ProfileRecord[]
  events?: ContagionEvent[]
}

export interface DayPoint {
  day: number
  p10: number
  p50: number
  p90: number
  conversions: number
  churn: number
  netFlowMA: number
  shares: Record<State, number>
  /**
   * Conversion among reached profiles: (using + paying) / (everyone not unaware).
   * This matches a real test, where you count conversions among the people you exposed.
   */
  reached: { p10: number; p50: number; p90: number }
  /** Two-sided marketplaces only: mean providers signed up across seeds. */
  providers?: number
}

export interface DriverImpact {
  id: string
  label: string
  /** Change in P50 day-N active share when this driver is neutralised (driver contribution). */
  impact: number
  sensitivity: number
}

export interface CohortRow {
  segment: Segment
  /** Mean profiles per seed in this segment. */
  profiles: number
  /** Median day-30 active share across seeds. */
  activeShare: number
  /** Lowest and highest per-seed active share. */
  low: number
  high: number
  /** Change in active share since day 0. */
  delta: number
}

export interface EnsembleResult {
  config: Omit<RunConfig, 'priors'> & { hasPriors: boolean }
  series: DayPoint[]
  final: { p10: number; p50: number; p90: number; day7: number; slope: number }
  drivers: DriverImpact[]
  cohorts: CohortRow[]
  profiles: ProfileRecord[]
  events: ContagionEvent[]
  markers: Array<{ day: number; kind: 'S' | 'W'; label: string }>
  verdict: { action: Verdict; reason: string }
  /**
   * AI-Assisted runs only: the same setup with the AI adjustments removed.
   * Shown next to the AI result so the AI's share of the number is visible.
   */
  baseline?: { p10: number; p50: number; p90: number; action: Verdict; pairs: SeedRange }
  /**
   * Day-30 active share when the hand-set daily rates are redrawn within ±uncertainty log-odds, and how
   * many draws give each action. Missing on runs saved before it existed.
   */
  assumptionRange?: { p10: number; p50: number; p90: number; draws: number; uncertainty: number; actions: Partial<Record<Verdict, number>> }
  /**
   * Each hand-set daily rate moved on its own by ±uncertainty, on the main run's seeds: the day-30 P50
   * and action at each end. Feeds the risk register. Missing on runs saved before it existed.
   */
  rateSwing?: { rate: Transition; low: { p50: number; action: Verdict }; high: { p50: number; action: Verdict } }[]
  /** What would change the action. Missing on runs saved before it existed. */
  changes?: ActionChanges
}

/** Pass marks for the real test, frozen when a run is published. */
export interface PassRule {
  people: number
  days: number
  goAt: number
  stopBelow: number
  /** Who set the marks: the founder, break-even from the founder's cost and price, or the model's range. */
  source: 'founder' | 'breakeven' | 'model'
  /**
   * Days before the end of the test on which an early look is allowed, frozen at publish so they
   * can't be picked after seeing the numbers. Rules published before check-ins existed have none.
   */
  checkIns?: number[]
}

export interface OutcomeRecord {
  loggedAt: string
  /** Measured counts go into the calibration ledger. Estimated ones are shown but not scored. */
  quality?: 'measured' | 'estimated'
  /**
   * Set when the count is people who only said they would use or pay, not people who did. Saved as
   * an estimate: stated intent overstates what people do, so it is never scored.
   */
  stated?: boolean
  /** An early look on one of the rule's check-in days. Never graded or scored, so the same people aren't counted twice when the full result comes in. */
  checkIn?: boolean
  /**
   * A daily count during the test, on a day before the last one that is not a check-in day. Drawn
   * against the prediction day by day; never graded, scored or used for the correction, because looking
   * every day and acting on it would let luck decide. One per day: a new count for the day replaces it.
   */
  progress?: boolean
  /** Grade against the run's frozen pass rule. */
  grade?: 'GO' | 'FIX' | 'STOP'
  cohort: string
  offer: string
  price: string
  exposed: number
  converted: number
  windowDays: number
  /**
   * Whole days from publishing to logging, kept when that was shorter than `windowDays` and the
   * founder saved anyway. Missing means enough time had passed, or the result predates this check.
   */
  daysSincePublish?: number
  predicted: number
  brier: number
  logLoss: number
  covered: boolean
  /** Optional four-question price survey from the same test: the acceptable range people stated. */
  priceSurvey?: { responses: number; lower: number; upper: number; /** Currency of the stated prices. Missing on older results, which were USD. */ currency?: string }
  /**
   * What the founder decided after this result. Recorded so we can later check whether
   * decisions that followed the grade worked out better than ones that didn't.
   */
  decision?: OutcomeDecision
}

export type DecisionChoice = 'continue' | 'change' | 'stop'
export interface OutcomeDecision {
  choice: DecisionChoice
  /** Optional one-line reason, in the founder's words. */
  note?: string
  decidedAt: string
}

/** One input changed, and the action the same seeds give with it. */
export interface ActionLever {
  input: 'price' | 'channel' | 'switching' | 'trust' | 'pain'
  /** The changed value in plain words, such as "S$10/month" or "Communities". */
  to: string
  action: Verdict
  p50: number
}

/** What would move the run to a different action. */
export interface ActionChanges {
  /** How far the result is from each threshold that would change the action, in plain words. */
  thresholds: string[]
  /** Single-input changes that give a different action on the same seeds. */
  levers: ActionLever[]
  /**
   * The best single change of each kind founders can act on (price, channel, easier switching,
   * less trust worry, people for whom it is urgent), best first, with its day-30 active share.
   * Runs saved before this existed have none.
   */
  options?: Array<ActionLever & { what: string }>
  /** Day-30 active of the unchanged inputs on the same base runs the options were tried on, to read each option's gain. */
  base?: number
  /**
   * The founder's judgement answers (who pays, how often, how painful, how hard to switch) each set to
   * every other value on the same seeds, so a write-up can say which guess the result hangs on.
   * Runs saved before this existed have none.
   */
  swings?: InputSwing[]
}

/** One judgement answer changed, with the action and day-30 active the same seeds give. */
export interface InputSwing {
  input: 'buyer' | 'frequency' | 'pain' | 'switching'
  /** Both values in the words the form uses, such as "Small biz" and "Enterprise". */
  from: string
  to: string
  action: Verdict
  p50: number
}

export interface Citation {
  url: string
  title: string
  snippet: string
  source: 'firecrawl' | 'openai_search' | 'wikimedia' | 'manual'
  retrievedAt: string
}

/** Drivers that market evidence may suggest a new strength for. */
export const EVIDENCE_DRIVERS = ['workaround_gap', 'price_friction', 'trust_blocker', 'switching_cost', 'trigger_events', 'competitor_pressure'] as const
export type EvidenceDriver = (typeof EVIDENCE_DRIVERS)[number]

/** One input change backed by a quote. Each kind maps to an input the founder can already see and edit. */
export type EvidenceSuggestion =
  | { target: 'currentSpend'; value: number; note: string }
  | { target: 'trustRisk'; value: boolean; note: string }
  | { target: 'frequency'; value: 'daily' | 'weekly' | 'monthly' | 'rarely'; note: string }
  | { target: 'sensitivity'; driver: EvidenceDriver; value: number; note: string }

export interface EvidenceFact {
  id: string
  kind: 'price' | 'complaint' | 'competitor' | 'demand' | 'other'
  claim: string
  /** Exact words from the source. The server drops any fact whose quote it cannot find in the source text. */
  quote: string
  url: string
  title: string
  suggestion?: EvidenceSuggestion
  /** Whether the fact makes the idea look more or less likely to work, as read by the model. */
  stance?: 'supports' | 'contradicts' | 'neutral'
  status: 'pending' | 'accepted' | 'rejected'
  /** The input value before this fact was accepted, so it can be undone. */
  previous?: number | boolean | string | null
  /** Where the fact came from: a web search, or the founder's own interview notes. Missing means web. */
  origin?: 'web' | 'notes'
}

export interface MarketEvidence {
  searchedAt: string
  queries: string[]
  readPages: boolean
  facts: EvidenceFact[]
  /** Facts the model returned that failed the quote check. */
  dropped: number
  /** Search results removed before the model saw them. */
  filtered?: { restricted: number; offTopic: number; injection: number }
  /** When interview notes were last read, and how many of their facts failed the quote check. */
  notesReadAt?: string
  notesDropped?: number
}

export interface SavedRun {
  id: string
  createdAt: string
  brief: Brief
  result: EnsembleResult
  /** Real test results for this prediction, oldest first. */
  outcomes?: OutcomeRecord[]
  /** Runs saved before multiple outcomes existed. Read through `outcomesOf`. */
  outcome?: OutcomeRecord
  /** Pass marks frozen at publish, so they cannot be moved after the result is known. */
  passRule?: PassRule
  /** The run this one was derived from, e.g. by applying a correction. */
  parentId?: string
  /** Runs saved before citations were folded into market evidence. */
  citations?: Citation[]
  evidence?: MarketEvidence
}

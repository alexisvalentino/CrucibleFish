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
}

export interface Shock {
  id: string
  label: string
  fromDay: number
  /** Log-odds adjustments applied from `fromDay` onward. */
  adjust: Partial<Record<Transition, number>>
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
  shock?: Shock
  /** Structured market inputs from the brief. Missing means the neutral defaults. */
  market?: MarketInputs
  /** AI-assisted per-segment log-odds adjustments, bounded to ±1. Applied as fixed inputs so runs stay reproducible. */
  segmentAdjust?: SegmentAdjust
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
  profiles?: ProfileRecord[]
  events?: ContagionEvent[]
}

export interface DayPoint {
  day: number
  p10: number
  p50: number
  p90: number
  branchP50?: number
  conversions: number
  churn: number
  netFlowMA: number
  shares: Record<State, number>
  /**
   * Conversion among reached profiles: (using + paying) / (everyone not unaware).
   * This matches a real test, where you count conversions among the people you exposed.
   */
  reached: { p10: number; p50: number; p90: number }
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
  profiles: number
  activeShare: number
  delta: number
}

export interface EnsembleResult {
  config: Omit<RunConfig, 'priors'> & { hasPriors: boolean }
  series: DayPoint[]
  final: { p10: number; p50: number; p90: number; day7: number; slope: number }
  branch?: { label: string; fromDay: number; finalP50: number; delta: number }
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
  baseline?: { p10: number; p50: number; p90: number; action: Verdict }
}

export interface OutcomeRecord {
  loggedAt: string
  cohort: string
  offer: string
  price: string
  exposed: number
  converted: number
  windowDays: number
  predicted: number
  brier: number
  logLoss: number
  covered: boolean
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
  status: 'pending' | 'accepted' | 'rejected'
  /** The input value before this fact was accepted, so it can be undone. */
  previous?: number | boolean | string | null
}

export interface MarketEvidence {
  searchedAt: string
  queries: string[]
  readPages: boolean
  facts: EvidenceFact[]
  /** Facts the model returned that failed the quote check. */
  dropped: number
}

export interface DecisionsAudit {
  checkedAt: string
  model: string
  checks: Array<{ id: 'recommendation_fit' | 'input_coverage' | 'next_step_clarity' | 'overclaim_guard'; pass: boolean; note: string }>
}

export interface SavedRun {
  id: string
  createdAt: string
  brief: Brief
  result: EnsembleResult
  outcome?: OutcomeRecord
  citations?: Citation[]
  audit?: DecisionsAudit
  evidence?: MarketEvidence
}

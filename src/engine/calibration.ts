import { DEFAULT_MARKET, simMarket, type MarketInputs } from './market'
import type { Brief, DecisionChoice, OutcomeRecord, PassRule, SavedRun } from './types'

const EPS = 1e-6

/** Brier score for a binary-outcome rate: mean of (p - y)^2 over `n` trials with `k` successes. */
export function brierScore(p: number, k: number, n: number): number {
  if (n <= 0) throw new Error('n must be positive')
  return (k * (p - 1) ** 2 + (n - k) * p ** 2) / n
}

/** Mean binary log loss for prediction p against k successes in n trials. */
export function logLoss(p: number, k: number, n: number): number {
  if (n <= 0) throw new Error('n must be positive')
  const q = Math.min(1 - EPS, Math.max(EPS, p))
  return -(k * Math.log(q) + (n - k) * Math.log(1 - q)) / n
}

/** Whether the observed rate fell inside the predicted P10–P90 band. */
export const covered = (observed: number, p10: number, p90: number) => observed >= p10 && observed <= p90

/** All outcomes for a saved run, including the single `outcome` of runs saved before lists existed. */
export const outcomesOf = (r: SavedRun): OutcomeRecord[] => r.outcomes ?? (r.outcome ? [r.outcome] : [])

/** Measured outcomes are scored. Estimated ones are kept for the founder's notes but never enter the ledger. */
export const isMeasured = (o: OutcomeRecord) => (o.quality ?? 'measured') === 'measured'

/**
 * Grade a real result against the frozen pass rule, scaled to the number of people actually exposed.
 * GO at or above the go mark, STOP below the stop mark, FIX in between.
 */
export function gradeOutcome(rule: PassRule, converted: number, exposed: number): 'GO' | 'FIX' | 'STOP' {
  const scale = exposed / rule.people
  if (converted >= rule.goAt * scale) return 'GO'
  if (converted < rule.stopBelow * scale) return 'STOP'
  return 'FIX'
}

export interface LedgerStats {
  n: number
  meanBrier: number
  meanLogLoss: number
  coverage: number
  /** Mean signed error (observed − predicted): positive means the model under-predicts. */
  drift: number
  /** Saved runs with no measured outcome yet, as a share of all saved runs. */
  abstentionRate: number
  /** Estimated outcomes, shown but not scored. */
  estimated: number
}

export function ledgerStats(
  entries: Array<{ predicted: number; observed: number; brier: number; logLoss: number; covered: boolean }>,
  savedRuns: number,
  runsWithOutcome = Math.min(entries.length, savedRuns),
  estimated = 0,
): LedgerStats {
  const n = entries.length
  const mean = (f: (e: (typeof entries)[number]) => number) => (n ? entries.reduce((a, e) => a + f(e), 0) / n : NaN)
  return {
    n,
    meanBrier: mean((e) => e.brier),
    meanLogLoss: mean((e) => e.logLoss),
    coverage: mean((e) => (e.covered ? 1 : 0)),
    drift: mean((e) => e.observed - e.predicted),
    abstentionRate: savedRuns ? (savedRuns - runsWithOutcome) / savedRuns : 0,
    estimated,
  }
}

/** Ledger over every saved run: every measured outcome counts once. */
export function ledgerOf(runs: SavedRun[]): LedgerStats {
  const all = runs.flatMap((r) => outcomesOf(r).map((o) => ({ run: r, o })))
  const measured = all.filter((x) => isMeasured(x.o))
  const withOutcome = new Set(measured.map((x) => x.run.id)).size
  return ledgerStats(
    measured.map(({ o }) => ({ predicted: o.predicted, observed: o.converted / o.exposed, brier: o.brier, logLoss: o.logLoss, covered: o.covered })),
    runs.length,
    withOutcome,
    all.length - measured.length,
  )
}

/* ---------------------------------------------------------------- Correction */

/** Measured tests needed before the model's rates are corrected. Fewer than this is too noisy to act on. */
export const MIN_TESTS_FOR_CORRECTION = 5
/**
 * How far 5 tests may move the model: a 4× cut or a 4× rise, the same distance either way on a log
 * scale. The upper limit used to be 1.5×, which stopped the correction short in 6 of 9 hidden-answer
 * cases (HomeSwarm stayed 21 points low). 5 tests of 40 people are enough to show a 4× gap: 3.8 of
 * 40 expected against 12 observed is far outside the noise. The engine also limits the shift to ±3.
 */
export const FACTOR_RANGE = [0.25, 4] as const

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

const normName = (s: string) => s.trim().toLowerCase()

/**
 * Whether a saved run belongs to the same experiment as `brief`. Two runs that both have an
 * experiment ID match on it, so renaming an idea keeps its tests together and a new idea that
 * reuses a name does not inherit them. Runs saved before IDs existed fall back to the name.
 */
export function sameExperiment(r: SavedRun, brief: Pick<Brief, 'ideaName' | 'experimentId'>): boolean {
  if (r.brief.experimentId && brief.experimentId) return r.brief.experimentId === brief.experimentId
  return normName(r.brief.ideaName) === normName(brief.ideaName)
}

/** The market inputs the rules read, as a stable string. Display-only answers are left out. */
export function marketKey(m: MarketInputs | undefined): string {
  const sorted = (v: unknown): unknown =>
    Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, sorted(x)])) : v
  return JSON.stringify(sorted(simMarket(m ?? DEFAULT_MARKET)))
}

export interface ExperimentTests {
  /** Measured tests of this experiment at the current market inputs. Only these can correct the model. */
  matching: OutcomeRecord[]
  /** Measured tests of this experiment run at other inputs, such as an earlier price. */
  otherInputs: number
}

/** Measured tests for one experiment, split by whether they were run at the current market inputs. */
export function experimentTests(runs: SavedRun[], brief: Pick<Brief, 'ideaName' | 'experimentId' | 'market'>): ExperimentTests {
  const key = marketKey(brief.market)
  const mine = runs.filter((r) => sameExperiment(r, brief))
  const measured = (rs: SavedRun[]) => rs.flatMap(outcomesOf).filter(isMeasured)
  const same = mine.filter((r) => marketKey(r.brief.market) === key)
  return { matching: measured(same), otherInputs: measured(mine).length - measured(same).length }
}

/**
 * Observed ÷ predicted for one experiment at its current market inputs. Returns undefined until
 * there are at least MIN_TESTS_FOR_CORRECTION. The median resists one odd test; the clamp keeps a
 * few tests from moving the model further than they can support. Tests of other experiments, or of
 * this one at a different price, buyer or other modelled input, never count.
 */
export function correctionFactor(runs: SavedRun[], brief: Pick<Brief, 'ideaName' | 'experimentId' | 'market'>): { factor: number; tests: number } | undefined {
  const ratios = experimentTests(runs, brief)
    .matching.filter((o) => o.predicted > 0)
    .map((o) => o.converted / o.exposed / o.predicted)
  if (ratios.length < MIN_TESTS_FOR_CORRECTION) return undefined
  const factor = Math.min(FACTOR_RANGE[1], Math.max(FACTOR_RANGE[0], median(ratios)))
  return { factor, tests: ratios.length }
}

/**
 * The experiment ID to publish `brief` under: its own, else one already used by a saved run with
 * the same name (so ideas published before IDs existed keep their tests), else a new one.
 */
export function experimentIdFor(brief: Brief, runs: SavedRun[], fresh: () => string): string {
  if (brief.experimentId) return brief.experimentId
  const named = runs.filter((r) => r.brief.experimentId && normName(r.brief.ideaName) === normName(brief.ideaName)).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  return named[0]?.brief.experimentId ?? fresh()
}

/* ------------------------------------------------------------------ Decisions */

/** The decision a grade points to: GO → continue, FIX → change something, STOP → stop. */
export const DECISION_FOR_GRADE = { GO: 'continue', FIX: 'change', STOP: 'stop' } as const satisfies Record<NonNullable<OutcomeRecord['grade']>, DecisionChoice>
export const DECISION_LABEL: Record<DecisionChoice, string> = { continue: 'Continue', change: 'Change something', stop: 'Stop' }

export interface DecisionStats {
  /** Measured, graded results with a recorded decision. */
  recorded: number
  /** Of those, how many matched the grade. */
  followed: number
}

/**
 * How often recorded decisions followed the grade. Nothing here says which was right: that needs
 * what happened after the decision, which later tests of the same experiment will show.
 */
export function decisionStats(runs: SavedRun[]): DecisionStats {
  const graded = runs.flatMap(outcomesOf).filter((o) => isMeasured(o) && o.grade && o.decision)
  return { recorded: graded.length, followed: graded.filter((o) => DECISION_FOR_GRADE[o.grade!] === o.decision!.choice).length }
}

/* ------------------------------------------------------------ Export / import */

/** Escape one CSV cell, including cells a spreadsheet would run as a formula. */
export function csvCell(v: unknown): string {
  let s = v === undefined || v === null ? '' : String(v)
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

const CSV_COLUMNS = [
  'runId', 'experimentId', 'idea', 'publishedAt', 'action', 'loggedAt', 'quality', 'cohort', 'offer', 'price',
  'exposed', 'converted', 'windowDays', 'observed', 'predicted', 'inBand', 'brier', 'logLoss', 'grade',
  'priceSurveyLow', 'priceSurveyHigh', 'priceSurveyResponses', 'decision', 'decisionNote', 'decidedAt',
] as const

/** One row per logged outcome, for a spreadsheet. */
export function ledgerCsv(runs: SavedRun[]): string {
  const rows = runs.flatMap((r) =>
    outcomesOf(r).map((o) => [
      r.id, r.brief.experimentId ?? '', r.brief.ideaName, r.createdAt, r.result.verdict.action, o.loggedAt, o.quality ?? 'measured', o.cohort, o.offer, o.price,
      o.exposed, o.converted, o.windowDays, (o.converted / o.exposed).toFixed(4), o.predicted.toFixed(4), o.covered, o.brier.toFixed(4), o.logLoss.toFixed(4), o.grade ?? '',
      o.priceSurvey?.lower ?? '', o.priceSurvey?.upper ?? '', o.priceSurvey?.responses ?? '', o.decision?.choice ?? '', o.decision?.note ?? '', o.decision?.decidedAt ?? '',
    ]),
  )
  return [CSV_COLUMNS.join(','), ...rows.map((r) => r.map(csvCell).join(','))].join('\n')
}

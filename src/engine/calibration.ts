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

/** Whole days from `from` to `to` (ISO times), never negative. A test logged on day 14 shows 14. */
export function daysBetween(from: string, to: string): number {
  const ms = Date.parse(to) - Date.parse(from)
  return Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 86_400_000)) : 0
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

/** z for an 80% interval. Wide enough to flag one-person differences at 40, narrow enough that clear results stay clear. */
const Z80 = 1.2816

/** Wilson score interval for k successes in n trials. */
export function wilson(k: number, n: number, z = Z80): [number, number] {
  const p = k / n
  const d = 1 + (z * z) / n
  const mid = (p + (z * z) / (2 * n)) / d
  const half = (z / d) * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))
  return [Math.max(0, mid - half), Math.min(1, mid + half)]
}

export interface GradeCertainty {
  /** The result's 80% interval reaches across a mark, so the grade could be luck. */
  close: boolean
  /** The mark the result is nearest to. */
  mark: 'go' | 'stop'
  /** Roughly how many people a test at this rate needs before the 80% interval clears that mark. Undefined when it is already clear or would need more than 2,000. */
  peopleNeeded?: number
}

/**
 * Whether a graded result is clear of the marks or within sampling noise of one. At 40 people a
 * 20% rate swings by about ±2.5 people from luck alone, so 7 against a go mark of 8 is not a real
 * difference. The grade stays as recorded; this only says how much to trust it.
 */
export function gradeCertainty(rule: PassRule, converted: number, exposed: number): GradeCertainty {
  const go = rule.goAt / rule.people
  const stop = rule.stopBelow / rule.people
  const p = converted / exposed
  const [lo, hi] = wilson(converted, exposed)
  const straddles = (m: number) => m > 0 && lo < m && hi >= m
  const mark: 'go' | 'stop' = Math.abs(p - go) <= Math.abs(p - stop) || stop <= 0 ? 'go' : 'stop'
  const close = straddles(go) || straddles(stop)
  if (!close) return { close, mark }
  const m = mark === 'go' ? go : stop
  // n with z·√(p(1−p)/n) below the gap to the mark; a 0 or 100% result uses a floor so the estimate stays finite.
  const q = Math.min(0.99, Math.max(0.01, p))
  const gap = Math.abs(p - m)
  const n = gap > 0 ? Math.ceil((Z80 * Z80 * q * (1 - q)) / (gap * gap)) : Infinity
  return { close, mark, ...(n > exposed && n <= 2000 ? { peopleNeeded: n } : {}) }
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

/**
 * Measured tests needed before the model's rates are corrected. One is enough because the factor is
 * shrunk toward 1 by PRIOR_EXPECTED: a single small test moves the model a little, more tests more.
 */
export const MIN_TESTS_FOR_CORRECTION = 1
/**
 * How strongly the model's own rate is trusted, counted in expected conversions. The factor is
 * (observed + PRIOR_EXPECTED) ÷ (expected + PRIOR_EXPECTED), summed over tests: one 40-person test
 * the model expected 8 from, with 2 observed, gives (2 + 4) ÷ (8 + 4) = 0.5 instead of the raw 0.25.
 * Hand-set, about half of one typical 40-person test. On the hidden-answer test (e2e/accuracy) 2, 4
 * and 8 all cut error from 12 to under 6 points after 1 test; 9 cases can't tell them apart.
 */
export const PRIOR_EXPECTED = 4
/**
 * How far the tests may move the model: a 4× cut or a 4× rise, the same distance either way on a log
 * scale. The upper limit used to be 1.5×, which stopped the correction short in 6 of 9 hidden-answer
 * cases (HomeSwarm stayed 21 points low). The engine also limits the shift to ±3.
 */
export const FACTOR_RANGE = [0.25, 4] as const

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
 * Observed ÷ predicted for one experiment, pooled over every measured test and shrunk toward 1.
 *
 * Each test is compared with the prediction made at its own inputs, so the ratio measures how far
 * the model is off for this idea, not the inputs themselves. That lets a test at an earlier price
 * or channel still count after the founder changes them, which a FIX or STOP grade asks them to do.
 * Pooling weights each test by how many conversions the model expected from it, so a 200-person
 * test counts more than a 20-person one. Tests of other experiments never count.
 */
export function correctionFactor(
  runs: SavedRun[],
  brief: Pick<Brief, 'ideaName' | 'experimentId' | 'market'>,
): { factor: number; tests: number; sameInputs: number } | undefined {
  const { matching } = experimentTests(runs, brief)
  const all = runs
    .filter((r) => sameExperiment(r, brief))
    .flatMap((r) => {
      // A test logged against a corrected run was predicted by the corrected model. Undo that
      // correction so every ratio is against the same uncorrected rules the new correction is fitted to.
      const c = r.result.config.correction
      const undo = c ? (c.reached ?? c.factor) : 1
      return outcomesOf(r)
        .filter((o) => isMeasured(o) && o.predicted > 0 && o.exposed > 0)
        .map((o) => ({ converted: o.converted, exposed: o.exposed, predicted: o.predicted / (undo > 0 ? undo : 1) }))
    })
  if (all.length < MIN_TESTS_FOR_CORRECTION) return undefined
  return { factor: pooledFactor(all), tests: all.length, sameInputs: matching.filter((o) => o.predicted > 0).length }
}

/** (observed + prior) ÷ (expected + prior) over the tests, clamped to FACTOR_RANGE. */
export function pooledFactor(tests: Array<Pick<OutcomeRecord, 'converted' | 'exposed' | 'predicted'>>, prior = PRIOR_EXPECTED): number {
  const observed = tests.reduce((a, o) => a + o.converted, 0)
  const expected = tests.reduce((a, o) => a + o.exposed * o.predicted, 0)
  const raw = (observed + prior) / (expected + prior)
  return Math.min(FACTOR_RANGE[1], Math.max(FACTOR_RANGE[0], raw))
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
  'loggedOnDay',
] as const

/** One row per logged outcome, for a spreadsheet. */
export function ledgerCsv(runs: SavedRun[]): string {
  const rows = runs.flatMap((r) =>
    outcomesOf(r).map((o) => [
      r.id, r.brief.experimentId ?? '', r.brief.ideaName, r.createdAt, r.result.verdict.action, o.loggedAt, o.quality ?? 'measured', o.cohort, o.offer, o.price,
      o.exposed, o.converted, o.windowDays, (o.converted / o.exposed).toFixed(4), o.predicted.toFixed(4), o.covered, o.brier.toFixed(4), o.logLoss.toFixed(4), o.grade ?? '',
      o.priceSurvey?.lower ?? '', o.priceSurvey?.upper ?? '', o.priceSurvey?.responses ?? '', o.decision?.choice ?? '', o.decision?.note ?? '', o.decision?.decidedAt ?? '',
      o.daysSincePublish ?? '',
    ]),
  )
  return [CSV_COLUMNS.join(','), ...rows.map((r) => r.map(csvCell).join(','))].join('\n')
}

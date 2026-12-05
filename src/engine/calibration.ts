import type { OutcomeRecord, PassRule, SavedRun } from './types'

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
export const FACTOR_RANGE = [0.25, 1.5] as const

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

const sameIdea = (a: SavedRun, name: string) => a.brief.ideaName.trim().toLowerCase() === name.trim().toLowerCase()

/**
 * Observed ÷ predicted for one idea, from its measured tests. Returns undefined until there are
 * at least MIN_TESTS_FOR_CORRECTION. The median resists one odd test; the clamp keeps a few tests
 * from moving the model further than they can support. Per idea only: tests of other ideas never count.
 */
export function correctionFactor(runs: SavedRun[], ideaName: string): { factor: number; tests: number } | undefined {
  const ratios = runs
    .filter((r) => sameIdea(r, ideaName))
    .flatMap(outcomesOf)
    .filter((o) => isMeasured(o) && o.predicted > 0)
    .map((o) => o.converted / o.exposed / o.predicted)
  if (ratios.length < MIN_TESTS_FOR_CORRECTION) return undefined
  const factor = Math.min(FACTOR_RANGE[1], Math.max(FACTOR_RANGE[0], median(ratios)))
  return { factor, tests: ratios.length }
}

/** Measured tests logged so far for one idea, for "3 of 5 tests" progress. */
export const testsForIdea = (runs: SavedRun[], ideaName: string) =>
  runs.filter((r) => sameIdea(r, ideaName)).flatMap(outcomesOf).filter(isMeasured).length

/* ------------------------------------------------------------ Export / import */

/** Escape one CSV cell, including cells a spreadsheet would run as a formula. */
export function csvCell(v: unknown): string {
  let s = v === undefined || v === null ? '' : String(v)
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

const CSV_COLUMNS = [
  'runId', 'idea', 'publishedAt', 'action', 'loggedAt', 'quality', 'cohort', 'offer', 'price',
  'exposed', 'converted', 'windowDays', 'observed', 'predicted', 'inBand', 'brier', 'logLoss', 'grade',
  'priceSurveyLow', 'priceSurveyHigh', 'priceSurveyResponses',
] as const

/** One row per logged outcome, for a spreadsheet. */
export function ledgerCsv(runs: SavedRun[]): string {
  const rows = runs.flatMap((r) =>
    outcomesOf(r).map((o) => [
      r.id, r.brief.ideaName, r.createdAt, r.result.verdict.action, o.loggedAt, o.quality ?? 'measured', o.cohort, o.offer, o.price,
      o.exposed, o.converted, o.windowDays, (o.converted / o.exposed).toFixed(4), o.predicted.toFixed(4), o.covered, o.brier.toFixed(4), o.logLoss.toFixed(4), o.grade ?? '',
      o.priceSurvey?.lower ?? '', o.priceSurvey?.upper ?? '', o.priceSurvey?.responses ?? '',
    ]),
  )
  return [CSV_COLUMNS.join(','), ...rows.map((r) => r.map(csvCell).join(','))].join('\n')
}

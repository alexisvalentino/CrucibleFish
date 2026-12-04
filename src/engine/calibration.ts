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

export interface LedgerStats {
  n: number
  meanBrier: number
  meanLogLoss: number
  coverage: number
  /** Mean signed error (observed − predicted): positive means the model under-predicts. */
  drift: number
  abstentionRate: number
}

export function ledgerStats(
  entries: Array<{ predicted: number; observed: number; brier: number; logLoss: number; covered: boolean }>,
  savedRuns: number,
): LedgerStats {
  const n = entries.length
  const mean = (f: (e: (typeof entries)[number]) => number) => (n ? entries.reduce((a, e) => a + f(e), 0) / n : NaN)
  return {
    n,
    meanBrier: mean((e) => e.brier),
    meanLogLoss: mean((e) => e.logLoss),
    coverage: mean((e) => (e.covered ? 1 : 0)),
    drift: mean((e) => e.observed - e.predicted),
    abstentionRate: savedRuns ? (savedRuns - n) / savedRuns : 0,
  }
}

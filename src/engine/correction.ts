import { reachedConversion, seedFor, simulateOnce } from './simulate'
import type { Correction, RunConfig } from './types'

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/** Median conversion among reached profiles on `day`, the number Log outcome scores against. */
export function predictedAt(config: RunConfig, day: number): number {
  const d = Math.max(1, Math.min(config.days, day))
  const runs = Array.from({ length: config.seeds }, (_, i) => simulateOnce({ ...config, shock: undefined }, seedFor(config.baseSeed, i)))
  return median(runs.map((r) => reachedConversion(r.counts[d])))
}

/**
 * Find the shift on the trial-to-use rate that moves the prediction by `factor`.
 * Only one rate moves, so the correction stays easy to explain: "your tests convert
 * about half as well as the model assumed, so trial → regular use is lowered".
 * Bisection over log-odds; the prediction rises with the shift, so this converges.
 */
export function fitCorrection(config: RunConfig, factor: number, tests: number, day = 14): Correction {
  const base = { ...config, correction: undefined }
  const start = predictedAt(base, day)
  const target = start * factor
  let lo = -3
  let hi = 3
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2
    const p = predictedAt({ ...base, correction: { adoptShift: mid, factor, tests } }, day)
    if (p < target) lo = mid
    else hi = mid
  }
  return { adoptShift: Math.round(((lo + hi) / 2) * 100) / 100, factor, tests }
}

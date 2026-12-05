import { reachedConversion, seedFor, simulateOnce } from './simulate'
import type { Correction, RunConfig } from './types'

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

const runsAt = (config: RunConfig, day: number) => {
  const d = Math.max(1, Math.min(config.days, day))
  return Array.from({ length: config.seeds }, (_, i) => reachedConversion(simulateOnce({ ...config, shock: undefined }, seedFor(config.baseSeed, i)).counts[d]))
}

/** Median conversion among reached profiles on `day`, the number Log outcome scores against. */
export function predictedAt(config: RunConfig, day: number): number {
  return median(runsAt(config, day))
}

/**
 * Find the shift on the trial-to-use rate that moves the prediction by `factor`.
 * Only one rate moves, so the correction stays easy to explain: "your tests convert
 * about half as well as the model assumed, so trial → regular use is lowered".
 *
 * The fit uses a smooth target: the mean over 12 seeds of 400 profiles. The run's own
 * median moves in whole-profile steps, so bisecting on it can overshoot (asking for ×0.84
 * could land on ×0.68). `reached` records what the run's median actually did.
 */
export function fitCorrection(config: RunConfig, factor: number, tests: number, day = 14): Correction {
  const base = { ...config, correction: undefined }
  const fine = { ...base, seeds: Math.max(base.seeds, 12), profiles: Math.max(base.profiles, 400) }
  const mean = (c: RunConfig) => {
    const xs = runsAt(c, day)
    return xs.reduce((a, b) => a + b, 0) / xs.length
  }
  const start = mean(fine)
  const target = start * factor
  let lo = -3
  let hi = 3
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) / 2
    const p = mean({ ...fine, correction: { adoptShift: mid, factor, tests } })
    if (p < target) lo = mid
    else hi = mid
  }
  const adoptShift = Math.round(((lo + hi) / 2) * 100) / 100
  const before = predictedAt(base, day)
  const after = predictedAt({ ...base, correction: { adoptShift, factor, tests } }, day)
  const reached = before > 0 ? Math.round((after / before) * 100) / 100 : factor
  return { adoptShift, factor, tests, reached }
}

/** "× 0.84", or "× 0.84 (run moved × 0.68)" when the run's median couldn't land on the factor. */
export function correctionLabel(c: Correction) {
  const f = `× ${c.factor.toFixed(2)}`
  return c.reached !== undefined && Math.abs(c.reached - c.factor) >= 0.05 ? `${f} (run moved × ${c.reached.toFixed(2)})` : f
}

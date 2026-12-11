import { mulberry32 } from './rng'
import { decideVerdict, finalOf, RATE_UNCERTAINTY, runSeeds } from './simulate'
import { TRANSITIONS, type EnsembleResult, type RunConfig, type Transition, type Verdict } from './types'

/** Paths through the rate grid. Each path moves every rate once, so it costs one run per rate plus one. */
export const MORRIS_PATHS = 6
/** Grid levels across each rate's ±RATE_UNCERTAINTY margin, and the step between two points of a path. */
const LEVELS = 4
const STEP = LEVELS / (2 * (LEVELS - 1))
/**
 * A rate's effect "depends on the other rates" when its effects spread at least half as wide as their
 * typical size (σ ≥ 0.5 μ*), and the typical size is at least 1 point. Hand-set, like the margin.
 */
export const DEPENDS_RATIO = 0.5
export const DEPENDS_MIN_POINTS = 0.01

export interface MorrisRow {
  rate: Transition
  /** Mean absolute change of day-30 P50 for one step of this rate (μ*), in share points. */
  muStar: number
  /** Spread of those changes (σ). Large next to μ* means the effect depends on where the other rates are. */
  sigma: number
  dependsOnOthers: boolean
}

export interface CombinationCheck {
  paths: number
  /** How many rate settings were run in all. */
  points: number
  /** Log-odds moved by one step of a path. */
  step: number
  /** Actions across every setting, the run's own action included. */
  actions: Partial<Record<Verdict, number>>
  /** The rates, largest typical effect first. */
  rows: MorrisRow[]
}

/**
 * Morris screening of the hand-set daily rates. Each path starts every rate at a random grid level
 * within ±RATE_UNCERTAINTY log-odds, then moves them one at a time in a random order, so each move is
 * measured with the other rates somewhere else in their margins. A rate whose effect stays the same
 * across paths acts on its own; one whose effect changes a lot works through combinations, which the
 * one-at-a-time register can miss. Same seeds at every point, so differences come from the rates and
 * not luck. Reproducible from the base seed. Changes nothing about the run.
 */
export function combinationCheck(config: RunConfig, drivers: EnsembleResult['drivers'], paths = MORRIS_PATHS): CombinationCheck {
  const rand = mulberry32((config.baseSeed ^ 0x3011) >>> 0)
  const k = TRANSITIONS.length
  const effects: number[][] = TRANSITIONS.map(() => [])
  const actions: Partial<Record<Verdict, number>> = {}
  const at = (x: number[]) => {
    const shift = Object.fromEntries(TRANSITIONS.map((t, i) => [t, (2 * x[i] - 1) * RATE_UNCERTAINTY])) as Record<Transition, number>
    const f = finalOf(runSeeds(config, false, shift), config)
    const action = decideVerdict(f, drivers).action
    actions[action] = (actions[action] ?? 0) + 1
    return f.p50
  }
  for (let p = 0; p < paths; p++) {
    const x = TRANSITIONS.map(() => Math.floor(rand() * LEVELS) / (LEVELS - 1))
    const order = TRANSITIONS.map((_, i) => i)
    for (let i = k - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1))
      ;[order[i], order[j]] = [order[j], order[i]]
    }
    let y = at(x)
    for (const i of order) {
      // Step up from the lower half of the grid and down from the upper half, so every point stays in the margin.
      const d = x[i] + STEP <= 1 + 1e-9 ? STEP : -STEP
      x[i] += d
      const next = at(x)
      // Signed so an effect that changes direction between paths shows up as spread, not as zero.
      effects[i].push(d > 0 ? next - y : y - next)
      y = next
    }
  }
  const rows = TRANSITIONS.map((rate, i): MorrisRow => {
    const e = effects[i]
    const muStar = e.reduce((s, v) => s + Math.abs(v), 0) / e.length
    const mu = e.reduce((s, v) => s + v, 0) / e.length
    const sigma = e.length > 1 ? Math.sqrt(e.reduce((s, v) => s + (v - mu) ** 2, 0) / (e.length - 1)) : 0
    return { rate, muStar, sigma, dependsOnOthers: muStar >= DEPENDS_MIN_POINTS && sigma >= DEPENDS_RATIO * muStar }
  }).sort((a, b) => b.muStar - a.muStar)
  return { paths, points: paths * (k + 1), step: STEP * 2 * RATE_UNCERTAINTY, actions, rows }
}

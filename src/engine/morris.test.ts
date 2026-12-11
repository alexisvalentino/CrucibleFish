import { describe, expect, it } from 'vitest'
import { defaultSensitivity } from './drivers'
import { DEFAULT_MARKET } from './market'
import { combinationCheck, DEPENDS_MIN_POINTS, DEPENDS_RATIO, MORRIS_PATHS } from './morris'
import { RATE_UNCERTAINTY, runEnsemble } from './simulate'
import { TRANSITIONS, type RunConfig } from './types'

const cfg: RunConfig = { mode: 'rule', depth: 10, seeds: 5, profiles: 100, days: 30, baseSeed: 42, sensitivity: defaultSensitivity(), market: DEFAULT_MARKET }
const r = runEnsemble(cfg)

describe('combination check (Morris screening)', () => {
  const c = combinationCheck(cfg, r.drivers)
  it('moves every rate once per path, inside its margin, and counts every setting', () => {
    expect(c.paths).toBe(MORRIS_PATHS)
    expect(c.points).toBe(MORRIS_PATHS * (TRANSITIONS.length + 1))
    expect(Object.values(c.actions).reduce((s, v) => s + (v ?? 0), 0)).toBe(c.points)
    expect(c.rows.map((x) => x.rate).sort()).toEqual([...TRANSITIONS].sort())
    // One step is two thirds of the full ±margin on a 4-level grid.
    expect(c.step).toBeCloseTo((4 / 6) * 2 * RATE_UNCERTAINTY, 9)
  })
  it('ranks rates by typical effect and flags the ones that depend on the others', () => {
    c.rows.slice(1).forEach((x, i) => expect(x.muStar).toBeLessThanOrEqual(c.rows[i].muStar))
    for (const x of c.rows) {
      expect(x.muStar).toBeGreaterThanOrEqual(0)
      expect(x.sigma).toBeGreaterThanOrEqual(0)
      expect(x.dependsOnOthers).toBe(x.muStar >= DEPENDS_MIN_POINTS && x.sigma >= DEPENDS_RATIO * x.muStar)
    }
    // The funnel's first steps move day-30 active on this idea.
    expect(c.rows[0].muStar).toBeGreaterThan(0.005)
  })
  it('is reproducible and leaves the run alone', () => {
    const before = JSON.stringify(r.final)
    expect(combinationCheck(cfg, r.drivers)).toEqual(c)
    expect(JSON.stringify(r.final)).toBe(before)
    expect(combinationCheck({ ...cfg, baseSeed: 7 }, r.drivers).rows).not.toEqual(c.rows)
  })
})

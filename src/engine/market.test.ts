import { describe, expect, it } from 'vitest'
import { defaultSensitivity } from './drivers'
import { BASE_SEED, DEFAULT_MARKET, marketOffsets, type MarketInputs } from './market'
import { runEnsemble } from './simulate'
import type { RunConfig } from './types'

const cfg = (market?: MarketInputs): RunConfig => ({
  mode: 'rule',
  depth: 10,
  seeds: 5,
  profiles: 100,
  days: 30,
  baseSeed: BASE_SEED,
  sensitivity: defaultSensitivity(),
  market,
})
const p50 = (m?: MarketInputs) => runEnsemble(cfg(m)).final.p50
const paying = (m?: MarketInputs) => runEnsemble(cfg(m)).series.at(-1)!.shares.paying

describe('market inputs', () => {
  it('defaults are neutral', () => {
    expect(Object.values(marketOffsets(DEFAULT_MARKET)).every((v) => v === 0)).toBe(true)
    expect(p50(DEFAULT_MARKET)).toBe(p50(undefined))
  })

  it('an expensive, rarely needed product scores far below a cheap daily one', () => {
    const good = p50({ buyer: 'consumer', pricePerMonth: 8, frequency: 'daily', trustRisk: false })
    const bad = p50({ buyer: 'consumer', pricePerMonth: 400, frequency: 'rarely', trustRisk: false })
    expect(good - bad).toBeGreaterThan(0.1)
  })

  it('each input moves the result in the expected direction', () => {
    const base = DEFAULT_MARKET
    expect(paying({ ...base, pricePerMonth: 80 })).toBeLessThan(paying(base))
    expect(p50({ ...base, frequency: 'rarely' })).toBeLessThan(p50(base))
    expect(p50({ ...base, frequency: 'daily' })).toBeGreaterThan(p50(base))
    expect(p50({ ...base, trustRisk: true })).toBeLessThan(p50(base))
    expect(paying({ ...base, pricePerMonth: 0 })).toBeLessThan(0.01)
  })

  it('price is judged against the buyer type', () => {
    // $500/month is extreme for a consumer but normal for enterprise.
    const consumer = marketOffsets({ ...DEFAULT_MARKET, buyer: 'consumer', pricePerMonth: 500 }).pay!
    const enterprise = marketOffsets({ ...DEFAULT_MARKET, buyer: 'enterprise', pricePerMonth: 500 }).pay ?? 0
    expect(consumer).toBeLessThan(enterprise - 1)
  })

  it('offsets stay bounded for extreme inputs', () => {
    for (const v of Object.values(marketOffsets({ buyer: 'developer', pricePerMonth: 100_000, frequency: 'rarely', trustRisk: true }))) {
      expect(v).toBeGreaterThanOrEqual(-4)
      expect(v).toBeLessThanOrEqual(1.5)
    }
  })

  it('reached conversion is between 0 and 1 and at least the active share', () => {
    const r = runEnsemble(cfg(DEFAULT_MARKET))
    for (const d of r.series) {
      expect(d.reached.p50).toBeGreaterThanOrEqual(0)
      expect(d.reached.p50).toBeLessThanOrEqual(1)
      expect(d.reached.p10).toBeLessThanOrEqual(d.reached.p90)
    }
    expect(r.series.at(-1)!.reached.p50).toBeGreaterThanOrEqual(r.final.p50)
  })

  it('an AI-assisted run carries the rules-only baseline for the same setup', () => {
    const rules = runEnsemble(cfg(DEFAULT_MARKET))
    expect(rules.baseline).toBeUndefined()
    const up = { aware: 0.8, try: 0.8, adopt: 0.8 }
    const ai = runEnsemble({ ...cfg(DEFAULT_MARKET), mode: 'ai', segmentAdjust: { 'Core Urban': up, 'Power User': up, Budget: up, 'Late Majority': up } })
    // The baseline equals the plain rules run exactly, so the gap is the AI's effect alone.
    expect(ai.baseline!.p50).toBe(rules.final.p50)
    expect(ai.baseline!.p10).toBe(rules.final.p10)
    expect(ai.baseline!.action).toBe(rules.verdict.action)
    expect(ai.final.p50).toBeGreaterThan(ai.baseline!.p50)
    // All-zero adjustments are not an AI change, so no baseline is attached.
    expect(runEnsemble({ ...cfg(DEFAULT_MARKET), mode: 'ai', segmentAdjust: { Budget: { aware: 0 } } }).baseline).toBeUndefined()
  })
})

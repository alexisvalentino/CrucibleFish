import { describe, expect, it } from 'vitest'
import { plan, VERDICT_PLAIN } from './advice'
import { defaultSensitivity, DRIVERS } from './drivers'
import { BASE_SEED } from './market'
import { runEnsemble } from './simulate'
import { SAMPLE_BRIEF } from '@/hooks/use-workbench'

const r = runEnsemble({ mode: 'rule', depth: 15, seeds: 5, profiles: 100, days: 30, baseSeed: BASE_SEED, sensitivity: defaultSensitivity(), market: SAMPLE_BRIEF.market })

describe('plain-language plan', () => {
  it('has wording for every verdict and every driver', () => {
    expect(Object.keys(VERDICT_PLAIN)).toHaveLength(5)
    for (const d of DRIVERS) {
      const p = plan(SAMPLE_BRIEF, { ...r, drivers: [{ id: d.id, label: d.label, impact: -0.05, sensitivity: 1 }] })
      expect(p.blocks[0].fix).not.toMatch(/Look for a cheap way/)
    }
  })

  it('uses the same number Log outcome scores against for its pass marks', () => {
    const p = plan(SAMPLE_BRIEF, r)
    const d14 = r.series[14].reached
    expect(p.test.goAt).toBe(Math.max(1, Math.round(d14.p50 * 40)))
    expect(p.test.stopBelow).toBeLessThanOrEqual(p.test.goAt)
    expect(p.test.steps.at(-1)).toMatch(/Log outcome \(people exposed 40, window 14 days\)/)
  })

  it('lists helpers and blockers in order, with a fix for each blocker', () => {
    const p = plan(SAMPLE_BRIEF, r)
    expect(p.works.every((w) => w.points > 0)).toBe(true)
    expect(p.blocks.every((b) => b.points < 0 && b.fix)).toBe(true)
    if (p.blocks.length === 2) expect(p.blocks[0].points).toBeLessThanOrEqual(p.blocks[1].points)
  })

  it('flags a price far above what customers pay today', () => {
    const brief = { ...SAMPLE_BRIEF, market: { ...SAMPLE_BRIEF.market!, pricePerMonth: 900, currentSpend: 300 } }
    expect(plan(brief, r).priceNote).toMatch(/3\.0× what these customers pay today/)
    expect(plan({ ...brief, market: { ...brief.market, pricePerMonth: 300 } }, r).priceNote).toBeUndefined()
  })
})

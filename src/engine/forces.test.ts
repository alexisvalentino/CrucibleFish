import { describe, expect, it } from 'vitest'
import { DRIVERS, defaultSensitivity } from './drivers'
import { FORCE_OF, forcesOf } from './forces'
import { plan } from './advice'
import { runSummary } from './summary'
import { BASE_SEED } from './market'
import { runEnsemble } from './simulate'
import { SAMPLE_BRIEF } from '@/hooks/use-workbench'
import type { DriverImpact } from './types'

const d = (id: string, impact: number): DriverImpact => ({ id, label: DRIVERS.find((x) => x.id === id)!.label, impact, sensitivity: 1 })

describe('four forces', () => {
  it('maps only real driver ids', () => {
    for (const id of Object.keys(FORCE_OF)) expect(DRIVERS.some((x) => x.id === id)).toBe(true)
  })

  it('adds up driver effects per force and names the biggest one holding people back', () => {
    const f = forcesOf([d('workaround_gap', 0.06), d('core_value', 0.04), d('trust_blocker', -0.08), d('price_friction', -0.03), d('switching_cost', -0.02), d('channel_reach', 0.05)])!
    expect(f.rows.map((r) => r.force)).toEqual(['push', 'pull', 'anxiety', 'habit'])
    expect(f.rows[2].points).toBeCloseTo(-11, 9)
    expect(f.rows[2].drivers).toEqual(['Trust Blocker', 'Price Friction'])
    expect(f.forward).toBeCloseTo(10, 9)
    expect(f.back).toBeCloseTo(-13, 9)
    // Channel reach is not one of the four forces, so it is left out.
    expect(f.rows.flatMap((r) => r.drivers)).not.toContain('Channel Reach')
    expect(f.sentence).toBe('What holds people back outweighs the reasons to switch (+10.0 against −13.0 points on day-30 active). The biggest thing holding them back is anxiety about trying yours (trust blocker most).')
  })

  it('says when the reasons to switch win, and returns nothing with no grouped drivers', () => {
    expect(forcesOf([d('workaround_gap', 0.1), d('switching_cost', -0.02)])!.sentence).toMatch(/^The reasons to switch outweigh.*habit with today’s option \(switching cost most\)\.$/)
    expect(forcesOf([d('channel_reach', 0.05)])).toBeUndefined()
  })

  it('appears in the plan and the report summary of a real run', () => {
    const r = runEnsemble({ mode: 'rule', depth: 10, seeds: 5, profiles: 100, days: 30, baseSeed: BASE_SEED, sensitivity: defaultSensitivity(), market: SAMPLE_BRIEF.market })
    const p = plan(SAMPLE_BRIEF, r)
    expect(p.forces?.sentence).toBeTruthy()
    expect(runSummary(SAMPLE_BRIEF, r).happened).toContain(p.forces!.sentence)
    expect(p.test.steps.find((s) => s.startsWith('On day 14'))).toMatch(/not what they said they would do/)
  })
})

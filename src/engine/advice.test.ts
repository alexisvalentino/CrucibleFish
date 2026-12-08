import { describe, expect, it } from 'vitest'
import { audienceOf, driverText, MAX_TEST_PEOPLE, peopleForReadableTest, plan, testSize, VERDICT_ORDER, VERDICT_PLAIN, VERDICT_WHEN } from './advice'
import { defaultSensitivity, DRIVERS } from './drivers'
import { BASE_SEED } from './market'
import { runEnsemble } from './simulate'
import { SAMPLE_BRIEF } from '@/hooks/use-workbench'

const r = runEnsemble({ mode: 'rule', depth: 15, seeds: 5, profiles: 100, days: 30, baseSeed: BASE_SEED, sensitivity: defaultSensitivity(), market: SAMPLE_BRIEF.market })

describe('plain-language plan', () => {
  it('has wording for every verdict and every driver', () => {
    expect(Object.keys(VERDICT_PLAIN)).toHaveLength(5)
    expect([...VERDICT_ORDER].sort()).toEqual(Object.keys(VERDICT_WHEN).sort())
    expect([...VERDICT_ORDER].sort()).toEqual(Object.keys(VERDICT_PLAIN).sort())
    for (const d of DRIVERS) {
      const p = plan(SAMPLE_BRIEF, { ...r, drivers: [{ id: d.id, label: d.label, impact: -0.05, sensitivity: 1 }] })
      expect(p.blocks[0].fix).not.toMatch(/Look for a cheap way/)
    }
  })

  it('explains each action with the thresholds the verdict rules use', () => {
    expect(VERDICT_WHEN.PROTOTYPE).toMatch(/^25% or more/)
    expect(VERDICT_WHEN.TRIM).toBe('Fewer than 10% are active on day 30.')
    expect(VERDICT_WHEN['TEST FIRST']).toMatch(/more than 16 points apart/)
    expect(VERDICT_WHEN['WAIT BEFORE PIVOT']).toMatch(/Between 10% and 25%.*2\.8 points a week/)
  })

  it('uses the same number Log outcome scores against for its pass marks', () => {
    const p = plan(SAMPLE_BRIEF, r)
    const d14 = r.series[14].reached
    expect(p.test.goAt).toBe(Math.max(1, Math.round(d14.p50 * p.test.people)))
    expect(p.test.stopBelow).toBeLessThanOrEqual(p.test.goAt)
    expect(p.test.steps[0]).toMatch(new RegExp(`^Find ${p.test.people} people`))
    expect(p.test.steps.at(-1)).toMatch(new RegExp(`Log outcome \\(people exposed ${p.test.people}, window 14 days\\)`))
  })

  it('lists helpers and blockers in order, with a fix for each blocker', () => {
    const p = plan(SAMPLE_BRIEF, r)
    expect(p.works.every((w) => w.points > 0)).toBe(true)
    expect(p.blocks.every((b) => b.points < 0 && b.fix)).toBe(true)
    if (p.blocks.length === 2) expect(p.blocks[0].points).toBeLessThanOrEqual(p.blocks[1].points)
  })

  it('sizes the test so the go mark can be read, and says why', () => {
    // Day-14 conversion among people reached at 2.5%: at 40 people the go mark would be 1.
    const low = { ...r, series: r.series.map((d) => (d.day === 14 ? { ...d, reached: { p10: 0.01, p50: 0.025, p90: 0.04 } } : d)) }
    const p = plan(SAMPLE_BRIEF, low)
    expect(p.test.people).toBe(200)
    expect(p.test.goAt).toBe(5)
    expect(p.sizeNote).toBeUndefined()
    expect(p.sizeReason).toBe("The test uses 200 people, not 40: at the model's expected rate (2.5% by day 14), 40 people would give a go mark of only 1, which a person or two more or less can flip. 200 gives a go mark of 5 or more.")
    // A common result keeps the smallest test, with no note.
    const high = { ...r, series: r.series.map((d) => (d.day === 14 ? { ...d, reached: { p10: 0.2, p50: 0.3, p90: 0.4 } } : d)) }
    expect(plan(SAMPLE_BRIEF, high).test.people).toBe(40)
    expect(plan(SAMPLE_BRIEF, high).sizeReason).toBeUndefined()
    // Break-even sizes the test when the founder gave a cost, and the note says what reaching them costs.
    const be = plan({ ...SAMPLE_BRIEF, economics: { costPerPerson: 3, monthsKept: 6 } }, high)
    expect(testSize({ ...SAMPLE_BRIEF, economics: { costPerPerson: 3, monthsKept: 6 } }, high)).toBe(be.test.people)
    expect(be.test.source).toBe('breakeven')
    expect(be.test.goAt).toBeGreaterThanOrEqual(5)
    if (be.test.people > 40) expect(be.sizeReason).toMatch(/^The test uses \d+ people, not 40: at break-even \([\d.]+% must pay\).*Reaching them costs about \$[\d,]+ at \$3 each\.$/)
    // The founder's own marks keep the size they were set at: 40 when older rules didn't store one.
    expect(plan({ ...SAMPLE_BRIEF, passRule: { goAt: 2, stopBelow: 1 } }, low).test.people).toBe(40)
    expect(plan({ ...SAMPLE_BRIEF, passRule: { goAt: 6, stopBelow: 3, people: 200 } }, low).test).toMatchObject({ people: 200, goAt: 6, source: 'founder' })
    expect(peopleForReadableTest(0.025)).toBe(200)
    expect(peopleForReadableTest(0.016)).toBe(320)
    // Too rare to fix with a bigger test.
    expect(peopleForReadableTest(0.001)).toBeUndefined()
    // Even the largest test is too small: it stops at MAX_TEST_PEOPLE and the note says to change the offer.
    const rare = plan(SAMPLE_BRIEF, { ...low, series: low.series.map((d) => (d.day === 14 ? { ...d, reached: { p10: 0, p50: 0.001, p90: 0.01 } } : d)) })
    expect(rare.test.people).toBe(MAX_TEST_PEOPLE)
    expect(rare.sizeNote).toMatch(/^A go mark of 1 of 400 is too small to read.*Even 2,000 people/)
    expect(rare.sizeReason).toMatch(/That is the most the plan suggests for a first test\./)
    // The founder's own mark of 2 gets the note without the break-even hint; a mark of 3 gets none.
    expect(plan({ ...SAMPLE_BRIEF, passRule: { goAt: 2, stopBelow: 1 } }, low).sizeNote).not.toMatch(/break-even/)
    expect(plan({ ...SAMPLE_BRIEF, passRule: { goAt: 3, stopBelow: 1 } }, low).sizeNote).toBeUndefined()
  })

  it('words the advice for who pays, without changing the drivers', () => {
    expect(driverText('onboarding_friction', 'Onboarding Friction').fix).toMatch(/^Cut the first use/)
    expect(driverText('onboarding_friction', 'Onboarding Friction', 'developer').fix).toMatch(/one command or one copy-paste/)
    expect(driverText('switching_cost', 'Switching Cost', 'developer').fix).not.toMatch(/booking/)
    // A line with no buyer version keeps the base text, and its helps/hurts stay when only the fix changes.
    expect(driverText('core_value', 'Core Value', 'developer')).toEqual(driverText('core_value', 'Core Value'))
    expect(driverText('switching_cost', 'Switching Cost', 'developer').hurts).toBe(driverText('switching_cost', 'Switching Cost').hurts)
    const dev = { ...SAMPLE_BRIEF, market: { ...SAMPLE_BRIEF.market!, buyer: 'developer' as const } }
    const p = plan(dev, r)
    expect(p.test.steps[1]).toMatch(/^Offer it at .*developers judge it by running it/)
    expect(p.blocks.map((b) => b.fix)).toEqual(p.blocks.map((b) => driverText(r.drivers.find((d) => d.label === b.label)!.id, b.label, 'developer').fix))
    expect(plan({ ...SAMPLE_BRIEF, market: { ...SAMPLE_BRIEF.market!, buyer: 'enterprise' as const } }, r).test.steps[1]).toMatch(/^Offer a pilot/)
  })

  it('words consumer advice as an in-person service or an app, from the answers and offer text', () => {
    const app = { ...SAMPLE_BRIEF, coreOffer: 'A budgeting app that sorts your spending automatically', targetUsers: 'Young professionals', market: { ...SAMPLE_BRIEF.market!, trustRisk: false, trustKinds: [] } }
    expect(audienceOf(SAMPLE_BRIEF)).toBe('consumer') // background-checked providers, booking
    expect(audienceOf(app)).toBe('consumer_app')
    expect(audienceOf({ ...app, market: { ...app.market, trustKinds: ['home' as const] } })).toBe('consumer')
    expect(audienceOf({ ...app, market: { ...app.market, supply: { needed: 10, atStart: 2, readiness: 'some' as const } } })).toBe('consumer')
    expect(audienceOf({ ...app, market: { ...app.market, buyer: 'developer' as const } })).toBe('developer')
    expect(driverText('trust_blocker', 'Trust Blocker', 'consumer_app').fix).not.toMatch(/background checks|supervised/)
    expect(driverText('trust_blocker', 'Trust Blocker', 'consumer').fix).toMatch(/supervised first visit/)
    expect(plan(app, r).test.steps[1]).toMatch(/^Offer it at .*clickable prototype/)
    expect(plan(SAMPLE_BRIEF, r).test.steps[1]).toMatch(/^Offer them the service at/)
  })

  it('flags a price far above what customers pay today', () => {
    const brief = { ...SAMPLE_BRIEF, market: { ...SAMPLE_BRIEF.market!, pricePerMonth: 900, currentSpend: 300 } }
    expect(plan(brief, r).priceNote).toMatch(/3\.0× what they pay today/)
    expect(plan({ ...brief, market: { ...brief.market, pricePerMonth: 300 } }, r).priceNote).toBeUndefined()
  })
})

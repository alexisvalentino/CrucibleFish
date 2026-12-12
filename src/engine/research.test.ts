import { describe, expect, it } from 'vitest'
import { assumptionsFor, DRIVER_EVIDENCE, headlineEvidence, rangeText, RISK_POINTS, riskRegister, TEST_DAYS, testFirst, type Risk } from './assumptions'
import { CHECK_IN_DAY, breakEvenRule, modelPassRule, passRuleFor, plan } from './advice'
import { CHECK_IN_BAR, MIN_TESTS_FOR_CORRECTION, PRIOR_EXPECTED, betaCdf, chanceText, checkInReading, isCheckInWindow, correctionFactor, csvCell, daysBetween, decisionStats, experimentIdFor, experimentTests, gradeCertainty, gradeOutcome, ledgerCsv, ledgerOf, markChanceSentence, markChances, outcomesOf, wilson } from './calibration'
import { correctionLabel, fitCorrection, predictedAt } from './correction'
import { defaultSensitivity } from './drivers'
import { actionChanges, thresholdNotes } from './levers'
import { BASE_SEED, DEFAULT_MARKET, withPricing } from './market'
import { ASSUMPTION_DRAWS, runEnsemble, seedRange, signalOf, VERDICT_RULES } from './simulate'
import { customerStories, findings } from './stories'
import { TRANSITIONS, type OutcomeRecord, type RunConfig, type SavedRun, type Transition } from './types'
import { BackupError, backupOf, mergeRuns, parseBackup, unbackedResults } from '@/lib/run-store'

const cfg = (over: Partial<RunConfig> = {}): RunConfig => ({
  mode: 'rule',
  depth: 10,
  seeds: 5,
  profiles: 100,
  days: 30,
  baseSeed: 42,
  sensitivity: defaultSensitivity(),
  market: DEFAULT_MARKET,
  ...over,
})
const brief = { ideaName: 'Idea', targetUsers: 'u', coreOffer: 'o', currentWorkaround: 'w' }
const r = runEnsemble(cfg())

const outcome = (k: number, n: number, predicted: number, extra: Partial<OutcomeRecord> = {}): OutcomeRecord => ({
  loggedAt: `2026-12-0${(k % 9) + 1}T00:00:${String(n % 60).padStart(2, '0')}Z`,
  cohort: 'c',
  offer: 'o',
  price: '$1',
  exposed: n,
  converted: k,
  windowDays: 14,
  predicted,
  brier: 0.1,
  logLoss: 0.3,
  covered: true,
  ...extra,
})
const saved = (id: string, outcomes: OutcomeRecord[], name = 'Idea'): SavedRun => ({ id, createdAt: '2026-12-05T00:00:00Z', brief: { ...brief, ideaName: name }, result: r, outcomes })

describe('noise labels', () => {
  it('reports per-seed pairs for the AI effect and calls tiny or split moves noise', () => {
    const b = runEnsemble(cfg({ mode: 'ai', segmentAdjust: { 'Core Urban': { aware: -1 }, 'Power User': { aware: -1 }, Budget: { aware: -1 }, 'Late Majority': { aware: -1 } } })).baseline!
    expect(b.pairs!.n).toBe(5)
    expect(signalOf(b.pairs!)).toBe('consistent')
    expect(signalOf(seedRange([0.001, -0.002, 0.003]))).toBe('noise')
    expect(signalOf(seedRange([0.05, -0.02, 0.04]))).toBe('mixed')
  })

  it('gives each segment a low and high across seeds', () => {
    for (const c of r.cohorts) {
      expect(c.low).toBeLessThanOrEqual(c.activeShare)
      expect(c.high).toBeGreaterThanOrEqual(c.activeShare)
    }
  })
})

describe('assumptions table', () => {
  it('lists every base rate as an assumption and marks inputs, AI and corrections', () => {
    const rows = assumptionsFor({ ...r.config, segmentAdjust: { Budget: { pay: -0.5 } }, correction: { adoptShift: -0.4, factor: 0.6, tests: 5 } })
    // 9 daily rates plus the margin used for the "if the rates are off" range.
    expect(rows.filter((x) => x.group === 'Daily base rates' && x.source === 'assumption')).toHaveLength(10)
    expect(rows.some((x) => x.source === 'input' && x.name === 'Price')).toBe(true)
    expect(rows.some((x) => x.source === 'ai' && x.name.includes('Budget'))).toBe(true)
    expect(rows.some((x) => x.source === 'measured')).toBe(true)
  })
})

describe('pass rule', () => {
  it('uses the founder marks when set, else the model, and grades GO / FIX / STOP', () => {
    expect(passRuleFor(brief, r).source).toBe('model')
    const own = passRuleFor({ ...brief, passRule: { goAt: 10, stopBelow: 4 } }, r)
    expect(own).toMatchObject({ goAt: 10, stopBelow: 4, source: 'founder' })
    expect(plan({ ...brief, passRule: { goAt: 10, stopBelow: 4 } }, r).test.go).toMatch(/your own/)
    expect(gradeOutcome(own, 10, 40)).toBe('GO')
    expect(gradeOutcome(own, 5, 40)).toBe('FIX')
    expect(gradeOutcome(own, 3, 40)).toBe('STOP')
    expect(gradeOutcome(own, 5, 20)).toBe('GO') // scaled to the group size
    // One person either side of a mark at 40 is luck, not a difference.
    const rule8 = { people: 40, days: 14, goAt: 8, stopBelow: 4, source: 'founder' as const }
    expect(gradeOutcome(rule8, 7, 40)).toBe('FIX')
    expect(gradeCertainty(rule8, 7, 40)).toMatchObject({ close: true, mark: 'go' })
    expect(gradeCertainty(rule8, 8, 40).close).toBe(true)
    expect(gradeCertainty(rule8, 20, 40).close).toBe(false)
    expect(gradeCertainty(rule8, 0, 40).close).toBe(false)
    // 15% is too close to the 20% mark at 40 people (6 of 40) but clear of it at 400.
    expect(gradeCertainty(rule8, 6, 40).close).toBe(true)
    expect(gradeCertainty(rule8, 60, 400).close).toBe(false)
    expect(gradeCertainty(rule8, 7, 40).peopleNeeded).toBeGreaterThan(40)
    const [lo, hi] = wilson(7, 40)
    expect(lo).toBeLessThan(0.175)
    expect(hi).toBeGreaterThan(0.2)
    // An invalid rule falls back to the model's marks.
    expect(passRuleFor({ ...brief, passRule: { goAt: 3, stopBelow: 9 } }, r).source).toBe('model')
  })

  it('gives the chance the real rate clears each mark, from the count alone', () => {
    // Reference values from numerically integrating the Beta density (numpy), plus one exact case.
    expect(betaCdf(0.5, 3, 4)).toBeCloseTo(0.65625, 9)
    expect(betaCdf(0.2, 7.5, 33.5)).toBeCloseTo(0.640569, 5)
    expect(betaCdf(0.1, 2.5, 38.5)).toBeCloseTo(0.857941, 5)
    expect(betaCdf(0.05, 0.5, 40.5)).toBeCloseTo(0.957853, 5)
    expect(betaCdf(0.3, 30.5, 70.5)).toBeCloseTo(0.494165, 5)
    expect(betaCdf(0, 2, 3)).toBe(0)
    expect(betaCdf(1, 2, 3)).toBe(1)

    const rule8 = { people: 40, days: 14, goAt: 8, stopBelow: 4, source: 'founder' as const }
    // 8 of 40 is exactly at the go mark: graded GO, but only about a coin flip that the real rate is there.
    expect(gradeOutcome(rule8, 8, 40)).toBe('GO')
    expect(markChances(rule8, 8, 40).aboveGo).toBeCloseTo(1 - 0.48396, 4)
    // 7 of 40 is FIX, yet still about 36 in 100 that the real rate clears the go mark.
    expect(markChances(rule8, 7, 40).aboveGo).toBeCloseTo(1 - 0.640569, 4)
    // A clear result reads as near-certain, never as certain.
    expect(chanceText(markChances(rule8, 30, 40).aboveGo)).toBe('over 99 in 100')
    expect(chanceText(markChances(rule8, 0, 40).aboveGo)).toBe('under 1 in 100')
    // The stop side: 2 of 40 against a 10% stop mark.
    expect(markChances(rule8, 2, 40).belowStop).toBeCloseTo(0.857941, 4)
    expect(markChances({ ...rule8, stopBelow: 0 }, 0, 40).belowStop).toBe(0)
    // More people make the same rate surer.
    expect(markChances(rule8, 120, 400).aboveGo).toBeGreaterThan(markChances(rule8, 12, 40).aboveGo)
    expect(markChanceSentence(rule8, 7, 40)).toBe('From this count alone, the chance that the real rate is at or above your go mark is about 36 in 100.')
    expect(markChanceSentence(rule8, 3, 40)).toMatch(/, and the chance that it is below your stop mark is about \d+ in 100\.$/)
  })

  it('sets break-even marks from cost per person and price, before the model', () => {
    const m = withPricing(DEFAULT_MARKET, { model: 'subscription', amount: 20, period: 'month' })
    // S$20 a month for 6 months is 120 per customer; reaching one person costs 6, so 5% must pay: 2 of 40.
    expect(breakEvenRule(m, 6)).toMatchObject({ lifetimeRevenue: 120, rate: 0.05, rule: { goAt: 2, stopBelow: 1 } })
    // A dearer channel needs more payers: 30 per person is 25%, 10 of 40, stop below 5.
    expect(breakEvenRule(m, 30)!.rule).toEqual({ goAt: 10, stopBelow: 5 })
    expect(breakEvenRule(m, 30, 12)!.rule).toEqual({ goAt: 5, stopBelow: 3 })
    // One-time revenue is not multiplied by months.
    expect(breakEvenRule(withPricing(DEFAULT_MARKET, { model: 'one_time', amount: 100 }), 10)!.lifetimeRevenue).toBe(100)
    // Commission counts the take, not the order value: 15% of 2 × 50 a month, over 6 months, is 90.
    expect(breakEvenRule(withPricing(DEFAULT_MARKET, { model: 'commission', amount: 0, orderValue: 50, perMonth: 2, takeRate: 15, feePaidBy: 'provider' }), 9)!.lifetimeRevenue).toBeCloseTo(90, 9)
    // Costs more than a customer brings: no marks, the UI says so.
    expect(breakEvenRule(m, 500)!.rule).toBeUndefined()
    expect(breakEvenRule(withPricing(DEFAULT_MARKET, { model: 'free', amount: 0 }), 5)).toBeUndefined()
    // Free with ad revenue uses revenue per active user.
    expect(breakEvenRule(withPricing(DEFAULT_MARKET, { model: 'free', amount: 0, revenuePerUser: 1 }), 0.5)!.rule).toEqual({ goAt: 4, stopBelow: 2 })
    expect(breakEvenRule(m, 0)).toBeUndefined()

    const b = { ...brief, market: m, economics: { costPerPerson: 30 } }
    expect(passRuleFor(b, r)).toMatchObject({ goAt: 10, stopBelow: 5, source: 'breakeven' })
    expect(plan(b, r).test.go).toMatch(/cover what reaching them costs/)
    expect(plan(b, r).test.model).toEqual(modelPassRule(r)) // the model's guess is still shown beside it
    // The founder's own marks still win.
    expect(passRuleFor({ ...b, passRule: { goAt: 6, stopBelow: 2 } }, r).source).toBe('founder')
    // No usable break-even falls back to the model.
    expect(passRuleFor({ ...b, economics: { costPerPerson: 500 } }, r).source).toBe('model')
    expect(passRuleFor({ ...brief, passRule: { goAt: 3, stopBelow: 9 } }, r).source).toBe('model')
  })
})

describe('early check-in', () => {
  const rule = { people: 40, days: 14, goAt: 6, stopBelow: 3, source: 'model' as const, checkIns: [7] }

  it('is frozen into the pass rule at publish, on day 7 only', () => {
    expect(passRuleFor(brief, r).checkIns).toEqual([CHECK_IN_DAY])
    expect(isCheckInWindow(rule, 7)).toBe(true)
    expect(isCheckInWindow(rule, 14)).toBe(false)
    expect(isCheckInWindow(rule, 5)).toBe(false)
    // Rules published before check-ins existed have none.
    expect(isCheckInWindow({ ...rule, checkIns: undefined }, 7)).toBe(false)
  })

  it('says stop early only past 95 in 100 for the go mark, and never says stop on a low count', () => {
    // 6 of 40 is the go mark itself: about half, so keep going.
    expect(checkInReading(rule, 6, 40, 7).call).toBe('continue')
    // 14 of 40 against a 15% go mark is far past it.
    const go = checkInReading(rule, 14, 40, 7)
    expect(go.chances.aboveGo).toBeGreaterThan(CHECK_IN_BAR)
    expect(go.call).toBe('go')
    expect(go.sentence).toMatch(/^Day-7 check-in: over 99 in 100 .*You can stop the test early and treat it as Go\. People can still start or stop before day 14/)
    // 0 of 40 is far below the stop mark, but a day-7 count can't end the test.
    const low = checkInReading(rule, 0, 40, 7)
    expect(low.chances.belowStop).toBeGreaterThan(CHECK_IN_BAR)
    expect(low.call).toBe('continue')
    expect(low.sentence).toMatch(/Keep the test running to day 14\. A low count now can't end the test/)
    // The bar is stricter than the 80% "too close to call" check: 9 of 40 clears 80 in 100 but not 95.
    const mid = checkInReading(rule, 9, 40, 7)
    expect(mid.chances.aboveGo).toBeGreaterThan(0.8)
    expect(mid.chances.aboveGo).toBeLessThan(CHECK_IN_BAR)
    expect(mid.call).toBe('continue')
  })

  it('keeps check-ins out of the ledger, the correction and the decision count', () => {
    const ci = outcome(14, 40, 0.1, { windowDays: 7, checkIn: true, grade: 'GO', decision: { choice: 'continue', decidedAt: '2026-12-08T00:00:00Z' } })
    const runs = [saved('run_1', [ci, outcome(6, 40, 0.1)])]
    expect(ledgerOf(runs).n).toBe(1)
    expect(experimentTests(runs, brief).matching).toHaveLength(1)
    expect(decisionStats(runs).recorded).toBe(0)
    expect(parseBackup(backupOf(runs))[0].outcomes![0].checkIn).toBe(true)
  })

  it('keeps daily counts out of the ledger, the correction and decisions, and labels them in the CSV and backup', () => {
    const d3 = outcome(2, 40, 0.05, { windowDays: 3, progress: true })
    const d5 = outcome(3, 40, 0.07, { windowDays: 5, progress: true })
    const runs = [saved('run_1', [d3, d5, outcome(6, 40, 0.1)])]
    expect(ledgerOf(runs).n).toBe(1)
    expect(experimentTests(runs, brief).matching).toHaveLength(1)
    expect(correctionFactor(runs, brief)?.tests).toBe(1)
    const rows = ledgerCsv(runs).split('\n')
    expect(rows[0].endsWith(',stated,kind')).toBe(true)
    expect(rows.slice(1).map((l) => l.split(',').at(-1))).toEqual(['daily', 'daily', 'result'])
    expect(parseBackup(backupOf(runs))[0].outcomes!.map((o) => o.progress)).toEqual([true, true, undefined])
  })

  it('adds the day-7 step to the plan', () => {
    const p = plan(brief, r)
    const i = p.test.steps.findIndex((s) => s.startsWith('On day 7'))
    expect(i).toBeGreaterThan(0)
    expect(p.test.times[i]).toBe('day 7')
    expect(p.test.steps[i]).toMatch(/over 95 in 100.*A low count on day 7 never ends the test/)
  })
})

describe('outcomes and ledger', () => {
  it('reads old single outcomes, scores only measured ones and counts runs without results', () => {
    const old: SavedRun = { ...saved('run_a', []), outcomes: undefined, outcome: outcome(4, 40, 0.1) }
    expect(outcomesOf(old)).toHaveLength(1)
    const s = ledgerOf([old, saved('run_b', [outcome(2, 20, 0.2), outcome(9, 40, 0.2, { quality: 'estimated' })]), saved('run_c', [])])
    expect(s.n).toBe(2)
    expect(s.estimated).toBe(1)
    expect(s.abstentionRate).toBeCloseTo(1 / 3)
  })

  it('corrects from the first measured test, shrunk toward the model, and clamps the factor', () => {
    expect(correctionFactor([saved('run_1', [])], { ideaName: 'Idea' })).toBeUndefined()
    expect(correctionFactor([saved('run_1', [outcome(2, 40, 0.2, { quality: 'estimated' })])], { ideaName: 'Idea' })).toBeUndefined()
    // One test: 2 seen, 8 expected. Raw 0.25, shrunk to (2 + 4) / (8 + 4) = 0.5.
    const one = correctionFactor([saved('run_1', [outcome(2, 40, 0.2)]), saved('run_2', [outcome(40, 40, 0.01)], 'Other')], { ideaName: 'idea ' })!
    expect(one.tests).toBe(MIN_TESTS_FOR_CORRECTION)
    expect(one.factor).toBeCloseTo((2 + PRIOR_EXPECTED) / (8 + PRIOR_EXPECTED), 9) // the other idea's test is ignored
    // Five of the same test move it further toward the raw 0.25.
    const five = correctionFactor([saved('run_1', [1, 2, 3, 4, 5].map(() => outcome(2, 40, 0.2)))], { ideaName: 'Idea' })!
    expect(five.factor).toBeLessThan(one.factor)
    expect(five.factor).toBeCloseTo((10 + PRIOR_EXPECTED) / (40 + PRIOR_EXPECTED), 9)
    // A larger test counts for more than a small one.
    const big = correctionFactor([saved('run_1', [outcome(4, 20, 0.1), outcome(100, 400, 0.1)])], { ideaName: 'Idea' })!
    expect(big.factor).toBeCloseTo((104 + PRIOR_EXPECTED) / (42 + PRIOR_EXPECTED), 9)
    // Limited to 0.25–4× either way.
    expect(correctionFactor([saved('run_1', [1, 2, 3, 4, 5].map(() => outcome(0, 400, 0.5)))], { ideaName: 'Idea' })!.factor).toBe(0.25)
    expect(correctionFactor([saved('run_1', [1, 2, 3, 4, 5].map(() => outcome(400, 400, 0.05)))], { ideaName: 'Idea' })!.factor).toBe(4)
  })

  it('compares tests on a corrected run with the uncorrected model', () => {
    // The corrected run predicted 0.1 after halving the model's 0.2; 4 of 40 is what the model expected × 0.5.
    const run: SavedRun = { ...saved('run_1', [outcome(4, 40, 0.1)]), result: { ...r, config: { ...r.config, correction: { adoptShift: -1, factor: 0.5, tests: 1, reached: 0.5 } } } }
    expect(correctionFactor([run], { ideaName: 'Idea' })!.factor).toBeCloseTo((4 + PRIOR_EXPECTED) / (8 + PRIOR_EXPECTED), 9)
  })

  it('groups tests by experiment ID, so a rename keeps them and a reused name does not inherit them', () => {
    const tests = [1, 2, 3, 4, 5].map((i) => outcome(i, 40, 0.5))
    const run = (id: string, name: string, experimentId?: string): SavedRun => ({ ...saved(id, tests, name), brief: { ...brief, ideaName: name, experimentId } })
    const runs = [run('run_1', 'Old name', 'exp_a')]
    expect(correctionFactor(runs, { ideaName: 'New name', experimentId: 'exp_a' })?.tests).toBe(5)
    expect(correctionFactor(runs, { ideaName: 'Old name', experimentId: 'exp_b' })).toBeUndefined()
    expect(correctionFactor([run('run_x', 'Old name', 'exp_a')], { ideaName: 'Old name', experimentId: 'exp_b' })).toBeUndefined()
    // A run saved before IDs existed still matches by name.
    expect(correctionFactor([run('run_2', 'Legacy')], { ideaName: 'legacy', experimentId: 'exp_c' })?.tests).toBe(5)
  })

  it('keeps tests at an earlier price in the correction after the founder changes it', () => {
    const at = (price: number): SavedRun => ({ ...saved(`run_${price}`, [1, 2, 3, 4, 5].map((i) => outcome(i, 40, 0.5))), brief: { ...brief, experimentId: 'exp_a', market: { ...DEFAULT_MARKET, pricePerMonth: price } } })
    const runs = [at(10)]
    const same = { ideaName: 'Idea', experimentId: 'exp_a', market: { ...DEFAULT_MARKET, pricePerMonth: 10 } }
    expect(correctionFactor(runs, same)).toMatchObject({ tests: 5, sameInputs: 5 })
    const moved = { ...same, market: { ...DEFAULT_MARKET, pricePerMonth: 20 } }
    const t = experimentTests(runs, moved)
    expect(t.matching).toHaveLength(0)
    expect(t.otherInputs).toBe(5)
    // Following a FIX grade and changing the price used to reset the count to zero.
    expect(correctionFactor(runs, moved)).toMatchObject({ tests: 5, sameInputs: 0 })
    // A display-only answer is not a different experiment.
    expect(experimentTests(runs, { ...same, market: { ...same.market, regulated: ['alcohol'] } }).matching).toHaveLength(5)
  })

  it('reuses an experiment ID from a published run with the same name, else makes a new one', () => {
    const runs = [{ ...saved('run_1', []), brief: { ...brief, ideaName: 'Idea', experimentId: 'exp_old' } }]
    expect(experimentIdFor({ ...brief, ideaName: 'idea' }, runs, () => 'exp_new')).toBe('exp_old')
    expect(experimentIdFor({ ...brief, ideaName: 'Other' }, runs, () => 'exp_new')).toBe('exp_new')
    expect(experimentIdFor({ ...brief, experimentId: 'exp_mine' }, runs, () => 'exp_new')).toBe('exp_mine')
  })

  it('records decisions and counts how often they followed the grade', () => {
    const d = (choice: 'continue' | 'change' | 'stop') => ({ choice, decidedAt: '2026-12-07T00:00:00Z' })
    const runs = [
      saved('run_1', [
        outcome(1, 40, 0.5, { grade: 'GO', decision: d('continue') }),
        outcome(2, 40, 0.5, { grade: 'STOP', decision: d('continue') }),
        outcome(3, 40, 0.5, { grade: 'FIX' }),
        outcome(4, 40, 0.5, { grade: 'GO', decision: d('stop'), quality: 'estimated' }),
      ]),
    ]
    expect(decisionStats(runs)).toEqual({ recorded: 2, followed: 1 })
    const csv = ledgerCsv(runs)
    expect(csv.split('\n')[0]).toContain('decision,decisionNote,decidedAt')
    expect(csv).toContain(',continue,,2026-12-07T00:00:00Z')
    // A decision survives a backup round trip.
    expect(parseBackup(backupOf(runs))[0].outcomes![0].decision?.choice).toBe('continue')
  })

  it('counts whole days since publishing and keeps an early log through CSV and backup', () => {
    expect(daysBetween('2026-12-01T10:00:00Z', '2026-12-15T09:59:59Z')).toBe(13)
    expect(daysBetween('2026-12-01T10:00:00Z', '2026-12-15T10:00:00Z')).toBe(14)
    expect(daysBetween('2026-12-15T10:00:00Z', '2026-12-01T10:00:00Z')).toBe(0)
    expect(daysBetween('not a date', '2026-12-01T10:00:00Z')).toBe(0)
    const runs = [saved('run_1', [outcome(5, 40, 0.1, { daysSincePublish: 3 }), outcome(6, 40, 0.1), outcome(9, 40, 0.1, { quality: 'estimated', stated: true })])]
    const rows = ledgerCsv(runs).split('\n')
    expect(rows[0].endsWith(',loggedOnDay,stated,kind')).toBe(true)
    expect(rows[1].endsWith(',3,,result')).toBe(true)
    expect(rows[2].endsWith(',,,result')).toBe(true)
    // A count of people who only said they would is marked, and survives a backup.
    expect(rows[3].endsWith(',,yes,result')).toBe(true)
    const back = parseBackup(backupOf(runs))[0].outcomes!
    expect(back.map((o) => o.daysSincePublish)).toEqual([3, undefined, undefined])
    expect(back.map((o) => o.stated)).toEqual([undefined, undefined, true])
    expect(ledgerOf(runs).n).toBe(2) // the stated count is not scored
  })


  it('fits a trial-to-use shift that moves the prediction by the factor', () => {
    const c = cfg({ seeds: 3 })
    const before = predictedAt(c, 14)
    const fit = fitCorrection(c, 0.5, 5)
    expect(fit.adoptShift).toBeLessThan(0)
    expect(predictedAt({ ...c, correction: fit }, 14)).toBeCloseTo(before * 0.5, 1)
  })

  it('moves the run itself, not only the smoothed fit, when the tests ask for a change', () => {
    // HomeSwarm at $300 with home access: the smoothed fit for × 1.5 left the run's median at × 1.00.
    // The app's own seed, where the bug showed.
    const c = cfg({ baseSeed: BASE_SEED, market: { buyer: 'consumer', pricePerMonth: 300, frequency: 'weekly', trustRisk: true, currentSpend: 300, trustKinds: ['home'] } })
    const before = predictedAt(c, 14)
    for (const factor of [1.5, 0.6]) {
      const fit = fitCorrection(c, factor, 5)
      const after = predictedAt({ ...c, correction: fit }, 14)
      expect(Math.sign(after - before)).toBe(Math.sign(factor - 1))
      expect(Math.abs(after - before * factor)).toBeLessThan(Math.abs(before - before * factor))
    }
  })

  it('records the factor the run actually moved by, close to the one asked for', () => {
    // Default 5 seeds × 100 profiles: the median moves in whole-profile steps.
    const c = cfg({})
    const fit = fitCorrection(c, 0.84, 5)
    expect(fit.reached).toBeDefined()
    expect(Math.abs(fit.reached! - 0.84)).toBeLessThan(0.15)
    expect(correctionLabel({ ...fit, reached: 0.84 })).toBe('× 0.84')
    expect(correctionLabel({ ...fit, factor: 0.84, reached: 0.68 })).toBe('× 0.84 (run moved × 0.68)')
  })


  it('exports CSV with formula cells neutralised', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`)
    const csv = ledgerCsv([saved('run_1', [outcome(4, 40, 0.1, { cohort: '+cmd' })])])
    expect(csv.split('\n')).toHaveLength(2)
    expect(csv).toContain("'+cmd")
  })

  it('round-trips a backup and merges without deleting', () => {
    const runs = [saved('run_1', [outcome(4, 40, 0.1)])]
    const back = parseBackup(backupOf(runs))
    expect(back[0].outcomes).toHaveLength(1)
    const merged = mergeRuns([saved('run_1', []), saved('run_2', [])], back)
    expect(merged).toMatchObject({ added: 0, updated: 1 })
    expect(merged.runs).toHaveLength(2)
    expect(() => parseBackup('{"format":"other","runs":[]}')).toThrow(BackupError)
    expect(() => parseBackup('not json')).toThrow(BackupError)
  })

  it('counts results logged or decided since the last backup', () => {
    const at = (loggedAt: string, decidedAt?: string) => outcome(1, 40, 0.1, { loggedAt, ...(decidedAt ? { decision: { choice: 'continue' as const, decidedAt } } : {}) })
    const runs = [saved('run_1', [at('2026-12-01T00:00:00Z'), at('2026-12-03T00:00:00Z')]), saved('run_2', [at('2026-12-01T00:00:00Z', '2026-12-04T00:00:00Z')])]
    expect(unbackedResults(runs, undefined)).toBe(3)
    expect(unbackedResults(runs, '2026-12-02T00:00:00Z')).toBe(2) // one newer result, one newer decision
    expect(unbackedResults(runs, '2026-12-05T00:00:00Z')).toBe(0)
    expect(unbackedResults([saved('run_3', [])], undefined)).toBe(0)
  })
})

describe('customer stories and findings', () => {
  it('picks example paths from the rule log and cites profiles for every finding', () => {
    const big = runEnsemble(cfg({ profiles: 200 }))
    const st = customerStories(big)
    expect(st.length).toBeGreaterThan(0)
    expect(new Set(st.map((x) => x.id)).size).toBe(st.length)
    for (const x of st) expect(x.steps.every((s) => /^Day \d+:/.test(s))).toBe(true)
    expect(customerStories(big)).toEqual(st) // deterministic
    for (const f of findings(big)) expect(f.profiles.length).toBeGreaterThan(0)
  })
})

describe('what would change the action', () => {
  const rules = VERDICT_RULES

  it('reads the distance to each threshold from the rule that picked the action', () => {
    const trim = thresholdNotes({ p10: 0.04, p50: 0.06, p90: 0.08, day7: 0, slope: 0 }, 'TRIM')
    expect(trim[0]).toContain(`${(rules.trimP50 * 100).toFixed(1)}%`)
    expect(trim[0]).toContain('4.0 pts short')
    const proto = thresholdNotes({ p10: 0.27, p50: 0.3, p90: 0.33, day7: 0, slope: 0 }, 'PROTOTYPE')
    expect(proto[0]).toContain('5.0 pts above')
    expect(proto[1]).toContain('“Unclear”')
    expect(thresholdNotes({ p10: 0.12, p50: 0.15, p90: 0.18, day7: 0, slope: 0 }, 'HOLD')[1]).toContain('“Keep going”')
  })

  it('finds price and channel changes that give another action, and each one reproduces on a real run', () => {
    // A $60 consumer subscription: price is the lever most likely to change the action.
    const c = cfg({ market: { ...DEFAULT_MARKET, pricePerMonth: 60 } })
    const res = runEnsemble(c)
    const ch = actionChanges(c, res)
    expect(ch.thresholds.length).toBeGreaterThan(0)
    expect(ch.levers.length).toBeGreaterThan(0)
    for (const l of ch.levers) expect(l.action).not.toBe(res.verdict.action)
    // The lever's action is the action a full run gives at that input.
    const price = ch.levers.find((l) => l.input === 'price')!
    const amount = Number(price.to.replace(/[^\d.]/g, ''))
    const again = runEnsemble({ ...c, market: withPricing(c.market!, { model: 'subscription', amount, period: 'month' }) })
    expect(again.verdict.action).toBe(price.action)
    expect(again.final.p50).toBeCloseTo(price.p50, 9)
  })

  it('tries nothing when there are no market inputs, and never changes the result it explains', () => {
    const c = cfg({ market: undefined })
    const res = runEnsemble(c)
    expect(actionChanges(c, res).levers).toEqual([])
    const withMarket = cfg()
    const a = runEnsemble(withMarket)
    actionChanges(withMarket, a)
    expect(runEnsemble(withMarket).final).toEqual(a.final)
  })

  it('lists the best change of each kind a founder can act on, best first, each reproducible', () => {
    const c = cfg({ market: { ...DEFAULT_MARKET, pricePerMonth: 15, trustKinds: ['home'], switching: 'hard', pain: 'medium', channel: 'community' } })
    const res = runEnsemble(c)
    const opts = actionChanges(c, res).options!
    expect(new Set(opts.map((o) => o.input)).size).toBe(opts.length) // one per kind
    expect(opts.map((o) => o.input)).toEqual(expect.arrayContaining(['switching', 'trust', 'pain']))
    for (const o of opts) expect(o.p50).toBeGreaterThan(res.final.p50)
    // Sorted by action, then by share.
    const rank = { TRIM: 0, 'TEST FIRST': 1, HOLD: 2, 'WAIT BEFORE PIVOT': 3, PROTOTYPE: 4 } as const
    for (let i = 1; i < opts.length; i++) expect(rank[opts[i - 1].action] * 10 + opts[i - 1].p50).toBeGreaterThanOrEqual(rank[opts[i].action] * 10 + opts[i].p50)
    // Easy switching reproduces on a full run of the same seeds.
    const sw = opts.find((o) => o.input === 'switching')!
    expect(runEnsemble({ ...c, market: { ...c.market!, switching: 'easy' } }).final.p50).toBeCloseTo(sw.p50, 6)
    // A lower price says what it gives up.
    const price = opts.find((o) => o.input === 'price')
    if (price && /less from each/.test(price.what)) expect(price.what).toMatch(/^Charge .+ instead \(more users, but \d+% less from each\)$/)
    // Nothing to offer for a change that is already in place.
    const done = cfg({ market: { ...c.market!, switching: 'easy', trustKinds: [], trustRisk: false, pain: 'high' } })
    expect(actionChanges(done, runEnsemble(done)).options!.map((o) => o.input)).not.toEqual(expect.arrayContaining(['switching']))
  })
})

describe('evidence labels', () => {
  it('names the strongest source behind the headline number, and says the rest is hand-set', () => {
    expect(headlineEvidence({})).toMatchObject({ source: 'assumption', label: 'Hand-set rules' })
    expect(headlineEvidence({ segmentAdjust: { Budget: { aware: 0 } } }).source).toBe('assumption')
    expect(headlineEvidence({ segmentAdjust: { Budget: { aware: 0.5 } } })).toMatchObject({ source: 'ai', label: 'Hand-set + AI review' })
    const c = { adoptShift: 0.4, factor: 1.5, tests: 3 }
    expect(headlineEvidence({ correction: c })).toMatchObject({ source: 'measured', label: 'Corrected by 3 tests' })
    expect(headlineEvidence({ correction: { ...c, tests: 1 }, segmentAdjust: { Budget: { aware: 0.5 } } }).detail).toMatch(/1 of your measured tests.*still hand-set, and the AI review moved some/)
    expect(DRIVER_EVIDENCE.source).toBe('assumption')
  })
})

describe('assumption risk register', () => {
  const r = runEnsemble(cfg())
  it('ranks every hand-set rate by how far its margin moves this run, with a test for each', () => {
    const rows = riskRegister(r)!
    expect(rows).toHaveLength(TRANSITIONS.length)
    expect(new Set(rows.map((x) => x.rate)).size).toBe(TRANSITIONS.length)
    const order = { high: 0, medium: 1, low: 2 }
    rows.slice(1).forEach((x, i) => expect(order[x.risk]).toBeGreaterThanOrEqual(order[rows[i].risk]))
    for (const x of rows) {
      expect(x.test.length).toBeGreaterThan(20)
      expect(x.evidence).toMatch(/Hand-set/)
      if (x.swing >= RISK_POINTS.high) expect(x.risk).toBe('high')
      if (x.risk === 'low') expect(x.flipsTo).toBeUndefined()
    }
    expect(riskRegister({ ...r, rateSwing: undefined })).toBeUndefined()
  })
  it('names the correction on the trial-to-use rate once tests are logged', () => {
    const corrected = { ...r, config: { ...r.config, correction: { adoptShift: 0.4, factor: 1.5, tests: 2 } } }
    expect(riskRegister(corrected)!.find((x) => x.rate === 'adopt')!.evidence).toMatch(/^Corrected by 2 of your tests/)
    expect(riskRegister(corrected)!.find((x) => x.rate === 'aware')!.evidence).not.toMatch(/Corrected/)
  })
  it('scores a flip from a tiny move as medium, not high', () => {
    const at = (p50: number, action: string) => ({ p50, action })
    const one = (low: number, high: number, la = 'TRIM', ha = 'TRIM') => riskRegister({ ...r, verdict: { action: 'TRIM' }, final: { p50: 0.1 }, rateSwing: [{ rate: 'aware', low: at(low, la), high: at(high, ha) }] })![0].risk
    expect(one(0.1, 0.105, 'TRIM', 'HOLD')).toBe('medium')
    expect(one(0.1, 0.125, 'TRIM', 'HOLD')).toBe('high')
    expect(one(0.04, 0.1)).toBe('high')
    expect(one(0.09, 0.11)).toBe('low')
    // 0.24 − 0.19 is 0.0499… in floating point; an exact 5-point move is still high.
    expect(riskRegister({ ...r, verdict: { action: 'TRIM' }, final: { p50: 0.19 }, rateSwing: [{ rate: 'aware', low: at(0.15, 'TRIM'), high: at(0.24, 'TRIM') }] })![0].risk).toBe('high')
  })
})

describe('what to test first', () => {
  const row = (rate: Transition, swing: number, flipsTo?: string) => ({ rate, name: rate, low: 0, high: 0, swing, flipsTo, risk: (swing >= 0.05 ? 'high' : swing >= 0.02 || flipsTo ? 'medium' : 'low') as Risk, evidence: '', test: `test ${rate}` })
  it('ranks by swing per day of testing, counts a change of call double, and leaves out low-risk rates', () => {
    // churn moves most but its test takes 30 days; dropTrial moves less but takes a day.
    const rows = [row('churn', 0.08), row('dropTrial', 0.03), row('adopt', 0.06), row('aware', 0.01)]
    expect(testFirst(rows).map((x) => x.rate)).toEqual(['dropTrial', 'adopt', 'churn'])
    // The same 3 points over 7 days ranks above 4 points over 7 days once it can change the call.
    const flip = testFirst([row('pay', 0.04), row('winback', 0.03, 'HOLD')])
    expect(flip.map((x) => x.rate)).toEqual(['winback', 'pay'])
    expect(flip[0].reason).toMatch(/^Can change the call to “.+” and moves day-30 active by up to 3\.0 points\. The test takes about 7 days\.$/)
    expect(testFirst([row('dropTrial', 0.03)])[0].reason).toMatch(/about a day\.$/)
    expect(testFirst([row('aware', 0.01)])).toEqual([])
    expect(testFirst(undefined)).toEqual([])
  })
  it('gives every rate a test length and keeps at most three', () => {
    for (const x of TRANSITIONS) expect(TEST_DAYS[x]).toBeGreaterThan(0)
    const r = runEnsemble(cfg())
    const first = testFirst(riskRegister(r))
    expect(first.length).toBeLessThanOrEqual(3)
    first.slice(1).forEach((x, i) => expect(x.score).toBeLessThanOrEqual(first[i].score))
  })
})
describe('assumption range', () => {
  const r = runEnsemble(cfg())
  it('redraws the hand-set rates, reproducibly, and leaves the main result alone', () => {
    const a = r.assumptionRange!
    expect(a.draws).toBe(ASSUMPTION_DRAWS)
    expect(Object.values(a.actions).reduce((x, y) => x + (y ?? 0), 0)).toBe(ASSUMPTION_DRAWS)
    expect(a.p10).toBeLessThanOrEqual(a.p50)
    expect(a.p50).toBeLessThanOrEqual(a.p90)
    // Not knowing the rates adds spread on top of the seeds.
    expect(a.p90 - a.p10).toBeGreaterThan(r.final.p90 - r.final.p10)
    expect(runEnsemble(cfg()).assumptionRange).toEqual(a)
    expect(rangeText(r)).toMatch(/^If the hand-set rates are each off by up to about ×1\.5, day-30 active lands between [\d.]+% and [\d.]+% across 24 redraws, and the action stays/)
    expect(rangeText({ verdict: r.verdict })).toBeUndefined()
  })
})
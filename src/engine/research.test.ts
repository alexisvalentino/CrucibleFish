import { describe, expect, it } from 'vitest'
import { assumptionsFor } from './assumptions'
import { passRuleFor, plan } from './advice'
import { MIN_TESTS_FOR_CORRECTION, correctionFactor, csvCell, decisionStats, experimentIdFor, experimentTests, gradeOutcome, ledgerCsv, ledgerOf, outcomesOf } from './calibration'
import { correctionLabel, fitCorrection, predictedAt } from './correction'
import { defaultSensitivity } from './drivers'
import { actionChanges, thresholdNotes } from './levers'
import { BASE_SEED, DEFAULT_MARKET, withPricing } from './market'
import { runEnsemble, seedRange, signalOf, VERDICT_RULES } from './simulate'
import { customerStories, findings } from './stories'
import type { OutcomeRecord, RunConfig, SavedRun } from './types'
import { BackupError, backupOf, mergeRuns, parseBackup } from '@/lib/run-store'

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
    expect(rows.filter((x) => x.group === 'Daily base rates' && x.source === 'assumption')).toHaveLength(9)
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
    // An invalid rule falls back to the model's marks.
    expect(passRuleFor({ ...brief, passRule: { goAt: 3, stopBelow: 9 } }, r).source).toBe('model')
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

  it('needs five measured tests of the same idea before correcting, and clamps the factor', () => {
    const four = [saved('run_1', [1, 2, 3, 4].map((i) => outcome(i, 40, 0.5)))]
    expect(correctionFactor(four, { ideaName: 'Idea' })).toBeUndefined()
    const five = [saved('run_1', [1, 2, 3, 4, 5].map((i) => outcome(i, 40, 0.5))), saved('run_2', [outcome(40, 40, 0.01)], 'Other')]
    const f = correctionFactor(five, { ideaName: 'idea ' })!
    expect(f.tests).toBe(MIN_TESTS_FOR_CORRECTION)
    expect(f.factor).toBe(0.25) // median 0.15 clamped up; the other idea's test is ignored
    // The upper limit matches the lower one on a log scale: up to 4×, not 1.5×.
    const high = [saved('run_1', [1, 2, 3, 4, 5].map(() => outcome(12, 40, 0.1)))]
    expect(correctionFactor(high, { ideaName: 'Idea' })!.factor).toBeCloseTo(3, 9)
    const higher = [saved('run_1', [1, 2, 3, 4, 5].map(() => outcome(30, 40, 0.1)))]
    expect(correctionFactor(higher, { ideaName: 'Idea' })!.factor).toBe(4)
  })

  it('groups tests by experiment ID, so a rename keeps them and a reused name does not inherit them', () => {
    const tests = [1, 2, 3, 4, 5].map((i) => outcome(i, 40, 0.5))
    const run = (id: string, name: string, experimentId?: string): SavedRun => ({ ...saved(id, tests, name), brief: { ...brief, ideaName: name, experimentId } })
    const runs = [run('run_1', 'Old name', 'exp_a')]
    expect(correctionFactor(runs, { ideaName: 'New name', experimentId: 'exp_a' })?.tests).toBe(5)
    expect(correctionFactor(runs, { ideaName: 'Old name', experimentId: 'exp_b' })).toBeUndefined()
    // A run saved before IDs existed still matches by name.
    expect(correctionFactor([run('run_2', 'Legacy')], { ideaName: 'legacy', experimentId: 'exp_c' })?.tests).toBe(5)
  })

  it('counts a test toward the correction only at the same market inputs', () => {
    const at = (price: number): SavedRun => ({ ...saved(`run_${price}`, [1, 2, 3, 4, 5].map((i) => outcome(i, 40, 0.5))), brief: { ...brief, experimentId: 'exp_a', market: { ...DEFAULT_MARKET, pricePerMonth: price } } })
    const runs = [at(10)]
    const same = { ideaName: 'Idea', experimentId: 'exp_a', market: { ...DEFAULT_MARKET, pricePerMonth: 10 } }
    expect(correctionFactor(runs, same)?.tests).toBe(5)
    const t = experimentTests(runs, { ...same, market: { ...DEFAULT_MARKET, pricePerMonth: 20 } })
    expect(t.matching).toHaveLength(0)
    expect(t.otherInputs).toBe(5)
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
    expect(proto[1]).toContain('TEST FIRST')
    expect(thresholdNotes({ p10: 0.12, p50: 0.15, p90: 0.18, day7: 0, slope: 0 }, 'HOLD')[1]).toContain('WAIT BEFORE PIVOT')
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
})

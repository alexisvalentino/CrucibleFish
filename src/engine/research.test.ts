import { describe, expect, it } from 'vitest'
import { assumptionsFor } from './assumptions'
import { passRuleFor, plan } from './advice'
import { MIN_TESTS_FOR_CORRECTION, correctionFactor, csvCell, gradeOutcome, ledgerCsv, ledgerOf, outcomesOf } from './calibration'
import { correctionLabel, fitCorrection, predictedAt } from './correction'
import { defaultSensitivity } from './drivers'
import { DEFAULT_MARKET } from './market'
import { customShock, isEmptyShock } from './shocks'
import { runEnsemble, seedRange, signalOf } from './simulate'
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

describe('honest custom branches', () => {
  it('has no effect when no rule matches, and names the rules that do', () => {
    const none = customShock('add dark mode', 10)
    expect(isEmptyShock(none)).toBe(true)
    const hit = customShock('20% discount for annual plans', 10)
    expect(hit.adjust.pay).toBeGreaterThan(0)
    expect(hit.rules?.[0]).toMatch(/price/)
    expect(Object.keys(hit.adjust)).not.toContain('try') // no hidden +0.2 on every change
  })

  it('can limit a change to some days and one segment', () => {
    const shock = { id: 'x', label: 'x', fromDay: 5, adjust: { aware: -3 } }
    const all = runEnsemble(cfg({ shock })).branch!
    const short = runEnsemble(cfg({ shock: { ...shock, days: 3 } })).branch!
    const oneSeg = runEnsemble(cfg({ shock: { ...shock, segment: 'Power User' } })).branch!
    expect(Math.abs(short.delta)).toBeLessThan(Math.abs(all.delta))
    expect(Math.abs(oneSeg.delta)).toBeLessThan(Math.abs(all.delta))
  })
})

describe('noise labels', () => {
  it('reports per-seed pairs for branches and calls tiny or split moves noise', () => {
    const b = runEnsemble(cfg({ shock: { id: 'cac', label: 'CAC', fromDay: 5, adjust: { aware: -1.5 } } })).branch!
    expect(b.pairs.n).toBe(5)
    expect(signalOf(b.pairs)).toBe('consistent')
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
    expect(correctionFactor(four, 'Idea')).toBeUndefined()
    const five = [saved('run_1', [1, 2, 3, 4, 5].map((i) => outcome(i, 40, 0.5))), saved('run_2', [outcome(40, 40, 0.01)], 'Other')]
    const f = correctionFactor(five, 'idea ')!
    expect(f.tests).toBe(MIN_TESTS_FOR_CORRECTION)
    expect(f.factor).toBe(0.25) // median 0.15 clamped up; the other idea's test is ignored
  })

  it('fits a trial-to-use shift that moves the prediction by the factor', () => {
    const c = cfg({ seeds: 3 })
    const before = predictedAt(c, 14)
    const fit = fitCorrection(c, 0.5, 5)
    expect(fit.adoptShift).toBeLessThan(0)
    expect(predictedAt({ ...c, correction: fit }, 14)).toBeCloseTo(before * 0.5, 1)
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

  it('keeps the full custom branch text so reopening matches the same rules', () => {
    const text = 'we will run a big marketing push across many cities and then add a price discount'
    const s = customShock(text, 12)
    expect(s.label.length).toBeLessThanOrEqual(48)
    expect(s.text).toBe(text)
    expect(customShock(s.text!, 12).adjust).toEqual(s.adjust)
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

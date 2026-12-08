// Hidden-answer test. For each idea and each hidden customer process ("world"):
//   1. Generate 30 days of messy Stripe, usage and waitlist logs.
//   2. Convert the logs as of day 14 into the Customer Data upload, as a founder would.
//   3. Run Baseline and Customer Data with the app's default settings.
//   4. Compare the forecast for day 30 with the hidden day-30 answer from the same conversion.
// Customer Data starts from the day-14 state, so its day-16 point is the day-30 forecast.
// A naive benchmark, "day 30 looks like day 14", shows whether the simulation adds anything.
// Run: npm run accuracy
import { writeFileSync, mkdirSync } from 'node:fs'
import { expect, it } from 'vitest'
import { defaultSensitivity } from '../../src/engine/drivers'
import { BASE_SEED, simMarket } from '../../src/engine/market'
import { reduceCustomerFile } from '../../src/engine/privacy'
import { runEnsemble } from '../../src/engine/simulate'
import { FACTOR_RANGE, PRIOR_EXPECTED, marketKey, pooledFactor } from '../../src/engine/calibration'
import { fitCorrection } from '../../src/engine/correction'
import type { RunConfig } from '../../src/engine/types'
import { IDEAS, WORLDS } from './ideas'
import { EXPORT_DAY, HIDDEN_DAY, activeShareOf, generateLogs, toCsv, toStatusRows } from './synthetic-logs'

const CUSTOMERS = 300
const AHEAD = HIDDEN_DAY - EXPORT_DAY
const cfg = (over: Partial<RunConfig>): RunConfig => ({ mode: 'rule', depth: 10, seeds: 5, profiles: 100, days: 30, baseSeed: BASE_SEED, sensitivity: defaultSensitivity(), ...over })
const pct = (x: number) => `${(x * 100).toFixed(1)}%`

it('forecasts a hidden day-30 answer from day-14 logs', () => {
  const rows: Array<Record<string, unknown>> = []
  for (const idea of IDEAS) {
    const market = simMarket(idea.market)
    const base = runEnsemble(cfg({ market }))
    for (const [wi, world] of WORLDS.entries()) {
      const logs = generateLogs(world, CUSTOMERS, 1000 + wi * 17 + IDEAS.indexOf(idea) * 101, idea.features)
      const exp = toStatusRows(logs, EXPORT_DAY)
      const truth = toStatusRows(logs, HIDDEN_DAY)
      // The founder's upload, with the extra columns real exports have.
      const csv = toCsv(exp.rows)
      const report = reduceCustomerFile(csv, 'customers.csv')
      expect(report.piiFields).toContain('email')
      expect(report.piiFields).toContain('notes')
      expect(report.droppedFields).toContain('plan')
      expect(csv).not.toMatch(/ourstartup\.com/)
      expect(exp.cleaned.futureEvents).toBeGreaterThan(0)
      const cd = runEnsemble(cfg({ mode: 'customer_data', market, priors: report.priors }))
      const at = cd.series[AHEAD]
      const now = activeShareOf(exp.rows)
      const hidden = activeShareOf(truth.rows)
      rows.push({
        idea: idea.tag,
        world: world.name,
        rows: exp.rows.length,
        day14Active: now,
        hiddenDay30Active: hidden,
        customerData: { p10: at.p10, p50: at.p50, p90: at.p90, start: cd.series[0].p50, action: cd.verdict.action },
        baseline: { reachedP50: base.series[HIDDEN_DAY].reached.p50, p50: base.final.p50, action: base.verdict.action },
        errorPts: { customerData: (at.p50 - hidden) * 100, naive: (now - hidden) * 100, baselineReached: (base.series[HIDDEN_DAY].reached.p50 - hidden) * 100 },
        inBand: hidden >= at.p10 && hidden <= at.p90,
        cleaned: exp.cleaned,
      })
    }
  }

  const tbl = rows.map((r: any) => ({
    idea: r.idea, world: r.world, rows: r.rows,
    'day 14': pct(r.day14Active), 'hidden day 30': pct(r.hiddenDay30Active),
    'CD forecast': `${pct(r.customerData.p50)} (${pct(r.customerData.p10)}–${pct(r.customerData.p90)})`,
    'CD err': r.errorPts.customerData.toFixed(1), 'naive err': r.errorPts.naive.toFixed(1),
    'baseline err': r.errorPts.baselineReached.toFixed(1), 'in band': r.inBand ? 'yes' : 'no',
  }))
  console.table(tbl)
  const mae = (k: string) => rows.reduce((a, r: any) => a + Math.abs(r.errorPts[k]), 0) / rows.length
  const bias = (k: string) => rows.reduce((a, r: any) => a + r.errorPts[k], 0) / rows.length
  const coverage = rows.filter((r: any) => r.inBand).length / rows.length
  const summary = {
    cases: rows.length,
    meanAbsErrorPts: { customerData: mae('customerData'), naive: mae('naive'), baselineReached: mae('baselineReached') },
    meanSignedErrorPts: { customerData: bias('customerData'), naive: bias('naive'), baselineReached: bias('baselineReached') },
    bandCoverage: coverage,
  }
  console.log(JSON.stringify(summary, null, 2))
  mkdirSync('e2e/results', { recursive: true })
  writeFileSync('e2e/results/hidden-answer.json', JSON.stringify({ ranAt: new Date().toISOString(), customers: CUSTOMERS, exportDay: EXPORT_DAY, hiddenDay: HIDDEN_DAY, summary, rows }, null, 2) + '\n')

  // What the tool must get right: with real progress, a better world must forecast higher.
  for (const idea of IDEAS) {
    const f = rows.filter((r: any) => r.idea === idea.tag).map((r: any) => r.customerData.p50)
    expect(f[0], `${idea.tag}: strong ≥ middling`).toBeGreaterThanOrEqual(f[1])
    expect(f[1], `${idea.tag}: middling ≥ weak`).toBeGreaterThanOrEqual(f[2])
  }
})


// The tool's own fix for a wrong forecast: log real 14-day tests of 40 people, then correct.
// Each test is drawn from the hidden world. The true rate comes from 4,000 pilot customers.
// Compares the pooled, shrunk factor the app uses after 1, 3 and 5 tests with the old rule
// (median of 5 ratios, nothing before 5), and checks that tests at an earlier price still help.
const AFTER_TESTS = [1, 3, 5] as const
const OLD_MIN_TESTS = 5
it('logged tests move the baseline forecast toward the hidden rate from the first test', () => {
  const out: Array<Record<string, any>> = []
  for (const idea of IDEAS) {
    const market = simMarket(idea.market)
    const config = cfg({ market })
    const predicted = runEnsemble(config).series[14].reached.p50
    for (const [wi, world] of WORLDS.entries()) {
      const truthRows = toStatusRows(generateLogs(world, 4000, 9000 + wi, idea.features, true), 14).rows
      const trueRate = activeShareOf(truthRows)
      const ks: number[] = []
      for (let t = 0; t < OLD_MIN_TESTS; t++) {
        const rows = toStatusRows(generateLogs(world, 40, 5000 + wi * 31 + t * 7 + IDEAS.indexOf(idea) * 211, idea.features, true), 14).rows
        ks.push(rows.filter((r) => r.status === 'using' || r.status === 'paying').length)
      }
      const corrected = (factor: number, tests: number) => runEnsemble({ ...config, correction: fitCorrection(config, factor, tests) }).series[14].reached.p50
      const row: Record<string, any> = { idea: idea.tag, world: world.name, tests: ks.map((k) => `${k}/40`).join(' '), trueRate, before: predicted, errBefore: (predicted - trueRate) * 100 }
      for (const n of AFTER_TESTS) {
        const f = pooledFactor(ks.slice(0, n).map((k) => ({ converted: k, exposed: 40, predicted })))
        row[`err${n}`] = (corrected(f, n) - trueRate) * 100
        row[`factor${n}`] = f
      }
      const sorted = ks.map((k) => k / 40 / predicted).sort((a, b) => a - b)
      const oldFactor = Math.min(FACTOR_RANGE[1], Math.max(FACTOR_RANGE[0], sorted[2]))
      row.errOld5 = (corrected(oldFactor, OLD_MIN_TESTS) - trueRate) * 100
      out.push(row)
    }
  }
  console.table(out.map((r) => ({ idea: r.idea, world: r.world, tests: r.tests, 'true day-14': pct(r.trueRate), before: pct(r.before), 'err before': r.errBefore.toFixed(1), 'err 1 test': r.err1.toFixed(1), 'err 3': r.err3.toFixed(1), 'err 5': r.err5.toFixed(1), 'old err 5': r.errOld5.toFixed(1) })))
  const mae = (k: string) => out.reduce((a, r) => a + Math.abs(r[k]), 0) / out.length
  const summary = {
    cases: out.length,
    priorExpected: PRIOR_EXPECTED,
    meanAbsErrorPts: { before: mae('errBefore'), after1: mae('err1'), after3: mae('err3'), after5: mae('err5'), oldRuleAfter5: mae('errOld5'), oldRuleBefore5: mae('errBefore') },
    improvedAfter1: out.filter((r) => Math.abs(r.err1) < Math.abs(r.errBefore)).length,
  }
  console.log(JSON.stringify(summary, null, 2))
  writeFileSync('e2e/results/correction-loop.json', JSON.stringify({ ranAt: new Date().toISOString(), summary, rows: out }, null, 2) + '\n')
  expect(summary.meanAbsErrorPts.after1).toBeLessThan(summary.meanAbsErrorPts.before)
  expect(summary.meanAbsErrorPts.after3).toBeLessThan(summary.meanAbsErrorPts.after1)
  expect(summary.meanAbsErrorPts.after5).toBeLessThanOrEqual(summary.meanAbsErrorPts.oldRuleAfter5 + 0.5)
})

// A founder who follows a FIX grade changes the price, then tests again. Tests at the old price
// were scored against the old price's prediction, so their observed ÷ predicted still says how far
// the model is off for this idea. Before this change they were dropped and the count restarted.
it('tests at an earlier price still correct the forecast at the new price', () => {
  const out: Array<Record<string, any>> = []
  for (const idea of IDEAS) {
    if (!idea.market.pricePerMonth) continue
    const oldMarket = simMarket(idea.market)
    const p = idea.market.pricing
    const newMarket = simMarket({ ...idea.market, pricePerMonth: idea.market.pricePerMonth * 0.6, ...(p && 'amount' in p ? { pricing: { ...p, amount: (p.amount as number) * 0.6 } } : {}) } as typeof idea.market)
    expect(marketKey(newMarket)).not.toBe(marketKey(oldMarket))
    const oldCfg = cfg({ market: oldMarket })
    const newCfg = cfg({ market: newMarket })
    const predOld = runEnsemble(oldCfg).series[14].reached.p50
    const predNew = runEnsemble(newCfg).series[14].reached.p50
    for (const [wi, world] of WORLDS.entries()) {
      // The hidden world doesn't model price, so the true rate is the same at both prices. What
      // carries over is how far off the model is.
      const trueRate = activeShareOf(toStatusRows(generateLogs(world, 4000, 9000 + wi, idea.features, true), 14).rows)
      const ks = Array.from({ length: 3 }, (_, t) => toStatusRows(generateLogs(world, 40, 7000 + wi * 31 + t * 7 + IDEAS.indexOf(idea) * 211, idea.features, true), 14).rows.filter((r) => r.status === 'using' || r.status === 'paying').length)
      const f = pooledFactor(ks.map((k) => ({ converted: k, exposed: 40, predicted: predOld })))
      const after = runEnsemble({ ...newCfg, correction: fitCorrection(newCfg, f, ks.length) }).series[14].reached.p50
      out.push({ idea: idea.tag, world: world.name, errBefore: (predNew - trueRate) * 100, errAfter: (after - trueRate) * 100 })
    }
  }
  console.table(out.map((r) => ({ ...r, errBefore: r.errBefore.toFixed(1), errAfter: r.errAfter.toFixed(1) })))
  const mae = (k: string) => out.reduce((a, r) => a + Math.abs(r[k]), 0) / out.length
  console.log(JSON.stringify({ carryOver: { cases: out.length, before: mae('errBefore'), after: mae('errAfter') } }, null, 2))
  expect(out.length).toBeGreaterThan(0)
  expect(mae('errAfter')).toBeLessThan(mae('errBefore'))
})

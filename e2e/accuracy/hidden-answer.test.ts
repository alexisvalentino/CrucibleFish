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
import { FACTOR_RANGE, MIN_TESTS_FOR_CORRECTION } from '../../src/engine/calibration'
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


// The tool's own fix for a wrong forecast: log 5 real 14-day tests of 40 people, then correct.
// Each test is drawn from the hidden world. The true rate comes from 4,000 pilot customers.
it('5 logged tests move the baseline forecast toward the hidden rate', () => {
  const out: Array<Record<string, unknown>> = []
  for (const idea of IDEAS) {
    const market = simMarket(idea.market)
    const config = cfg({ market })
    const base = runEnsemble(config)
    const predicted = base.series[14].reached.p50
    for (const [wi, world] of WORLDS.entries()) {
      const truthRows = toStatusRows(generateLogs(world, 4000, 9000 + wi, idea.features, true), 14).rows
      const trueRate = activeShareOf(truthRows)
      const ratios: number[] = []
      const tests: string[] = []
      for (let t = 0; t < MIN_TESTS_FOR_CORRECTION; t++) {
        const rows = toStatusRows(generateLogs(world, 40, 5000 + wi * 31 + t * 7 + IDEAS.indexOf(idea) * 211, idea.features, true), 14).rows
        const k = rows.filter((r) => r.status === 'using' || r.status === 'paying').length
        tests.push(`${k}/40`)
        ratios.push(k / 40 / predicted)
      }
      const sorted = [...ratios].sort((a, b) => a - b)
      const factor = Math.min(FACTOR_RANGE[1], Math.max(FACTOR_RANGE[0], sorted[2]))
      const corr = fitCorrection(config, factor, MIN_TESTS_FOR_CORRECTION)
      const after = runEnsemble({ ...config, correction: corr }).series[14].reached.p50
      out.push({ idea: idea.tag, world: world.name, tests: tests.join(' '), trueRate, before: predicted, factor, after, errBefore: (predicted - trueRate) * 100, errAfter: (after - trueRate) * 100, clamped: factor !== sorted[2] })
    }
  }
  console.table(out.map((r: any) => ({ idea: r.idea, world: r.world, tests: r.tests, 'true day-14': pct(r.trueRate), before: pct(r.before), factor: r.factor.toFixed(2) + (r.clamped ? ' (capped)' : ''), after: pct(r.after), 'err before': r.errBefore.toFixed(1), 'err after': r.errAfter.toFixed(1) })))
  const mae = (k: string) => out.reduce((a, r: any) => a + Math.abs(r[k]), 0) / out.length
  const summary = { meanAbsErrorPtsBefore: mae('errBefore'), meanAbsErrorPtsAfter: mae('errAfter'), improved: out.filter((r: any) => Math.abs(r.errAfter) < Math.abs(r.errBefore)).length, cases: out.length, capped: out.filter((r: any) => r.clamped).length }
  console.log(JSON.stringify(summary, null, 2))
  writeFileSync('e2e/results/correction-loop.json', JSON.stringify({ ranAt: new Date().toISOString(), summary, rows: out }, null, 2) + '\n')
  expect(summary.meanAbsErrorPtsAfter).toBeLessThan(summary.meanAbsErrorPtsBefore)
})

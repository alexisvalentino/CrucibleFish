import { ACTION_NAME } from './actions'
import { describe, expect, it } from 'vitest'
import { runSummary } from './summary'
import { defaultSensitivity } from './drivers'
import { BASE_SEED } from './market'
import { runEnsemble } from './simulate'
import type { OutcomeRecord, SavedRun } from './types'
import { SAMPLE_BRIEF } from '@/hooks/use-workbench'

const cfg = { mode: 'rule' as const, depth: 10 as const, seeds: 5, profiles: 100, days: 30, baseSeed: BASE_SEED, sensitivity: defaultSensitivity() }
const r = runEnsemble({ ...cfg, market: SAMPLE_BRIEF.market })
const outcome = (over: Partial<OutcomeRecord> = {}): OutcomeRecord => ({
  loggedAt: '2026-12-08T00:00:00Z', cohort: 'c', offer: 'o', price: '$15/month', exposed: 40, converted: 6, windowDays: 14,
  predicted: 0.05, brier: 0.01, logLoss: 0.3, covered: false, grade: 'GO', ...over,
})

describe('report summary', () => {
  it('says what the simulation found and what to do, with nothing logged', () => {
    const s = runSummary(SAMPLE_BRIEF, r)
    expect(s.happened[0]).toMatch(new RegExp(`^The simulation says “${ACTION_NAME[r.verdict.action]}”: [\\d.]+% of simulated customers are active on day 30 \\(range`))
    expect(s.happened.some((l) => /helps most|holds it back most/.test(l))).toBe(true)
    expect(s.evidence).toEqual([])
    expect(s.next[0]).toMatch(/^Run the 14-day test with \d+ people in the plan\. The model expects about \d+ to be using or paying by day 14 \(likely \d+ to \d+\)\. Go at \d+ or more, stop below \d+\.( It is bigger than 40 so the go mark is at least 5; at 40 a person or two would decide the grade\.)?$/)
    // Where the simulated customers ended up, which groups respond, and what would change the call.
    expect(s.happened.some((l) => /^By day 30, about \d+% of simulated customers are using or paying, about \d+% are still trying it, about \d+% tried it and quit, and about \d+% haven't tried it yet\.$/.test(l))).toBe(true)
    expect(s.happened.some((l) => /group responds best|customer groups land close together/.test(l))).toBe(true)
    const withChanges = runSummary(SAMPLE_BRIEF, { ...r, changes: { thresholds: ['The median is 9.0%.'], levers: [{ input: 'price', to: '$40/month', action: 'HOLD', p50: 0.11 }] } })
    expect(withChanges.happened).toContain('One change would flip the call: price $40/month gives “Fix first” (11.0% active on day 30).')
    expect(runSummary(SAMPLE_BRIEF, { ...r, changes: { thresholds: ['The median is 9.0%.'], levers: [] } }).happened).toContain('The median is 9.0%.')
    // An AI review that moved nothing says so in words, not "+0.0 pts".
    const same = runSummary(SAMPLE_BRIEF, { ...r, baseline: { ...r.final, action: r.verdict.action, pairs: { pairs: [] } as never } })
    expect(same.happened).toContain('The AI review of each customer group left the rules-only result unchanged.')
    expect(s.next.at(-1)).toMatch(/^Click Start test before you test/)
    expect(s.trust).toMatch(/^Nothing here is measured yet/)
    expect(s.next.length).toBeLessThanOrEqual(4)
  })

  it('leads the next steps with the last real grade and says how the model compares', () => {
    const passRule = { people: 40, days: 14, goAt: 2, stopBelow: 1, source: 'model' as const }
    const go = runSummary(SAMPLE_BRIEF, r, { outcomes: [outcome({ decision: { choice: 'continue', note: 'Build it', decidedAt: 'x' } })], passRule })
    expect(go.evidence[0]).toBe('6 of 40 people after 14 days (15.0%, the model expected 5.0%), graded GO (at or above the go mark), outside the model’s range. You chose: Continue (“Build it”). From this count alone, the chance that the real rate is at or above your go mark is about 99 in 100.')
    expect(go.evidence[1]).toMatch(/converted 3\.0× what the model expected\. The model is too pessimistic/)
    expect(go.next[0]).toMatch(/^The last test passed/)
    expect(go.next).toContain('Re-run with the correction from your tests, so the next prediction starts from what really happened.')
    expect(go.next.some((l) => /^Click Start test/.test(l))).toBe(false)
    expect(go.trust).toMatch(/1 real test\. One or two tests can still be luck/)

    const stop = runSummary(SAMPLE_BRIEF, r, { outcomes: [outcome({ converted: 2, grade: 'STOP', covered: true })], passRule })
    expect(stop.next[0]).toMatch(/^The last test fell below the stop mark/)
    // 2 observed against 2 expected: close, so no correction step.
    expect(stop.evidence[1]).toMatch(/close to what the model expected \(1\.00×\)/)
    expect(stop.next.some((l) => /correction/.test(l))).toBe(false)

    const three = runSummary(SAMPLE_BRIEF, r, { outcomes: [outcome(), outcome(), outcome({ grade: 'FIX' })], passRule })
    expect(three.next[0]).toMatch(/^The last test landed between the marks\. Fix /)
    expect(three.trust).toMatch(/^This rests on 3 real tests/)
  })

  it('says why the test is bigger, and gives the luck warning as one short line', () => {
    const low = { ...r, series: r.series.map((d) => (d.day === 14 ? { ...d, reached: { p10: 0.01, p50: 0.025, p90: 0.04 } } : d)) }
    const s = runSummary(SAMPLE_BRIEF, low)
    expect(s.next[0]).toMatch(/^Run the 14-day test with 200 people in the plan\. The model expects about 5 .* It is bigger than 40 so the go mark is at least 5; at 40 a person or two would decide the grade\.$/)
    expect(s.next.some((l) => l.startsWith('The test uses'))).toBe(false)
    const rare = { ...r, series: r.series.map((d) => (d.day === 14 ? { ...d, reached: { p10: 0, p50: 0.001, p90: 0.01 } } : d)) }
    expect(runSummary(SAMPLE_BRIEF, rare).next).toContain("Change the offer or price first: at 400 people a go mark of 1 can't be told apart from luck.")
  })

  it('does not score estimated results', () => {
    const s = runSummary(SAMPLE_BRIEF, r, { outcomes: [outcome({ quality: 'estimated', grade: undefined })] })
    expect(s.evidence).toEqual(['6 of 40 people after 14 days (15.0%, the model expected 5.0%), estimated, so not scored.'])
    expect(s.trust).toMatch(/^Nothing here is measured yet/)
  })

  it('says what changed since the last run of the same idea', () => {
    const cheaper = { ...SAMPLE_BRIEF, market: { ...SAMPLE_BRIEF.market!, pricePerMonth: 5 } }
    const r2 = runEnsemble({ ...cfg, market: cheaper.market })
    const before: SavedRun = { id: 'run_a', createdAt: '2026-12-01T00:00:00Z', brief: SAMPLE_BRIEF, result: r }
    const after: SavedRun = { id: 'run_b', createdAt: '2026-12-02T00:00:00Z', brief: cheaper, result: r2 }
    const other: SavedRun = { id: 'run_c', createdAt: '2026-12-03T00:00:00Z', brief: { ...SAMPLE_BRIEF, ideaName: 'Other' }, result: r }
    const s = runSummary(cheaper, r2, { runs: [before, after, other], runId: 'run_b' })
    expect(s.happened.at(-1)).toMatch(/^After changing price \$15\/month → \$5\/month, day-30 active moved [+−][\d.]+ pts/)
    // An unpublished run compares with the newest saved run of the same idea.
    expect(runSummary(cheaper, r2, { runs: [before, other] }).happened.at(-1)).toMatch(/^After changing price/)
    // No earlier run of this idea: no history line.
    expect(runSummary(SAMPLE_BRIEF, r, { runs: [before], runId: 'run_a' }).happened.some((l) => /^After changing|^Compared with/.test(l))).toBe(false)
  })
})

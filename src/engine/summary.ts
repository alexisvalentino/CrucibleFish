import { quotedAction } from './actions'
import { plan } from './advice'
import { rangeText, riskRegister } from './assumptions'
import { DECISION_LABEL, checkInReading, isMeasured, markChanceSentence, sameExperiment } from './calibration'
import { compareRuns } from './compare'
import type { Brief, EnsembleResult, OutcomeRecord, PassRule, SavedRun } from './types'

/**
 * What happened and what to do, for the top of the report. Built only from the run and the founder's
 * own saved runs, by fixed rules, so it is the same every time and works with no AI. The AI summary
 * rewrites these same facts in fewer words; it is given nothing else.
 */
export interface RunSummary {
  /** One line each: the simulation's call, the strongest pull each way, and the history of this idea. */
  happened: string[]
  /** Real results, newest last, in plain words. Empty when none are logged. */
  evidence: string[]
  /** The next thing to do, most important first. */
  next: string[]
  /** How far to trust this, in one line. */
  trust: string
}

const pct = (v: number) => `${(v * 100).toFixed(1)}%`
const pts = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v * 100).toFixed(1)} pts`
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

const GRADE_TEXT = { GO: 'GO (at or above the go mark)', FIX: 'FIX (between the marks)', STOP: 'STOP (below the stop mark)' } as const

function resultLine(o: OutcomeRecord, rule?: PassRule): string {
  const base = `${o.converted} of ${o.exposed} people after ${o.windowDays} days (${pct(o.converted / o.exposed)}, the model expected ${pct(o.predicted)})`
  if (o.checkIn) return rule ? `${base}, an early check-in, not scored. ${checkInReading(rule, o.converted, o.exposed, o.windowDays).sentence}` : `${base}, an early check-in, not scored.`
  if (!isMeasured(o)) return o.stated ? `${base}, people who said they would rather than people who did, so not scored.` : `${base}, estimated, so not scored.`
  const grade = o.grade ? `, graded ${GRADE_TEXT[o.grade]}` : ''
  const band = o.covered ? '' : ', outside the model’s range'
  const decided = o.decision ? `. You chose: ${DECISION_LABEL[o.decision.choice]}${o.decision.note ? ` (“${o.decision.note}”)` : ''}` : ''
  // How sure the grade is, from the count alone. Only with the frozen rule the grade was set against.
  const chance = o.grade && rule ? ` ${markChanceSentence(rule, o.converted, o.exposed)}` : ''
  return `${base}${grade}${band}${decided}.${chance}`
}

/** Measured results only, observed ÷ expected across them. */
function modelVsReality(outcomes: OutcomeRecord[]): string | undefined {
  const m = outcomes.filter(isMeasured)
  if (!m.length) return undefined
  const observed = m.reduce((a, o) => a + o.converted, 0)
  const expected = m.reduce((a, o) => a + o.exposed * o.predicted, 0)
  if (!(expected > 0)) return undefined
  const ratio = observed / expected
  const tests = plural(m.length, 'measured test')
  if (ratio >= 1.25) return `Across ${tests}, real people converted ${ratio.toFixed(1)}× what the model expected. The model is too pessimistic for this idea.`
  if (ratio <= 0.8) return `Across ${tests}, real people converted ${ratio.toFixed(2)}× what the model expected. The model is too optimistic for this idea.`
  return `Across ${tests}, real results are close to what the model expected (${ratio.toFixed(2)}×).`
}

export function runSummary(brief: Brief, r: EnsembleResult, opts: { outcomes?: OutcomeRecord[]; passRule?: PassRule; runs?: SavedRun[]; runId?: string } = {}): RunSummary {
  const outcomes = opts.outcomes ?? []
  const p = plan(brief, r)
  const happened: string[] = []

  happened.push(`The simulation says ${quotedAction(r.verdict.action)}: ${pct(r.final.p50)} of simulated customers are active on day 30 (range ${pct(r.final.p10)} to ${pct(r.final.p90)}).`)
  if (r.baseline) {
    const moved = r.final.p50 - r.baseline.p50
    happened.push(
      Math.abs(moved) < 0.0005
        ? `The AI review of each customer group left the rules-only result unchanged.`
        : `The AI review moved that by ${pts(moved)} from the rules-only ${pct(r.baseline.p50)}${r.baseline.action !== r.verdict.action ? `, which changed the action from ${quotedAction(r.baseline.action)}` : ''}.`,
    )
  }
  // Where the simulated customers ended up. Means across seeds, so whole percents: they won't match the P50 to the decimal.
  const end = r.series.at(-1)?.shares
  if (end) {
    const whole = (v: number) => `about ${Math.round(v * 100)}%`
    happened.push(`By day 30, ${whole(end.using + end.paying)} of simulated customers are using or paying, ${whole(end.trying)} are still trying it, ${whole(end.stopped + end.left)} tried it and quit, and ${whole(end.unaware + end.heard)} haven't tried it yet.`)
  }
  const up = p.works[0]
  const down = p.blocks[0]
  if (up && down) happened.push(`${up.label} helps most (${pts(up.points / 100)}); ${down.label} holds it back most (${pts(down.points / 100)}).`)
  else if (down) happened.push(`${down.label} holds it back most (${pts(down.points / 100)}), and nothing gives it a clear lift.`)
  else if (up) happened.push(`${up.label} helps most (${pts(up.points / 100)}), and nothing holds it back much.`)
  if (p.forces) happened.push(p.forces.sentence)
  const groups = [...(r.cohorts ?? [])].sort((a, b) => b.activeShare - a.activeShare)
  if (groups.length >= 2) {
    const best = groups[0]
    const worst = groups[groups.length - 1]
    happened.push(
      best.activeShare - worst.activeShare >= 0.05
        ? `The ${best.segment} group responds best (${pct(best.activeShare)} active on day 30) and ${worst.segment} least (${pct(worst.activeShare)}).`
        : `All ${groups.length} customer groups land close together (${pct(worst.activeShare)} to ${pct(best.activeShare)} active on day 30).`,
    )
  }
  // What would change the call: a single input first, else the distance to the threshold.
  const lever = r.changes?.levers[0]
  if (lever) happened.push(`One change would flip the call: ${lever.input} ${lever.to} gives ${quotedAction(lever.action)} (${pct(lever.p50)} active on day 30).`)
  else if (r.changes?.thresholds[0]) happened.push(r.changes.thresholds[0])
  // How much the call rests on the hand-set rates.
  const range = rangeText(r)
  if (range) happened.push(range)

  // History: how this run compares with the one before it of the same idea.
  const runs = opts.runs ?? []
  const self = runs.find((x) => x.id === opts.runId)
  const same = runs.filter((x) => sameExperiment(x, brief)).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const before = self ? (runs.find((x) => x.id === self.parentId) ?? same.filter((x) => x.createdAt < self.createdAt).at(-1)) : same.at(-1)
  if (before && before.id !== self?.id) {
    const now: SavedRun = self ?? { id: 'current', createdAt: new Date(8.64e15).toISOString(), brief, result: r }
    const c = compareRuns(before, now)
    const changed = c.inputs.filter((i) => i.name !== 'Idea').map((i) => `${i.name.toLowerCase()} ${i.a} → ${i.b}`)
    const move = c.headline[0]
    if (changed.length || Math.abs(move.delta) >= 0.005) {
      const what = changed.length ? `After changing ${changed.slice(0, 2).join(' and ')}${changed.length > 2 ? ` and ${changed.length - 2} more` : ''}` : 'Compared with the previous run'
      happened.push(`${what}, day-30 active moved ${pts(move.delta)}${c.actionChanged ? ` and the action went from ${quotedAction(c.a.result.verdict.action)} to ${quotedAction(r.verdict.action)}` : ''}.`)
    }
  }

  // Daily counts are progress, not results: one line for the latest instead of one per day.
  const daily = outcomes.filter((o) => o.progress)
  const evidence = outcomes.filter((o) => !o.progress).map((o) => resultLine(o, opts.passRule))
  const latest = [...daily].sort((a, b) => a.windowDays - b.windowDays).at(-1)
  if (latest) evidence.push(`\ logged during the test, not scored. The latest, day \: \ of \ people (\, the model expected \ by then).`)
  const fit = modelVsReality(outcomes)
  if (fit) evidence.push(fit)

  const next: string[] = []
  const last = [...outcomes].reverse().find(isMeasured)
  if (last?.grade === 'GO') next.push('The last test passed. Build the smallest real version and charge for it, then run the test again at a bigger size. Check the same people again at day 30 or later: two weeks of use shows they kept going, not that it has become a habit.')
  else if (last?.grade === 'FIX') next.push(`The last test landed between the marks. Fix ${p.priority ? p.priority.label : 'the biggest blocker'} and test again before building more.`)
  else if (last?.grade === 'STOP') next.push('The last test fell below the stop mark. Change who it’s for, the offer or the price before testing again.')
  else {
    // The same counts the pass rule shows: day-14 conversion among people reached, out of the test group.
    const d = r.series[Math.min(p.test.days, r.series.length - 1)]
    const band = d.reached ?? d
    const [lo, mid, hi] = [Math.floor(band.p10 * p.test.people), Math.round(band.p50 * p.test.people), Math.ceil(band.p90 * p.test.people)]
    next.push(`Run the ${p.test.days}-day test with ${p.test.people} people in the plan. The model expects about ${mid} to be using or paying by day ${p.test.days} (likely ${lo} to ${hi}). Go at ${p.test.goAt} or more, stop below ${p.test.stopBelow}.`)
  }
  if (last && fit && !/close to/.test(fit)) next.push('Re-run with the correction from your tests, so the next prediction starts from what really happened.')
  if (p.priority && last?.grade !== 'FIX') next.push(`Fix ${p.priority.label} first: ${p.priority.fix.charAt(0).toLowerCase()}${p.priority.fix.slice(1)}`)
  // The hand-set rate this result leans on most, when it can change the call. Only before any real test.
  const risky = riskRegister(r)?.find((x) => x.risk === 'high')
  if (risky && !last) next.push(`Check the riskiest guess, "${risky.name.toLowerCase()}": ${risky.test.charAt(0).toLowerCase()}${risky.test.slice(1)}`)
  // The plan below has the full note; here one line is enough.
  if (p.sizeReason && !last) {
    const at = next.findIndex((l) => l.startsWith('Run the '))
    next[at] += ` It is bigger than 40 so the go mark is at least 5; at 40 a person or two would decide the grade.`
  }
  if (p.sizeNote) next.push(p.readablePeople ? `Test with about ${p.readablePeople.toLocaleString('en-US')} people, not ${p.test.people}: a go mark of ${p.test.goAt} can't be told apart from luck.` : `Change the offer or price first: at ${p.test.people} people a go mark of ${p.test.goAt} can't be told apart from luck.`)
  if (!opts.passRule && !outcomes.length) next.push('Click Start test before you test, so the prediction and pass marks are saved before you see the result.')

  const measured = outcomes.filter(isMeasured).length
  const trust =
    measured >= 3
      ? `This rests on ${plural(measured, 'real test')} of this idea plus hand-set rules. The real results count for more than the simulation.`
      : measured > 0
        ? `This rests mostly on hand-set rules and ${plural(measured, 'real test')}. One or two tests can still be luck.`
        : 'Nothing here is measured yet. Every number comes from hand-set rules about fictional customers, so treat it as a bar to beat, not a forecast.'

  return { happened, evidence, next: next.slice(0, 4), trust }
}

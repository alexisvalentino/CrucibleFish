import type { DriverImpact } from './types'

/**
 * The four forces of switching from jobs-to-be-done research (Moesta and Spiek): people leave what
 * they use today when the push away from it plus the pull of the new option outweighs their anxiety
 * about the new option plus their habit with the old one. This only regroups the existing driver
 * contributions; it adds no numbers. Drivers about how word travels or how use sticks after
 * switching (channel reach, social contagion, referrals, habit formation, segment fit) are not one of
 * the four forces and are left out.
 */
export type Force = 'push' | 'pull' | 'anxiety' | 'habit'

export const FORCE_OF: Record<string, Force> = {
  workaround_gap: 'push',
  trigger_events: 'push',
  core_value: 'pull',
  feature_depth: 'pull',
  trust_blocker: 'anxiety',
  price_friction: 'anxiety',
  onboarding_friction: 'anxiety',
  support_load: 'anxiety',
  switching_cost: 'habit',
  competitor_pressure: 'habit',
}

export const FORCE_LABEL: Record<Force, string> = {
  push: 'Push away from today’s option',
  pull: 'Pull of yours',
  anxiety: 'Anxiety about trying yours',
  habit: 'Habit with today’s option',
}

export interface ForceRow {
  force: Force
  label: string
  /** Sum of the grouped drivers' contributions to day-30 active, in points. Positive helps. */
  points: number
  /** Driver labels in this group, largest effect first. */
  drivers: string[]
}

export interface Forces {
  rows: ForceRow[]
  /** Push plus pull, in points. */
  forward: number
  /** Anxiety plus habit, in points. Usually negative. */
  back: number
  /** One plain sentence: which side is stronger and the biggest force holding it back. */
  sentence: string
}

const ORDER: Force[] = ['push', 'pull', 'anxiety', 'habit']
const pts = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}`

/** Group a run's driver contributions into the four forces. Undefined when no grouped driver is in the run. */
export function forcesOf(drivers: DriverImpact[]): Forces | undefined {
  const inRun = drivers.filter((d) => FORCE_OF[d.id])
  if (!inRun.length) return undefined
  const rows = ORDER.map((force) => {
    const ds = inRun.filter((d) => FORCE_OF[d.id] === force).sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact))
    return { force, label: FORCE_LABEL[force], points: ds.reduce((a, d) => a + d.impact * 100, 0), drivers: ds.map((d) => d.label) }
  })
  const sum = (fs: Force[]) => rows.filter((r) => fs.includes(r.force)).reduce((a, r) => a + r.points, 0)
  const forward = sum(['push', 'pull'])
  const back = sum(['anxiety', 'habit'])
  const holding = rows.filter((r) => (r.force === 'anxiety' || r.force === 'habit') && r.points < -0.05).sort((a, b) => a.points - b.points)[0]
  const lead = forward + back >= 0 ? 'The reasons to switch outweigh what holds people back' : 'What holds people back outweighs the reasons to switch'
  const biggest = holding ? `. The biggest thing holding them back is ${holding.force === 'anxiety' ? 'anxiety about trying yours' : 'habit with today’s option'} (${holding.drivers[0].toLowerCase()} most)` : ''
  return { rows, forward, back, sentence: `${lead} (${pts(forward)} against ${pts(back)} points on day-30 active)${biggest}.` }
}

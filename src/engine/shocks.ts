import type { Shock } from './types'

export const SHOCK_PRESETS: Array<Omit<Shock, 'fromDay'> & { description: string }> = [
  {
    id: 'competitor_price_cut',
    label: 'Competitor −20% Price',
    description: 'A competitor undercuts price. Trial and paid conversion slow; paying users churn faster.',
    adjust: { try: -0.35, pay: -0.5, churn: 0.6 },
  },
  {
    id: 'cac_spike',
    label: 'CAC +50% Shock',
    description: 'Acquisition gets expensive. Fewer people hear about the idea each day.',
    adjust: { aware: -0.9 },
  },
  {
    id: 'remove_onboarding_step',
    label: 'Remove Step 2 Onboarding',
    description: 'One onboarding step is removed. More trials convert to active use.',
    adjust: { adopt: 0.6, dropTrial: -0.5 },
  },
  {
    id: 'onboarding_friction',
    label: 'Onboarding Friction Shock',
    description: 'A setup regression adds friction. Trials stall and drop.',
    adjust: { adopt: -0.6, dropTrial: 0.6 },
  },
]

/** Word rules for a typed change. Each one that matches adds its effect; the matches are shown to the founder. */
const RULES: Array<{ test: RegExp; name: string; effect: (t: string) => Partial<Shock['adjust']> }> = [
  { test: /price|discount|cheaper|free tier/, name: 'price', effect: (t) => ({ pay: /raise|increase|higher/.test(t) ? -0.4 : 0.4 }) },
  { test: /onboard|setup|signup|sign-up/, name: 'onboarding', effect: (t) => ({ adopt: /add|more|extra/.test(t) ? -0.4 : 0.4 }) },
  { test: /referral|invite|share/, name: 'referral', effect: () => ({ aware: 0.4 }) },
  { test: /\bads?\b|channel|marketing|seo/, name: 'marketing', effect: () => ({ aware: 0.5 }) },
  { test: /trust|review|security|guarantee/, name: 'trust', effect: () => ({ try: 0.35 }) },
]

const signed = (v: number) => `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(2).replace(/0$/, '')}`

/**
 * Parse a typed change into fixed adjustments from word rules. When no rule matches,
 * the change is not modelled and returns no adjustments, so an unrecognised idea
 * (for example "add dark mode") shows no simulated effect instead of a made-up lift.
 */
export function customShock(text: string, fromDay: number): Shock {
  const t = text.toLowerCase()
  const adjust: Shock['adjust'] = {}
  const rules: string[] = []
  for (const r of RULES) {
    if (!r.test.test(t)) continue
    for (const [k, v] of Object.entries(r.effect(t)) as Array<[keyof Shock['adjust'], number]>) {
      adjust[k] = (adjust[k] ?? 0) + v
      rules.push(`"${r.name}" → ${k} ${signed(v)}`)
    }
  }
  // `label` is shortened for display; `text` keeps the full wording so reopening the branch matches the same rules.
  return { id: 'custom', label: text.trim().slice(0, 48) || 'Custom change', text: text.trim().slice(0, 500), fromDay, adjust, rules }
}

/** True when a change has no effect at all, so it should not be run as a branch. */
export const isEmptyShock = (s?: Shock) => !s || Object.values(s.adjust).every((v) => !v)

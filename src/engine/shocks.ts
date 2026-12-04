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

/** Parse a free-text feature diff into a modest, transparent adjustment. */
export function customShock(text: string, fromDay: number): Shock {
  const t = text.toLowerCase()
  const adjust: Shock['adjust'] = {}
  const add = (k: keyof Shock['adjust'], v: number) => (adjust[k] = (adjust[k] ?? 0) + v)
  if (/price|discount|cheaper|free tier/.test(t)) add('pay', /raise|increase|higher/.test(t) ? -0.4 : 0.4)
  if (/onboard|setup|signup|sign-up/.test(t)) add('adopt', /add|more|extra/.test(t) ? -0.4 : 0.4)
  if (/referral|invite|share/.test(t)) add('aware', 0.4)
  if (/ads?|channel|marketing|seo/.test(t)) add('aware', 0.5)
  if (/trust|review|security|guarantee/.test(t)) add('try', 0.35)
  if (Object.keys(adjust).length === 0) add('adopt', 0.2)
  return { id: 'custom', label: text.trim().slice(0, 48) || 'Custom change', fromDay, adjust }
}

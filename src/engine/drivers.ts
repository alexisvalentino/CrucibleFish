import type { DepthTier, EffectKey, ProfileTraits } from './types'

export interface DriverDef {
  id: string
  label: string
  /** Log-odds effect on each transition at sensitivity 1. */
  effects: Partial<Record<EffectKey, number>>
  /** How strongly this driver applies to a given profile (mean ≈ 1). */
  weight: (p: ProfileTraits) => number
}

const flat = () => 1

/**
 * Driver catalogue, ordered by analytical priority. Overview models the first 5,
 * Insight the first 10, Precision all 15. Drivers outside the selected depth stay
 * at their default effect so the baseline does not change with depth; they are
 * simply not exposed or attributed separately.
 */
export const DRIVERS: DriverDef[] = [
  {
    id: 'workaround_gap',
    label: 'Workaround Gap',
    effects: { try: 0.55, adopt: 0.3 },
    weight: (p) => p.need * 2,
  },
  {
    id: 'onboarding_friction',
    label: 'Onboarding Friction',
    effects: { adopt: -0.5, dropTrial: 0.45 },
    weight: (p) => 1.5 - p.engagement,
  },
  {
    id: 'price_friction',
    label: 'Price Friction',
    effects: { pay: -0.55, churn: 0.25 },
    weight: (p) => p.priceSensitivity * 2,
  },
  {
    id: 'social_contagion',
    label: 'Social Contagion',
    effects: { womPositive: 0.45, womFriction: 0.35 },
    weight: (p) => p.connectedness * 2,
  },
  {
    id: 'trust_blocker',
    label: 'Trust Blocker',
    effects: { try: -0.4 },
    weight: (p) => p.trustNeed * 2,
  },
  {
    id: 'switching_cost',
    label: 'Switching Cost',
    effects: { try: -0.3, adopt: -0.2 },
    weight: (p) => 0.5 + p.need,
  },
  {
    id: 'core_value',
    label: 'Core Value',
    effects: { pay: 0.45, lapse: -0.3 },
    weight: (p) => p.need * 2,
  },
  {
    id: 'channel_reach',
    label: 'Channel Reach',
    effects: { aware: 0.4 },
    weight: flat,
  },
  {
    id: 'habit_formation',
    label: 'Habit Formation',
    effects: { lapse: -0.35, churn: -0.2 },
    weight: (p) => p.engagement * 2,
  },
  {
    id: 'trigger_events',
    label: 'Trigger Events',
    effects: { aware: 0.15, try: 0.25 },
    weight: flat,
  },
  {
    id: 'competitor_pressure',
    label: 'Competitor Pressure',
    effects: { churn: 0.3, lapse: 0.15 },
    weight: (p) => p.priceSensitivity * 2,
  },
  {
    id: 'support_load',
    label: 'Support Load',
    effects: { dropTrial: 0.25 },
    weight: (p) => 1.5 - p.engagement,
  },
  {
    id: 'feature_depth',
    label: 'Feature Depth',
    effects: { pay: 0.2 },
    weight: (p) => (p.segment === 'Power User' ? 2 : 0.7),
  },
  {
    id: 'referral_incentive',
    label: 'Referral Incentive',
    effects: { womPositive: 0.15 },
    weight: (p) => p.connectedness * 2,
  },
  {
    id: 'segment_fit_gap',
    label: 'Segment Fit Gap',
    effects: { try: -0.35 },
    weight: (p) => (p.segment === 'Late Majority' || p.segment === 'Budget' ? 1.6 : 0.3),
  },
]

export const DEPTH_LABEL: Record<DepthTier, string> = {
  5: 'Overview',
  10: 'Insight',
  15: 'Precision',
}

export const driversForDepth = (depth: DepthTier) => DRIVERS.slice(0, depth)

export const defaultSensitivity = (): Record<string, number> =>
  Object.fromEntries(DRIVERS.map((d) => [d.id, 1]))

import type { Transition } from './types'

export type Buyer = 'consumer' | 'smb' | 'enterprise' | 'developer'
export type Frequency = 'daily' | 'weekly' | 'monthly' | 'rarely'

/** The four structured answers that change the simulation. Free-text fields never do. */
export interface MarketInputs {
  buyer: Buyer
  /** Price per month in USD. 0 means free. */
  pricePerMonth: number
  frequency: Frequency
  /** Handles money, children, health, home access or sensitive personal data. */
  trustRisk: boolean
  /**
   * What target users pay today for the current workaround, in USD per month.
   * When set, price is judged against it instead of the buyer-type default.
   */
  currentSpend?: number
}

/** The monthly price a new offer is compared with: the founder's figure if given, else the buyer-type default. */
export const referencePrice = (m: MarketInputs) => (m.currentSpend && m.currentSpend > 0 ? m.currentSpend : REFERENCE_PRICE[m.buyer])

/** One fixed seed for every idea, so two briefs differ only by their modelled inputs. */
export const BASE_SEED = 20261204

export const DEFAULT_MARKET: MarketInputs = { buyer: 'consumer', pricePerMonth: 10, frequency: 'weekly', trustRisk: false }

/** Typical monthly price for each buyer type. Prices are judged relative to this. */
export const REFERENCE_PRICE: Record<Buyer, number> = { consumer: 10, smb: 50, enterprise: 500, developer: 20 }

type Offsets = Partial<Record<Transition, number>>

export const FREQUENCY: Record<Frequency, Offsets> = {
  daily: { try: 0.3, adopt: 0.3, lapse: -0.4 },
  weekly: {},
  monthly: { try: -0.3, adopt: -0.3, lapse: 0.4 },
  rarely: { try: -0.8, adopt: -0.7, lapse: 0.9, pay: -0.5 },
}

export const BUYER: Record<Buyer, Offsets> = {
  consumer: {},
  smb: { aware: -0.2, churn: -0.2 },
  // Longer buying cycles: fewer starts inside 30 days, but stickier once in.
  enterprise: { aware: -0.5, try: -0.6, churn: -0.5 },
  developer: { pay: -0.5 },
}

export const TRUST_RISK: Offsets = { try: -0.5, dropTrial: 0.3 }
export const FREE: Offsets = { try: 0.4, pay: -4 }
/** Log-odds per doubling of price over the reference, with floors and ceilings. */
export const PRICE_RULE = { payPerDoubling: -0.6, payMin: -2.5, payMax: 0.6, tryPerDoubling: -0.3, tryMin: -1.5, tryMax: 0.3 } as const

/**
 * Log-odds offsets per transition from the structured market inputs.
 * These are hand-set assumptions, not fitted values. The default inputs give all zeros.
 */
export function marketOffsets(m: MarketInputs): Offsets {
  const out: Offsets = {}
  const add = (o: Offsets) => {
    for (const [t, v] of Object.entries(o) as Array<[Transition, number]>) out[t] = (out[t] ?? 0) + v
  }
  add(FREQUENCY[m.frequency])
  add(BUYER[m.buyer])
  if (m.trustRisk) add(TRUST_RISK)
  if (m.pricePerMonth <= 0) {
    // Free: easier to start, and nobody moves to paying.
    add(FREE)
  } else {
    // Each doubling above the reference price costs log-odds; below it helps a little.
    const r = Math.log2(m.pricePerMonth / referencePrice(m))
    const P = PRICE_RULE
    add({ pay: Math.max(P.payMin, Math.min(P.payMax, P.payPerDoubling * r)), try: Math.max(P.tryMin, Math.min(P.tryMax, P.tryPerDoubling * r)) })
  }
  for (const t of Object.keys(out) as Transition[]) out[t] = Math.max(-4, Math.min(1.5, out[t]!))
  return out
}

export const BUYER_LABEL: Record<Buyer, string> = { consumer: 'Consumer', smb: 'Small biz', enterprise: 'Enterprise', developer: 'Developer' }
export const FREQUENCY_LABEL: Record<Frequency, string> = { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', rarely: 'Rarely' }

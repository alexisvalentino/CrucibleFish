import { referencePrice, type MarketInputs } from './market'
import { simulateOnce, seedFor } from './simulate'
import { STATES, type RunConfig } from './types'

const USING = STATES.indexOf('using')
const PAYING = STATES.indexOf('paying')

export interface PriceRow {
  pricePerMonth: number
  /** Day-30 share of profiles in `paying`, median across seeds. */
  payingShare: number
  /** Day-30 share in `using` or `paying`, median across seeds. */
  activeShare: number
  /** payingShare × price × 1,000: simulated monthly revenue per 1,000 people in the target group. */
  revenuePer1000: number
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

const round = (v: number) => (v >= 100 ? Math.round(v / 5) * 5 : v >= 20 ? Math.round(v) : Math.round(v * 2) / 2)

/**
 * Seven monthly prices to compare, spread from a quarter to four times the reference
 * (the founder's current-spend figure, or the buyer-type default), plus their own price.
 */
export function candidatePrices(m: MarketInputs): number[] {
  const ref = referencePrice(m)
  const set = new Set([0.25, 0.5, 0.75, 1, 1.5, 2, 4].map((k) => round(ref * k)))
  if (m.pricePerMonth > 0) set.add(m.pricePerMonth)
  return [...set].filter((p) => p > 0).sort((a, b) => a - b)
}

/**
 * Runs the same setup at each price. Base runs only, no driver attribution or branch,
 * so seven prices cost about the same as one normal run.
 */
export function priceSweep(config: RunConfig, prices: number[]): PriceRow[] {
  const base = config.market
  if (!base) throw new Error('priceSweep needs market inputs')
  return prices.map((pricePerMonth) => {
    const c: RunConfig = { ...config, shock: undefined, market: { ...base, pricePerMonth } }
    const paying: number[] = []
    const active: number[] = []
    for (let i = 0; i < c.seeds; i++) {
      const run = simulateOnce(c, seedFor(c.baseSeed, i))
      const last = run.counts[run.counts.length - 1]
      paying.push(last[PAYING] / c.profiles)
      active.push((last[USING] + last[PAYING]) / c.profiles)
    }
    const payingShare = median(paying)
    return { pricePerMonth, payingShare, activeShare: median(active), revenuePer1000: payingShare * pricePerMonth * 1000 }
  })
}

/** The price with the highest simulated revenue; ties go to the lower price. */
export const bestPrice = (rows: PriceRow[]) =>
  rows.reduce<PriceRow | undefined>((b, r) => (!b || r.revenuePer1000 > b.revenuePer1000 + 1e-9 ? r : b), undefined)

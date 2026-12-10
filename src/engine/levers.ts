import {
  BUYER_LABEL,
  CHANNEL_LABEL,
  FREQUENCY_LABEL,
  PAIN_LABEL,
  SWITCHING_LABEL,
  pricingOf,
  priceText,
  sweepValue,
  withPricing,
  withSweepValue,
  type Channel,
  type MarketInputs,
  type Pain,
  type Switching,
} from './market'
import { candidatePrices } from './pricing'
import { quantile } from './rng'
import { activeShare, decideVerdict, seedFor, simulateOnce, VERDICT_RULES } from './simulate'
import type { ActionChanges, ActionLever, EnsembleResult, InputSwing, RunConfig, Verdict } from './types'
import { ACTION_NAME, ACTION_RANK } from './actions'

const pct = (v: number) => `${(v * 100).toFixed(1)}%`
const pts = (v: number) => `${(v * 100).toFixed(1)} pts`
const n = (v: Verdict) => `“${ACTION_NAME[v]}”`

/** The action the same seeds give for `config`, from base runs only (drivers don't change the action). */
export function actionOf(config: RunConfig): { action: Verdict; p50: number } {
  const n = config.profiles
  const runs = Array.from({ length: config.seeds }, (_, i) => simulateOnce(config, seedFor(config.baseSeed, i)))
  const at = (d: number) => runs.map((r) => activeShare(r.counts[d], n))
  const end = at(config.days)
  const p50 = quantile(end, 0.5)
  const final = { p10: quantile(end, 0.1), p50, p90: quantile(end, 0.9), day7: 0, slope: (p50 - quantile(at(Math.max(0, config.days - 7)), 0.5)) / 7 }
  return { action: decideVerdict(final, []).action, p50 }
}

/**
 * How far the result sits from each threshold that would change the action. Read straight from
 * VERDICT_RULES, so it always matches the rule that picked the action.
 */
export function thresholdNotes(final: EnsembleResult['final'], action: Verdict): string[] {
  const R = VERDICT_RULES
  const width = final.p90 - final.p10
  const out: string[] = []
  const band = `The P10–P90 band is ${pts(width)} wide`
  switch (action) {
    case 'PROTOTYPE':
      out.push(`The median is ${pct(final.p50)}, ${pts(final.p50 - R.prototypeP50)} above the ${pct(R.prototypeP50)} needed for ${n('PROTOTYPE')}. Below that it becomes ${n('HOLD')}, ${n('WAIT BEFORE PIVOT')} or ${n('TRIM')}.`)
      out.push(`${band}. Past ${pts(R.wideBand)} the seeds disagree too much and it becomes ${n('TEST FIRST')}.`)
      break
    case 'TEST FIRST':
      out.push(`${band}, more than the ${pts(R.wideBand)} allowed. Every other action needs the band to narrow first, usually with more profiles or seeds, or with inputs that make the outcome less uncertain.`)
      break
    case 'TRIM':
      out.push(`The median is ${pct(final.p50)}, ${pts(R.trimP50 - final.p50)} short of the ${pct(R.trimP50)} that lifts it out of ${n('TRIM')}, to ${n('HOLD')} or ${n('WAIT BEFORE PIVOT')}.`)
      break
    case 'WAIT BEFORE PIVOT':
    case 'HOLD': {
      out.push(`The median is ${pct(final.p50)}. Below ${pct(R.trimP50)} it becomes ${n('TRIM')}; at ${pct(R.prototypeP50)} or more, with a band of ${pts(R.wideBand)} or less, it becomes ${n('PROTOTYPE')}.`)
      const perWeek = final.slope * 7
      const limit = R.climbingSlope * 7
      out.push(
        action === 'WAIT BEFORE PIVOT'
          ? `Adoption is still climbing (+${pts(perWeek)} a week). If it flattens below +${pts(limit)} a week the action becomes ${n('HOLD')}.`
          : `Adoption has flattened (${perWeek >= 0 ? '+' : ''}${pts(perWeek)} a week). If it climbs faster than +${pts(limit)} a week the action becomes ${n('WAIT BEFORE PIVOT')}.`,
      )
      break
    }
  }
  return out
}

/** Keep the smallest price move in each direction that changes the action. */
function priceLevers(config: RunConfig, m: MarketInputs, current: Verdict): ActionLever[] {
  const p = pricingOf(m)
  const now = sweepValue(p)
  const tried = candidatePrices(m)
    .filter((v) => Math.abs(v - now) > 1e-9)
    .map((v) => {
      const market = withPricing(m, withSweepValue(p, v))
      return { v, market, ...actionOf({ ...config, market }) }
    })
    .filter((x) => x.action !== current)
  const nearest = (xs: typeof tried) => xs.sort((a, b) => Math.abs(a.v - now) - Math.abs(b.v - now))[0]
  return [nearest(tried.filter((x) => x.v < now)), nearest(tried.filter((x) => x.v > now))]
    .filter((x): x is (typeof tried)[number] => !!x)
    .map((x) => ({ input: 'price', to: priceText(x.market), action: x.action, p50: x.p50 }))
}

function channelLevers(config: RunConfig, m: MarketInputs, current: Verdict): ActionLever[] {
  const now = m.channel ?? 'unsure'
  return (Object.keys(CHANNEL_LABEL) as Channel[])
    .filter((c) => c !== now && c !== 'unsure')
    .map((c) => ({ c, ...actionOf({ ...config, market: { ...m, channel: c } }) }))
    .filter((x) => x.action !== current)
    .map((x) => ({ input: 'channel', to: CHANNEL_LABEL[x.c], action: x.action, p50: x.p50 }))
}

const RANK = ACTION_RANK

type Option = NonNullable<ActionChanges['options']>[number]

/**
 * The best single change of each kind a founder can act on, each tried on the same seeds:
 * the best price among the price check's candidates, the best channel, switching made easy,
 * the trust worry removed, and people for whom the problem is urgent. Each gives its own action
 * and day-30 active share. Best first, and only changes that move day-30 active at all.
 */
export function goOptions(config: RunConfig, m: MarketInputs, now: number): Option[] {
  const run = (market: MarketInputs) => actionOf({ ...config, market })
  const out: Option[] = []
  const best = (xs: Option[]) => xs.sort((a, b) => b.p50 - a.p50)[0]
  const p = pricingOf(m)
  if (p.model !== 'free') {
    const cur = sweepValue(p)
    const price = best(
      candidatePrices(m)
        .filter((v) => Math.abs(v - cur) > 1e-9)
        .map((v) => {
          const market = withPricing(m, withSweepValue(p, v))
          // A lower price always wins on users, so say what it costs in revenue.
          const what = v < cur ? `Charge ${priceText(market)} instead (more users, but ${Math.round((1 - v / cur) * 100)}% less from each)` : `Charge ${priceText(market)} instead`
          return { input: 'price' as const, to: priceText(market), what, ...run(market) }
        }),
    )
    if (price) out.push(price)
  }
  const chNow = m.channel ?? 'unsure'
  const channel = best(
    (Object.keys(CHANNEL_LABEL) as Channel[])
      .filter((c) => c !== chNow && c !== 'unsure')
      .map((c) => ({ input: 'channel' as const, to: CHANNEL_LABEL[c], what: `Reach people through ${CHANNEL_LABEL[c].toLowerCase()}`, ...run({ ...m, channel: c }) })),
  )
  if (channel) out.push(channel)
  if (m.switching !== 'easy') out.push({ input: 'switching', to: 'Easy', what: 'Make switching easy, e.g. move their details over or offer a free first try', ...run({ ...m, switching: 'easy' }) })
  const trusted = m.trustKinds ? m.trustKinds.length > 0 : !!m.trustRisk
  if (trusted) out.push({ input: 'trust', to: 'No trust worry', what: 'Remove the trust worry, e.g. vetting, insurance or a money-back promise', ...run({ ...m, trustKinds: [], trustRisk: false }) })
  if (m.pain !== 'high') out.push({ input: 'pain', to: 'Urgent', what: 'Aim at people for whom the problem is urgent', ...run({ ...m, pain: 'high' }) })
  // Half a point is seed noise on 100 profiles; a change that does less is not worth showing.
  return out.filter((o) => o.p50 - now >= 0.005).sort((a, b) => RANK[b.action] - RANK[a.action] || b.p50 - a.p50)
}

/**
 * What would change the action: the distance to each threshold, single price or channel changes that
 * give a different action on the same seeds, and the best change of each kind founders can act on.
 */
export function actionChanges(config: RunConfig, r: EnsembleResult): ActionChanges {
  const thresholds = thresholdNotes(r.final, r.verdict.action)
  const m = config.market
  if (!m) return { thresholds, levers: [] }
  const levers = [...priceLevers(config, m, r.verdict.action), ...channelLevers(config, m, r.verdict.action)].slice(0, 4)
  const base = actionOf(config).p50
  return { thresholds, levers, options: goOptions(config, m, base), base, swings: inputSwings(config, m) }
}

const PAIN_OF = (m: MarketInputs): Pain => m.pain ?? 'medium'
const SWITCHING_OF = (m: MarketInputs): Switching => m.switching ?? 'some'

/**
 * Each judgement answer the founder guessed, set to every other value on the same seeds. Price and
 * channel are left out: the price check and the levers above already cover them.
 */
export function inputSwings(config: RunConfig, m: MarketInputs): InputSwing[] {
  const out: InputSwing[] = []
  const tryAll = <K extends string>(input: InputSwing['input'], now: K, labels: Record<K, string>, set: (v: K) => MarketInputs) => {
    for (const v of Object.keys(labels) as K[]) {
      if (v === now) continue
      out.push({ input, from: labels[now], to: labels[v], ...actionOf({ ...config, market: set(v) }) })
    }
  }
  tryAll('buyer', m.buyer, BUYER_LABEL, (buyer) => ({ ...m, buyer }))
  tryAll('frequency', m.frequency, FREQUENCY_LABEL, (frequency) => ({ ...m, frequency }))
  tryAll('pain', PAIN_OF(m), PAIN_LABEL, (pain) => ({ ...m, pain }))
  tryAll('switching', SWITCHING_OF(m), SWITCHING_LABEL, (switching) => ({ ...m, switching }))
  return out
}

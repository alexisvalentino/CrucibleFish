import { referencePrice, referenceSource, DEFAULT_MARKET, isFree, monthlyUsd, priceText, pricingOf, revenuePerBuyer, type MarketInputs } from './market'
import type { Brief, EnsembleResult, PassRule, Verdict } from './types'
import { VERDICT_RULES } from './simulate'

/**
 * Plain-language reading of a run for non-technical founders: what the result means,
 * why it could work, what holds it back, and one concrete test with a go / stop rule.
 * Everything here is derived from the run; nothing is invented.
 */

interface DriverText {
  /** Why this helps, in everyday words. */
  helps: string
  /** Why this hurts, in everyday words. */
  hurts: string
  /** What to do about it in the real world. */
  fix: string
}

const DRIVER_TEXT: Record<string, DriverText> = {
  workaround_gap: {
    helps: 'What people use today is clearly worse than your offer, so they have a reason to switch.',
    hurts: 'What people use today is good enough, so they have little reason to switch.',
    fix: 'Ask 10 target users what annoys them most about their current option and lead with that.',
  },
  onboarding_friction: {
    helps: 'Getting started is easy, so people who try it tend to keep going.',
    hurts: 'Getting started takes too much effort, so many people quit during their first try.',
    fix: 'Cut the first use down to one simple step. Set it up for them by hand if you have to.',
  },
  price_friction: {
    helps: 'The price feels fair for what people get.',
    hurts: 'The price puts people off before they see the value.',
    fix: 'Offer a first job or first month free, or test a lower plan alongside the current one.',
  },
  social_contagion: {
    helps: 'Happy customers tell friends and neighbours, which brings in new ones.',
    hurts: 'Unhappy customers warn others, which slows sign-ups.',
    fix: 'Ask every happy customer for one introduction, and fix complaints fast before they spread.',
  },
  trust_blocker: {
    helps: 'People feel safe trying it.',
    hurts: 'People hesitate because they don’t trust it yet. That matters most for anything in their home, money or data.',
    fix: 'Show proof up front: guarantees, insurance, reviews, background checks, or a supervised first visit.',
  },
  switching_cost: {
    helps: 'Switching over is cheap and quick.',
    hurts: 'Switching from what they use today costs time, money or habit, so people put it off.',
    fix: 'Make switching free: move their details over, honour their current provider’s booking, or give a no-risk trial.',
  },
  core_value: {
    helps: 'Once people use it, they get enough out of it to pay and stay.',
    hurts: 'People try it but don’t get enough out of it to pay.',
    fix: 'Find the one result users value most and make it happen every single time.',
  },
  channel_reach: {
    helps: 'Your channels reach enough of the right people.',
    hurts: 'Too few of the right people ever hear about it.',
    fix: 'Pick one channel where your target users already gather and go deep there first.',
  },
  habit_formation: {
    helps: 'It becomes part of people’s routine, so they keep using it.',
    hurts: 'People forget about it between uses.',
    fix: 'Add a regular schedule or reminder so the next use is already booked.',
  },
  trigger_events: {
    helps: 'Everyday moments (a breakdown, a move, a busy week) prompt people to try it.',
    hurts: 'Not much prompts people to try it right now.',
    fix: 'Show up at the moment of need, for example ads for searches like “emergency” or “move-out”.',
  },
  competitor_pressure: {
    helps: 'Competitors aren’t pulling customers away.',
    hurts: 'Competitors are pulling price-sensitive customers away.',
    fix: 'Lock in early customers with a simple loyalty perk or a longer plan at a better rate.',
  },
  support_load: {
    helps: 'People rarely get stuck.',
    hurts: 'People get stuck and give up during their trial.',
    fix: 'Watch five people use it for the first time and fix every place they hesitate.',
  },
  feature_depth: {
    helps: 'Heavy users find enough extra value to pay more.',
    hurts: 'Heavy users run out of reasons to pay more.',
    fix: 'Ask your most active users what they would pay extra for.',
  },
  referral_incentive: {
    helps: 'A referral reward helps happy users bring friends.',
    hurts: 'Referrals aren’t pulling their weight.',
    fix: 'Try a simple two-sided reward, such as a free month for both people.',
  },
  segment_fit_gap: {
    helps: 'The offer fits most of the groups you target.',
    hurts: 'The offer fits some groups much worse than others.',
    fix: 'Start with the group that responds best and leave the rest for later.',
  },
}

const fallback = (label: string): DriverText => ({
  helps: `${label} works in your favour.`,
  hurts: `${label} works against you.`,
  fix: `Look for a cheap way to reduce ${label.toLowerCase()} and test it.`,
})

export const VERDICT_PLAIN: Record<Verdict, { headline: string; meaning: string }> = {
  PROTOTYPE: {
    headline: 'Promising. Build a small version and test it with paying customers.',
    meaning: 'Simulated customers adopt it steadily and the runs agree. That earns a real test, not a full build.',
  },
  'TEST FIRST': {
    headline: 'Too uncertain to call. Run a small real test before building anything.',
    meaning: 'The simulated runs disagree a lot, so the model can’t tell whether this works. Only real users can settle it.',
  },
  TRIM: {
    headline: 'Weak as described. Narrow it down before spending more.',
    meaning: 'Few simulated customers stick with it after 30 days. Focus on one group and one job, or change the price or offer, then test again.',
  },
  'WAIT BEFORE PIVOT': {
    headline: 'Still growing at day 30. Don’t judge it too early.',
    meaning: 'Simulated adoption is slow but still rising when the 30 days end. Give a real test its full time before you change direction.',
  },
  HOLD: {
    headline: 'Steady but stuck. Keep the offer and fix the biggest blocker.',
    meaning: 'Simulated adoption levelled off at a moderate level. More features won’t help as much as removing what holds people back.',
  },
}

const pc = (v: number) => `${Math.round(v * 100)}%`
const R = VERDICT_RULES

/** When each action is given, in plain words. Built from VERDICT_RULES so the text can't drift from the rules. */
export const VERDICT_WHEN: Record<Verdict, string> = {
  PROTOTYPE: `${pc(R.prototypeP50)} or more of simulated customers are active on day 30, and the runs agree.`,
  'WAIT BEFORE PIVOT': `Between ${pc(R.trimP50)} and ${pc(R.prototypeP50)} are active, and the number is still rising by more than ${(R.climbingSlope * 700).toFixed(1)} points a week at day 30.`,
  HOLD: `Between ${pc(R.trimP50)} and ${pc(R.prototypeP50)} are active, and the number has stopped rising.`,
  'TEST FIRST': `The simulated runs end more than ${Math.round(R.wideBand * 100)} points apart, so the model can't call it either way.`,
  TRIM: `Fewer than ${pc(R.trimP50)} are active on day 30.`,
}

/** Best to worst, the order they are explained in. */
export const VERDICT_ORDER: Verdict[] = ['PROTOTYPE', 'WAIT BEFORE PIVOT', 'HOLD', 'TEST FIRST', 'TRIM']

export interface Reason {
  label: string
  points: number
  text: string
  fix?: string
}

export interface Plan {
  headline: string
  meaning: string
  /** Up to 2 drivers that help most. */
  works: Reason[]
  /** Up to 2 drivers that hurt most, each with what to do about it. */
  blocks: Reason[]
  test: {
    people: number
    days: number
    steps: string[]
    /** Go if at least this many become active or paying. */
    goAt: number
    /** Stop or rethink if fewer than this many. */
    stopBelow: number
    /** Whether the marks are the founder's own or suggested from the model. */
    source: PassRule['source']
    /** The model's suggested marks, shown next to the founder's for comparison. */
    model: { goAt: number; stopBelow: number }
    go: string
    /** Empty when the model's low and middle cases round to the same count. */
    middle?: string
    stop: string
  }
  /** Notes about price, if the inputs suggest one. */
  priceNote?: string
}

export const PEOPLE = 40
export const DAYS = 14

/**
 * Suggested pass marks from the same number Log outcome scores against:
 * share of reached people who are active or paying on the test's last day.
 */
export function modelPassRule(r: EnsembleResult) {
  const day = r.series[Math.min(DAYS, r.series.length - 1)]
  const band = day.reached ?? day
  const goAt = Math.max(1, Math.round(band.p50 * PEOPLE))
  const stopBelow = Math.max(1, Math.min(goAt, Math.floor(band.p10 * PEOPLE)))
  return { goAt, stopBelow }
}

/** Months a paying customer is assumed to stay when the founder leaves it empty. Hand-set. */
export const DEFAULT_MONTHS_KEPT = 6

export interface BreakEven {
  /** Revenue one paying customer brings over `monthsKept`, in the founder's currency. */
  lifetimeRevenue: number
  /** Share of people reached who must pay for the revenue to cover the cost of reaching everyone. */
  rate: number
  /** The marks out of PEOPLE, or undefined when even all of them paying would not cover the cost. */
  rule?: { goAt: number; stopBelow: number }
}

/**
 * Pass marks from the founder's own business numbers instead of the model. Reaching one person
 * costs `costPerPerson`; one payer brings `revenuePerBuyer × monthsKept`. Break-even is the share of
 * reached people who must pay for that to add up. Go at break-even, stop below half of it: at half,
 * even doubling the conversion in later tests would only just pay back.
 * Commission uses the take, not the order value; free products use revenue per active user.
 */
export function breakEvenRule(m: MarketInputs, costPerPerson: number, monthsKept = DEFAULT_MONTHS_KEPT): BreakEven | undefined {
  const p = pricingOf(m)
  // One-time revenue is already the whole purchase, so it isn't multiplied by months.
  const perBuyer = revenuePerBuyer(p)
  const lifetimeRevenue = p.model === 'one_time' ? perBuyer : perBuyer * Math.max(1, monthsKept)
  if (!(lifetimeRevenue > 0) || !(costPerPerson > 0)) return undefined
  const rate = costPerPerson / lifetimeRevenue
  const goAt = Math.max(1, Math.ceil(rate * PEOPLE - 1e-9))
  if (goAt > PEOPLE) return { lifetimeRevenue, rate }
  return { lifetimeRevenue, rate, rule: { goAt, stopBelow: Math.max(1, Math.min(goAt, Math.ceil(goAt / 2))) } }
}

export const validPassRule = (p: { goAt: number; stopBelow: number }) =>
  Number.isInteger(p.goAt) && Number.isInteger(p.stopBelow) && p.goAt >= 1 && p.goAt <= PEOPLE && p.stopBelow >= 0 && p.stopBelow <= p.goAt

/**
 * Which marks apply: the founder's own, else break-even from their cost and price, else the model's
 * range. Break-even comes before the model because the model ranks ideas at chance on the backtest,
 * while break-even says what the business needs whatever the model thinks.
 */
function chosenRule(brief: Brief, r: EnsembleResult): { goAt: number; stopBelow: number; source: PassRule['source'] } {
  if (brief.passRule && validPassRule(brief.passRule)) return { ...brief.passRule, source: 'founder' }
  const be = brief.economics && breakEvenRule(brief.market ?? DEFAULT_MARKET, brief.economics.costPerPerson, brief.economics.monthsKept)
  if (be?.rule) return { ...be.rule, source: 'breakeven' }
  return { ...modelPassRule(r), source: 'model' }
}

/** The pass rule to freeze into a published run. */
export function passRuleFor(brief: Brief, r: EnsembleResult): PassRule {
  const { goAt, stopBelow, source } = chosenRule(brief, r)
  return { people: PEOPLE, days: DAYS, goAt, stopBelow, source }
}

export function plan(brief: Brief, r: EnsembleResult): Plan {
  const v = VERDICT_PLAIN[r.verdict.action]
  const text = (id: string, label: string) => DRIVER_TEXT[id] ?? fallback(label)
  const sorted = [...r.drivers].sort((a, b) => b.impact - a.impact)
  const works = sorted
    .filter((d) => d.impact > 0.005)
    .slice(0, 2)
    .map((d) => ({ label: d.label, points: d.impact * 100, text: text(d.id, d.label).helps }))
  const blocks = [...sorted]
    .reverse()
    .filter((d) => d.impact < -0.005)
    .slice(0, 2)
    .map((d) => ({ label: d.label, points: d.impact * 100, text: text(d.id, d.label).hurts, fix: text(d.id, d.label).fix }))

  const model = modelPassRule(r)
  const { goAt, stopBelow, source } = chosenRule(brief, r)

  const who = brief.targetUsers.trim() || 'your target users'
  const today = brief.currentWorkaround.trim() || 'their current option'
  const m = brief.market ?? DEFAULT_MARKET
  const price = priceText(m)
  const worst = blocks[0]

  const steps = [
    `Find ${PEOPLE} people who match “${who}”. Today they rely on: ${today}.`,
    `Offer them the service at ${price}. Deliver it by hand or with a simple stand-in if the product isn’t built yet. What matters is whether they want the result.`,
    worst ? `Tackle the biggest blocker from day one: ${worst.fix.charAt(0).toLowerCase() + worst.fix.slice(1)}` : 'Keep the offer the same for everyone so the result is easy to read.',
    `After ${DAYS} days, count how many are still using it or paying.`,
    `Enter the numbers with Log outcome (people exposed ${PEOPLE}, window ${DAYS} days) to see how close this prediction was.`,
  ]

  let priceNote: string | undefined
  const monthly = monthlyUsd(m)
  if (!isFree(m) && monthly > 0) {
    const ratio = monthly / referencePrice(m)
    const vs = referenceSource(m)
    if (ratio >= 2) priceNote = `Your price works out to ${ratio.toFixed(1)}× ${vs} each month. Run “Check 7 prices” and test a lower price in your pilot too.`
    else if (ratio <= 0.5) priceNote = `Your price works out well below ${vs} each month. You may be leaving money on the table. Run “Check 7 prices”.`
  }

  return {
    headline: v.headline,
    meaning: v.meaning,
    works,
    blocks,
    test: {
      people: PEOPLE,
      days: DAYS,
      steps,
      goAt,
      stopBelow,
      source,
      model,
      go: `${goAt} or more of ${PEOPLE}: ${{ founder: 'your own pass mark', breakeven: 'enough paying to cover what reaching them costs', model: "at or above the model's middle case" }[source]}. Build the smallest real version and charge for it.`,
      middle:
        goAt - 1 >= stopBelow
          ? `${stopBelow === goAt - 1 ? stopBelow : `${stopBelow} to ${goAt - 1}`}: ${{ founder: 'between your marks', breakeven: 'some demand, but not yet paying for itself', model: "inside the model's range but below its middle case" }[source]}. Fix ${worst ? worst.label.toLowerCase() : 'the biggest blocker'} and run the test again.`
          : undefined,
      stop: `Fewer than ${stopBelow}: ${{ founder: 'below your stop mark', breakeven: 'under half of break-even', model: 'worse than the model’s low case' }[source]}. Change who it’s for, the offer or the price before going further.`,
    },
    priceNote,
  }
}

import { DRIVERS } from './drivers'
import { correctionLabel } from './correction'
import { BUYER, BUYER_LABEL, FREE, FREQUENCY, FREQUENCY_LABEL, PRICE_RULE, REFERENCE_PRICE, TRUST_RISK, marketOffsets, type Buyer, type Frequency } from './market'
import { NEIGHBOURS, SEGMENT_MIX, TARGET, VERDICT_RULES, WOM_WEIGHTS } from './simulate'
import { SEGMENTS, TRANSITIONS, type Correction, type RunConfig, type Transition } from './types'

/**
 * Where a number comes from.
 * - assumption: hand-set by us to give plausible behaviour, not fitted to data.
 * - input: set by the founder in the brief, a slider or an accepted evidence fact.
 * - ai: proposed by the AI review for this run, bounded to ±1 log-odds.
 * - measured: fitted from the founder's own logged tests of this idea.
 */
export type Provenance = 'assumption' | 'input' | 'ai' | 'measured'

export interface Assumption {
  group: string
  name: string
  value: string
  source: Provenance
  /** What the number does, in plain words. */
  note: string
}

const TRANSITION_LABEL: Record<Transition, string> = {
  aware: 'Hears about it',
  try: 'Tries it',
  adopt: 'Trial → regular use',
  dropTrial: 'Gives up during trial',
  pay: 'Starts paying',
  lapse: 'Stops using (unpaid)',
  churn: 'Cancels (paid)',
  leave: 'Leaves for good',
  winback: 'Comes back',
}

const pctDay = (p: number) => `${(p * 100).toFixed(1)}% / day`
const lo = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}`
const offsets = (o: Partial<Record<Transition, number>>) =>
  Object.entries(o)
    .map(([t, v]) => `${TRANSITION_LABEL[t as Transition].toLowerCase()} ${lo(v!)}`)
    .join(', ') || 'no change'

/**
 * Every number the simulation uses, with where it comes from. Built from the live
 * constants, so the table cannot drift from the code. Almost every row says
 * "assumption": that is the honest state of the model until outcomes are logged.
 */
export function assumptionsFor(config: Omit<RunConfig, 'priors'> & { correction?: Correction; hasPriors?: boolean; priors?: unknown }): Assumption[] {
  const out: Assumption[] = []
  if (config.hasPriors || config.priors) {
    out.push({
      group: 'Starting states',
      name: 'Customer data',
      value: 'Profiles start from your grouped customer counts',
      source: 'input',
      note: 'Your uploaded file sets where each profile starts (aware, trying, using, paying). The daily rates below still apply from there.',
    })
  }
  for (const t of TRANSITIONS) {
    out.push({
      group: 'Daily base rates',
      name: TRANSITION_LABEL[t],
      value: pctDay(TARGET[t]),
      source: 'assumption',
      note: 'Average chance per day at default settings, before word of mouth and market inputs.',
    })
  }
  if (config.correction) {
    out.push({
      group: 'Daily base rates',
      name: 'Correction from your tests',
      value: `${correctionLabel(config.correction)} (${config.correction.tests} tests)`,
      source: 'measured',
      note: 'Trial → regular use shifted so predictions match the median of your measured tests.',
    })
  }

  const m = config.market
  if (m) {
    const ref = m.currentSpend && m.currentSpend > 0 ? m.currentSpend : REFERENCE_PRICE[m.buyer]
    out.push({ group: 'Market inputs', name: 'Who pays', value: `${BUYER_LABEL[m.buyer]}: ${offsets(BUYER[m.buyer as Buyer])}`, source: 'input', note: 'Your answer. The effect sizes are assumptions.' })
    out.push({ group: 'Market inputs', name: 'How often', value: `${FREQUENCY_LABEL[m.frequency]}: ${offsets(FREQUENCY[m.frequency as Frequency])}`, source: 'input', note: 'Your answer. The effect sizes are assumptions.' })
    out.push({
      group: 'Market inputs',
      name: 'Price',
      value: m.pricePerMonth > 0 ? `$${m.pricePerMonth}/month vs $${ref} reference` : 'Free',
      source: 'input',
      note: m.currentSpend ? 'Compared with what you said they pay today.' : `Compared with a typical ${BUYER_LABEL[m.buyer].toLowerCase()} price, which is an assumption.`,
    })
    out.push({ group: 'Market inputs', name: 'Trust risk', value: m.trustRisk ? offsets(TRUST_RISK) : 'off', source: 'input', note: 'Your answer. The effect sizes are assumptions.' })
    out.push({ group: 'Market inputs', name: 'Combined market effect', value: offsets(marketOffsets(m)), source: 'input', note: 'Total log-odds change from the four answers above, capped at −4 to +1.5.' })
  }
  out.push({
    group: 'Market rules',
    name: 'Price effect',
    value: `pay ${lo(PRICE_RULE.payPerDoubling)}, try ${lo(PRICE_RULE.tryPerDoubling)} per doubling`,
    source: 'assumption',
    note: `Each doubling over the reference price. Capped at pay ${lo(PRICE_RULE.payMin)}…${lo(PRICE_RULE.payMax)}. Free: ${offsets(FREE)}.`,
  })
  out.push({
    group: 'Market rules',
    name: 'Reference prices',
    value: Object.entries(REFERENCE_PRICE).map(([b, v]) => `${BUYER_LABEL[b as Buyer]} $${v}`).join(', '),
    source: 'assumption',
    note: 'Used when you leave "They pay today" empty.',
  })

  for (const d of DRIVERS.slice(0, config.depth)) {
    const s = config.sensitivity[d.id] ?? 1
    out.push({
      group: 'Drivers',
      name: d.label,
      value: `${offsets(Object.fromEntries(Object.entries(d.effects).filter(([k]) => (TRANSITIONS as readonly string[]).includes(k))) as Partial<Record<Transition, number>>)}${s !== 1 ? ` × ${s.toFixed(1)}` : ''}`,
      source: s !== 1 ? 'input' : 'assumption',
      note: s !== 1 ? 'Strength changed by you or an accepted evidence fact. The base effect is an assumption.' : 'Log-odds effect at strength 1, weighted by each profile’s traits.',
    })
  }

  for (const seg of SEGMENTS) {
    const x = SEGMENT_MIX[seg]
    out.push({
      group: 'Segments',
      name: seg,
      value: `${Math.round(x.share * 100)}% · need ${x.t.need}, price sens. ${x.t.priceSensitivity}, trust need ${x.t.trustNeed}`,
      source: 'assumption',
      note: 'Fictional group. Traits are not taken from demographic data.',
    })
    const adj = config.segmentAdjust?.[seg]
    if (adj && Object.values(adj).some((v) => v)) {
      out.push({ group: 'Segments', name: `${seg} (AI review)`, value: offsets(Object.fromEntries(Object.entries(adj).filter(([, v]) => v)) as Partial<Record<Transition, number>>), source: 'ai', note: 'Proposed by the AI review for this run. Clamped to ±1, at most 3 changes.' })
    }
  }

  out.push({
    group: 'Word of mouth',
    name: 'Neighbours',
    value: `${NEIGHBOURS} per profile`,
    source: 'assumption',
    note: '4 nearby and 2 random links. The network is generated, not observed.',
  })
  out.push({
    group: 'Word of mouth',
    name: 'Peer weights',
    value: `hear ${lo(WOM_WEIGHTS.aware)}, try ${lo(WOM_WEIGHTS.tryPositive)} / ${lo(-WOM_WEIGHTS.tryFriction)}, leave ${lo(WOM_WEIGHTS.lossFriction)}`,
    source: 'assumption',
    note: 'Log-odds when every neighbour is active (or has stopped).',
  })

  const R = VERDICT_RULES
  out.push({
    group: 'Recommendation rules',
    name: 'Thresholds',
    value: `PROTOTYPE ≥ ${R.prototypeP50 * 100}% with band ≤ ${R.wideBand * 100} pts · TRIM < ${R.trimP50 * 100}% · climbing > ${(R.climbingSlope * 700).toFixed(1)} pts/week`,
    source: 'assumption',
    note: 'Fixed rules that pick the action. Not yet checked against real launches.',
  })
  return out
}

export const PROVENANCE_LABEL: Record<Provenance, string> = {
  assumption: 'Assumption',
  input: 'Your input',
  ai: 'AI review',
  measured: 'Measured',
}

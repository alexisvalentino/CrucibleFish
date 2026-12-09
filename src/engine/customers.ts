import { findings } from './stories'
import type { EnsembleResult, ProfileRecord, State, TransitionLog } from './types'

const ACTIVE: State[] = ['using', 'paying']
const STOPPED: State[] = ['stopped', 'left']

/** State at the end of `day`, read from the profile's own log. Day 0 is the starting state. */
export function stateOn(p: ProfileRecord, day: number): State {
  let s = p.initial
  for (const l of p.log) {
    if (l.day > day) break
    s = l.to
  }
  return s
}

/**
 * The contacts behind one move: who was active, and who had stopped, at the end of the day before.
 * These are the same states the simulation counted, so the lists match the move's peer counts.
 * Empty on runs saved before contacts were recorded.
 */
export function peersAt(p: ProfileRecord, l: TransitionLog, byId: Map<string, ProfileRecord>): { active: string[]; stopped: string[] } {
  const active: string[] = []
  const stopped: string[] = []
  for (const id of p.contacts ?? []) {
    const c = byId.get(id)
    if (!c) continue
    const s = stateOn(c, l.day - 1)
    if (ACTIVE.includes(s)) active.push(id)
    else if (STOPPED.includes(s)) stopped.push(id)
  }
  return { active, stopped }
}

const level = (v: number, low: string, mid: string, high: string) => (v >= 0.65 ? high : v <= 0.35 ? low : mid)

/** One plain line about the person, from the five traits. Words only; the numbers stay in the card. */
export function describeProfile(p: ProfileRecord): string {
  return [
    level(p.need, 'Little need for it', 'Some need for it', 'Strong need for it'),
    level(p.priceSensitivity, 'not bothered by price', 'watches the price', 'very price-sensitive'),
    level(p.trustNeed, 'trusts easily', 'needs some trust first', 'needs a lot of trust first'),
    level(p.connectedness, 'hears little from others', 'talks to a few people', 'well connected'),
    level(p.engagement, 'rarely engaged', 'engages now and then', 'highly engaged'),
  ].join(', ') + '.'
}

/** Which traits the rules read for each kind of move. Taken from the driver weights in drivers.ts. */
const MOVE_TRAITS: Partial<Record<`${State}>${State}`, Array<keyof Pick<ProfileRecord, 'need' | 'priceSensitivity' | 'trustNeed' | 'connectedness' | 'engagement'>>>> = {
  'heard>trying': ['need', 'trustNeed'],
  'trying>using': ['need', 'engagement'],
  'trying>stopped': ['engagement'],
  'using>paying': ['need', 'priceSensitivity'],
  'using>stopped': ['need', 'engagement', 'priceSensitivity'],
  'paying>stopped': ['priceSensitivity', 'engagement'],
}
const TRAIT_WORD = { need: 'need', priceSensitivity: 'price sensitivity', trustNeed: 'trust needed', connectedness: 'connectedness', engagement: 'engagement' } as const

/**
 * Why a move could happen, in the rules' terms: the traits the drivers for that move read, with
 * the customer's own values, and the peer signal when two or more contacts pushed it. It names what
 * the rules weigh. It can't say why this one draw landed this way, which was chance.
 */
export function moveReason(p: ProfileRecord, l: TransitionLog): string {
  const traits = MOVE_TRAITS[`${l.from}>${l.to}`] ?? []
  const parts = traits.map((t) => `${TRAIT_WORD[t]} ${Math.round(p[t] * 100)}`)
  if (ACTIVE.includes(l.to) || l.to === 'trying' || l.to === 'heard') {
    if (l.peers.positive >= 2) parts.push(`${l.peers.positive} of 6 contacts active`)
  }
  if (l.to === 'stopped' && l.peers.friction >= 2) parts.push(`${l.peers.friction} of 6 contacts had stopped`)
  return parts.length ? `Rules weigh ${parts.join(', ')}.` : 'A base daily chance; no trait or contact pushed it.'
}

/** Profiles behind each rule-based finding, so the list can mark them. */
export function findingTags(r: EnsembleResult): Map<string, string[]> {
  const LABEL = { word_of_mouth: 'word of mouth', friction_spread: 'pulled out', stalled_trials: 'stalled trial', segment_gap: 'strongest group' } as const
  const out = new Map<string, string[]>()
  for (const f of findings(r)) for (const id of f.profiles) out.set(id, [...(out.get(id) ?? []), LABEL[f.kind]])
  return out
}

/**
 * What the AI may know about one customer: traits, group, starting state and every move with its
 * peer counts and rule reason. Nothing else from the run, so the voice can only describe this path.
 */
export function customerContext(p: ProfileRecord, r: Pick<EnsembleResult, 'config' | 'verdict'>, idea: { ideaName: string; coreOffer: string; price: string }) {
  return {
    note: 'Fictional customer from a rule-based simulation. Every move below was decided by fixed rules and chance, not by this customer.',
    idea: { name: idea.ideaName.slice(0, 120), offer: idea.coreOffer.slice(0, 400), price: idea.price.slice(0, 120) },
    customer: {
      id: p.id,
      group: p.segment,
      traits: { need: Math.round(p.need * 100), priceSensitivity: Math.round(p.priceSensitivity * 100), trustNeeded: Math.round(p.trustNeed * 100), connectedness: Math.round(p.connectedness * 100), engagement: Math.round(p.engagement * 100) },
      traitScale: '0 to 100',
      plain: describeProfile(p),
      startedAs: p.initial,
      endedAs: p.final,
      moves: p.log.map((l) => ({ day: l.day, from: l.from, to: l.to, activeContacts: l.peers.positive, stoppedContacts: l.peers.friction, rules: moveReason(p, l) })),
    },
    days: r.config.days,
  }
}

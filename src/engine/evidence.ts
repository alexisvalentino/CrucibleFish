import { DRIVERS } from './drivers'
import { FREQUENCY_LABEL, type MarketInputs } from './market'
import type { EvidenceFact, EvidenceSuggestion, MarketEvidence } from './types'

/** The inputs evidence can change. Both are already visible and editable in the workbench. */
export interface EvidenceInputs {
  market: MarketInputs
  sensitivity: Record<string, number>
}

/** One slot per input, so two facts about the same input replace each other instead of stacking. */
export const slotOf = (s: EvidenceSuggestion) => (s.target === 'sensitivity' ? `sensitivity:${s.driver}` : s.target)

const read = (inp: EvidenceInputs, s: EvidenceSuggestion): number | boolean | string | null => {
  switch (s.target) {
    case 'currentSpend':
      return inp.market.currentSpend ?? null
    case 'trustRisk':
      return inp.market.trustRisk
    case 'frequency':
      return inp.market.frequency
    case 'sensitivity':
      return inp.sensitivity[s.driver] ?? 1
  }
}

const write = (inp: EvidenceInputs, s: EvidenceSuggestion, v: number | boolean | string | null): EvidenceInputs => {
  switch (s.target) {
    case 'currentSpend':
      return { ...inp, market: { ...inp.market, currentSpend: typeof v === 'number' && v > 0 ? v : undefined } }
    case 'trustRisk':
      return { ...inp, market: { ...inp.market, trustRisk: Boolean(v) } }
    case 'frequency':
      return { ...inp, market: { ...inp.market, frequency: (v as MarketInputs['frequency']) ?? inp.market.frequency } }
    case 'sensitivity':
      return { ...inp, sensitivity: { ...inp.sensitivity, [s.driver]: typeof v === 'number' ? v : 1 } }
  }
}

/**
 * Accept a fact: set its input and remember the value it replaced so it can be undone.
 * If another accepted fact already set the same input, that one goes back to pending and
 * the original value carries over, so undo always restores the founder's own value.
 */
export function acceptFact(ev: MarketEvidence, id: string, inp: EvidenceInputs): { evidence: MarketEvidence; inputs: EvidenceInputs } {
  const fact = ev.facts.find((f) => f.id === id)
  if (!fact?.suggestion || fact.status === 'accepted') return { evidence: ev, inputs: inp }
  const slot = slotOf(fact.suggestion)
  const earlier = ev.facts.find((f) => f.status === 'accepted' && f.suggestion && slotOf(f.suggestion) === slot)
  const previous = earlier ? (earlier.previous ?? null) : read(inp, fact.suggestion)
  const facts = ev.facts.map((f): EvidenceFact => {
    if (f.id === id) return { ...f, status: 'accepted', previous }
    if (earlier && f.id === earlier.id) return { ...f, status: 'pending', previous: undefined }
    return f
  })
  return { evidence: { ...ev, facts }, inputs: write(inp, fact.suggestion, fact.suggestion.value) }
}

/** Reject a fact. If it was accepted and the input is unchanged since, it goes back to the value it replaced. */
export function rejectFact(ev: MarketEvidence, id: string, inp: EvidenceInputs): { evidence: MarketEvidence; inputs: EvidenceInputs } {
  const fact = ev.facts.find((f) => f.id === id)
  if (!fact) return { evidence: ev, inputs: inp }
  const inputs = fact.status === 'accepted' && fact.suggestion && read(inp, fact.suggestion) === fact.suggestion.value ? write(inp, fact.suggestion, fact.previous ?? null) : inp
  const facts = ev.facts.map((f): EvidenceFact => (f.id === id ? { ...f, status: 'rejected', previous: undefined } : f))
  return { evidence: { ...ev, facts }, inputs }
}

/** Put a rejected or accepted fact back to pending (undoing an accept). */
export function resetFact(ev: MarketEvidence, id: string, inp: EvidenceInputs): { evidence: MarketEvidence; inputs: EvidenceInputs } {
  const fact = ev.facts.find((f) => f.id === id)
  if (!fact) return { evidence: ev, inputs: inp }
  const inputs = fact.status === 'accepted' && fact.suggestion && read(inp, fact.suggestion) === fact.suggestion.value ? write(inp, fact.suggestion, fact.previous ?? null) : inp
  const facts = ev.facts.map((f): EvidenceFact => (f.id === id ? { ...f, status: 'pending', previous: undefined } : f))
  return { evidence: { ...ev, facts }, inputs }
}

const driverLabel = (id: string) => DRIVERS.find((d) => d.id === id)?.label ?? id

/** Plain words for what accepting a suggestion will do, for the button and the report. */
export function describeSuggestion(s: EvidenceSuggestion): string {
  switch (s.target) {
    case 'currentSpend':
      return `Set "what they pay today" to $${s.value}/month`
    case 'trustRisk':
      return 'Turn on trust risk'
    case 'frequency':
      return `Set how often the problem comes up to ${FREQUENCY_LABEL[s.value].toLowerCase()}`
    case 'sensitivity':
      return `${s.value > 1 ? 'Raise' : 'Lower'} ${driverLabel(s.driver)} to ${s.value.toFixed(1)}×`
  }
}

/** True if the suggestion would change nothing, for example trust risk is already on. */
export function alreadySet(s: EvidenceSuggestion, inp: EvidenceInputs): boolean {
  return read(inp, s) === s.value
}

export const acceptedFacts = (ev?: MarketEvidence) => (ev?.facts ?? []).filter((f) => f.status === 'accepted' && f.suggestion)

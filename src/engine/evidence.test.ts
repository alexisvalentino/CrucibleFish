import { describe, expect, it } from 'vitest'
import { acceptFact, alreadySet, describeSuggestion, rejectFact, resetFact, type EvidenceInputs } from './evidence'
import { defaultSensitivity } from './drivers'
import type { EvidenceFact, MarketEvidence } from './types'

const f = (id: string, suggestion: EvidenceFact['suggestion']): EvidenceFact => ({
  id,
  kind: 'price',
  claim: 'c',
  quote: 'q',
  url: 'https://e.com',
  title: 't',
  suggestion,
  status: 'pending',
})

const ev: MarketEvidence = {
  searchedAt: '',
  queries: [],
  readPages: false,
  dropped: 0,
  facts: [
    f('F1', { target: 'currentSpend', value: 45, note: '' }),
    f('F2', { target: 'currentSpend', value: 60, note: '' }),
    f('F3', { target: 'sensitivity', driver: 'trust_blocker', value: 1.4, note: '' }),
    f('F4', { target: 'trustRisk', value: true, note: '' }),
  ],
}
const inp: EvidenceInputs = { market: { buyer: 'consumer', pricePerMonth: 15, frequency: 'monthly', trustRisk: false }, sensitivity: defaultSensitivity() }

describe('evidence decisions', () => {
  it('accepting sets the input and undo restores the founder value', () => {
    const a = acceptFact(ev, 'F1', inp)
    expect(a.inputs.market.currentSpend).toBe(45)
    expect(a.evidence.facts[0]).toMatchObject({ status: 'accepted', previous: null })
    const u = resetFact(a.evidence, 'F1', a.inputs)
    expect(u.inputs.market.currentSpend).toBeUndefined()
    expect(u.evidence.facts[0].status).toBe('pending')
  })

  it('undo keeps a manual edit made after accepting', () => {
    const a = acceptFact(ev, 'F1', inp)
    const edited = { ...a.inputs, market: { ...a.inputs.market, currentSpend: 30 } }
    expect(resetFact(a.evidence, 'F1', edited).inputs.market.currentSpend).toBe(30)
    expect(rejectFact(a.evidence, 'F1', edited).inputs.market.currentSpend).toBe(30)
  })

  it('two facts for one input replace each other, and undo still returns to the original', () => {
    const a = acceptFact(ev, 'F1', { ...inp, market: { ...inp.market, currentSpend: 20 } })
    const b = acceptFact(a.evidence, 'F2', a.inputs)
    expect(b.inputs.market.currentSpend).toBe(60)
    expect(b.evidence.facts[0].status).toBe('pending')
    expect(b.evidence.facts[1]).toMatchObject({ status: 'accepted', previous: 20 })
    expect(rejectFact(b.evidence, 'F2', b.inputs).inputs.market.currentSpend).toBe(20)
  })

  it('changes a driver strength and leaves the rest alone', () => {
    const a = acceptFact(ev, 'F3', inp)
    expect(a.inputs.sensitivity.trust_blocker).toBe(1.4)
    expect(a.inputs.sensitivity.core_value).toBe(1)
    expect(resetFact(a.evidence, 'F3', a.inputs).inputs.sensitivity.trust_blocker).toBe(1)
  })

  it('rejecting a pending fact changes no inputs', () => {
    const r = rejectFact(ev, 'F4', inp)
    expect(r.inputs).toBe(inp)
    expect(r.evidence.facts[3].status).toBe('rejected')
  })

  it('describes changes in plain words and spots no-ops', () => {
    expect(describeSuggestion(ev.facts[0].suggestion!)).toBe('Set "what they pay today" to $45/month')
    expect(describeSuggestion(ev.facts[2].suggestion!)).toBe('Raise Trust Blocker to 1.4×')
    expect(alreadySet(ev.facts[3].suggestion!, { ...inp, market: { ...inp.market, trustRisk: true } })).toBe(true)
  })
})

import { describe, expect, it } from 'vitest'
import { fitTrend } from '@/components/charts/adoption-chart'
import { defaultSensitivity } from './drivers'
import { buildOntology } from './ontology'
import { runEnsemble } from './simulate'
import { askRunGuide } from './run-guide'
import { nextSteps } from './next-steps'
import { isLocalQuestion, runContext } from './run-context'
import { SAMPLE_BRIEF } from '@/hooks/use-workbench'

describe('market ontology', () => {
  it('extracts typed items from the brief', () => {
    const o = buildOntology(SAMPLE_BRIEF)
    const kinds = new Set(o.items.map((i) => i.kind))
    expect(kinds.has('competitor')).toBe(true) // Facebook, Google
    expect(kinds.has('trustBlocker')).toBe(true) // background check, payment
    expect(kinds.has('switchingCost')).toBe(true) // groups
    expect(o.items.find((i) => i.label === 'Facebook')?.source).toBe('brief')
  })

  it('is display-only: it exposes items but no weights', () => {
    const o = buildOntology({ ...SAMPLE_BRIEF, notes: 'trust safety insurance privacy security payments' })
    expect(Object.keys(o)).toEqual(['items'])
  })

  it('reads citations as a separate source', () => {
    const o = buildOntology(SAMPLE_BRIEF, [{ title: 'Rover review', snippet: 'Rover background check' }])
    expect(o.items.find((i) => i.label === 'Rover')?.source).toBe('citation')
  })
})

describe('trend fit', () => {
  it('recovers a straight line', () => {
    const t = fitTrend(Array.from({ length: 10 }, (_, d) => ({ day: d, p50: 0.02 * d + 0.1 })))!
    expect(t.slope).toBeCloseTo(0.02)
    expect(t.intercept).toBeCloseTo(0.1)
    expect(t.r2).toBeCloseTo(1)
  })
})

describe('run guide context', () => {
  const r = runEnsemble({ mode: 'rule', depth: 15, seeds: 5, profiles: 400, days: 30, baseSeed: 3, sensitivity: defaultSensitivity() })
  it('stays well under the server context limit even for the largest run', () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ url: `https://x/${i}`, title: 't'.repeat(200), snippet: 's'.repeat(500), source: 'firecrawl' as const, retrievedAt: '' }))
    const size = JSON.stringify(runContext(SAMPLE_BRIEF, r, many)).length
    expect(size).toBeLessThan(10_000) // server refuses above 12,000
  })
  it('routes profile questions to the free local lookup', () => {
    expect(isLocalQuestion('what happened to P-014?')).toBe(true)
    expect(isLocalQuestion('why is budget weak?')).toBe(false)
  })
})

describe('run guide and next steps', () => {
  const r = runEnsemble({ mode: 'rule', depth: 10, seeds: 3, profiles: 60, days: 30, baseSeed: 3, sensitivity: defaultSensitivity() })
  it('answers day, profile and verdict questions from run data', () => {
    expect(askRunGuide('day 12', r)).toMatch(/^Day 12: P50 active/)
    expect(askRunGuide('P-7', r)).toMatch(/^P-007/)
    expect(askRunGuide('why?', r)).toContain(r.verdict.action)
  })
  it('carries the current workaround into suggested tests', () => {
    const steps = nextSteps(SAMPLE_BRIEF, r)
    expect(steps[0].test).toContain(SAMPLE_BRIEF.currentWorkaround)
  })
})

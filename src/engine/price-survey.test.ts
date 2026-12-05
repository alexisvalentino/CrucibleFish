import { describe, expect, it } from 'vitest'
import { MIN_PRICE_ANSWERS, crossing, parsePriceAnswers, priceSurvey } from './price-survey'

describe('price survey', () => {
  it('parses one person per line and skips answers that are not four rising positive numbers', () => {
    const { answers, skipped } = parsePriceAnswers('5 10 20 30\n$4, $8, $16, $25\n\n10 5 20 30\n1 2 3\nabc')
    expect(answers).toEqual([
      { tooCheap: 5, bargain: 10, expensive: 20, tooExpensive: 30 },
      { tooCheap: 4, bargain: 8, expensive: 16, tooExpensive: 25 },
    ])
    expect(skipped).toBe(3)
  })

  it('needs at least the minimum number of usable answers', () => {
    const few = Array.from({ length: MIN_PRICE_ANSWERS - 1 }, () => '5 10 20 30').join('\n')
    expect(priceSurvey(few)).toBeUndefined()
    expect(priceSurvey(`${few}\n5 10 20 30`)).toBeDefined()
  })

  it('finds where the curves cross, inside the answers', () => {
    const text = ['4 8 15 25', '5 10 20 30', '6 12 22 35', '5 9 18 28', '7 14 25 40'].join('\n')
    const r = priceSurvey(text)!
    expect(r.responses).toBe(5)
    expect(r.lower).toBeGreaterThan(4)
    expect(r.lower).toBeLessThan(r.upper)
    expect(r.upper).toBeLessThan(40)
  })

  it('identical answers give a range between too cheap and too expensive', () => {
    const rows = Array.from({ length: 5 }, () => ({ tooCheap: 5, bargain: 10, expensive: 20, tooExpensive: 30 }))
    const lower = crossing(rows, 'tooCheap', 'expensive')
    const upper = crossing(rows, 'bargain', 'tooExpensive')
    expect(lower).toBeGreaterThanOrEqual(5)
    expect(upper).toBeLessThanOrEqual(30)
    expect(lower).toBeLessThanOrEqual(upper)
  })
})

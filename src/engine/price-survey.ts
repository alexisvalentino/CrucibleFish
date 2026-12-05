/**
 * Four-question price survey (Van Westendorp) for real people after a test.
 * Each person answers, in the same currency and period as the offer:
 *   1. too cheap to trust, 2. a bargain, 3. expensive but still worth considering, 4. too expensive to consider.
 * The acceptable range runs from where "too cheap" meets "expensive" up to where "bargain" meets
 * "too expensive". It is a stated range, not observed buying, so treat it as the band to test prices in.
 * Ported from CrucibleFish V3, where it ran on simulated personas; here it runs on real answers only.
 */
export interface PriceAnswer {
  tooCheap: number
  bargain: number
  expensive: number
  tooExpensive: number
}

export interface PriceSurvey {
  responses: number
  /** Answers dropped because they were not four increasing positive numbers. */
  skipped: number
  lower: number
  upper: number
}

/** Fewer answers than this give a range too noisy to show. */
export const MIN_PRICE_ANSWERS = 5

/** One answer per line: four numbers separated by spaces, commas, tabs or semicolons. */
export function parsePriceAnswers(text: string): { answers: PriceAnswer[]; skipped: number } {
  const answers: PriceAnswer[] = []
  let skipped = 0
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue
    const n = line
      .replace(/[$€£¥]/g, '')
      .split(/[\s,;\t]+/)
      .filter(Boolean)
      .map(Number)
    const ok = n.length === 4 && n.every((v) => Number.isFinite(v) && v > 0) && n[0] <= n[1] && n[1] <= n[2] && n[2] <= n[3]
    if (ok) answers.push({ tooCheap: n[0], bargain: n[1], expensive: n[2], tooExpensive: n[3] })
    else skipped++
  }
  return { answers, skipped }
}

/**
 * Price where the share saying `falling` (at or above this price) meets the share saying `rising`
 * (at or below it). Linear interpolation between answer points, as in V3.
 */
export function crossing(rows: PriceAnswer[], falling: keyof PriceAnswer, rising: keyof PriceAnswer): number {
  const points = [...new Set(rows.flatMap((r) => [r[falling], r[rising]]))].sort((a, b) => a - b)
  if (points.length === 1) return points[0]
  const gap = (p: number) => rows.filter((r) => r[falling] >= p).length / rows.length - rows.filter((r) => r[rising] <= p).length / rows.length
  let best = { price: points[0], d: Math.abs(gap(points[0])) }
  for (let i = 0; i < points.length; i++) {
    const p = points[i]
    const left = gap(p)
    if (Math.abs(left) < best.d) best = { price: p, d: Math.abs(left) }
    if (left === 0) return p
    if (i === points.length - 1) break
    const next = points[i + 1]
    const right = gap(next)
    if (right === 0) return next
    if (left < 0 !== right < 0) return p + ((next - p) * Math.abs(left)) / (Math.abs(left) + Math.abs(right))
  }
  return best.price
}

/** The acceptable price range, or undefined with fewer than MIN_PRICE_ANSWERS usable answers. */
export function priceSurvey(text: string): PriceSurvey | undefined {
  const { answers, skipped } = parsePriceAnswers(text)
  if (answers.length < MIN_PRICE_ANSWERS) return undefined
  const lower = crossing(answers, 'tooCheap', 'expensive')
  const upper = crossing(answers, 'bargain', 'tooExpensive')
  if (!(lower <= upper)) return undefined
  const r2 = (v: number) => Math.round(v * 100) / 100
  return { responses: answers.length, skipped, lower: r2(lower), upper: r2(upper) }
}

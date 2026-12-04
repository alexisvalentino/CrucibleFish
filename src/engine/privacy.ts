import { z } from 'zod'
import { STATES, type ActivityBand, type CohortPriors, type FeatureBand, type State } from './types'

export const MIN_ROWS = 10
export const MAX_ROWS = 10_000
export const MAX_BYTES = 1_000_000
export const K_ANON = 5

/** Only these fields survive reduction. Anything else is dropped before simulation. */
export const ALLOWED_FIELDS = ['status', 'ageBand', 'region', 'activeDaysLast30', 'featuresUsed'] as const

const PII_KEY = /(^|_)(name|first|last|email|e-mail|phone|mobile|address|street|zip|postcode|id|uuid|user|customer|account|ip|message|note|comment|text|body|dob|birth|ssn)(_|$)/i

const Row = z.object({
  status: z.enum(STATES),
  ageBand: z.string().max(16).optional(),
  region: z.string().max(32).optional(),
  activeDaysLast30: z.number().int().min(0).max(30).optional(),
  featuresUsed: z.array(z.string().max(64)).max(100).optional(),
})

export interface ReduceReport {
  priors: CohortPriors
  rejectedRows: number
  droppedFields: string[]
  piiFields: string[]
  statusCounts: Record<State, number>
  /** 2-way and 3-way cells after k-anonymity roll-up; smaller groups appear as `Other`. */
  joint2: Array<{ status: State | 'Other'; activity: ActivityBand | 'Other'; count: number }>
}

export const activityBand = (d: number | undefined): ActivityBand =>
  d === undefined || d <= 0 ? '0' : d <= 7 ? '1-7' : d <= 15 ? '8-15' : '16-30'

export const featureBand = (f: string[] | undefined): FeatureBand =>
  !f || f.length === 0 ? '0' : f.length <= 2 ? '1-2' : '3+'

export class GroundingError extends Error {}

/**
 * Reduce uploaded customer JSON to grouped counts. Runs in the browser; raw rows
 * never leave this function. Names, IDs, contacts and free text are stripped.
 */
export function reduceCustomerJson(text: string): ReduceReport {
  if (new Blob([text]).size >= MAX_BYTES) throw new GroundingError('File must be under 1 MB.')
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new GroundingError('File is not valid JSON.')
  }
  if (!Array.isArray(data)) throw new GroundingError('Expected a JSON array of customer rows.')
  if (data.length < MIN_ROWS || data.length > MAX_ROWS)
    throw new GroundingError(`Expected ${MIN_ROWS}–${MAX_ROWS.toLocaleString()} rows, found ${data.length}.`)

  const dropped = new Set<string>()
  const pii = new Set<string>()
  const rows: Array<{ status: State; activity: ActivityBand; features: FeatureBand }> = []
  let rejected = 0

  for (const raw of data) {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      rejected++
      continue
    }
    const clean: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(raw)) {
      if ((ALLOWED_FIELDS as readonly string[]).includes(k)) clean[k] = v
      else if (PII_KEY.test(k)) pii.add(k)
      else dropped.add(k)
    }
    const parsed = Row.safeParse(clean)
    if (!parsed.success) {
      rejected++
      continue
    }
    rows.push({
      status: parsed.data.status,
      activity: activityBand(parsed.data.activeDaysLast30),
      features: featureBand(parsed.data.featuresUsed),
    })
  }
  if (rows.length < MIN_ROWS) throw new GroundingError(`Only ${rows.length} rows passed validation; need at least ${MIN_ROWS}.`)

  const statusCounts = Object.fromEntries(STATES.map((s) => [s, 0])) as Record<State, number>
  for (const r of rows) statusCounts[r.status]++

  const key3 = (r: (typeof rows)[number]) => `${r.status}|${r.activity}|${r.features}`
  const cells3 = new Map<string, number>()
  for (const r of rows) cells3.set(key3(r), (cells3.get(key3(r)) ?? 0) + 1)
  const joint3: CohortPriors['joint3'] = []
  let suppressed = 0
  for (const [k, count] of cells3) {
    if (count < K_ANON) {
      suppressed += count
      continue
    }
    const [status, activity, features] = k.split('|') as [State, ActivityBand, FeatureBand]
    joint3.push({ status, activity, features, count })
  }

  const cells2 = new Map<string, number>()
  for (const r of rows) cells2.set(`${r.status}|${r.activity}`, (cells2.get(`${r.status}|${r.activity}`) ?? 0) + 1)
  const joint2: ReduceReport['joint2'] = []
  let other2 = 0
  for (const [k, count] of cells2) {
    if (count < K_ANON) other2 += count
    else {
      const [status, activity] = k.split('|') as [State, ActivityBand]
      joint2.push({ status, activity, count })
    }
  }
  if (other2 > 0) joint2.push({ status: 'Other', activity: 'Other', count: other2 })

  // Marginal shares with small statuses rolled into the largest group so no <5 group is exposed.
  const shares = Object.fromEntries(STATES.map((s) => [s, 0])) as Record<State, number>
  const largest = STATES.reduce((a, s) => (statusCounts[s] > statusCounts[a] ? s : a), STATES[0])
  for (const s of STATES) {
    const c = statusCounts[s]
    if (c >= K_ANON) shares[s] += c / rows.length
    else shares[largest] += c / rows.length
  }
  const safeCounts = Object.fromEntries(
    STATES.map((s) => [s, statusCounts[s] >= K_ANON ? statusCounts[s] : 0]),
  ) as Record<State, number>

  return {
    priors: { rowCount: rows.length, stateShares: shares, joint3, suppressedRows: suppressed },
    rejectedRows: rejected,
    droppedFields: [...dropped].sort(),
    piiFields: [...pii].sort(),
    statusCounts: safeCounts,
    joint2,
  }
}

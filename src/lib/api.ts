import type { MarketInputs } from '@/engine/market'
import type { Brief, DepthTier, MarketEvidence, SegmentAdjust } from '@/engine/types'

export interface ApiStatus {
  ai: boolean
  firecrawl: boolean
  tokenRequired: boolean
  aiCallCap: number
  guideCap?: number
}

export interface GuideAnswer {
  answer: string
  inScope: boolean
  /** Run data the answer relies on, checked by the server against the run summary. */
  refs?: Array<{ kind: 'day' | 'segment' | 'driver' | 'profile'; value: string }>
  /** Numbers in the answer that the run summary doesn't contain. */
  unmatched?: string[]
  used: number
  cap: number
}

/** One AI next action, with the run data it cites. Advice only: it never changes the simulation. */
export interface Suggestion {
  action: string
  why: string
  kind: 'test' | 'fix' | 'price' | 'reach' | 'evidence'
  refs: Array<{ kind: 'day' | 'segment' | 'driver' | 'profile'; value: string }>
  unmatched: string[]
}

/** A risk the simulation can't see, such as a law or app store rule. Unverified: something to check. */
export interface BlindSpot {
  area: 'legal' | 'platform' | 'advertising' | 'safety' | 'market' | 'other'
  risk: string
  why: string
}

/** One finding or caveat in the AI audit: a short sentence first, then the numbers behind it. */
export interface AuditPoint {
  point: string
  detail: string
}

/** The AI audit of one run: a plain write-up plus checked next actions. Advice only. */
export interface Audit {
  /** What the run tells the founder, most important first. Missing on audits from before it existed. */
  findings?: AuditPoint[]
  /** Reasons to trust this run less than usual. */
  caveats?: AuditPoint[]
  /** This week's steps, in order. */
  doNext?: string[]
  summary: string
  blindSpots: BlindSpot[]
  checkFirst: string[]
  suggestions: Suggestion[]
  take: string
  /** Suggestions dropped for citing nothing in the run. */
  dropped: number
  /** Numbers in the summary or take that the run doesn't contain. */
  unmatched: string[]
}

/** The AI rewrite of the report summary. Written only from the rule-based summary's lines. */
export interface AiSummary {
  headline: string
  happened: string
  next: string[]
  caveat: string
  /** Numbers in the text that the rule-based summary doesn't contain. */
  unmatched: string[]
}

const TOKEN_KEY = 'cruciblefish.apiToken'
export const getApiToken = () => sessionStorage.getItem(TOKEN_KEY) ?? ''
export const setApiToken = (t: string) => (t ? sessionStorage.setItem(TOKEN_KEY, t) : sessionStorage.removeItem(TOKEN_KEY))

/** Longest the browser waits for one API call. The server's own provider timeouts are shorter. */
const CLIENT_TIMEOUT_MS = 120_000

async function call<T>(path: string, body?: unknown): Promise<T> {
  const token = getApiToken()
  let res: Response
  try {
    res = await fetch(path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(CLIENT_TIMEOUT_MS),
    })
  } catch (e) {
    // fetch rejects only for network failures and timeouts; say which, and that nothing was lost.
    if (e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError')) throw new Error('The server took too long to answer. Your inputs are kept; try again.')
    throw new Error(navigator.onLine === false ? 'You are offline. Your inputs are kept; reconnect and try again.' : 'Could not reach the server. Your inputs are kept; try again.')
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string }
  if (res.status === 401) throw new Error('This server needs an API access token. Enter it under Advanced.')
  if (res.status === 429) throw new Error(data.error ?? 'Too many requests. Wait a few minutes and try again.')
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status}).`)
  return data
}

export interface AutofillResult {
  url: string
  fields: Partial<Pick<Brief, 'ideaName' | 'targetUsers' | 'coreOffer' | 'currentWorkaround' | 'region'>>
  market: { buyer?: MarketInputs['buyer']; pricePerMonth?: number }
  readAt: string
  injectionWarning: boolean
}

/**
 * The brief as sent to the AI. "Change to test" was removed from the form, so a brief saved with
 * one would otherwise send text the founder can no longer see or edit.
 */
const sendable = ({ proposedChange: _hidden, ...brief }: Brief) => brief

export const api = {
  status: () => call<ApiStatus>('/api/status'),
  aiAssist: (brief: Brief, depth: DepthTier, maxCalls: number, facts: Array<{ claim: string; quote: string }>) =>
    call<{ segmentAdjust: SegmentAdjust; rationale: Record<string, string>; calls: number; cap: number }>('/api/ai-assist', { brief: sendable(brief), depth, maxCalls, facts }),
  evidence: (brief: Brief, readPages: boolean) => call<MarketEvidence>('/api/evidence', { brief: sendable(brief), readPages }),
  autofill: (url: string) => call<AutofillResult>('/api/autofill', { url }),
  guide: (question: string, history: Array<{ q: string; a: string }>, asked: number, context: unknown) =>
    call<GuideAnswer>('/api/guide', { question, history, asked, context }),
  /** Quoted facts from the founder's own interview or support notes. Same checks as web evidence. */
  noteEvidence: (brief: Brief, notes: string) => call<MarketEvidence>('/api/evidence', { brief: sendable(brief), notes }),
  audit: (context: unknown) => call<Audit>('/api/audit', { context }),
  summary: (facts: { idea: string; region?: string; users?: string; offer?: string; happened: string[]; evidence: string[]; next: string[]; trust: string; checks?: string[] }) => call<AiSummary>('/api/summary', facts),
}

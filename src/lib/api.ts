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

const TOKEN_KEY = 'cruciblefish.apiToken'
export const getApiToken = () => sessionStorage.getItem(TOKEN_KEY) ?? ''
export const setApiToken = (t: string) => (t ? sessionStorage.setItem(TOKEN_KEY, t) : sessionStorage.removeItem(TOKEN_KEY))

async function call<T>(path: string, body?: unknown): Promise<T> {
  const token = getApiToken()
  const res = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = (await res.json().catch(() => ({}))) as T & { error?: string }
  if (res.status === 401) throw new Error('This server needs an API access token. Enter it under Advanced.')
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

export const api = {
  status: () => call<ApiStatus>('/api/status'),
  aiAssist: (brief: Brief, depth: DepthTier, maxCalls: number, facts: Array<{ claim: string; quote: string }>) =>
    call<{ segmentAdjust: SegmentAdjust; rationale: Record<string, string>; calls: number; cap: number }>('/api/ai-assist', { brief, depth, maxCalls, facts }),
  evidence: (brief: Brief, readPages: boolean) => call<MarketEvidence>('/api/evidence', { brief, readPages }),
  autofill: (url: string) => call<AutofillResult>('/api/autofill', { url }),
  guide: (question: string, history: Array<{ q: string; a: string }>, asked: number, context: unknown) =>
    call<GuideAnswer>('/api/guide', { question, history, asked, context }),
}

import type { Brief, Citation, DecisionsAudit, DepthTier, MarketEvidence, SegmentAdjust } from '@/engine/types'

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
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status}).`)
  return data
}

export const api = {
  status: () => call<ApiStatus>('/api/status'),
  aiAssist: (brief: Brief, depth: DepthTier, maxCalls: number, citations: Citation[]) =>
    call<{ segmentAdjust: SegmentAdjust; rationale: Record<string, string>; calls: number; cap: number }>('/api/ai-assist', {
      brief,
      depth,
      maxCalls,
      citations: citations.map((c) => ({ title: c.title, snippet: c.snippet })),
    }),
  research: (brief: Brief, limit = 8) => call<{ query: string; citations: Citation[] }>('/api/research', { brief, limit }),
  evidence: (brief: Brief, readPages: boolean) => call<MarketEvidence>('/api/evidence', { brief, readPages }),
  audit: (payload: unknown) => call<DecisionsAudit>('/api/audit', payload),
  guide: (question: string, history: Array<{ q: string; a: string }>, asked: number, context: unknown) =>
    call<GuideAnswer>('/api/guide', { question, history, asked, context }),
}

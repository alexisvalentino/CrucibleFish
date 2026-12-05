import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AI_CALL_CAP, GUIDE_LIMITS, MAX_ADJUSTED_TRANSITIONS, RATE_LIMITS, aiAssist, evidence, limitAdjust, guide, resetRateLimits, status } from './handlers'
import { handle, redact, safeEqual, type Deps } from './http'

const brief = {
  ideaName: 'FixFinder',
  targetUsers: 'Homeowners needing repairs; email me at ann@example.com',
  coreOffer: 'Background-checked local service providers',
  currentWorkaround: 'Facebook groups',
}

const post = (url: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(`http://x${url}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) })

const openaiReply = (content: unknown) =>
  new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }] }), { status: 200 })

function deps(env: Record<string, string>, responder: (url: string, init: RequestInit) => Response): Deps & { calls: Array<{ url: string; body: string; auth: string }> } {
  const calls: Array<{ url: string; body: string; auth: string }> = []
  const f = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const h = new Headers(init?.headers)
    calls.push({ url: String(url), body: String(init?.body ?? ''), auth: h.get('authorization') ?? '' })
    return responder(String(url), init ?? {})
  })
  return { fetch: f as unknown as typeof fetch, env, now: () => new Date('2026-12-04T00:00:00Z'), calls }
}

describe('api handlers', () => {
  beforeEach(() => resetRateLimits())
  it('status reports configured providers without exposing keys', async () => {
    const res = await status(new Request('http://x/api/status'), deps({ OPENAI_API_KEY: 'sk-secret' }, () => new Response()))
    const text = await res.text()
    expect(JSON.parse(text)).toMatchObject({ ai: true, firecrawl: false, aiCallCap: 100 })
    expect(text).not.toContain('sk-secret')
  })

  it('ai-assist caps calls, clamps adjustments and redacts PII before sending', async () => {
    const d = deps({ OPENAI_API_KEY: 'sk-1' }, () => openaiReply({ adjust: { aware: 5, try: -3, adopt: 0.2, dropTrial: 0, pay: 0, lapse: 0, churn: 0, leave: 0, winback: 0 }, rationale: 'r' }))
    const res = await handle((r) => aiAssist(r, d))(post('/api/ai-assist', { brief, depth: 10, maxCalls: 100 }))
    const out = await res.json()
    expect(res.status).toBe(200)
    expect(out.calls).toBeLessThanOrEqual(AI_CALL_CAP)
    expect(d.calls.length).toBe(out.calls)
    expect(out.segmentAdjust['Core Urban'].aware).toBe(1)
    expect(out.segmentAdjust['Core Urban'].try).toBe(-1)
    for (const c of d.calls) expect(c.body).not.toContain('ann@example.com')
    expect(d.calls[0].auth).toBe('Bearer sk-1')
  })

  it('ai-assist keeps only the 3 largest changes and drops near-zero noise', () => {
    const out = limitAdjust({ aware: 0.3, try: -0.6, adopt: 0.2, dropTrial: 0.1, pay: -0.9, lapse: 0.04, churn: -0.03, leave: 0, winback: 'x' })
    expect(Object.values(out).filter((v) => v !== 0)).toHaveLength(MAX_ADJUSTED_TRANSITIONS)
    expect(out).toMatchObject({ pay: -0.9, try: -0.6, aware: 0.3, adopt: 0, dropTrial: 0, lapse: 0, churn: 0, winback: 0 })
    expect(Object.keys(out)).toHaveLength(9)
    expect(limitAdjust(undefined).aware).toBe(0)
  })

  it('rejects maxCalls above the cap and missing keys', async () => {
    const d = deps({}, () => new Response())
    const over = await handle((r) => aiAssist(r, d))(post('/api/ai-assist', { brief, depth: 10, maxCalls: 101 }))
    expect(over.status).toBe(400)
    const noKey = await handle((r) => aiAssist(r, d))(post('/api/ai-assist', { brief, depth: 10 }))
    expect(noKey.status).toBe(400)
    expect((await noKey.json()).error).toMatch(/OPENAI_API_KEY/)
  })

  describe('run guide', () => {
    const context = { result: { day30ActivePct: { p50: 7 } }, brief: { ideaName: 'FixFinder', targetUsers: 'mail ann@example.com' } }
    const ask = (d: Deps, extra: Record<string, unknown> = {}, headers: Record<string, string> = {}) =>
      handle((r) => guide(r, d))(post('/api/guide', { question: 'Why TRIM?', asked: 0, context, ...extra }, headers))
    beforeEach(() => resetRateLimits())

    it('answers with one capped call, sends redacted context and trims history', async () => {
      const d = deps({ OPENAI_API_KEY: 'k' }, () => openaiReply({ answer: 'Because P50 is 7%.', inScope: true }))
      const history = Array.from({ length: 10 }, (_, i) => ({ q: `q${i}`, a: 'x'.repeat(2000) }))
      const res = await ask(d, { history, asked: 3 })
      expect(await res.json()).toEqual({ answer: 'Because P50 is 7%.', inScope: true, refs: [], unmatched: [], used: 4, cap: GUIDE_LIMITS.questionsPerIdea })
      expect(d.calls).toHaveLength(1)
      const sent = JSON.parse(d.calls[0].body)
      expect(sent.max_tokens).toBe(GUIDE_LIMITS.maxOutputTokens)
      // system + 4 history turns × 2 messages + the question
      expect(sent.messages).toHaveLength(1 + GUIDE_LIMITS.historyTurns * 2 + 1)
      expect(sent.messages[1].content).toBe('q6')
      expect(sent.messages[2].content.length).toBe(GUIDE_LIMITS.answerCharsInHistory)
      expect(sent.messages[0].content).toContain('ONLY questions about the single run')
      expect(sent.messages[0].content).not.toContain('ann@example.com')
    })

    it('refuses once the idea has used its questions, without calling the model', async () => {
      const d = deps({ OPENAI_API_KEY: 'k' }, () => openaiReply({ answer: 'x', inScope: true }))
      const res = await ask(d, { asked: GUIDE_LIMITS.questionsPerIdea })
      expect(res.status).toBe(429)
      expect((await res.json()).error).toMatch(/used all 20/)
      expect(d.calls).toHaveLength(0)
    })

    it('rejects long questions and oversized context before calling the model', async () => {
      const d = deps({ OPENAI_API_KEY: 'k' }, () => openaiReply({ answer: 'x', inScope: true }))
      expect((await ask(d, { question: 'q'.repeat(GUIDE_LIMITS.questionChars + 1) })).status).toBe(400)
      expect((await ask(d, { context: { blob: 'x'.repeat(GUIDE_LIMITS.contextChars) } })).status).toBe(413)
      expect(d.calls).toHaveLength(0)
    })

    it('rate-limits each client address even if the browser lies about its count', async () => {
      const d = deps({ OPENAI_API_KEY: 'k' }, () => openaiReply({ answer: 'x', inScope: true }))
      const ip = { 'x-forwarded-for': '203.0.113.9' }
      for (let i = 0; i < GUIDE_LIMITS.ratePerWindow; i++) expect((await ask(d, {}, ip)).status).toBe(200)
      const blocked = await ask(d, {}, ip)
      expect(blocked.status).toBe(429)
      expect(d.calls).toHaveLength(GUIDE_LIMITS.ratePerWindow)
      // Another address is unaffected.
      expect((await ask(d, {}, { 'x-forwarded-for': '198.51.100.1' })).status).toBe(200)
    })

    it('keeps only cited run data that exists, and flags numbers the run does not have', async () => {
      const ctx = {
        daily: [{ day: 0 }, { day: 12 }, { day: 30 }],
        segments: [{ segment: 'Budget' }],
        drivers: [{ driver: 'Onboarding Friction' }],
        inspectedSeed: { profileIds: 'P-001 to P-100' },
        result: { day30ActivePct: { p50: 19 } },
      }
      const refs = [
        { kind: 'day', value: '12' },
        { kind: 'day', value: '45' },
        { kind: 'segment', value: 'budget' },
        { kind: 'segment', value: 'Enterprise' },
        { kind: 'driver', value: 'Onboarding Friction' },
        { kind: 'profile', value: 'P-14' },
        { kind: 'profile', value: 'P-400' },
      ]
      const d = deps({ OPENAI_API_KEY: 'k' }, () => openaiReply({ answer: 'P50 is 19% by day 30, not 27.5%.', inScope: true, refs }))
      const out = await (await ask(d, { context: ctx })).json()
      expect(out.refs).toEqual([
        { kind: 'day', value: '12' },
        { kind: 'segment', value: 'budget' },
        { kind: 'driver', value: 'Onboarding Friction' },
        { kind: 'profile', value: 'P-014' },
      ])
      expect(out.unmatched).toEqual(['27.5'])
    })

    it('passes through an off-topic refusal', async () => {
      const d = deps({ OPENAI_API_KEY: 'k' }, () => openaiReply({ answer: 'I only answer questions about this run.', inScope: false }))
      const out = await (await ask(d, { question: 'Write me a poem about cats' })).json()
      expect(out.inScope).toBe(false)
    })
  })

  it('accepts briefs with region and market inputs, and rejects bad market values', async () => {
    const d = deps({}, () => new Response())
    // A valid brief passes validation and then fails only on the missing key.
    const good = { ...brief, region: 'Singapore', market: { buyer: 'consumer', pricePerMonth: 15, frequency: 'monthly', trustRisk: true } }
    await expect(evidence(post('/api/evidence', { brief: good }), d)).rejects.toThrow(/No API key/)
    const bad = { ...brief, market: { buyer: 'aliens', pricePerMonth: -1, frequency: 'weekly', trustRisk: false } }
    await expect(evidence(post('/api/evidence', { brief: bad }), d)).rejects.toThrow(/Invalid request/)
  })

  it('ignores a key sent by the client and uses only the server key', async () => {
    const d = deps({}, () => new Response('{}'))
    const res = await handle((r) => evidence(r, d))(post('/api/evidence', { brief }, { 'x-provider-key': 'fc-attacker' }))
    expect(res.status).toBe(400)
    expect(d.calls).toHaveLength(0)
  })

  it('rate-limits each paid endpoint per client address', async () => {
    resetRateLimits()
    const d = deps({ FIRECRAWL_API_KEY: 'fc-1', OPENAI_API_KEY: 'k' }, () => new Response(JSON.stringify({ data: { web: [] } })))
    const ip = { 'x-forwarded-for': '203.0.113.50' }
    const call = (h: Record<string, string>) => handle((r) => evidence(r, d))(post('/api/evidence', { brief }, h))
    for (let i = 0; i < RATE_LIMITS.evidence; i++) expect((await call(ip)).status).toBe(200)
    const blocked = await call(ip)
    expect(blocked.status).toBe(429)
    // Three searches per request, no model call when every search comes back empty.
    expect(d.calls).toHaveLength(RATE_LIMITS.evidence * 3)
    // Limits are per endpoint and per address.
    expect((await call({ 'x-forwarded-for': '198.51.100.7' })).status).toBe(200)
    resetRateLimits()
  })

  it('compares the API token in constant time and still rejects near misses', () => {
    expect(safeEqual('Bearer abc', 'Bearer abc')).toBe(true)
    expect(safeEqual('Bearer abd', 'Bearer abc')).toBe(false)
    expect(safeEqual('', 'Bearer abc')).toBe(false)
  })

  it('enforces the optional shared API token', async () => {
    const d = deps({ CRUCIBLE_API_TOKEN: 't0k', FIRECRAWL_API_KEY: 'fc', OPENAI_API_KEY: 'k' }, () => new Response(JSON.stringify({ data: { web: [] } })))
    expect((await handle((r) => evidence(r, d))(post('/api/evidence', { brief }))).status).toBe(401)
    expect((await handle((r) => evidence(r, d))(post('/api/evidence', { brief }, { authorization: 'Bearer t0k' }))).status).toBe(200)
  })

  it('redacts emails, phones and card-like numbers', () => {
    expect(redact('a@b.co 4111 1111 1111 1111 +44 20 7946 0958')).toBe('[email] [number] [phone]')
  })
})

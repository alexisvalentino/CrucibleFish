import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AI_CALL_CAP, GUIDE_LIMITS, MAX_ADJUSTED_TRANSITIONS, RATE_LIMITS, aiAssist, limitAdjust, audit, guide, research, researchQuery, resetRateLimits, status } from './handlers'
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

  it('research returns at most 20 de-duplicated, redacted citations', async () => {
    const web = Array.from({ length: 30 }, (_, i) => ({ url: `https://s${i % 25}.com`, title: `T${i}`, description: 'call +1 (555) 123-4567' }))
    web.push({ url: 'javascript:alert(1)', title: 'bad', description: '' })
    const d = deps({ FIRECRAWL_API_KEY: 'fc-1' }, () => new Response(JSON.stringify({ success: true, data: { web } })))
    const res = await handle((r) => research(r, d))(post('/api/research', { brief, limit: 20 }))
    const out = await res.json()
    expect(out.citations).toHaveLength(20)
    expect(out.citations.every((c: { url: string }) => c.url.startsWith('https://'))).toBe(true)
    expect(out.citations[0].snippet).toContain('[phone]')
    expect(d.calls[0].url).toBe('https://api.firecrawl.dev/v2/search')
    expect(JSON.parse(d.calls[0].body).query).not.toContain('ann@example.com')
  })

  it('audit fills missing checks and hides upstream error details', async () => {
    const d = deps({ OPENAI_API_KEY: 'k' }, () => openaiReply({ checks: [{ id: 'overclaim_guard', pass: true, note: 'ok' }] }))
    const body = {
      brief,
      verdict: { action: 'TEST FIRST', reason: 'wide band' },
      final: { p10: 0.1, p50: 0.2, p90: 0.35 },
      drivers: [{ label: 'Workaround Gap', impact: 0.1 }],
      nextSteps: [{ test: 't', signal: 's', threshold: '≥ 10%' }],
      hasPriors: false,
      citationCount: 0,
    }
    const out = await (await handle((r) => audit(r, d))(post('/api/audit', body))).json()
    expect(out.checks).toHaveLength(4)
    expect(out.checks.find((c: { id: string }) => c.id === 'overclaim_guard').pass).toBe(true)
    expect(out.checks.find((c: { id: string }) => c.id === 'input_coverage').pass).toBe(false)

    // Contact details quoted in next steps or the reason are redacted too, not only the brief.
    const leaky = { ...body, verdict: { action: 'TEST FIRST', reason: 'ask ann@example.com' }, nextSteps: [{ test: 'Call +65 9123 4567', signal: 's', threshold: 't' }] }
    await handle((r) => audit(r, d))(post('/api/audit', leaky))
    const sent = JSON.stringify((d.fetch as unknown as { mock: { calls: unknown[][] } }).mock.calls.at(-1))
    expect(sent).not.toContain('ann@example.com')
    expect(sent).not.toContain('9123 4567')

    const fail = deps({ OPENAI_API_KEY: 'k' }, () => new Response('quota exceeded for key sk-abc', { status: 429 }))
    const res = await handle((r) => audit(r, fail))(post('/api/audit', body))
    expect(res.status).toBe(502)
    expect(await res.text()).not.toContain('sk-abc')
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
      expect(await res.json()).toEqual({ answer: 'Because P50 is 7%.', inScope: true, used: 4, cap: GUIDE_LIMITS.questionsPerIdea })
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

    it('passes through an off-topic refusal', async () => {
      const d = deps({ OPENAI_API_KEY: 'k' }, () => openaiReply({ answer: 'I only answer questions about this run.', inScope: false }))
      const out = await (await ask(d, { question: 'Write me a poem about cats' })).json()
      expect(out.inScope).toBe(false)
    })
  })

  it('adds the launch region to the search query, and treats a missing one as global', () => {
    expect(researchQuery({ ...brief, region: 'Singapore' })).toContain('in Singapore')
    expect(researchQuery(brief)).not.toMatch(/\bin (Global|undefined)\b/)
    expect(researchQuery({ ...brief, region: '   ' })).not.toContain(' in ')
  })

  it('accepts briefs with region and market inputs, and rejects bad market values', async () => {
    const d = deps({}, () => new Response())
    // A valid brief passes validation and then fails only on the missing key.
    const good = { ...brief, region: 'Singapore', market: { buyer: 'consumer', pricePerMonth: 15, frequency: 'monthly', trustRisk: true } }
    await expect(research(post('/api/research', { brief: good }), d)).rejects.toThrow(/No API key/)
    const bad = { ...brief, market: { buyer: 'aliens', pricePerMonth: -1, frequency: 'weekly', trustRisk: false } }
    await expect(research(post('/api/research', { brief: bad }), d)).rejects.toThrow(/Invalid request/)
  })

  it('ignores a key sent by the client and uses only the server key', async () => {
    const d = deps({}, () => new Response('{}'))
    const res = await handle((r) => research(r, d))(post('/api/research', { brief }, { 'x-provider-key': 'fc-attacker' }))
    expect(res.status).toBe(400)
    expect(d.calls).toHaveLength(0)
  })

  it('rate-limits each paid endpoint per client address', async () => {
    resetRateLimits()
    const d = deps({ FIRECRAWL_API_KEY: 'fc-1' }, () => new Response(JSON.stringify({ data: { web: [] } })))
    const ip = { 'x-forwarded-for': '203.0.113.50' }
    for (let i = 0; i < RATE_LIMITS.research; i++) expect((await handle((r) => research(r, d))(post('/api/research', { brief }, ip))).status).toBe(200)
    const blocked = await handle((r) => research(r, d))(post('/api/research', { brief }, ip))
    expect(blocked.status).toBe(429)
    expect(d.calls).toHaveLength(RATE_LIMITS.research)
    // Limits are per endpoint and per address.
    expect((await handle((r) => research(r, d))(post('/api/research', { brief }, { 'x-forwarded-for': '198.51.100.7' }))).status).toBe(200)
    resetRateLimits()
  })

  it('compares the API token in constant time and still rejects near misses', () => {
    expect(safeEqual('Bearer abc', 'Bearer abc')).toBe(true)
    expect(safeEqual('Bearer abd', 'Bearer abc')).toBe(false)
    expect(safeEqual('', 'Bearer abc')).toBe(false)
  })

  it('enforces the optional shared API token', async () => {
    const d = deps({ CRUCIBLE_API_TOKEN: 't0k', FIRECRAWL_API_KEY: 'fc' }, () => new Response(JSON.stringify({ data: { web: [] } })))
    expect((await handle((r) => research(r, d))(post('/api/research', { brief }))).status).toBe(401)
    expect((await handle((r) => research(r, d))(post('/api/research', { brief }, { authorization: 'Bearer t0k' }))).status).toBe(200)
  })

  it('redacts emails, phones and card-like numbers', () => {
    expect(redact('a@b.co 4111 1111 1111 1111 +44 20 7946 0958')).toBe('[email] [number] [phone]')
  })
})

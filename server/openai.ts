import type { Deps } from './http'
import { HttpError } from './http'

/** Minimal Chat Completions call with a strict JSON schema response. */
export async function openaiJson<T>(
  deps: Deps,
  opts: {
    key: string
    system: string
    user: string
    schemaName: string
    schema: Record<string, unknown>
    model?: string
    /** Hard ceiling on output tokens for this call. */
    maxTokens?: number
    /** Earlier turns, sent between the system prompt and the new user message. */
    history?: Array<{ role: 'user' | 'assistant'; content: string }>
    /** Abort the call after this long. Defaults to 45 seconds. */
    timeoutMs?: number
  },
): Promise<T> {
  const model = opts.model ?? deps.env.OPENAI_MODEL ?? 'gpt-4.1-mini'
  let res: Response
  try {
    res = await deps.fetch('https://api.openai.com/v1/chat/completions', {
    signal: AbortSignal.timeout(opts.timeoutMs ?? 45_000),
    method: 'POST',
    headers: { authorization: `Bearer ${opts.key}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      ...(opts.maxTokens ? { max_tokens: opts.maxTokens } : {}),
      messages: [{ role: 'system', content: opts.system }, ...(opts.history ?? []), { role: 'user', content: opts.user }],
      response_format: { type: 'json_schema', json_schema: { name: opts.schemaName, strict: true, schema: opts.schema } },
    }),
    })
  } catch (e) {
    if (e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError')) throw new HttpError(504, 'The AI provider did not answer in time. Try again.')
    throw e
  }
  if (!res.ok) {
    if (res.status === 401) throw new HttpError(502, 'OpenAI rejected the server API key. Check it on the server.')
    if (res.status === 429) throw new HttpError(429, 'OpenAI is rate limiting requests or the account is out of credit. Try again shortly.')
    throw new Error(`OpenAI ${res.status}`)
  }
  const raw = await res.text()
  if (raw.length > 1_000_000) throw new HttpError(502, 'The AI provider returned more data than this app accepts.')
  let body: { choices?: Array<{ message?: { content?: string } }> }
  try {
    body = JSON.parse(raw)
  } catch {
    throw new HttpError(502, 'The AI provider returned malformed JSON.')
  }
  const content = body.choices?.[0]?.message?.content
  if (!content) throw new HttpError(502, 'The AI provider returned an empty response.')
  try {
    return JSON.parse(content) as T
  } catch {
    throw new HttpError(502, 'The AI provider returned malformed JSON.')
  }
}

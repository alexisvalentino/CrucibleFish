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
  },
): Promise<T> {
  const model = opts.model ?? deps.env.OPENAI_MODEL ?? 'gpt-4.1-mini'
  const res = await deps.fetch('https://api.openai.com/v1/chat/completions', {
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
  if (!res.ok) throw new Error(`OpenAI ${res.status}`)
  const body = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> }
  const content = body.choices?.[0]?.message?.content
  if (!content) throw new HttpError(502, 'The AI provider returned an empty response.')
  try {
    return JSON.parse(content) as T
  } catch {
    throw new HttpError(502, 'The AI provider returned malformed JSON.')
  }
}

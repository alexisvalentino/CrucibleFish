import { HttpError } from './http'

/**
 * Sites left out of automated search and reading. Their terms restrict automated access,
 * and the app does not check page-by-page permissions. Carried over from CrucibleFish V3.
 */
export const RESTRICTED_DOMAINS = [
  'google.com',
  'play.google.com',
  'youtube.com',
  'reddit.com',
  'g2.com',
  'capterra.com',
  'getapp.com',
  'softwareadvice.com',
] as const

export function isRestrictedUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '')
    return RESTRICTED_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`))
  } catch {
    return true
  }
}

/** Common prompt-injection phrasings in fetched pages. A page that matches is withheld from the model. */
const INJECTION = /ignore (all |any |the )?(previous|prior|above|earlier) (instructions|prompts?)|disregard .{0,30}instructions|you are now (a|an|the)\b|new instructions:|system prompt|<\s*\/?\s*(system|assistant)\s*>/i
export const looksLikeInjection = (text: string) => INJECTION.test(text)

/** Words that carry no topic, so they don't count towards relevance. */
const STOP = new Set(
  'a an and are as at be by for from has have how in is it its of on or per that the their them they this to was were what when where which who why with your you our we us can will not no more most best top new get vs pricing price month monthly competitors complaints problems demand market growth 2026'.split(' '),
)
const stem = (w: string) => w.replace(/(ing|ers|er|es|s|ed)$/, '')
const words = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3 && !STOP.has(w))
      .map(stem),
  )

/** A result is on topic when its title and text share at least `min` topic words with the query. */
export function isRelevant(query: string, text: string, min = 2): boolean {
  const q = words(query)
  if (q.size < min) return true
  const t = words(text)
  let hits = 0
  for (const w of q) if (t.has(w) && ++hits >= min) return true
  return false
}

/** Fetch with a timeout and a response size cap. Provider error bodies are never passed through. */
export async function guardedJson<T>(
  fetchFn: typeof fetch,
  url: string,
  init: RequestInit,
  opts: { provider: string; timeoutMs?: number; maxChars?: number },
): Promise<T> {
  const { provider, timeoutMs = 30_000, maxChars = 2_000_000 } = opts
  let res: Response
  try {
    res = await fetchFn(url, { ...init, signal: AbortSignal.timeout(timeoutMs) })
  } catch (e) {
    if (e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError')) throw new HttpError(504, `${provider} did not answer within ${Math.round(timeoutMs / 1000)} seconds. Try again.`)
    throw e
  }
  if (!res.ok) {
    if (res.status === 401) throw new HttpError(502, `${provider} rejected the server API key. Check it on the server.`)
    if (res.status === 402) throw new HttpError(502, `${provider} has no credit left on this account.`)
    if (res.status === 429) throw new HttpError(429, `${provider} is rate limiting requests. Wait a moment and try again.`)
    throw new Error(`${provider} ${res.status}`)
  }
  const text = await res.text()
  if (text.length > maxChars) throw new HttpError(502, `${provider} returned more data than this app accepts.`)
  try {
    return JSON.parse(text) as T
  } catch {
    throw new HttpError(502, `${provider} returned a response that is not JSON.`)
  }
}

/** Wrap untrusted page text so it cannot close the wrapper early. */
export const wrapUntrusted = (id: string, text: string) => `<<<SOURCE ${id}\n${text.replace(/<<<|>>>/g, '')}\nSOURCE ${id}>>>`

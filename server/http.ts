import { createHash, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'

/** Compare secrets in constant time. Hashing first makes the lengths equal. */
export function safeEqual(a: string, b: string): boolean {
  const h = (s: string) => createHash('sha256').update(s).digest()
  return timingSafeEqual(h(a), h(b))
}

export interface Deps {
  fetch: typeof fetch
  env: Record<string, string | undefined>
  now?: () => Date
}

export const defaultDeps = (): Deps => ({ fetch: globalThis.fetch.bind(globalThis), env: process.env })

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

const MAX_BODY = 64_000

export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  })

/** Reject oversized or malformed bodies, enforce the optional shared token, and validate with Zod. */
export async function readBody<T extends z.ZodType>(req: Request, schema: T, deps: Deps): Promise<z.infer<T>> {
  const token = deps.env.CRUCIBLE_API_TOKEN
  if (token && !safeEqual(req.headers.get('authorization') ?? '', `Bearer ${token}`)) throw new HttpError(401, 'Missing or invalid API token.')
  if (req.method !== 'POST') throw new HttpError(405, 'Use POST.')
  const text = await req.text()
  if (text.length > MAX_BODY) throw new HttpError(413, 'Request body too large.')
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new HttpError(400, 'Body must be JSON.')
  }
  const parsed = schema.safeParse(raw)
  if (!parsed.success) throw new HttpError(400, `Invalid request: ${parsed.error.issues.map((i) => `${i.path.join('.') || 'body'} ${i.message}`).join('; ')}`)
  return parsed.data
}

export function handle(fn: (req: Request) => Promise<Response>) {
  return async (req: Request) => {
    try {
      return await fn(req)
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status)
      // Never echo provider errors verbatim: they can include request details.
      console.error('[api]', e instanceof Error ? e.message : e)
      return json({ error: 'Upstream request failed. Try again or check the server configuration.' }, 502)
    }
  }
}

/** Strip obvious contact details from free text before it leaves the server. */
export function redact(s: string): string {
  return s
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]')
    .replace(/\b(?:\d[ -]?){12,18}\d\b/g, '[number]')
    .replace(/\+?\d[\d\s().-]{7,}\d/g, '[phone]')
}

export const BriefSchema = z.object({
  ideaName: z.string().max(120),
  targetUsers: z.string().max(400),
  coreOffer: z.string().max(800),
  currentWorkaround: z.string().max(400),
  websiteUrl: z.string().max(300).optional(),
  notes: z.string().max(1500).optional(),
  currentOffering: z.string().max(800).optional(),
  proposedChange: z.string().max(400).optional(),
  /** Where the idea launches first. Empty or missing means global. */
  region: z.string().max(120).optional(),
  market: z
    .object({
      buyer: z.enum(['consumer', 'smb', 'enterprise', 'developer']),
      pricePerMonth: z.number().min(0).max(100_000),
      frequency: z.enum(['daily', 'weekly', 'monthly', 'rarely']),
      trustRisk: z.boolean(),
      currentSpend: z.number().min(0).max(100_000).optional(),
    })
    .optional(),
})

/** The launch region, or "Global" when none is given. */
export const regionOf = (b: { region?: string }) => b.region?.trim() || 'Global'

export const redactBrief = (b: z.infer<typeof BriefSchema>) =>
  Object.fromEntries(Object.entries(b).map(([k, v]) => [k, typeof v === 'string' ? redact(v) : v])) as z.infer<typeof BriefSchema>

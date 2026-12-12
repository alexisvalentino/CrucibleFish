import { FileText, Loader2 } from 'lucide-react'
import type { RunSummary } from '@/engine/summary'
import type { AiSummary } from '@/lib/api'

/**
 * The summary at the top of the report: what happened and what to do. The rule-based version is
 * always there. When the founder asks, an AI version written from the same lines sits above it.
 */
export function ReportSummary({
  facts,
  ai,
  aiOn,
  busy,
  onAsk,
  part = 'all',
  hide = [],
}: {
  facts: RunSummary
  /** The AI rewrite, only when it was made from these exact facts. */
  ai?: AiSummary
  aiOn: boolean
  busy: boolean
  onAsk?: () => void
  /**
   * 'ai': only the AI write-up and its button, for the plain first page. 'facts': only the
   * rule-based "what happened" lines, for the technical part. 'all': both, as before.
   */
  part?: 'all' | 'ai' | 'facts' | 'results'
  /** Lines shown elsewhere on the same page, left out here so nothing is said twice. */
  hide?: string[]
}) {
  if (part === 'results') {
    if (!facts.evidence.length) return null
    // The plan already says to run the test and to publish, so only what the results change is listed.
    const now = facts.next.filter((l) => !/^Run the |^Click Start test before/.test(l))
    return (
      <section aria-label="Your real results" className="rounded-md border border-tv-blue bg-white p-4">
        <div className="grid gap-3 md:grid-cols-2 print:grid-cols-2">
          <Part title="Your real results" items={facts.evidence} />
          {now.length > 0 && <Part title="What to do now" items={now} ordered />}
        </div>
      </section>
    )
  }
  if (part === 'ai') {
    if (!ai && !(aiOn && onAsk)) return null
    return (
      <section aria-label="AI write-up" className={`rounded-md border border-tv-border bg-white p-4 ${ai ? '' : 'no-print'}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[13px] font-semibold text-tv-ink">In a few sentences</h2>
          {aiOn && onAsk && (
            <button
              type="button"
              onClick={onAsk}
              disabled={busy}
              className="no-print flex min-h-8 items-center gap-1.5 rounded border border-tv-border px-2.5 text-[12px] font-medium text-tv-blue hover:border-tv-blue disabled:opacity-50"
            >
              {busy ? <Loader2 className="size-3.5 animate-spin" /> : <FileText className="size-3.5" />}
              {ai ? 'Rewrite with AI again' : 'Write it up with AI'}
            </button>
          )}
        </div>
        {ai ? (
          <AiBlock ai={ai} />
        ) : (
          <p className="no-print mt-1 text-[12px] text-tv-ink-3">Optional: an AI writes this report up in a few plain sentences, from the report’s own lines and nothing else.</p>
        )}
      </section>
    )
  }
  const happened = facts.happened.filter((l) => !hide.includes(l))
  if (part === 'facts') {
    return (
      <section aria-label="Summary" className="rounded-md border border-tv-border bg-white p-4">
        <h2 className="text-[13px] font-semibold text-tv-ink">What happened, in numbers</h2>
        <div className="mt-2">
          <Part title="The run" items={happened} />
        </div>
      </section>
    )
  }
  return (
    <section aria-label="Summary" className="rounded-md border border-tv-border bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[13px] font-semibold text-tv-ink">Summary</h2>
        {aiOn && onAsk && (
          <button
            type="button"
            onClick={onAsk}
            disabled={busy}
            className="no-print flex min-h-8 items-center gap-1.5 rounded border border-tv-border px-2.5 text-[12px] font-medium text-tv-blue hover:border-tv-blue disabled:opacity-50"
          >
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <FileText className="size-3.5" />}
            {ai ? 'Rewrite with AI again' : 'Write it up with AI'}
          </button>
        )}
      </div>

      {ai && <AiBlock ai={ai} />}

      <div className={ai ? 'mt-3 grid gap-3 border-t border-tv-border pt-3 md:grid-cols-2 print:grid-cols-2' : 'mt-2 grid gap-3 md:grid-cols-2 print:grid-cols-2'}>
        <div className="grid content-start gap-2">
          <Part title="What happened" items={happened} />
          {facts.evidence.length > 0 && <Part title="Real results" items={facts.evidence} />}
        </div>
        <div className="grid content-start gap-2">
          <Part title="What to do next" items={facts.next} ordered />
          <p className="text-[12px] leading-relaxed text-tv-ink-2">
            <span className="font-semibold text-tv-ink">How far to trust it. </span>
            {facts.trust}
          </p>
        </div>
      </div>
    </section>
  )
}

function AiBlock({ ai }: { ai: AiSummary }) {
  return (
    <div className="mt-2 grid gap-2 rounded-md bg-tv-blue-tint/60 p-3" data-testid="ai-summary">
      <p className="text-[15px] font-semibold leading-snug text-tv-ink text-balance">{ai.headline}</p>
      <p className="text-[13px] leading-relaxed text-tv-ink-2">{ai.happened}</p>
      {ai.next.length > 0 && (
        <ol className="grid list-decimal gap-0.5 pl-5 text-[13px] text-tv-ink">
          {ai.next.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      )}
      <p className="text-[12px] text-tv-ink-2">{ai.caveat}</p>
      <p className="text-[11px] text-tv-ink-3">
        Written by AI from this report’s own lines and nothing else. It does not change any number.
        {ai.unmatched.length > 0 && <span className="text-tv-down"> Check: {ai.unmatched.join(', ')} is not in the report’s lines.</span>}
      </p>
    </div>
  )
}

function Part({ title, items, ordered }: { title: string; items: string[]; ordered?: boolean }) {
  const List = ordered ? 'ol' : 'ul'
  return (
    <div>
      <h3 className="text-[12px] font-semibold text-tv-ink">{title}</h3>
      <List className={`mt-0.5 grid gap-1 pl-4 text-[12px] leading-relaxed text-tv-ink-2 ${ordered ? 'list-decimal' : 'list-disc'}`}>
        {items.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </List>
    </div>
  )
}

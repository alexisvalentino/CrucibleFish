import { ClipboardCheck, Loader2 } from 'lucide-react'
import type { Audit, BlindSpot, Suggestion } from '@/lib/api'

const KIND_LABEL: Record<Suggestion['kind'], string> = { test: 'Test', fix: 'Fix', price: 'Price', reach: 'Reach', evidence: 'Evidence' }
const AREA_LABEL: Record<BlindSpot['area'], string> = { legal: 'Legal', platform: 'App stores', advertising: 'Ads', safety: 'Safety', market: 'Market', other: 'Other' }
const refText = (r: Suggestion['refs'][number]) => (r.kind === 'day' ? `Day ${r.value}` : r.value)

function Heading({ children, big }: { children: React.ReactNode; big?: boolean }) {
  return <h4 className={big ? 'text-[13px] font-semibold text-tv-ink' : 'text-[12px] font-semibold text-tv-ink'}>{children}</h4>
}

/** The audit's sections. Shared by the Run Guide card and the report. */
export function AuditBody({ audit: a, big }: { audit: Audit; big?: boolean }) {
  const body = big ? 'text-[13px] leading-relaxed text-tv-ink-2' : 'text-[12px] text-tv-ink-2'
  return (
    <div className="grid gap-3">
      <div className="grid gap-1">
        <Heading big={big}>What the run says</Heading>
        <p className={body}>{a.summary}</p>
        {a.unmatched.length > 0 && <p className="text-[11px] text-tv-down">Check: {a.unmatched.join(', ')} is not in this run's numbers.</p>}
      </div>

      <div className="grid gap-1">
        <Heading big={big}>What the simulation can't see</Heading>
        {a.blindSpots.length ? (
          <>
            <ul className="grid gap-1.5">
              {a.blindSpots.map((b, i) => (
                <li key={i} className={body}>
                  <span className="mr-1.5 rounded bg-[#FFF4E0] px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-[#8A5300]">{AREA_LABEL[b.area]}</span>
                  <span className="font-semibold text-tv-ink">{b.risk}</span>
                  {b.why && <span> {b.why}</span>}
                </li>
              ))}
            </ul>
            <p className="text-[11px] text-tv-ink-3">From AI, not checked against the law or platform rules. Confirm each one before you rely on it.</p>
          </>
        ) : (
          <p className={body}>Nothing stood out beyond what the inputs already cover.</p>
        )}
      </div>

      {a.checkFirst.length > 0 && (
        <div className="grid gap-1">
          <Heading big={big}>Check before you test</Heading>
          <ol className={`grid list-decimal gap-0.5 pl-5 ${body}`}>
            {a.checkFirst.map((q, i) => (
              <li key={i}>{q}</li>
            ))}
          </ol>
        </div>
      )}

      <div className="grid gap-1">
        <Heading big={big}>Next actions</Heading>
        {a.suggestions.length ? (
          <ol className="grid gap-2">
            {a.suggestions.map((x, i) => (
              <li key={i} className="grid gap-0.5">
                <p className="text-[12px] text-tv-ink">
                  <span className="mr-1.5 rounded bg-tv-blue-tint px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-tv-blue">{KIND_LABEL[x.kind]}</span>
                  <span className="font-semibold">{x.action}</span>
                </p>
                {x.why && <p className="text-[12px] text-tv-ink-2">{x.why}</p>}
                <p className="text-[11px] text-tv-ink-3">
                  From this run: {x.refs.map(refText).join(', ')}
                  {x.unmatched.length > 0 && <span className="text-tv-down"> · Check: {x.unmatched.join(', ')} is not in this run's numbers</span>}
                </p>
              </li>
            ))}
          </ol>
        ) : (
          <p className={body}>The AI had no action to add that this run supports. Use the plan above.</p>
        )}
        {a.dropped > 0 && (
          <p className="text-[11px] text-tv-ink-3">
            {a.dropped} more {a.dropped === 1 ? 'action was' : 'actions were'} dropped because {a.dropped === 1 ? 'it cited' : 'they cited'} nothing in this run.
          </p>
        )}
      </div>

      {a.take && (
        <div className="grid gap-1 rounded-sm bg-tv-panel p-2">
          <Heading big={big}>Overall</Heading>
          <p className={body}>{a.take}</p>
        </div>
      )}
    </div>
  )
}

/** Card under the plan: a button to ask, then the audit. Hidden when the server has no AI key. */
export function AiAudit({ aiOn, busy, disabled, audit, onAsk }: { aiOn: boolean; busy: boolean; disabled?: boolean; audit?: Audit; onAsk: () => void }) {
  if (!aiOn) return null
  return (
    <section aria-label="AI audit" className="rounded-md border border-tv-border bg-white p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-[12px] font-semibold text-tv-ink">
          <ClipboardCheck className="size-3.5 text-tv-blue" /> AI audit
        </h3>
        <button
          type="button"
          onClick={onAsk}
          disabled={busy || disabled}
          className="flex min-h-8 items-center gap-1.5 rounded border border-tv-border px-2.5 text-[12px] font-medium text-tv-blue hover:border-tv-blue disabled:opacity-50"
        >
          {busy && <Loader2 className="size-3.5 animate-spin" />}
          {audit ? 'Audit again' : 'Audit this run'}
        </button>
      </div>
      <p className="mt-1 text-[11px] text-tv-ink-3">
        One AI write-up of this run: what it says, the risks it can't see, what to check first and what to do next. Advice only; it doesn't change the simulation.
      </p>
      {audit && (
        <div className="mt-2 border-t border-tv-border pt-2">
          <AuditBody audit={audit} />
        </div>
      )}
    </section>
  )
}

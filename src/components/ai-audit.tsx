import { ClipboardCheck, Loader2 } from 'lucide-react'
import type { Audit, AuditPoint, BlindSpot, Suggestion } from '@/lib/api'

const KIND_LABEL: Record<Suggestion['kind'], string> = { test: 'Test', fix: 'Fix', price: 'Price', reach: 'Reach', evidence: 'Evidence' }
const AREA_LABEL: Record<BlindSpot['area'], string> = { legal: 'Legal', platform: 'App stores', advertising: 'Ads', safety: 'Safety', market: 'Market', other: 'Other' }
const refText = (r: Suggestion['refs'][number]) => (r.kind === 'day' ? `Day ${r.value}` : r.value)

function Heading({ children, big }: { children: React.ReactNode; big?: boolean }) {
  return <h4 className={big ? 'text-[13px] font-semibold text-tv-ink' : 'text-[12px] font-semibold text-tv-ink'}>{children}</h4>
}

/** A finding or caveat: the point in bold, then the numbers behind it. */
function Points({ items, body, testId }: { items: AuditPoint[]; body: string; testId: string }) {
  return (
    <ul className="grid gap-1.5" data-testid={testId}>
      {items.map((x, i) => (
        <li key={i} className={body}>
          <span className="font-semibold text-tv-ink">{x.point}</span>
          {x.detail && <span> {x.detail}</span>}
        </li>
      ))}
    </ul>
  )
}

/**
 * The audit, read like an advisor's short note: the bottom line, what the run tells you, reasons to
 * trust it less, and what to do this week. Risks the simulation can't see, the idea changes and
 * where each comes from are folded under Details. Shared by the Run Guide card and the report.
 * Audits from before findings existed show the older sections instead.
 */
export function AuditBody({ audit: a, big }: { audit: Audit; big?: boolean }) {
  const body = big ? 'text-[13px] leading-relaxed text-tv-ink-2' : 'text-[12px] leading-snug text-tv-ink-2'
  const flagged = a.unmatched.length > 0 || a.suggestions.some((x) => x.unmatched.length > 0)
  const findings = a.findings ?? []
  const caveats = a.caveats ?? []
  const doNext = a.doNext ?? []
  const modern = findings.length > 0 || doNext.length > 0

  const risks = a.blindSpots.length > 0 && (
    <div className="grid gap-1">
      <Heading big={big}>Risks the simulation can’t see</Heading>
      <ul className="grid gap-1.5">
        {a.blindSpots.map((b, i) => (
          <li key={i} className={body}>
            <span className="mr-1.5 rounded bg-[#FFF4E0] px-1.5 py-px text-[11px] font-semibold uppercase tracking-wide text-[#8A5300]">{AREA_LABEL[b.area]}</span>
            <span className="font-semibold text-tv-ink">{b.risk}</span>
            {b.why && <span> {b.why}</span>}
          </li>
        ))}
      </ul>
      <p className="text-[11px] text-tv-ink-3">Written by AI and not checked against the law or platform rules. Treat each as a question to confirm.</p>
    </div>
  )

  const ideas = a.suggestions.length > 0 && (
    <ol className="grid gap-2">
      {a.suggestions.map((x, i) => (
        <li key={i} className="grid gap-0.5">
          <p className={`${big ? 'text-[13px]' : 'text-[12px]'} text-tv-ink`}>
            <span className="mr-1.5 rounded bg-tv-blue-tint px-1.5 py-px text-[11px] font-semibold uppercase tracking-wide text-tv-blue">{KIND_LABEL[x.kind]}</span>
            <span className="font-semibold">{x.action}</span>
          </p>
          {x.why && <p className={body}>{x.why}</p>}
        </li>
      ))}
    </ol>
  )

  return (
    <div className="grid gap-3">
      {a.take && (
        <div className="grid gap-1 rounded-sm bg-tv-blue-tint/50 p-2" data-testid="audit-take">
          <Heading big={big}>The bottom line</Heading>
          <p className={`${body} text-tv-ink`}>{a.take}</p>
        </div>
      )}

      {modern ? (
        <>
          {findings.length > 0 && (
            <div className="grid gap-1">
              <Heading big={big}>What the run tells you</Heading>
              <Points items={findings} body={body} testId="audit-findings" />
            </div>
          )}
          {caveats.length > 0 && (
            <div className="grid gap-1">
              <Heading big={big}>Reasons to trust it less</Heading>
              <Points items={caveats} body={body} testId="audit-caveats" />
            </div>
          )}
          {doNext.length > 0 && (
            <div className="grid gap-1">
              <Heading big={big}>What I’d do</Heading>
              <ol className={`grid list-decimal gap-0.5 pl-5 ${body}`} data-testid="audit-do-next">
                {doNext.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ol>
            </div>
          )}
          {risks}
        </>
      ) : (
        <>
          <div className="grid gap-1">
            <Heading big={big}>Do these next</Heading>
            {ideas || <p className={body}>The AI had nothing to add beyond the plan. Follow the plan.</p>}
          </div>
          {a.checkFirst.length > 0 && (
            <div className="grid gap-1">
              <Heading big={big}>Check before you spend money</Heading>
              <ol className={`grid list-decimal gap-0.5 pl-5 ${body}`}>
                {a.checkFirst.map((q, i) => (
                  <li key={i}>{q}</li>
                ))}
              </ol>
            </div>
          )}
          {risks}
        </>
      )}

      {flagged && <p className="rounded-sm bg-[#FDECEE] px-2 py-1 text-[11px] text-tv-down">Some numbers in this audit are not in the run. They are listed under Details; check them before you rely on them.</p>}

      {/* In the report (big) it stays open, because a closed fold prints as nothing. */}
      <details className="rounded-sm border border-tv-border px-2 py-1 text-[11px] text-tv-ink-3" open={big || flagged || undefined}>
        <summary className="min-h-6 cursor-pointer font-medium text-tv-ink-2">Details: the full summary{modern && ideas ? ', ideas to try' : ''} and where each comes from</summary>
        <div className="mt-1 grid gap-1.5 leading-snug">
          {a.summary && <p className={body}>{a.summary}</p>}
          {modern && ideas && (
            <div className="grid gap-1">
              <p className="font-medium text-tv-ink-2">Changes to the idea worth trying</p>
              {ideas}
            </div>
          )}
          {modern && a.checkFirst.length > 0 && (
            <div className="grid gap-0.5">
              <p className="font-medium text-tv-ink-2">Questions to answer before spending money</p>
              <ol className="grid list-decimal gap-0.5 pl-5">
                {a.checkFirst.map((q, i) => (
                  <li key={i}>{q}</li>
                ))}
              </ol>
            </div>
          )}
          {a.unmatched.length > 0 && <p className="text-tv-down">Not in this run’s numbers: {a.unmatched.join(', ')}.</p>}
          {a.suggestions.length > 0 && (
            <ul className="grid gap-0.5">
              {a.suggestions.map((x, i) => (
                <li key={i}>
                  {i + 1}. {x.action.split(' ').slice(0, 6).join(' ')}… from this run: {x.refs.map(refText).join(', ')}
                  {x.unmatched.length > 0 && <span className="text-tv-down"> · not in this run’s numbers: {x.unmatched.join(', ')}</span>}
                </li>
              ))}
            </ul>
          )}
          {modern && <p>The checks behind the findings (paying, the guessed answers, how stable the call is, the price and the backtest) are worked out by the rules; the AI only words them.</p>}
          {a.blindSpots.length === 0 && <p>No risks stood out beyond what the inputs already cover.</p>}
          {a.dropped > 0 && (
            <p>
              {a.dropped} more {a.dropped === 1 ? 'action was' : 'actions were'} dropped because {a.dropped === 1 ? 'it cited' : 'they cited'} nothing in this run or repeated the plan.
            </p>
          )}
        </div>
      </details>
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
          <ClipboardCheck className="size-3.5 text-tv-blue" /> AI second opinion
        </h3>
        <button
          type="button"
          onClick={onAsk}
          disabled={busy || disabled}
          className="flex min-h-8 items-center gap-1.5 rounded border border-tv-border px-2.5 text-[12px] font-medium text-tv-blue hover:border-tv-blue disabled:opacity-50"
        >
          {busy && <Loader2 className="size-3.5 animate-spin" />}
          {audit ? 'Ask again' : 'Get a second opinion'}
        </button>
      </div>
      {!audit && (
        <p className="mt-1 text-[11px] text-tv-ink-3">
          An AI reads this run like an advisor would: how to read the number, what it hangs on, how far to trust it and what to do this week. The checks behind it (paying, the guessed answers, how stable the call is) are worked out by the rules. It doesn’t change the numbers.
        </p>
      )}
      {audit && (
        <div className="mt-2 border-t border-tv-border pt-2">
          <AuditBody audit={audit} />
        </div>
      )}
    </section>
  )
}

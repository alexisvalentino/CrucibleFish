import { useState } from 'react'
import { Check, FileText, Loader2, RotateCcw, Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { alreadySet, describeSuggestionFor } from '@/engine/evidence'
import { DEFAULT_MARKET } from '@/engine/market'
import type { EvidenceFact } from '@/engine/types'
import type { Workbench } from '@/hooks/use-workbench'
import { cn } from '@/lib/utils'

/** Must match NOTES_MAX_CHARS on the server. */
export const NOTES_MAX_CHARS = 20_000

const KIND_LABEL: Record<EvidenceFact['kind'], string> = {
  price: 'Price',
  complaint: 'Complaint',
  competitor: 'Competitor',
  demand: 'Demand',
  other: 'Fact',
}

/**
 * Market evidence: quoted facts from the web, each with an optional input change.
 * Nothing changes the run until the founder accepts a fact.
 */
export function EvidencePanel({ wb }: { wb: Workbench }) {
  const { s } = wb
  const [readPages, setReadPages] = useState(false)
  const ready = !!s.apiStatus?.firecrawl && !!s.apiStatus?.ai
  const ev = s.evidence
  const inputs = { market: s.brief.market ?? DEFAULT_MARKET, sensitivity: s.sensitivity }
  const accepted = ev?.facts.filter((f) => f.status === 'accepted').length ?? 0
  const webFacts = ev?.facts.filter((f) => f.origin !== 'notes').length
  const fl = ev?.filtered
  const leftOut = fl
    ? [fl.offTopic && `${fl.offTopic} off-topic or shop pages`, fl.injection && `${fl.injection} with instructions aimed at the AI`].filter(Boolean).join(', ')
    : ''

  return (
    <section className="rounded-md border border-tv-border bg-white p-2.5" aria-labelledby="evidence-title">
      <div className="mb-1 flex items-center gap-1.5">
        <Search className="size-3.5 text-tv-blue" />
        <span id="evidence-title" className="text-[12px] font-semibold text-tv-ink">
          Market evidence
        </span>
        {ev && (
          <span className="num ml-auto text-[11px] text-tv-ink-3">
            {accepted} of {ev.facts.length} used
          </span>
        )}
      </div>
      <p className="text-[12px] leading-snug text-tv-ink-2">
        Looks up real prices and complaints for ideas like yours, so the run uses facts instead of guesses. Every fact quotes its source, including facts against the idea. Click <strong className="font-medium">Use</strong> to put one into your inputs, then run again.
      </p>

      {ev && ev.facts.length === 0 && ev.queries.length > 0 && (
        <p className="mt-2 rounded-sm bg-tv-panel px-2 py-1.5 text-[11px] text-tv-ink-2">
          Nothing useful found this time{ev.dropped ? ` (${ev.dropped} dropped because the quote was not in the source)` : ''}. Try <strong className="font-medium">Read full pages</strong>, or describe the offer in plainer words in step 1. Searched for: {ev.queries.map((q) => `“${q}”`).join(', ')}.
        </p>
      )}

      {ev && ev.facts.length > 0 && (
        <ol className="mt-2 grid max-h-[26rem] gap-1.5 overflow-y-auto" aria-label="Market facts">
          {ev.facts.map((f) => {
            const noop = f.suggestion && f.status !== 'accepted' && alreadySet(f.suggestion, inputs)
            return (
              <li
                key={f.id}
                className={cn(
                  'rounded-sm border px-2 py-1.5 text-[11px]',
                  f.status === 'accepted' ? 'border-tv-blue bg-tv-blue-tint/40' : f.status === 'rejected' ? 'border-tv-border opacity-60' : 'border-tv-border',
                )}
              >
                <div className="flex items-baseline gap-1.5">
                  <span className="shrink-0 rounded-sm bg-tv-panel px-1 text-[11px] font-medium text-tv-ink-2">{KIND_LABEL[f.kind]}</span>
                  {f.origin === 'notes' && <span className="shrink-0 rounded-sm bg-tv-blue-tint px-1 text-[11px] font-medium text-tv-blue">Interview</span>}
                  {f.stance && f.stance !== 'neutral' && (
                    <span className={cn('shrink-0 rounded-sm px-1 text-[11px] font-medium', f.stance === 'contradicts' ? 'bg-[#FDECEE] text-tv-down' : 'bg-[#E6F4EA] text-tv-up')}>
                      {f.stance === 'contradicts' ? 'Against' : 'For'}
                    </span>
                  )}
                  <span className="font-medium text-tv-ink">{f.claim}</span>
                </div>
                <blockquote className="mt-1 border-l-2 border-tv-border pl-1.5 text-tv-ink-2 italic">“{f.quote}”</blockquote>
                {f.origin === 'notes' ? (
                  <span className="mt-0.5 block text-[11px] text-tv-ink-3">From your interview notes · one conversation is one data point</span>
                ) : (
                  <a href={f.url} target="_blank" rel="noopener noreferrer nofollow" className="mt-0.5 block truncate text-[11px] text-tv-blue hover:underline" title={f.url}>
                    {f.title}
                  </a>
                )}
                {f.suggestion ? (
                  <div className="mt-1.5 grid gap-1">
                    <p className="text-tv-ink">
                      <span className="text-tv-ink-3">Suggests: </span>
                      {describeSuggestionFor(f.suggestion, inputs)}
                      {f.suggestion.note && <span className="text-tv-ink-3"> · {f.suggestion.note}</span>}
                    </p>
                    <div className="flex gap-1.5">
                      {f.status === 'pending' && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            disabled={s.running || noop}
                            onClick={() => wb.decideFact(f.id, 'accept')}
                            className="h-6 bg-tv-blue px-2 text-[11px] hover:bg-tv-blue-hover"
                            aria-label={`Use: ${describeSuggestionFor(f.suggestion, inputs)}`}
                            title={noop ? 'Your input already has this value' : 'Changes the input. Press Run to update the charts.'}
                          >
                            <Check /> {noop ? 'Already set' : 'Use'}
                          </Button>
                          <Button type="button" size="sm" variant="outline" onClick={() => wb.decideFact(f.id, 'reject')} className="h-6 border-tv-border px-2 text-[11px] shadow-none">
                            <X /> Ignore
                          </Button>
                        </>
                      )}
                      {f.status !== 'pending' && (
                        <>
                          <span className={cn('self-center text-[11px] font-medium', f.status === 'accepted' ? 'text-tv-blue' : 'text-tv-ink-3')}>
                            {f.status === 'accepted' ? 'In use' : 'Ignored'}
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={s.running}
                            onClick={() => wb.decideFact(f.id, 'reset')}
                            className="h-6 px-2 text-[11px] text-tv-ink-2"
                            aria-label={f.status === 'accepted' ? `Undo: ${describeSuggestionFor(f.suggestion, inputs)}` : 'Undo ignore'}
                          >
                            <RotateCcw /> Undo
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                ) : (
                  <p className="mt-1 text-[11px] text-tv-ink-3">Background only. No input change suggested.</p>
                )}
              </li>
            )
          })}
        </ol>
      )}

      <label className="mt-2 flex min-h-6 cursor-pointer items-start gap-1.5 py-0.5 text-[11px] text-tv-ink-2">
        <input type="checkbox" checked={readPages} onChange={(e) => setReadPages(e.target.checked)} className="mt-px size-4 shrink-0 accent-[var(--color-tv-blue)]" />
        <span>
          Read full pages <span className="text-tv-ink-3">(finds more facts; about 12 Firecrawl credits instead of 6)</span>
        </span>
      </label>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={!ready || !!s.busy}
        onClick={() => void wb.fetchEvidence(readPages)}
        title={ready ? '3 web searches and 1 model call, server-side' : 'Set FIRECRAWL_API_KEY and OPENAI_API_KEY on the server to enable'}
        className="mt-1.5 h-7 w-full border-dashed border-tv-border text-[12px] text-tv-blue shadow-none"
      >
        {s.busy === 'evidence' ? <Loader2 className="animate-spin" /> : <Search />}
        {s.busy === 'evidence' ? 'Searching and checking quotes…' : ev ? 'Search again' : 'Find market evidence'}
      </Button>
      {ev && webFacts !== undefined && (ev.queries.length > 0 || webFacts > 0) && (
        <p className="mt-1 text-[11px] text-tv-ink-3">
          Searched {new Date(ev.searchedAt).toLocaleString()}.
          {ev.facts.length > 0 && ` ${ev.facts.filter((f) => f.stance === 'supports').length} for, ${ev.facts.filter((f) => f.stance === 'contradicts').length} against.`}
          {leftOut && ` Left out before reading: ${leftOut}.`} Searching again replaces the web facts but keeps your inputs and your interview facts.
        </p>
      )}
      <InterviewNotes wb={wb} />
    </section>
  )
}

/**
 * The founder's own interview or support notes, read for quoted facts with the same quote check
 * and the same Use button as web evidence. Nothing changes until a fact is used.
 */
function InterviewNotes({ wb }: { wb: Workbench }) {
  const { s } = wb
  const [notes, setNotes] = useState('')
  const ready = !!s.apiStatus?.ai
  const ev = s.evidence
  const count = ev?.facts.filter((f) => f.origin === 'notes').length ?? 0
  const short = notes.trim().length < 40
  return (
    <details className="mt-2 border-t border-tv-border pt-2" open={!!ev?.notesReadAt || undefined}>
      <summary className="flex min-h-7 cursor-pointer items-center text-[12px] font-semibold text-tv-ink">Or paste your own interview notes</summary>
      <p className="mt-1 text-[12px] leading-snug text-tv-ink-2">
        Talked to a few possible customers? Paste what they said. The app picks out facts that can replace a guess, like <em>“She pays $60 a month today”</em> for what customers pay now. Click <strong className="font-medium">Use</strong> on a fact to put it into your inputs, then run again.
      </p>
      <details className="mt-1 text-[11px] text-tv-ink-3">
        <summary className="cursor-pointer">How it works</summary>
        <p className="mt-0.5 leading-snug">
          One AI call reads the notes, with no web search. Each fact must quote your notes word for word, or it is dropped. Names, emails and numbers that look private are removed first, and the notes are not saved. A few conversations are a few data points, not a survey.
        </p>
      </details>
      <Textarea
        aria-label="Interview notes"
        value={notes}
        maxLength={NOTES_MAX_CHARS}
        rows={4}
        onChange={(e) => setNotes(e.target.value)}
        placeholder={'Call 3: "We tried two cleaners from Facebook and both cancelled last minute."'}
        className="mt-1.5 border-tv-border text-[12px] shadow-none focus-visible:border-tv-blue focus-visible:ring-0"
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={!ready || !!s.busy || short}
        onClick={() => void wb.fetchNoteEvidence(notes)}
        title={!ready ? 'Set OPENAI_API_KEY on the server to enable' : short ? 'Paste at least a few sentences' : '1 model call, server-side. No web search.'}
        className="mt-1.5 h-7 w-full border-dashed border-tv-border text-[12px] text-tv-blue shadow-none"
      >
        {s.busy === 'notes' ? <Loader2 className="animate-spin" /> : <FileText />}
        {s.busy === 'notes' ? 'Reading notes and checking quotes…' : count ? 'Read notes again' : 'Find facts in my notes'}
      </Button>
      {ev?.notesReadAt && (
        <p className="mt-1 text-[11px] text-tv-ink-3">
          Read {new Date(ev.notesReadAt).toLocaleString()}: {count} fact{count === 1 ? '' : 's'} kept
          {ev.notesDropped ? `, ${ev.notesDropped} dropped because the quote was not in your notes` : ''}. Your notes are not saved; reading again replaces the interview facts.
        </p>
      )}
    </details>
  )
}

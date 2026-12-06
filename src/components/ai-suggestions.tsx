import { Loader2, Sparkles } from 'lucide-react'
import type { Suggestion } from '@/lib/api'

const KIND_LABEL: Record<Suggestion['kind'], string> = { test: 'Test', fix: 'Fix', price: 'Price', reach: 'Reach', evidence: 'Evidence' }
const refText = (r: Suggestion['refs'][number]) => (r.kind === 'day' ? `Day ${r.value}` : r.value)

/** The AI next actions, each with the run data it cites. Advice only: the simulated numbers never change. */
export function SuggestionList({ items, dropped = 0 }: { items: Suggestion[]; dropped?: number }) {
  return (
    <div className="grid gap-2">
      {items.length ? (
        <ol className="grid gap-2">
          {items.map((x, i) => (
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
        <p className="text-[12px] text-tv-ink-2">The AI had nothing to add that this run supports. Use the plan above.</p>
      )}
      {dropped > 0 && (
        <p className="text-[11px] text-tv-ink-3">
          {dropped} more {dropped === 1 ? 'suggestion was' : 'suggestions were'} dropped because {dropped === 1 ? 'it cited' : 'they cited'} nothing in this run.
        </p>
      )}
    </div>
  )
}

/** Card under the plan: a button to ask, then the list. Hidden when the server has no AI key. */
export function AiSuggestions({
  aiOn,
  busy,
  disabled,
  items,
  dropped,
  onAsk,
}: {
  aiOn: boolean
  busy: boolean
  disabled?: boolean
  items?: Suggestion[]
  dropped?: number
  onAsk: () => void
}) {
  if (!aiOn) return null
  return (
    <section aria-label="AI suggestions" className="rounded-md border border-tv-border bg-white p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-[12px] font-semibold text-tv-ink">
          <Sparkles className="size-3.5 text-tv-blue" /> AI suggestions
        </h3>
        <button
          type="button"
          onClick={onAsk}
          disabled={busy || disabled}
          className="flex min-h-8 items-center gap-1.5 rounded border border-tv-border px-2.5 text-[12px] font-medium text-tv-blue hover:border-tv-blue disabled:opacity-50"
        >
          {busy && <Loader2 className="size-3.5 animate-spin" />}
          {items ? 'Ask again' : 'Suggest next actions'}
        </button>
      </div>
      <p className="mt-1 text-[11px] text-tv-ink-3">
        Ideas from AI based on this run's numbers. They are advice only and don't change the simulation. Each one names the driver, segment or day it comes from.
      </p>
      {items && (
        <div className="mt-2 border-t border-tv-border pt-2">
          <SuggestionList items={items} dropped={dropped} />
        </div>
      )}
    </section>
  )
}

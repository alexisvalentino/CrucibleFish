import type { Plan } from '@/engine/advice'
import type { ActionChanges, Verdict } from '@/engine/types'

const pts = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)} pts`

/**
 * What would move the run to a different action: how far each threshold is, and single-input
 * changes that give another action on the same seeds. Runs saved before this existed have none.
 */
export function ActionChangesBody({ changes, current, compact = false }: { changes?: ActionChanges; current: Verdict; compact?: boolean }) {
  if (!changes) return null
  const h = compact ? 'text-[12px]' : 'text-[13px]'
  return (
    <section className="text-[12px] leading-relaxed text-tv-ink-2" aria-label="What would change the action">
      <h3 className={`${h} font-semibold text-tv-ink`}>What would change {current}</h3>
      <ul className="mt-1 grid gap-1">
        {changes.thresholds.map((t) => (
          <li key={t}>{t}</li>
        ))}
        {changes.levers.map((l) => (
          <li key={`${l.input}-${l.to}`}>
            {l.input === 'price' ? 'Price' : 'Reaching people through'} <span className="font-semibold text-tv-ink">{l.to}</span> gives{' '}
            <span className="font-semibold text-tv-blue">{l.action}</span> <span className="num">({(l.p50 * 100).toFixed(1)}%)</span>.
          </li>
        ))}
        {changes.levers.length === 0 && <li>No single change of price or channel gives a different action on these seeds.</li>}
      </ul>
      <p className="mt-1 text-[11px] text-tv-ink-3">Each line changes one input on the same seeds. It shows how the rules respond, not what real customers would do.</p>
    </section>
  )
}

/** Plain-language plan: why it could work, what holds it back, and one test with go / stop rules. */
export function PlanBody({ plan: p, compact = false }: { plan: Plan; compact?: boolean }) {
  const h = compact ? 'text-[12px]' : 'text-[13px]'
  return (
    <div className="grid gap-3 text-[12px] leading-relaxed text-tv-ink-2">
      <div className={compact ? 'grid gap-3' : 'grid gap-4 md:grid-cols-2 print:grid-cols-2'}>
        <div>
          <h3 className={`${h} font-semibold text-tv-ink`}>Why it could work</h3>
          {p.works.length ? (
            <ul className="mt-1 grid gap-1.5">
              {p.works.map((w) => (
                <li key={w.label}>
                  <span className="font-semibold text-tv-ink">{w.label}</span> <span className="num text-tv-up">{pts(w.points)}</span>. {w.text}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1">Nothing in this run gives adoption a clear lift.</p>
          )}
        </div>
        <div>
          <h3 className={`${h} font-semibold text-tv-ink`}>What holds it back</h3>
          {p.blocks.length ? (
            <ul className="mt-1 grid gap-1.5">
              {p.blocks.map((b) => (
                <li key={b.label}>
                  <span className="font-semibold text-tv-ink">{b.label}</span> <span className="num text-tv-down">{pts(b.points)}</span>. {b.text}{' '}
                  <span className="text-tv-ink">What to do: {b.fix}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1">No single driver is holding it back much.</p>
          )}
        </div>
      </div>
      {p.priceNote && <p className="rounded-md bg-tv-panel px-2.5 py-1.5 text-tv-ink">{p.priceNote}</p>}
      <div>
        <h3 className={`${h} font-semibold text-tv-ink`}>
          Your next step: a {p.test.days}-day test with {p.test.people} people
        </h3>
        {p.sizeReason && (
          <p className="mt-1 text-tv-ink" data-testid="size-reason">
            {p.sizeReason}
          </p>
        )}
        <ol className="mt-1 list-decimal space-y-1 pl-4">
          {p.test.steps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      </div>
      <div>
        <h3 className={`${h} font-semibold text-tv-ink`}>How to read the result</h3>
        <ul className="mt-1 grid gap-1">
          <li>
            <span className="font-semibold text-tv-up">Go.</span> {p.test.go}
          </li>
          {p.test.middle && (
            <li>
              <span className="font-semibold text-tv-ink">Fix and retest.</span> {p.test.middle}
            </li>
          )}
          <li>
            <span className="font-semibold text-tv-down">Stop or rethink.</span> {p.test.stop}
          </li>
        </ul>
        {p.sizeNote && (
          <p className="mt-1.5 rounded-md border border-[#F0C36D] bg-[#FFF9EE] px-2.5 py-1.5 text-tv-ink" data-testid="size-note">
            {p.sizeNote}
          </p>
        )}
        <p className="mt-1.5 text-[11px] text-tv-ink-3">
          The numbers come from simulated customers, not real ones. Treat them as a bar to beat, not a forecast.
        </p>
      </div>
    </div>
  )
}

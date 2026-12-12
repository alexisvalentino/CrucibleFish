import { wilson } from '@/engine/calibration'
import type { OutcomeRecord } from '@/engine/types'
import { cn, pct } from '@/lib/utils'

/**
 * Real against predicted, one column per logged test, oldest first. The bar is the observed rate's
 * 80% interval from the sample size; the tick is what the run predicted. Estimated results are faded,
 * as in the list below. Display only: nothing here is scored or changes the model.
 */
export function OutcomeStrip({ outcomes: all }: { outcomes: OutcomeRecord[] }) {
  // Daily counts are drawn day by day in the test chart, not here.
  const outcomes = all.filter((o) => !o.progress)
  if (outcomes.length < 2) return null
  const rows = outcomes.map((o) => {
    const [lo, hi] = wilson(o.converted, o.exposed)
    return { o, rate: o.converted / o.exposed, lo, hi }
  })
  const top = Math.max(0.05, ...rows.map((r) => Math.max(r.hi, r.o.predicted))) * 1.1
  const y = (v: number) => 100 - (v / top) * 100
  const W = 28
  return (
    <figure className="rounded-md border border-tv-border px-3 py-2" aria-label="Results over time">
      <figcaption className="mb-1 flex flex-wrap items-center gap-x-3 text-[11px] text-tv-ink-2">
        <span className="font-semibold text-tv-ink">Results over time</span>
        <span className="flex items-center gap-1">
          <span className="inline-block size-2 rounded-full bg-tv-ink" /> real
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-0.5 w-3 bg-tv-blue" /> predicted
        </span>
      </figcaption>
      <div className="flex items-end gap-1 overflow-x-auto">
        <span className="num flex h-24 shrink-0 flex-col justify-between pr-1 text-right text-[9px] text-tv-ink-3">
          <span>{pct(top, 0)}</span>
          <span>0%</span>
        </span>
        {rows.map(({ o, rate, lo, hi }, i) => (
          <div key={o.loggedAt} className={cn('flex shrink-0 flex-col items-center', o.quality === 'estimated' && 'opacity-50')} style={{ width: W }}>
            <svg viewBox="0 0 28 100" preserveAspectRatio="none" className="h-24 w-full" role="img" aria-label={`Test ${i + 1}: ${o.converted} of ${o.exposed}, predicted ${pct(o.predicted)}${o.quality === 'estimated' ? ', estimated' : ''}`}>
              <title>{`${o.converted}/${o.exposed} = ${pct(rate)} (80% range ${pct(lo)}–${pct(hi)}) vs ${pct(o.predicted)} predicted${o.quality === 'estimated' ? ' · estimated, not scored' : ''}`}</title>
              <line x1={0} x2={28} y1={100} y2={100} stroke="#E0E3EB" />
              <rect x={11} width={6} y={y(hi)} height={Math.max(1, y(lo) - y(hi))} rx={1} fill="#131722" fillOpacity={0.15} />
              <line x1={3} x2={25} y1={y(o.predicted)} y2={y(o.predicted)} stroke="#2962FF" strokeWidth={2} vectorEffect="non-scaling-stroke" />
              <circle cx={14} cy={y(rate)} r={3} fill="#131722" vectorEffect="non-scaling-stroke" />
            </svg>
            <span className="num text-[9px] text-tv-ink-3">#{i + 1}</span>
          </div>
        ))}
      </div>
      <p className="mt-1 text-[11px] text-tv-ink-3">The grey bar is the real rate's range from the number of people tested. A dot far from its blue line, test after test, is what the correction learns from.</p>
    </figure>
  )
}

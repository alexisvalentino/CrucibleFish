import type { EnsembleResult, OutcomeRecord, PassRule } from '@/engine/types'
import { pct } from '@/lib/utils'

/**
 * How the real test is going, day by day: the model's expected count with its likely range, the go
 * and stop marks on the last day, and each real count logged so far, all scaled to the people
 * offered it. Display only: daily counts are never graded or scored.
 */
export function TestProgress({ result, rule, outcomes }: { result: EnsembleResult; rule: PassRule; outcomes: OutcomeRecord[] }) {
  // Real counts of what people did, one per day: the latest logged wins.
  const byDay = new Map<number, OutcomeRecord>()
  for (const o of outcomes) if ((o.quality ?? 'measured') === 'measured' && o.windowDays <= rule.days) byDay.set(o.windowDays, o)
  const real = [...byDay.values()].sort((a, b) => a.windowDays - b.windowDays)
  if (!real.length) return null
  const days = rule.days
  const band = result.series.slice(0, days + 1).map((d) => d.reached ?? d)
  const goRate = rule.goAt / rule.people
  const stopRate = rule.stopBelow / rule.people
  const top = Math.max(0.05, goRate, ...band.map((b) => b.p90), ...real.map((o) => o.converted / o.exposed)) * 1.15
  const W = 300
  const H = 120
  const x = (d: number) => (d / days) * W
  const y = (v: number) => H - (v / top) * H
  const line = (k: 'p10' | 'p50' | 'p90') => band.map((b, d) => `${d ? 'L' : 'M'}${x(d).toFixed(1)},${y(b[k]).toFixed(1)}`).join(' ')
  const area = `${line('p90')} ${band.map((_, i) => band.length - 1 - i).map((d) => `L${x(d).toFixed(1)},${y(band[d].p10).toFixed(1)}`).join(' ')} Z`
  const last = real.at(-1)!
  const expectNow = band[Math.min(last.windowDays, days)].p50
  return (
    <figure className="rounded-md border border-tv-border px-3 py-2" aria-label="How the test is going">
      <figcaption className="mb-1 flex flex-wrap items-center gap-x-3 text-[11px] text-tv-ink-2">
        <span className="font-semibold text-tv-ink">How the test is going</span>
        <span className="flex items-center gap-1">
          <span className="inline-block size-2 rounded-full bg-tv-ink" /> your counts
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-0.5 w-3 bg-tv-blue" /> model expected
        </span>
      </figcaption>
      <svg viewBox={`-2 -4 ${W + 4} ${H + 8}`} className="h-32 w-full" role="img" aria-label={`Day ${last.windowDays}: ${last.converted} of ${last.exposed}, the model expected about ${Math.round(expectNow * last.exposed)}`}>
        <path d={area} fill="#2962FF" fillOpacity={0.08} />
        <path d={line('p50')} fill="none" stroke="#2962FF" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
        <line x1={x(days) - 10} x2={x(days)} y1={y(goRate)} y2={y(goRate)} stroke="#089981" strokeWidth={2} vectorEffect="non-scaling-stroke" />
        {stopRate > 0 && <line x1={x(days) - 10} x2={x(days)} y1={y(stopRate)} y2={y(stopRate)} stroke="#F23645" strokeWidth={2} vectorEffect="non-scaling-stroke" />}
        <polyline points={real.map((o) => `${x(o.windowDays).toFixed(1)},${y(o.converted / o.exposed).toFixed(1)}`).join(' ')} fill="none" stroke="#131722" strokeWidth={1} strokeDasharray="3 2" vectorEffect="non-scaling-stroke" />
        {real.map((o) => (
          <circle key={o.loggedAt} cx={x(o.windowDays)} cy={y(o.converted / o.exposed)} r={3} fill="#131722">
            <title>{`Day ${o.windowDays}: ${o.converted} of ${o.exposed} (${pct(o.converted / o.exposed)}), model expected ${pct(band[o.windowDays]?.p50 ?? o.predicted)}`}</title>
          </circle>
        ))}
      </svg>
      <div className="num flex justify-between text-[9px] text-tv-ink-3">
        <span>day 0</span>
        <span>day {days}</span>
      </div>
      <p className="mt-1 text-[11px] text-tv-ink-3">
        Day {last.windowDays}: {last.converted} of {last.exposed}; the model expected about {Math.round(expectNow * last.exposed)} by then. The green and red ticks on day {days} are your Go and Stop marks. Daily counts only show the trend: the grade comes from day {days}.
      </p>
    </figure>
  )
}

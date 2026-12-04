import { useMemo, useState } from 'react'
import {
  Area,
  ReferenceArea,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from 'recharts'
import type { NameType, ValueType } from 'recharts/types/component/DefaultTooltipContent'
import type { EnsembleResult } from '@/engine/types'
import { pct } from '@/lib/utils'

const C = {
  blue: '#2962FF',
  indigo: '#5B6EF5',
  grid: '#F0F3FA',
  axis: '#6A6D78',
  border: '#E0E3EB',
}

type Row = { day: number; p50: number; band: [number, number]; branch?: number }

export type ChartTool = 'crosshair' | 'trend' | 'ruler' | 'fork'

/** Ordinary least squares fit of P50 over the visible days. */
export function fitTrend(rows: Array<{ day: number; p50: number }>) {
  const n = rows.length
  if (n < 2) return undefined
  const mx = rows.reduce((a, r) => a + r.day, 0) / n
  const my = rows.reduce((a, r) => a + r.p50, 0) / n
  let sxy = 0
  let sxx = 0
  let sst = 0
  for (const r of rows) {
    sxy += (r.day - mx) * (r.p50 - my)
    sxx += (r.day - mx) ** 2
    sst += (r.p50 - my) ** 2
  }
  const slope = sxx ? sxy / sxx : 0
  const intercept = my - slope * mx
  const sse = rows.reduce((a, r) => a + (r.p50 - (intercept + slope * r.day)) ** 2, 0)
  return { slope, intercept, r2: sst ? 1 - sse / sst : 1 }
}

export function AdoptionChart({
  result,
  window,
  showBands,
  showBranch,
  tool = 'crosshair',
  zoom,
  onZoom,
  onForkDay,
}: {
  result: EnsembleResult
  window: number
  showBands: boolean
  showBranch: boolean
  tool?: ChartTool
  zoom?: [number, number]
  onZoom?: (z: [number, number]) => void
  onForkDay?: (day: number) => void
}) {
  const [lo, hi] = zoom ?? [0, window]
  const data: Row[] = useMemo(
    () =>
      result.series
        .filter((p) => p.day >= lo && p.day <= Math.min(hi, window))
        .map((p) => ({ day: p.day, p50: p.p50, band: [p.p10, p.p90], branch: p.branchP50 })),
    [result, window, lo, hi],
  )
  const last = data[data.length - 1]
  const yMax = Math.max(0.5, Math.ceil(Math.max(...data.map((d) => Math.max(d.band[1], d.branch ?? 0))) * 10) / 10)
  const markers = result.markers.filter((m) => m.day >= lo && m.day <= Math.min(hi, window))
  const hasBranch = showBranch && result.branch
  const span = Math.min(hi, window) - lo
  const step = span > 14 ? 5 : span > 6 ? 2 : 1

  // Interaction state: drag-to-zoom (crosshair) and two-click ruler.
  const [drag, setDrag] = useState<{ a: number; b: number }>()
  const [ruler, setRuler] = useState<{ a: number; b?: number }>()
  const [hoverDay, setHoverDay] = useState<number>()
  const trend = tool === 'trend' ? fitTrend(data) : undefined
  const dayOf = (st: { activeTooltipIndex?: number | string | null } | null | undefined) => {
    const i = st?.activeTooltipIndex
    return i === undefined || i === null ? undefined : data[Number(i)]?.day
  }
  const at = (d: number) => data.find((r) => r.day === d)

  const cursorCls = tool === 'crosshair' ? 'cursor-crosshair' : tool === 'fork' ? 'cursor-copy' : 'cursor-cell'

  return (
    <div className={`relative h-full ${cursorCls}`}>
      {tool === 'ruler' && ruler?.b !== undefined && at(ruler.a) && at(ruler.b) && (
        <RulerBadge a={at(ruler.a)!} b={at(ruler.b)!} />
      )}
      {trend && (
        <div className="num pointer-events-none absolute right-16 top-1 z-10 rounded-sm border border-tv-border bg-white px-2 py-1 text-[11px] text-tv-ink-2">
          Trend <span className="font-semibold text-tv-ink">{trend.slope >= 0 ? '+' : ''}{(trend.slope * 700).toFixed(1)} pts/wk</span> · R² {trend.r2.toFixed(2)}
        </div>
      )}
      {tool === 'fork' && hoverDay !== undefined && (
        <div className="num pointer-events-none absolute right-16 top-1 z-10 rounded-sm bg-tv-blue px-2 py-1 text-[11px] font-semibold text-white">
          Click to fork from D{String(hoverDay).padStart(2, '0')}
        </div>
      )}
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart
        data={data}
        margin={{ top: 12, right: 0, bottom: 4, left: 8 }}
        onMouseDown={(st) => {
          const d = dayOf(st)
          if (d === undefined) return
          if (tool === 'crosshair') setDrag({ a: d, b: d })
        }}
        onMouseMove={(st) => {
          const d = dayOf(st)
          setHoverDay(d)
          if (d !== undefined && drag) setDrag({ ...drag, b: d })
        }}
        onMouseLeave={() => {
          setHoverDay(undefined)
          setDrag(undefined)
        }}
        onMouseUp={() => {
          if (drag && Math.abs(drag.b - drag.a) >= 2) onZoom?.([Math.min(drag.a, drag.b), Math.max(drag.a, drag.b)])
          setDrag(undefined)
        }}
        onClick={(st) => {
          const d = dayOf(st)
          if (d === undefined) return
          if (tool === 'fork' && d >= 1 && d <= 29) onForkDay?.(d)
          if (tool === 'ruler') setRuler((r) => (!r || r.b !== undefined ? { a: d } : { a: r.a, b: d }))
        }}
      >
        <defs>
          <linearGradient id="band" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={C.blue} stopOpacity={0.16} />
            <stop offset="100%" stopColor={C.blue} stopOpacity={0.06} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke={C.grid} vertical horizontal />
        <XAxis
          dataKey="day"
          type="number"
          domain={[lo, Math.min(hi, window)]}
          allowDataOverflow
          ticks={Array.from({ length: Math.floor(span / step) + 1 }, (_, i) => lo + i * step)}
          tickFormatter={(d: number) => `D${String(d).padStart(2, '0')}`}
          tick={{ fontSize: 11, fill: C.axis, fontFamily: 'JetBrains Mono Variable' }}
          axisLine={{ stroke: C.border }}
          tickLine={false}
          height={24}
        />
        <YAxis
          orientation="right"
          domain={[0, yMax]}
          ticks={Array.from({ length: Math.round(yMax * 20) + 1 }, (_, i) => i * 0.05)}
          interval={0}
          tickFormatter={(v: number) => `${Math.round(v * 100)}%`}
          tick={{ fontSize: 11, fill: C.axis, fontFamily: 'JetBrains Mono Variable' }}
          axisLine={{ stroke: C.border }}
          tickLine={false}
          width={56}
        />
        <Tooltip
          content={(props) => <Crosshair {...props} />}
          cursor={{ stroke: '#9598A1', strokeDasharray: '4 4', strokeWidth: 1 }}
          isAnimationActive={false}
        />
        {showBands && (
          <Area
            dataKey="band"
            stroke="none"
            fill="url(#band)"
            type="monotone"
            isAnimationActive={false}
            activeDot={false}
          />
        )}
        {hasBranch && (
          <Line
            dataKey="branch"
            stroke={C.indigo}
            strokeWidth={1.75}
            strokeDasharray="6 4"
            dot={false}
            type="monotone"
            isAnimationActive={false}
          />
        )}
        <Line
          dataKey="p50"
          stroke={C.blue}
          strokeWidth={2.5}
          dot={false}
          type="monotone"
          isAnimationActive={false}
          activeDot={{ r: 4, fill: C.blue, stroke: '#fff', strokeWidth: 2 }}
        />
        {markers.map((m) => (
          <ReferenceLine key={`${m.kind}${m.day}`} x={m.day} stroke={m.kind === 'S' ? C.blue : C.indigo} strokeOpacity={0.35} />
        ))}
        {markers.map((m) => (
          <ReferenceDot
            key={`d${m.kind}${m.day}`}
            x={m.day}
            y={0}
            r={0}
            label={(p: { viewBox?: { x?: number; y?: number } }) => <EventFlag {...p} kind={m.kind} />}
          />
        ))}
        {last && (
          <ReferenceLine
            y={last.p50}
            stroke={C.blue}
            strokeDasharray="2 3"
            strokeOpacity={0.6}
            label={(p: { viewBox?: { x?: number; y?: number; width?: number } }) => (
              <AxisTag {...p} value={last.p50} color={C.blue} />
            )}
          />
        )}
        {hasBranch && last?.branch !== undefined && (
          <ReferenceLine
            y={last.branch}
            stroke="none"
            label={(p: { viewBox?: { x?: number; y?: number; width?: number } }) => (
              <AxisTag {...p} value={last.branch!} color={C.indigo} />
            )}
          />
        )}
        {drag && drag.a !== drag.b && (
          <ReferenceArea x1={Math.min(drag.a, drag.b)} x2={Math.max(drag.a, drag.b)} fill={C.blue} fillOpacity={0.08} stroke={C.blue} strokeOpacity={0.3} />
        )}
        {trend && (
          <ReferenceLine
            segment={[
              { x: data[0].day, y: trend.intercept + trend.slope * data[0].day },
              { x: last.day, y: trend.intercept + trend.slope * last.day },
            ]}
            stroke="#131722"
            strokeWidth={1.25}
            strokeDasharray="5 3"
          />
        )}
        {tool === 'ruler' && ruler && at(ruler.a) && (
          <ReferenceDot x={ruler.a} y={at(ruler.a)!.p50} r={4} fill="#fff" stroke="#131722" strokeWidth={1.5} />
        )}
        {tool === 'ruler' && ruler?.b !== undefined && at(ruler.a) && at(ruler.b) && (
          <>
            <ReferenceArea
              x1={Math.min(ruler.a, ruler.b)}
              x2={Math.max(ruler.a, ruler.b)}
              fill={at(ruler.b)!.p50 >= at(ruler.a)!.p50 ? '#089981' : '#F23645'}
              fillOpacity={0.07}
            />
            <ReferenceLine
              segment={[
                { x: ruler.a, y: at(ruler.a)!.p50 },
                { x: ruler.b, y: at(ruler.b)!.p50 },
              ]}
              stroke="#131722"
              strokeWidth={1.25}
            />
            <ReferenceDot x={ruler.b} y={at(ruler.b)!.p50} r={4} fill="#fff" stroke="#131722" strokeWidth={1.5} />
          </>
        )}
        {tool === 'fork' && hoverDay !== undefined && hoverDay >= 1 && hoverDay <= 29 && (
          <ReferenceLine x={hoverDay} stroke={C.blue} strokeWidth={1.5} strokeDasharray="3 3" />
        )}
      </ComposedChart>
    </ResponsiveContainer>
    </div>
  )
}

function RulerBadge({ a, b }: { a: Row; b: Row }) {
  const [x, y] = a.day <= b.day ? [a, b] : [b, a]
  const d = y.p50 - x.p50
  const rel = x.p50 > 0 ? d / x.p50 : undefined
  return (
    <div
      className={`num pointer-events-none absolute right-16 top-1 z-10 rounded-sm px-2 py-1 text-[11px] font-semibold text-white ${d >= 0 ? 'bg-tv-up' : 'bg-tv-down'}`}
    >
      D{String(x.day).padStart(2, '0')}→D{String(y.day).padStart(2, '0')} · {d >= 0 ? '+' : ''}
      {(d * 100).toFixed(1)} pts{rel !== undefined ? ` (${rel >= 0 ? '+' : ''}${(rel * 100).toFixed(0)}%)` : ''} · {y.day - x.day}d
    </div>
  )
}

function AxisTag({ viewBox, value, color }: { viewBox?: { x?: number; y?: number; width?: number }; value: number; color: string }) {
  const x = (viewBox?.x ?? 0) + (viewBox?.width ?? 0)
  const y = viewBox?.y ?? 0
  return (
    <g transform={`translate(${x + 2},${y - 9})`}>
      <rect width={50} height={18} rx={2} fill={color} />
      <text x={25} y={12.5} textAnchor="middle" fill="#fff" fontSize={11} fontFamily="JetBrains Mono Variable" fontWeight={600}>
        {pct(value)}
      </text>
    </g>
  )
}

function EventFlag({ viewBox, kind }: { viewBox?: { x?: number; y?: number }; kind: 'S' | 'W' }) {
  const x = viewBox?.x ?? 0
  const y = (viewBox?.y ?? 0) - 12
  const fill = kind === 'S' ? C.blue : '#fff'
  const ink = kind === 'S' ? '#fff' : C.indigo
  return (
    <g transform={`translate(${x},${y})`}>
      <circle r={9} fill={fill} stroke={kind === 'S' ? C.blue : C.indigo} strokeWidth={1.5} />
      <text y={4} textAnchor="middle" fontSize={10} fontWeight={700} fill={ink} fontFamily="Inter Variable">
        {kind}
      </text>
    </g>
  )
}

function Crosshair({ active, payload, label }: Partial<Pick<TooltipContentProps<ValueType, NameType>, 'active' | 'payload' | 'label'>>) {
  if (!active || !payload?.length) return null
  const row = payload[0].payload as Row
  return (
    <div className="rounded-sm border border-tv-border bg-white px-2.5 py-2 text-[11px] shadow-[0_4px_12px_rgba(19,23,34,0.08)]">
      <div className="num mb-1 font-semibold text-tv-ink">Day {String(label).padStart(2, '0')}</div>
      <dl className="num grid grid-cols-[auto_auto] gap-x-3 gap-y-0.5 text-tv-ink-2">
        <dt>P50</dt>
        <dd className="text-right font-semibold text-tv-blue">{pct(row.p50)}</dd>
        <dt>P10–P90</dt>
        <dd className="text-right">
          {pct(row.band[0])} – {pct(row.band[1])}
        </dd>
        {row.branch !== undefined && (
          <>
            <dt>Branch</dt>
            <dd className="text-right text-tv-indigo">{pct(row.branch)}</dd>
          </>
        )}
      </dl>
    </div>
  )
}

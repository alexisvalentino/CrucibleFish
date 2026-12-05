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
import { dayLabel, dayTicks } from './day-ticks'

const C = {
  blue: '#2962FF',
  indigo: '#5B6EF5',
  grid: '#F0F3FA',
  axis: '#6A6D78',
  border: '#E0E3EB',
}

type Row = { day: number; p50: number; band: [number, number]; branch?: number }

export type ChartTool = 'crosshair' | 'fork'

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
  const fromDay = result.branch?.fromDay
  const data: Row[] = useMemo(
    () =>
      result.series
        .filter((p) => p.day >= lo && p.day <= Math.min(hi, window))
        // The branch only differs from the fork day on, so start its line there.
        .map((p) => ({ day: p.day, p50: p.p50, band: [p.p10, p.p90], branch: fromDay !== undefined && p.day >= fromDay ? p.branchP50 : undefined })),
    [result, window, lo, hi, fromDay],
  )
  const last = data[data.length - 1]
  // Fit the visible data (7D, 14D and zoomed views would otherwise sit flat at the bottom).
  const peak = Math.max(0, ...data.map((d) => Math.max(d.band[1], (showBranch && d.branch) || 0)))
  const yStep = peak <= 0.04 ? 0.01 : peak <= 0.09 ? 0.02 : peak <= 0.3 ? 0.05 : 0.1
  const yMax = Math.max(yStep * 2, Math.ceil((peak * 1.15) / yStep) * yStep)
  // Leave out axis labels the end-value tags would cover.
  const near = (v: number, at?: number) => at !== undefined && Math.abs(v - at) < yMax * 0.05
  const yTicks = Array.from({ length: Math.round(yMax / yStep) + 1 }, (_, i) => Math.round(i * yStep * 1000) / 1000).filter(
    (v) => !near(v, last?.p50) && !(showBranch && near(v, last?.branch)),
  )
  // Two tags with nearly the same value would stack exactly; nudge the branch tag.
  const branchNudge = last?.branch !== undefined && last && Math.abs(last.branch - last.p50) < yMax * 0.07 ? (last.branch >= last.p50 ? -19 : 19) : 0
  const markers = result.markers.filter((m) => m.day >= lo && m.day <= Math.min(hi, window))
  const hasBranch = showBranch && result.branch

  // Interaction state: drag-to-zoom (crosshair) and click-to-branch (fork).
  const [drag, setDrag] = useState<{ a: number; b: number }>()
  const [hoverDay, setHoverDay] = useState<number>()
  const dayOf = (st: { activeTooltipIndex?: number | string | null; activeLabel?: number | string } | null | undefined) => {
    const i = st?.activeTooltipIndex
    if (i !== undefined && i !== null && data[Number(i)]) return data[Number(i)].day
    // A first tap on a touch screen may arrive before the tooltip index is set.
    const l = Number(st?.activeLabel)
    return Number.isFinite(l) ? l : undefined
  }

  const cursorCls = tool === 'crosshair' ? 'cursor-crosshair' : 'cursor-copy'
  const lastDay = Math.min(hi, window)
  // Touch: a tap has no hover first, so recharts may not know the day yet. Map the tap's x
  // onto the plot area (the grid) instead, so one tap picks the fork day.
  const onTouchFork = (e: React.PointerEvent<HTMLDivElement>) => {
    if (tool !== 'fork' || e.pointerType === 'mouse') return
    const grid = e.currentTarget.querySelector('.recharts-cartesian-grid')?.getBoundingClientRect()
    if (!grid || !grid.width) return
    const d = Math.round(lo + ((e.clientX - grid.left) / grid.width) * (lastDay - lo))
    if (d >= 1 && d <= 29) onForkDay?.(d)
  }

  return (
    <div className={`relative h-full touch-pan-y ${cursorCls}`} onPointerUp={onTouchFork}>
      {tool === 'fork' && hoverDay !== undefined && (hoverDay < 1 || hoverDay > 29) && (
        <div className="num pointer-events-none absolute right-16 top-1 z-10 rounded-sm bg-tv-ink-2 px-2 py-1 text-[11px] font-semibold text-white">Pick a day from D01 to D29</div>
      )}
      {tool === 'fork' && hoverDay !== undefined && hoverDay >= 1 && hoverDay <= 29 && (
        <div className="num pointer-events-none absolute right-16 top-1 z-10 rounded-sm bg-tv-blue px-2 py-1 text-[11px] font-semibold text-white">
          Click to fork from D{String(hoverDay).padStart(2, '0')}
        </div>
      )}
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart
        data={data}
        margin={{ top: 12, right: 0, bottom: 4, left: 18 }}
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
        onClick={(st, e) => {
          // Touch taps are handled once by the wrapper's pointer handler.
          if ((e as unknown as { nativeEvent?: PointerEvent })?.nativeEvent?.pointerType === 'touch') return
          const d = dayOf(st)
          if (d === undefined) return
          if (tool === 'fork' && d >= 1 && d <= 29) onForkDay?.(d)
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
          ticks={dayTicks(lo, Math.min(hi, window))}
          interval={0}
          tickFormatter={dayLabel}
          tick={{ fontSize: 11, fill: C.axis, fontFamily: 'JetBrains Mono Variable' }}
          axisLine={{ stroke: C.border }}
          tickLine={false}
          height={24}
        />
        <YAxis
          orientation="right"
          domain={[0, yMax]}
          ticks={yTicks}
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
            label={(p: { viewBox?: { x?: number; y?: number } }) => <EventFlag {...p} kind={m.kind} title={m.label} />}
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
              <AxisTag {...p} value={last.branch!} color={C.indigo} dy={branchNudge} />
            )}
          />
        )}
        {drag && drag.a !== drag.b && (
          <ReferenceArea x1={Math.min(drag.a, drag.b)} x2={Math.max(drag.a, drag.b)} fill={C.blue} fillOpacity={0.08} stroke={C.blue} strokeOpacity={0.3} />
        )}
        {tool === 'fork' && hoverDay !== undefined && hoverDay >= 1 && hoverDay <= 29 && (
          <ReferenceLine x={hoverDay} stroke={C.blue} strokeWidth={1.5} strokeDasharray="3 3" />
        )}
      </ComposedChart>
    </ResponsiveContainer>
    </div>
  )
}

function AxisTag({ viewBox, value, color, dy = 0 }: { viewBox?: { x?: number; y?: number; width?: number }; value: number; color: string; dy?: number }) {
  const x = (viewBox?.x ?? 0) + (viewBox?.width ?? 0)
  const y = (viewBox?.y ?? 0) + dy
  return (
    <g transform={`translate(${x + 2},${y - 9})`}>
      <rect width={50} height={18} rx={2} fill={color} />
      <text x={25} y={12.5} textAnchor="middle" fill="#fff" fontSize={11} fontFamily="JetBrains Mono Variable" fontWeight={600}>
        {pct(value)}
      </text>
    </g>
  )
}

function EventFlag({ viewBox, kind, title }: { viewBox?: { x?: number; y?: number }; kind: 'S' | 'W'; title: string }) {
  const x = viewBox?.x ?? 0
  const y = (viewBox?.y ?? 0) - 12
  const fill = kind === 'S' ? C.blue : '#fff'
  const ink = kind === 'S' ? '#fff' : C.indigo
  return (
    <g transform={`translate(${x},${y})`} style={{ cursor: 'help' }}>
      <title>{title}</title>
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

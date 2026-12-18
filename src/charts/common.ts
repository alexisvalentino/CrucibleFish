// Shared semantic chart styling. Color carries data meaning; the surrounding workspace stays restrained.
import type { ChartResult, ChartType } from './spec'
import { CHART_INFO } from './spec'

export type Opt = Record<string, unknown>

export const C = {
  blue: '#2563eb',
  blueSoft: '#60a5fa',
  blueFaint: '#dbeafe',
  teal: '#14b8a6',
  navy: '#1e3a8a',
  amber: '#b45309',
  red: '#b42318',
  green: '#15803d',
  gray: '#94a3b8',
  ink: '#1f2937',
  muted: '#536174',
}

export const STATE_COLOR: Record<string, string> = {
  unaware: '#cbd5e1', heard: '#93c5fd', trying: '#60a5fa', using: '#14b8a6', paying: '#0f766e', stopped: '#f59e0b', left: '#ef4444',
}

export const ARCH_COLOR = ['#2563eb', '#0f766e', '#b45309', '#7c3aed', '#db2777']
export const SERIES_COLOR = ['#2563eb', '#0f766e', '#b45309', '#7c3aed', '#db2777', '#15803d']

export const pct = (x: number, d = 1) => Number((x * 100).toFixed(d))

export const baseOption = (extra: Opt = {}): Opt => ({
  animation: false,
  color: ['#2563eb', '#0f766e', '#b45309', '#7c3aed', '#db2777', '#15803d'],
  textStyle: { fontFamily: 'Inter, Segoe UI, system-ui, sans-serif', color: C.ink },
  grid: { left: 52, right: 24, top: 60, bottom: 44, containLabel: true },
  tooltip: { trigger: 'axis', confine: true },
  legend: { top: 4, textStyle: { color: C.muted }, itemWidth: 14, itemHeight: 8 },
  ...extra,
})

export const valueAxis = (name?: string, suffix = ''): Opt => ({
  type: 'value', name, nameTextStyle: { color: C.muted }, axisLabel: { color: C.muted, formatter: `{value}${suffix}` },
  splitLine: { lineStyle: { color: '#eef2f7' } },
})

/** Horizontal value axis: the name sits under the axis so it is never cut off at the right edge. */
export const xValueAxis = (name?: string, suffix = ''): Opt => ({ ...valueAxis(name, suffix), nameLocation: 'middle', nameGap: 30 })

export const catAxis = (data: Array<string | number>, extra: Opt = {}): Opt => ({
  type: 'category', data, axisLabel: { color: C.muted, ...(extra.axisLabel as Opt | undefined) }, axisLine: { lineStyle: { color: C.gray } }, ...extra,
})

/** JSON turns -0 into 0, so a chart would change in transit. Replace -0 everywhere; leave everything else (including any function) untouched. */
const noNegZero = <T,>(v: T): T => {
  if (typeof v === 'number') return (Object.is(v, -0) ? 0 : v) as T
  if (Array.isArray(v)) return v.map(noNegZero) as T
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v as object).map(([k, x]) => [k, noNegZero(x)])) as T
  return v
}

export function result(type: ChartType, over: { title?: string; option: Opt; source: string[]; caveat: string; columns: string[]; rows: Array<Array<string | number>> }): ChartResult {
  const info = CHART_INFO[type]
  return { type, title: over.title ?? info.title, question: info.question, badge: info.badge, option: noNegZero(over.option), source: over.source, caveat: over.caveat, table: { columns: over.columns, rows: noNegZero(over.rows) } }
}

export const CAVEAT = {
  sim: 'A simulation with hand-set rates. It shows what the model does, not what customers will do.',
  written: 'Written by a language model from the brief. It tends to land near the same share whatever the idea; read the stories, not the percentages.',
  fitted: 'Fitted on 158 purposively chosen Southeast Asian launches. It ranks ideas against that set; it is not the chance of success.',
}


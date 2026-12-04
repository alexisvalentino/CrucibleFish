import { useMemo, useState } from 'react'
import { Line, LineChart, ReferenceLine, ResponsiveContainer, XAxis, YAxis } from 'recharts'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Slider } from '@/components/ui/slider'
import { runEnsemble } from '@/engine/simulate'
import { SHOCK_PRESETS, customShock } from '@/engine/shocks'
import type { RunConfig, Shock } from '@/engine/types'
import { cn, pct, signedPct } from '@/lib/utils'

export function BranchDialog({
  open,
  onOpenChange,
  baseConfig,
  initial,
  onApply,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  baseConfig: RunConfig
  initial?: Shock
  onApply: (s: Shock | undefined) => void
}) {
  const [fromDay, setFromDay] = useState(initial?.fromDay ?? 12)
  const [preset, setPreset] = useState<string | undefined>(initial?.id ?? SHOCK_PRESETS[0].id)
  const [custom, setCustom] = useState(initial?.id === 'custom' ? initial.label : '')

  const shock: Shock | undefined = useMemo(() => {
    if (custom.trim()) return customShock(custom, fromDay)
    const p = SHOCK_PRESETS.find((x) => x.id === preset)
    return p ? { id: p.id, label: p.label, adjust: p.adjust, fromDay } : undefined
  }, [preset, custom, fromDay])

  // Live preview: small, fast ensemble (3 seeds, no driver attribution needed beyond depth 5).
  const preview = useMemo(() => {
    if (!open || !shock) return undefined
    return runEnsemble({ ...baseConfig, seeds: 3, depth: 5, shock })
  }, [open, shock, baseConfig])

  const data = preview?.series.map((p) => ({ day: p.day, base: p.p50, branch: p.branchP50 }))
  const delta = preview?.branch?.delta ?? 0

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl gap-0 overflow-hidden rounded-md border-tv-border p-0 sm:max-w-xl">
        <div className="h-0.5 bg-tv-blue" />
        <div className="grid gap-4 p-5">
          <div>
            <DialogTitle className="text-[15px] font-semibold text-tv-ink">
              Create scenario branch — fork from <span className="num">Day {String(fromDay).padStart(2, '0')}</span>
            </DialogTitle>
            <DialogDescription className="mt-1 text-[12px] text-tv-ink-3">
              The branch replays the same seeds up to the fork day, then applies one change. Divergence is the change's simulated effect.
            </DialogDescription>
          </div>

          <div className="grid gap-1.5">
            <span className="text-[11px] font-medium text-tv-ink-2">Fork day</span>
            <div className="flex items-center gap-3">
              <Slider value={[fromDay]} min={1} max={29} step={1} onValueChange={([v]) => setFromDay(v)} aria-label="Fork day" />
              <span className="num w-12 text-right text-[12px] text-tv-ink">D{String(fromDay).padStart(2, '0')}</span>
            </div>
          </div>

          <div className="grid gap-1.5">
            <span className="text-[11px] font-medium text-tv-ink-2">Change or market shock</span>
            <div className="flex flex-wrap gap-1.5">
              {SHOCK_PRESETS.map((p) => {
                const on = !custom.trim() && preset === p.id
                return (
                  <button
                    key={p.id}
                    type="button"
                    title={p.description}
                    onClick={() => {
                      setPreset(p.id)
                      setCustom('')
                    }}
                    className={cn(
                      'rounded-full border px-2.5 py-1 text-[12px] transition-colors',
                      on ? 'border-tv-blue bg-tv-blue-tint text-tv-blue' : 'border-tv-border text-tv-ink-2 hover:border-tv-blue hover:text-tv-blue',
                    )}
                  >
                    {p.label}
                  </button>
                )
              })}
            </div>
            <Input
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              placeholder="Or describe a feature diff, e.g. “add referral invites”"
              className="h-8 border-tv-border text-[13px] shadow-none focus-visible:border-tv-blue focus-visible:ring-0"
            />
          </div>

          <div className="rounded-md border border-tv-border">
            <div className="flex items-center justify-between border-b border-tv-border px-3 py-1.5 text-[11px]">
              <span className="flex items-center gap-3 text-tv-ink-2">
                <span className="flex items-center gap-1">
                  <span className="h-0.5 w-4 bg-tv-blue" /> Baseline P50
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-0 w-4 border-t-2 border-dashed border-tv-teal" /> Branched P50
                </span>
              </span>
              {preview?.branch && (
                <span className={cn('num rounded-sm px-1.5 py-0.5 font-semibold text-white', delta >= 0 ? 'bg-tv-up' : 'bg-tv-down')}>
                  D30 {signedPct(delta)}
                </span>
              )}
            </div>
            <div className="h-40 px-1 py-2">
              {data && (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data} margin={{ top: 4, right: 0, bottom: 0, left: 4 }}>
                    <XAxis dataKey="day" tick={{ fontSize: 10, fill: '#6A6D78', fontFamily: 'JetBrains Mono Variable' }} tickLine={false} axisLine={{ stroke: '#E0E3EB' }} interval={4} height={18} />
                    <YAxis orientation="right" tickFormatter={(v: number) => pct(v, 0)} tick={{ fontSize: 10, fill: '#6A6D78', fontFamily: 'JetBrains Mono Variable' }} tickLine={false} axisLine={{ stroke: '#E0E3EB' }} width={40} />
                    <ReferenceLine x={fromDay} stroke="#2962FF" strokeOpacity={0.4} strokeDasharray="3 3" />
                    <Line dataKey="base" stroke="#2962FF" strokeWidth={2} dot={false} isAnimationActive={false} type="monotone" />
                    <Line dataKey="branch" stroke="#00897B" strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} type="monotone" />
                  </LineChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            {initial ? (
              <Button
                variant="ghost"
                size="sm"
                className="text-tv-ink-3 hover:text-tv-down"
                onClick={() => {
                  onApply(undefined)
                  onOpenChange(false)
                }}
              >
                Remove branch
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button variant="outline" size="sm" className="border-tv-border shadow-none" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button
                size="sm"
                className="bg-tv-blue hover:bg-tv-blue-hover"
                disabled={!shock}
                onClick={() => {
                  onApply(shock)
                  onOpenChange(false)
                }}
              >
                Apply branch
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

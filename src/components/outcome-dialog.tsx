import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { brierScore, covered, ledgerStats, logLoss } from '@/engine/calibration'
import type { EnsembleResult, OutcomeRecord, SavedRun } from '@/engine/types'
import { pct } from '@/lib/utils'

export function OutcomeDialog({
  open,
  onOpenChange,
  result,
  savedRuns,
  onLog,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  result?: EnsembleResult
  savedRuns: SavedRun[]
  onLog: (o: OutcomeRecord) => Promise<void>
}) {
  const [f, setF] = useState({ cohort: '', offer: '', price: '', exposed: '', converted: '', windowDays: '30' })
  const [err, setErr] = useState<string>()
  const upd = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value })

  const logged = savedRuns.filter((r) => r.outcome)
  const stats = ledgerStats(
    logged.map((r) => ({
      predicted: r.outcome!.predicted,
      observed: r.outcome!.converted / r.outcome!.exposed,
      brier: r.outcome!.brier,
      logLoss: r.outcome!.logLoss,
      covered: r.outcome!.covered,
    })),
    savedRuns.length,
  )

  const submit = async () => {
    if (!result) return
    const n = Number(f.exposed)
    const k = Number(f.converted)
    const w = Number(f.windowDays)
    if (!f.cohort.trim() || !f.offer.trim()) return setErr('Name the cohort and the offer you tested.')
    if (!Number.isInteger(n) || n < 1) return setErr('Exposed must be a whole number of at least 1.')
    if (!Number.isInteger(k) || k < 0 || k > n) return setErr('Converted must be a whole number between 0 and exposed.')
    if (!Number.isInteger(w) || w < 1 || w > 90) return setErr('Observation window must be 1–90 days.')
    // Compare like with like: conversion among reached profiles vs. conversion among people exposed.
    const day = result.series[Math.min(w, result.series.length - 1)]
    // Runs saved before the reached series existed fall back to active share.
    const pt = day.reached ?? day
    const predicted = pt.p50
    await onLog({
      loggedAt: new Date().toISOString(),
      cohort: f.cohort.trim(),
      offer: f.offer.trim(),
      price: f.price.trim(),
      exposed: n,
      converted: k,
      windowDays: w,
      predicted,
      brier: brierScore(predicted, k, n),
      logLoss: logLoss(predicted, k, n),
      covered: covered(k / n, pt.p10, pt.p90),
    })
    setErr(undefined)
    onOpenChange(false)
  }

  const cls = 'h-8 border-tv-border text-[13px] shadow-none focus-visible:border-tv-blue focus-visible:ring-0'
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg gap-0 overflow-hidden rounded-md border-tv-border p-0 sm:max-w-lg">
        <div className="h-0.5 bg-tv-blue" />
        <div className="grid gap-4 p-5">
          <div>
            <DialogTitle className="text-[15px] font-semibold text-tv-ink">Log real outcome</DialogTitle>
            <DialogDescription className="mt-1 text-[12px] text-tv-ink-3">
              Record what happened in your real test. The saved prediction is scored against it; the prediction itself is not changed.
            </DialogDescription>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Labeled id="cohort" label="Cohort tested">
              <Input id="cohort" value={f.cohort} onChange={upd('cohort')} placeholder="First-time owners, Brooklyn" className={cls} />
            </Labeled>
            <Labeled id="offer" label="Offer">
              <Input id="offer" value={f.offer} onChange={upd('offer')} placeholder="7-day concierge trial" className={cls} />
            </Labeled>
            <Labeled id="price" label="Price">
              <Input id="price" value={f.price} onChange={upd('price')} placeholder="$12/mo" className={cls} />
            </Labeled>
            <Labeled id="windowDays" label="Observation window (days)">
              <Input id="windowDays" type="number" value={f.windowDays} onChange={upd('windowDays')} className={`${cls} num`} />
            </Labeled>
            <Labeled id="exposed" label="People exposed">
              <Input id="exposed" type="number" value={f.exposed} onChange={upd('exposed')} placeholder="40" className={`${cls} num`} />
            </Labeled>
            <Labeled id="converted" label="Became active / paying">
              <Input id="converted" type="number" value={f.converted} onChange={upd('converted')} placeholder="9" className={`${cls} num`} />
            </Labeled>
          </div>
          {err && <p className="text-[12px] text-tv-down">{err}</p>}

          <div className="rounded-md border border-tv-border bg-tv-panel p-3">
            <div className="mb-2 text-[11px] font-semibold text-tv-ink">Calibration ledger · {stats.n} of {savedRuns.length} saved runs scored</div>
            <dl className="num grid grid-cols-5 gap-2 text-[11px]">
              {[
                ['Brier', stats.n ? stats.meanBrier.toFixed(3) : '—'],
                ['Log loss', stats.n ? stats.meanLogLoss.toFixed(3) : '—'],
                ['Coverage', stats.n ? pct(stats.coverage, 0) : '—'],
                ['Drift', stats.n ? `${stats.drift >= 0 ? '+' : ''}${(stats.drift * 100).toFixed(1)}` : '—'],
                ['Abstain', savedRuns.length ? pct(stats.abstentionRate, 0) : '—'],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="font-sans text-tv-ink-3">{k}</dt>
                  <dd className="font-semibold text-tv-ink">{v}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" className="border-tv-border shadow-none" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button size="sm" className="bg-tv-blue hover:bg-tv-blue-hover" onClick={submit} disabled={!result}>
              Save and score
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function Labeled({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1">
      <Label htmlFor={id} className="text-[11px] font-medium text-tv-ink-2">
        {label}
      </Label>
      {children}
    </div>
  )
}

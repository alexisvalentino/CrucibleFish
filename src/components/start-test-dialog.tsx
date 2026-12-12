import { useRef, useState } from 'react'
import { Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { PassLines } from '@/components/plan-card'
import { CHECK_IN_DAY, plan } from '@/engine/advice'
import type { Workbench } from '@/hooks/use-workbench'
import { BackupError } from '@/lib/run-store'

const SOURCE: Record<'founder' | 'breakeven' | 'model', string> = {
  founder: 'These are your own marks.',
  breakeven: 'These marks come from what covers your cost to reach people.',
  model: "These marks come from the model's own range. To set your own, or to add your costs, use “Decide what counts as a pass” in Idea & Data before you start.",
}

/**
 * Start a real test: one card with the test and its marks, and one button. Starting saves the run,
 * which freezes the prediction and the pass marks before any result exists. Logging comes later,
 * in its own dialog.
 */
export function StartTestDialog({ open, onOpenChange, wb, onLogNow }: { open: boolean; onOpenChange: (o: boolean) => void; wb: Workbench; onLogNow: () => void }) {
  const { s } = wb
  const r = s.result
  const [started, setStarted] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ ok: boolean; text: string }>()
  const fileRef = useRef<HTMLInputElement>(null)
  if (!r) return null
  const p = plan(s.brief, r)
  const t = p.test

  const start = async () => {
    setBusy(true)
    try {
      const rec = await wb.save()
      if (rec) setStarted(rec.createdAt)
    } finally {
      setBusy(false)
    }
  }

  const onImport = async (file?: File) => {
    if (!file) return
    try {
      const { added, updated } = await wb.importBackup(await file.text())
      setNote({ ok: true, text: `Restored ${added} new run${added === 1 ? '' : 's'}${updated ? ` and updated ${updated}` : ''}.` })
    } catch (e) {
      setNote({ ok: false, text: e instanceof BackupError ? e.message : 'Could not read that file.' })
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-lg gap-0 overflow-y-auto rounded-md border-tv-border p-0 sm:max-w-lg">
        <div className="h-0.5 bg-tv-blue" />
        <div className="grid gap-4 p-5">
          <div>
            <DialogTitle className="text-[15px] font-semibold text-tv-ink">{started ? 'Your test has started' : 'Start your test'}</DialogTitle>
            <DialogDescription className="mt-1 text-[12px] text-tv-ink-3">
              {started
                ? 'The prediction and the marks below are saved, so they stay as they are whatever the result.'
                : 'Starting saves this prediction and the marks below now, before you see any result, so neither can be changed to fit what happens.'}
            </DialogDescription>
          </div>

          <section aria-label="Your test" className="grid gap-2 rounded-md border border-tv-border px-3 py-2.5 text-[12px] text-tv-ink-2">
            <p className="text-[13px] font-semibold text-tv-ink">
              Try it with {t.people} people for {t.days} days.
            </p>
            <p>
              On day {t.days}, count how many are {t.counted}. Count what people did, such as using it again, paying, booking or leaving a deposit, not what they said they would do.
            </p>
            <PassLines goAt={t.goAt} stopBelow={t.stopBelow} fix={p.priority?.label} className="text-[12px]" />
            <p className="text-[11px] text-tv-ink-3">
              {SOURCE[t.source]} If you try it with more or fewer people, the marks scale to match. On day {CHECK_IN_DAY} you can log an early check-in.
            </p>
            {p.sizeNote && <p className="rounded-md border border-[#F0C36D] bg-[#FFF9EE] px-2.5 py-1.5 text-tv-ink">{p.sizeNote}</p>}
          </section>

          {started && (
            <p role="status" className="text-[12px] text-tv-up">
              Started on {new Date(started).toLocaleDateString()}. Come back on day {t.days} with your count and click Log result.
            </p>
          )}
          {note && <p className={note.ok ? 'text-[12px] text-tv-up' : 'text-[12px] text-tv-down'}>{note.text}</p>}

          <div className="flex flex-wrap items-center gap-2">
            {!started && (
              <>
                <Button variant="outline" size="sm" className="h-7 border-tv-border text-[12px] shadow-none" onClick={() => fileRef.current?.click()}>
                  <Upload /> Restore a backup
                </Button>
                <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => void onImport(e.target.files?.[0])} aria-label="Restore backup file" />
              </>
            )}
            <div className="ml-auto flex gap-2">
              {started ? (
                <>
                  <Button variant="outline" size="sm" className="border-tv-border shadow-none" onClick={onLogNow}>
                    Log a result now
                  </Button>
                  <Button size="sm" className="bg-tv-blue hover:bg-tv-blue-hover" onClick={() => onOpenChange(false)}>
                    Done
                  </Button>
                </>
              ) : (
                <>
                  <Button variant="outline" size="sm" className="border-tv-border shadow-none" onClick={() => onOpenChange(false)}>
                    Cancel
                  </Button>
                  <Button size="sm" className="bg-tv-blue hover:bg-tv-blue-hover" disabled={busy} onClick={() => void start()}>
                    Start test
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

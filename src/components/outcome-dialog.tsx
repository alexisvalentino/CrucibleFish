import { useRef, useState } from 'react'
import { ChevronRight, Download, Trash2, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Segmented } from '@/components/segmented'
import { OutcomeStrip } from '@/components/outcome-strip'
import { passRuleFor } from '@/engine/advice'
import { DEFAULT_MARKET, currencyOf, isFree, money, priceText, surveyMoney } from '@/engine/market'
import { MIN_PRICE_ANSWERS, parsePriceAnswers, priceSurvey } from '@/engine/price-survey'
import { DECISION_FOR_GRADE, DECISION_LABEL, brierScore, checkInReading, correctionFactor, isCheckInWindow, covered, daysBetween, decisionStats, experimentTests, gradeCertainty, gradeOutcome, ledgerCsv, markChanceSentence, markChances, chanceText, ledgerOf, logLoss, outcomesOf, type GradeCertainty } from '@/engine/calibration'
import type { DecisionChoice, OutcomeDecision, OutcomeRecord } from '@/engine/types'
import type { Workbench } from '@/hooks/use-workbench'
import { BackupError } from '@/lib/run-store'
import { backupFileName, cn, download, pct } from '@/lib/utils'

const GRADE_CLS = { GO: 'text-tv-up', FIX: 'text-tv-ink', STOP: 'text-tv-down' } as const

/** One sentence for a grade within sampling noise of a mark; empty when the grade is clear. */
const closeText = (c: GradeCertainty) =>
  c.close
    ? ` Too close to call: this is within luck of the ${c.mark} mark.${c.peopleNeeded ? ` At this rate, a test of about ${c.peopleNeeded} people would settle it.` : ' Test more people to settle it.'}`
    : ''


export function OutcomeDialog({ open, onOpenChange, wb }: { open: boolean; onOpenChange: (o: boolean) => void; wb: Workbench }) {
  const { s } = wb
  const result = s.result
  const active = s.savedRuns.find((r) => r.id === s.activeRunId)
  const rule = active?.passRule ?? (result ? passRuleFor(s.brief, result) : undefined)
  const market = s.brief.market ?? DEFAULT_MARKET
  const cur = currencyOf(market)
  // The price you tested usually matches the run's price, so start from it.
  const [f, setF] = useState({ cohort: '', offer: '', price: isFree(market) ? '' : priceText(market), exposed: '', converted: '', windowDays: String(rule?.days ?? 14) })
  const [survey, setSurvey] = useState('')
  const surveyRange = survey.trim() ? priceSurvey(survey) : undefined
  const surveyCount = survey.trim() ? parsePriceAnswers(survey) : undefined
  const [quality, setQuality] = useState<'measured' | 'estimated'>('measured')
  /** What the count is: people who did it, or people who only said they would. A stated yes is never scored. */
  const [counted, setCounted] = useState<'did' | 'said'>('did')
  const q = counted === 'said' ? 'estimated' : quality
  /** Set when the observation window is longer than the time since publishing; the next save confirms it. */
  const [early, setEarly] = useState<{ days: number; window: number }>()
  const [err, setErr] = useState<string>()
  const [note, setNote] = useState<string>()
  /** Result waiting for a confirming second click on its remove button. */
  const [armed, setArmed] = useState<string>()
  const fileRef = useRef<HTMLInputElement>(null)
  // Any edit cancels a pending "Save anyway", so the confirmation always matches what is saved.
  const upd = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setEarly(undefined)
    setF({ ...f, [k]: e.target.value })
  }

  const stats = ledgerOf(s.savedRuns)
  const past = active ? outcomesOf(active) : []
  const { otherInputs } = experimentTests(s.savedRuns, s.brief)
  const corr = correctionFactor(s.savedRuns, s.brief)
  const decisions = decisionStats(s.savedRuns)

  const submit = async () => {
    if (!result) return
    const n = Number(f.exposed)
    const k = Number(f.converted)
    const w = Number(f.windowDays)
    if (!f.cohort.trim() || !f.offer.trim()) return setErr('Name the cohort and the offer you tested.')
    // Number('') is 0, so an empty box would silently save as "0 converted".
    if (!f.exposed.trim() || !f.converted.trim() || !f.windowDays.trim()) return setErr('Fill in exposed, converted and the observation window.')
    if (!Number.isInteger(n) || n < 1) return setErr('Exposed must be a whole number of at least 1.')
    if (!Number.isInteger(k) || k < 0 || k > n) return setErr('Converted must be a whole number between 0 and exposed.')
    if (!Number.isInteger(w) || w < 1 || w > 30) return setErr('Observation window must be 1–30 days, the length of the simulation.')
    // A day-14 result can't exist before day 14 of the published prediction, unless the test started
    // earlier. Warn once and record the gap if the founder saves anyway.
    const now = new Date().toISOString()
    const elapsed = daysBetween(active?.createdAt ?? now, now)
    // Estimates aren't scored, so a partial count before the window ends needs no warning.
    if (q === 'measured' && elapsed < w && !early) {
      setErr(undefined)
      setNote(undefined)
      return setEarly({ days: elapsed, window: w })
    }
    // Compare like with like: conversion among reached profiles vs. conversion among people exposed.
    const day = result.series[Math.min(w, result.series.length - 1)]
    const pt = day.reached ?? day
    const predicted = pt.p50
    // A measured count on one of the rule's check-in days is an early look: read, never graded or scored.
    const checkIn = q === 'measured' && isCheckInWindow(rule, w)
    await wb.logOutcome({
      loggedAt: now,
      quality: q,
      ...(counted === 'said' ? { stated: true } : {}),
      ...(checkIn ? { checkIn: true } : {}),
      cohort: f.cohort.trim().slice(0, 200),
      offer: f.offer.trim().slice(0, 200),
      price: f.price.trim().slice(0, 60),
      exposed: n,
      converted: k,
      windowDays: w,
      ...(q === 'measured' && elapsed < w ? { daysSincePublish: elapsed } : {}),
      predicted,
      brier: brierScore(predicted, k, n),
      logLoss: logLoss(predicted, k, n),
      covered: covered(k / n, pt.p10, pt.p90),
      ...(surveyRange ? { priceSurvey: { responses: surveyRange.responses, lower: surveyRange.lower, upper: surveyRange.upper, currency: cur } } : {}),
    })
    const surveyDropped = !!survey.trim() && !surveyRange
    setSurvey('')
    setErr(undefined)
    setEarly(undefined)
    setF({ ...f, exposed: '', converted: '' })
    // Each result starts as measured again, so a later real test isn't quietly left unscored.
    setQuality('measured')
    setCounted('did')
    const graded = rule ? (checkIn ? checkInReading(rule, k, n, w).sentence : q === 'measured' ? `${k} of ${n} grades ${gradeOutcome(rule, k, n)} against the pass rule.${closeText(gradeCertainty(rule, k, n))} ${markChanceSentence(rule, k, n)}` : `${k} of ${n} saved as an estimate, so it isn't graded or scored.${counted === 'said' ? ' It counts people who said they would, not people who did.' : ''}`) : ''
    setNote(`Saved. ${graded}${surveyDropped ? ' Price survey not saved: it needs at least 5 answers.' : ''}`.trim())
  }

  const onImport = async (file?: File) => {
    if (!file) return
    try {
      const { added, updated } = await wb.importBackup(await file.text())
      setNote(`Restored ${added} new run${added === 1 ? '' : 's'}${updated ? ` and updated ${updated}` : ''}.`)
      setErr(undefined)
    } catch (e) {
      setErr(e instanceof BackupError ? e.message : 'Could not read that file.')
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const cls = 'h-8 border-tv-border text-[13px] shadow-none focus-visible:border-tv-blue focus-visible:ring-0'
  const stamp = new Date().toISOString().slice(0, 10)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-lg gap-0 overflow-y-auto rounded-md border-tv-border p-0 sm:max-w-lg">
        <div className="h-0.5 bg-tv-blue" />
        <div className="grid gap-4 p-5">
          <div>
            <DialogTitle className="text-[15px] font-semibold text-tv-ink">Log real outcome</DialogTitle>
            <DialogDescription className="mt-1 text-[12px] text-tv-ink-3">
              Record what happened in your real test. The published prediction and its pass rule stay as they were; each result is scored against them. You can log several tests for one run.
            </DialogDescription>
          </div>

          {rule && (
            <div className="rounded-md border border-tv-border px-3 py-2 text-[12px] text-tv-ink-2">
              <span className="font-semibold text-tv-ink">Pass rule {active ? '(frozen at publish)' : '(frozen when you save)'}:</span> go at{' '}
              <span className="num font-semibold text-tv-up">{rule.goAt}</span> or more of {rule.people}, stop below{' '}
              <span className="num font-semibold text-tv-down">{rule.stopBelow}</span>. {{ founder: 'Your own marks.', breakeven: 'Break-even from your cost per person and price.', model: 'Suggested from the model; set your own or add your costs in the brief before publishing.' }[rule.source]}{' '}
              Other group sizes are scaled.
            </div>
          )}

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
              <Input id="exposed" type="number" value={f.exposed} onChange={upd('exposed')} placeholder={String(rule?.people ?? 40)} className={`${cls} num`} />
            </Labeled>
            <Labeled id="converted" label="Became active / paying">
              <Input id="converted" type="number" value={f.converted} onChange={upd('converted')} placeholder="9" className={`${cls} num`} />
            </Labeled>
          </div>
          <div className="grid gap-1">
            <span className="text-[11px] font-medium text-tv-ink-2">What did you count?</span>
            <Segmented
              label="What did you count?"
              value={counted}
              onChange={(c) => {
                setEarly(undefined)
                setCounted(c)
              }}
              options={[
                { value: 'did', label: 'People who used it or paid', title: 'They used it again, paid, booked or left a deposit.' },
                { value: 'said', label: 'People who said they would', title: 'A yes in a survey, interview or sign-up form, with no use or payment yet.' },
              ]}
            />
            {counted === 'said' && (
              <p className="text-[11px] text-[#8A5300]" data-testid="stated-note">
                Saved as an estimate, so it isn't scored. People who say they will use or pay for something often don't, so a yes is weaker evidence than a booking, a deposit or a second use. Next time, ask for one of those.
              </p>
            )}
          </div>
          <div className="grid gap-1">
            <span className="text-[11px] font-medium text-tv-ink-2">How you got these numbers</span>
            <Segmented
              label="How you got these numbers"
              value={q}
              onChange={(v) => {
                setEarly(undefined)
                setQuality(v)
              }}
              options={[
                { value: 'measured', label: 'Measured', title: counted === 'said' ? 'A count of people who only said they would is never scored.' : 'Counted from a real test. Scored in the ledger.', disabled: counted === 'said' },
                { value: 'estimated', label: 'Estimated', title: 'A guess or a partial count. Kept, but not scored.' },
              ]}
            />
          </div>
          <details className="rounded-md border border-tv-border px-3 py-2 text-[12px]">
            <summary className="flex min-h-6 cursor-pointer items-center font-medium text-tv-ink-2">Price survey (optional)</summary>
            <p className="mt-1.5 text-[11px] text-tv-ink-3">
              Ask each person four monthly prices in {cur} for this offer: too cheap to trust, a bargain, expensive but worth considering, and too expensive to consider. Paste one person per line, for example{' '}
              <span className="num">5 12 25 40</span>.
            </p>
            <Textarea
              aria-label="Price survey answers"
              value={survey}
              onChange={(e) => setSurvey(e.target.value.slice(0, 20_000))}
              rows={3}
              className="num mt-1.5 border-tv-border text-[12px] shadow-none focus-visible:border-tv-blue focus-visible:ring-0"
            />
            {surveyCount && (
              <p className="mt-1 text-[11px] text-tv-ink-2">
                {surveyRange ? (
                  <>
                    Acceptable range{' '}
                    <span className="num font-semibold text-tv-ink">
                      {money(surveyRange.lower, cur)} – {money(surveyRange.upper, cur)}
                    </span>{' '}
                    from {surveyRange.responses} answers{surveyRange.skipped ? `, ${surveyRange.skipped} skipped` : ''}. People stated these prices; they did not pay them. Test prices inside the range.
                  </>
                ) : (
                  `${surveyCount.answers.length} usable answer${surveyCount.answers.length === 1 ? '' : 's'}${surveyCount.skipped ? ` (${surveyCount.skipped} skipped: each line needs four rising numbers)` : ''}. A range needs at least ${MIN_PRICE_ANSWERS}.`
                )}
              </p>
            )}
          </details>
          {early && (
            <p role="alert" className="rounded-md border border-[#E0B060] bg-[#FFF6E5] px-3 py-2 text-[12px] text-[#8A5300]">
              {early.days === 0 ? 'You published this prediction today' : `Only ${early.days} day${early.days === 1 ? '' : 's'} since you published this prediction`}, so a day-{early.window} result can't have come from a test that started after it. Check the observation window. If the test started before you published, click Save anyway: it is graded and scored, and marked as logged on day {early.days}.
            </p>
          )}
          {err && <p className="text-[12px] text-tv-down">{err}</p>}
          {note && !err && !early && <p className="text-[12px] text-tv-up">{note}</p>}

          <OutcomeStrip outcomes={past} />
          {past.length > 0 && (
            <div>
              <div className="mb-1 text-[11px] font-semibold text-tv-ink">Results logged for this run</div>
              <ul className="grid gap-1 text-[11px]">
                {past.map((o) => (
                  <li key={o.loggedAt} className={cn('flex flex-wrap items-center gap-x-2 gap-y-1 rounded-sm border border-tv-border px-2 py-1', o.quality === 'estimated' && 'opacity-60')}>
                    <span className="num font-semibold text-tv-ink">
                      {o.converted}/{o.exposed}
                    </span>
                    <span className="text-tv-ink-3">day {o.windowDays}</span>
                    {o.daysSincePublish !== undefined && (
                      <span className="text-[#8A5300]" title={`Logged ${o.daysSincePublish} day${o.daysSincePublish === 1 ? '' : 's'} after publishing, before the ${o.windowDays}-day window had passed.`}>
                        logged on day {o.daysSincePublish}
                      </span>
                    )}
                    <span className="num text-tv-ink-2">vs {pct(o.predicted)} predicted</span>
                    {o.checkIn && <span className="font-medium text-tv-blue" title={rule ? checkInReading(rule, o.converted, o.exposed, o.windowDays).sentence : undefined} data-testid="check-in">{rule && checkInReading(rule, o.converted, o.exposed, o.windowDays).call === 'go' ? 'check-in: can stop, Go' : 'check-in: keep going'}</span>}
                    {o.grade && !o.checkIn && o.quality !== 'estimated' && <span className={cn('font-semibold', GRADE_CLS[o.grade])}>{o.grade}</span>}
                    {o.grade && !o.checkIn && o.quality !== 'estimated' && active?.passRule && gradeCertainty(active.passRule, o.converted, o.exposed).close && (
                      <span className="text-[#8A5300]" title={closeText(gradeCertainty(active.passRule, o.converted, o.exposed)).trim()}>
                        too close to call
                      </span>
                    )}
                    {o.grade && !o.checkIn && o.quality !== 'estimated' && active?.passRule && (
                      <span className="text-tv-ink-3" title={markChanceSentence(active.passRule, o.converted, o.exposed)} data-testid="go-chance">
                        go mark: {chanceText(markChances(active.passRule, o.converted, o.exposed).aboveGo)}
                      </span>
                    )}
                    {o.priceSurvey && <span className="num text-tv-ink-3" title="Price survey range">{surveyMoney(o.priceSurvey.lower, o.priceSurvey.currency)}–{surveyMoney(o.priceSurvey.upper, o.priceSurvey.currency)}</span>}
                    <span className="text-tv-ink-3">{o.checkIn ? 'not scored' : o.quality === 'estimated' ? (o.stated ? 'said they would, not scored' : 'estimated') : o.covered ? 'inside band' : 'outside band'}</span>
                    {/* Two clicks: the first arms the button, so a stray click can't delete a real result. */}
                    <button
                      type="button"
                      aria-label={armed === o.loggedAt ? `Confirm removing result logged ${new Date(o.loggedAt).toLocaleString()}` : `Remove result logged ${new Date(o.loggedAt).toLocaleString()}`}
                      className={cn(
                        'ml-auto flex items-center gap-1 rounded px-1 py-0.5 hover:bg-tv-panel',
                        armed === o.loggedAt ? 'font-semibold text-tv-down' : 'text-tv-ink-3 hover:text-tv-down',
                      )}
                      onClick={() => {
                        if (armed !== o.loggedAt) return setArmed(o.loggedAt)
                        setArmed(undefined)
                        void wb.removeOutcome(active!.id, o.loggedAt)
                      }}
                      onBlur={() => setArmed((a) => (a === o.loggedAt ? undefined : a))}
                    >
                      <Trash2 className="size-3" />
                      {armed === o.loggedAt && 'Remove?'}
                    </button>
                    {o.quality !== 'estimated' && !o.checkIn && <DecisionRow o={o} onChange={(d) => void wb.setDecision(active!.id, o.loggedAt, d)} />}
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-[11px] text-tv-ink-3">
                Record what you decided after each result. Over time this shows whether following the grade led to better results. It never changes the score.
              </p>
            </div>
          )}

          {/* Before any measured test the ledger is all dashes, so it starts closed until there's a score. */}
          <details open={stats.n > 0 || undefined} className="group rounded-md border border-tv-border bg-tv-panel p-3">
            <summary className="mb-2 flex min-h-6 cursor-pointer list-none items-center gap-1 text-[11px] font-semibold text-tv-ink group-[:not([open])]:mb-0 [&::-webkit-details-marker]:hidden">
              <ChevronRight className="size-3.5 shrink-0 transition-transform group-open:rotate-90" />
              <span>
                Calibration ledger · {stats.n} measured test{stats.n === 1 ? '' : 's'} across {s.savedRuns.length} saved run{s.savedRuns.length === 1 ? '' : 's'}
                {stats.estimated > 0 && <span className="font-normal text-tv-ink-3"> · {stats.estimated} estimated, not scored</span>}
              </span>
            </summary>
            <dl className="num grid grid-cols-5 gap-2 text-[11px]">
              {[
                ['Brier', stats.n ? stats.meanBrier.toFixed(3) : '—'],
                ['Log loss', stats.n ? stats.meanLogLoss.toFixed(3) : '—'],
                ['In band', stats.n ? pct(stats.coverage, 0) : '—'],
                ['Drift', stats.n ? `${stats.drift >= 0 ? '+' : ''}${(stats.drift * 100).toFixed(1)}` : '—'],
                ['No result', s.savedRuns.length ? pct(stats.abstentionRate, 0) : '—'],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="font-sans text-tv-ink-3">{k}</dt>
                  <dd className="font-semibold text-tv-ink">{v}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-2 text-[11px] text-tv-ink-3">
              {corr
                ? `${corr.tests} measured test${corr.tests === 1 ? '' : 's'} of ${s.brief.ideaName || 'this idea'}: real results run at about ${corr.factor.toFixed(2)}× the model. Each test is compared with the prediction at its own price and inputs, and a few tests move the model only part of the way (limited to 0.25–4×).`
                : `No measured tests of ${s.brief.ideaName || 'this idea'} yet. After the first one, the model can be corrected toward what real people did.`}
              {corr && otherInputs > 0 && ` ${otherInputs} of them ${otherInputs === 1 ? 'was' : 'were'} run at other inputs, such as an earlier price.`}
            </p>
            {decisions.recorded > 0 && (
              <p className="mt-1 text-[11px] text-tv-ink-3">
                Decisions recorded for {decisions.recorded} graded result{decisions.recorded === 1 ? '' : 's'}; {decisions.followed} followed the grade.
              </p>
            )}
            {corr && (
              <Button
                variant="outline"
                size="sm"
                className="mt-2 h-7 border-tv-border text-[12px] text-tv-blue shadow-none"
                onClick={() => {
                  wb.applyCorrection()
                  onOpenChange(false)
                }}
              >
                Re-run with this correction
              </Button>
            )}
          </details>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" className="h-7 border-tv-border text-[12px] shadow-none" onClick={() => download(backupFileName(), wb.exportBackup(), 'application/json')}>
              <Download /> Back up runs
            </Button>
            <Button variant="outline" size="sm" className="h-7 border-tv-border text-[12px] shadow-none" disabled={!stats.n && !stats.estimated} onClick={() => download(`cruciblefish-outcomes-${stamp}.csv`, ledgerCsv(s.savedRuns), 'text/csv')}>
              <Download /> Outcomes CSV
            </Button>
            <Button variant="outline" size="sm" className="h-7 border-tv-border text-[12px] shadow-none" onClick={() => fileRef.current?.click()}>
              <Upload /> Restore
            </Button>
            <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => void onImport(e.target.files?.[0])} aria-label="Restore backup file" />
            <div className="ml-auto flex gap-2">
              <Button variant="outline" size="sm" className="border-tv-border shadow-none" onClick={() => onOpenChange(false)}>
                Close
              </Button>
              <Button size="sm" className="bg-tv-blue hover:bg-tv-blue-hover" onClick={submit} disabled={!result}>
                {early ? 'Save anyway' : 'Save and score'}
              </Button>
            </div>
          </div>
          {wb.unbacked > 0 ? (
            <p className="text-[11px] font-medium text-[#8A5300]">
              {wb.unbacked} logged result{wb.unbacked === 1 ? ' is' : 's are'} only in this browser. Clearing browser data would delete {wb.unbacked === 1 ? 'it' : 'them'}. Click Back up runs to keep a copy.
            </p>
          ) : (
            <p className="text-[11px] text-tv-ink-3">Runs live in this browser only. Back them up before clearing browser data or switching device.</p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** What the founder decided after one result: a choice and an optional one-line reason. */
function DecisionRow({ o, onChange }: { o: OutcomeRecord; onChange: (d: OutcomeDecision | undefined) => void }) {
  const [note, setNote] = useState(o.decision?.note ?? '')
  const suggested = o.grade ? DECISION_FOR_GRADE[o.grade] : undefined
  const id = `decision-${o.loggedAt}`
  const save = (choice: DecisionChoice | '', text = note) =>
    onChange(choice ? { choice, ...(text.trim() ? { note: text.trim().slice(0, 200) } : {}), decidedAt: o.decision?.decidedAt ?? new Date().toISOString() } : undefined)
  return (
    <div className="flex w-full flex-wrap items-center gap-2 border-t border-tv-border pt-1">
      <label htmlFor={id} className="text-tv-ink-3">
        Your decision
      </label>
      <select
        id={id}
        value={o.decision?.choice ?? ''}
        onChange={(e) => save(e.target.value as DecisionChoice | '')}
        className="h-6 rounded-sm border border-tv-border bg-white px-1 text-[11px] text-tv-ink"
      >
        <option value="">Not decided yet</option>
        {(Object.keys(DECISION_LABEL) as DecisionChoice[]).map((c) => (
          <option key={c} value={c}>
            {DECISION_LABEL[c]}
            {c === suggested ? ' (what the grade says)' : ''}
          </option>
        ))}
      </select>
      {o.decision && (
        <input
          aria-label="Why, in one line"
          value={note}
          maxLength={200}
          placeholder="Why, in one line (optional)"
          onChange={(e) => setNote(e.target.value)}
          onBlur={() => note.trim() !== (o.decision?.note ?? '') && save(o.decision!.choice, note)}
          className="h-6 min-w-[10rem] flex-1 rounded-sm border border-tv-border px-1.5 text-[11px] text-tv-ink"
        />
      )}
    </div>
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

export type { OutcomeRecord }

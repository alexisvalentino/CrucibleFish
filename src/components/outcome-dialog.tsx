import { useRef, useState } from 'react'
import { ChevronRight, Download, Trash2, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Segmented } from '@/components/segmented'
import { OutcomeStrip } from '@/components/outcome-strip'
import { TestProgress } from '@/components/test-progress'
import { CHECK_IN_DAY, passRuleFor } from '@/engine/advice'
import { DEFAULT_MARKET, currencyOf, isFree, money, priceText, surveyMoney } from '@/engine/market'
import { MIN_PRICE_ANSWERS, parsePriceAnswers, priceSurvey } from '@/engine/price-survey'
import { DECISION_FOR_GRADE, DECISION_LABEL, brierScore, checkInReading, correctionFactor, isCheckInWindow, covered, daysBetween, decisionStats, experimentTests, gradeCertainty, gradeOutcome, ledgerCsv, markChanceSentence, markChances, chanceText, ledgerOf, logLoss, outcomesOf, type GradeCertainty } from '@/engine/calibration'
import type { DecisionChoice, OutcomeDecision, OutcomeRecord, PassRule } from '@/engine/types'
import type { Workbench } from '@/hooks/use-workbench'
import { BackupError } from '@/lib/run-store'
import { backupFileName, cn, download, pct } from '@/lib/utils'

type Grade = NonNullable<OutcomeRecord['grade']>
const GRADE_CLS: Record<Grade, string> = { GO: 'text-tv-up', FIX: 'text-[#8A5300]', STOP: 'text-tv-down' }
/** The grade in the words the plan uses. The record keeps GO, FIX or STOP. */
export const GRADE_WORD: Record<Grade, string> = { GO: 'Go', FIX: 'Fix', STOP: 'Stop' }

/** What kind of count this is. Only a count of what people did is graded and scored. */
type Counted = 'did' | 'said' | 'guess'

/** The marks scaled to the number of people tried, as whole people, matching gradeOutcome. */
const scaledMarks = (rule: PassRule, n: number) => {
  const s = n / rule.people
  return { go: Math.ceil(rule.goAt * s - 1e-9), stop: Math.ceil(rule.stopBelow * s - 1e-9) }
}

/** One plain sentence for a grade: where the count sits against the marks. */
function gradeMeaning(rule: PassRule, grade: Grade, n: number): string {
  const m = scaledMarks(rule, n)
  if (grade === 'GO') return `That reaches your go mark of ${m.go}.`
  if (grade === 'STOP') return `That is below your stop mark of ${m.stop}.`
  return `That is between your marks: ${m.go} or more is a Go, fewer than ${m.stop} is a Stop.`
}

/** One sentence for a grade within luck of a mark; empty when the grade is clear. */
const closeText = (c: GradeCertainty) =>
  c.close
    ? ` Too close to call: this is within luck of the ${c.mark} mark.${c.peopleNeeded ? ` At this rate, a test of about ${c.peopleNeeded} people would settle it.` : ' Try it with more people to settle it.'}`
    : ''

export function OutcomeDialog({ open, onOpenChange, wb }: { open: boolean; onOpenChange: (o: boolean) => void; wb: Workbench }) {
  const { s } = wb
  const result = s.result
  const active = s.savedRuns.find((r) => r.id === s.activeRunId)
  const rule = active?.passRule ?? (result ? passRuleFor(s.brief, result) : undefined)
  const market = s.brief.market ?? DEFAULT_MARKET
  const cur = currencyOf(market)
  const counting = isFree(market) ? 'still using it' : 'still using it or paying'
  const end = rule?.days ?? 14
  // Day of the test today, counted from Start test. Day 0 is the day it started.
  const today = active ? daysBetween(active.createdAt, new Date().toISOString()) : 0
  const [f, setF] = useState(() => {
    // The count is for today, up to the last day. On or after the last day it is the result.
    const day = Math.min(Math.max(1, today), end)
    return {
      // Who, what and the price come from the idea; they only label the result and can be changed.
      cohort: s.brief.targetUsers.trim().slice(0, 200),
      offer: s.brief.coreOffer.trim().slice(0, 200),
      price: isFree(market) ? 'Free' : priceText(market),
      // The planned number of people; change it if you reached more or fewer.
      exposed: String(rule?.people ?? 40),
      converted: '',
      windowDays: String(day),
    }
  })
  const [survey, setSurvey] = useState('')
  const surveyRange = survey.trim() ? priceSurvey(survey) : undefined
  const surveyCount = survey.trim() ? parsePriceAnswers(survey) : undefined
  const [counted, setCounted] = useState<Counted>('did')
  const q = counted === 'did' ? 'measured' : 'estimated'
  /** What this count will be saved as, from its day: the result, the day-7 check-in or a daily count. */
  const dayN = Number(f.windowDays)
  const kind: 'result' | 'check-in' | 'daily' = !Number.isInteger(dayN) || dayN >= end ? 'result' : isCheckInWindow(rule, dayN) ? 'check-in' : 'daily'
  /** Set when the day of the count is later than the days since the test started; the next save confirms it. */
  const [early, setEarly] = useState<{ days: number; window: number }>()
  const [err, setErr] = useState<string>()
  const [saved, setSaved] = useState<{ grade?: Grade; text: string }>()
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
  const name = s.brief.ideaName || 'this idea'

  const submit = async () => {
    if (!result) return
    const n = Number(f.exposed)
    const k = Number(f.converted)
    const w = Number(f.windowDays)
    // Number('') is 0, so an empty box would silently save as "0 converted".
    if (!f.exposed.trim() || !f.converted.trim() || !f.windowDays.trim()) return setErr('Answer questions 1 to 3: the day, how many people and how many of them.')
    if (!Number.isInteger(n) || n < 1) return setErr('Question 2: the number of people must be a whole number of at least 1.')
    if (!Number.isInteger(k) || k < 0 || k > n) return setErr(`Question 3: the count must be a whole number from 0 to ${n}, the people you offered it to.`)
    if (!Number.isInteger(w) || w < 1 || w > 30) return setErr('Question 1: the day must be from 1 to 30.')
    // A day-14 count can't exist before day 14 of the test, unless the test started before it was
    // saved. Warn once and record the gap if the founder saves anyway.
    const now = new Date().toISOString()
    const elapsed = daysBetween(active?.createdAt ?? now, now)
    // Estimates aren't scored, so a partial count before the day needs no warning.
    if (q === 'measured' && elapsed < w && !early) {
      setErr(undefined)
      setSaved(undefined)
      return setEarly({ days: elapsed, window: w })
    }
    // Compare like with like: conversion among reached profiles vs. conversion among people tried.
    const day = result.series[Math.min(w, result.series.length - 1)]
    const pt = day.reached ?? day
    const predicted = pt.p50
    // A measured count on one of the rule's check-in days is an early look: read, never graded or scored.
    const checkIn = q === 'measured' && isCheckInWindow(rule, w)
    // Any other day before the last is a daily count: drawn on the chart, never graded or scored.
    const progress = q === 'measured' && !checkIn && !!rule && w < rule.days
    await wb.logOutcome({
      loggedAt: now,
      quality: q,
      ...(counted === 'said' ? { stated: true } : {}),
      ...(checkIn ? { checkIn: true } : {}),
      ...(progress ? { progress: true } : {}),
      cohort: (f.cohort.trim() || s.brief.targetUsers.trim()).slice(0, 200),
      offer: (f.offer.trim() || s.brief.coreOffer.trim()).slice(0, 200),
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
    setNote(undefined)
    setF({ ...f, converted: '' })
    // Each result starts as a real count again, so a later real test isn't quietly left unscored.
    setCounted('did')
    const dropped = surveyDropped ? ' Price survey not saved: it needs at least 5 answers.' : ''
    if (!rule) return setSaved({ text: `Saved.${dropped}` })
    if (checkIn) return setSaved({ text: `Saved. ${checkInReading(rule, k, n, w).sentence}${dropped}` })
    if (progress) {
      const exp = Math.round((result.series[Math.min(w, result.series.length - 1)].reached ?? result.series[w]).p50 * n)
      return setSaved({ text: `Saved. Day ${w}: ${k} of ${n}. The model expected about ${exp} by day ${w}. This is a daily count, not a result: it isn't graded or scored. Your result is the count on day ${rule.days}.${dropped}` })
    }
    if (q !== 'measured')
      return setSaved({ text: `Saved. ${k} of ${n} saved as an estimate, so it isn't graded or scored.${counted === 'said' ? ' It counts people who said they would, not people who did.' : ''}${dropped}` })
    const grade = gradeOutcome(rule, k, n)
    setSaved({ grade, text: `Saved. ${k} of ${n}. ${gradeMeaning(rule, grade, n)}${closeText(gradeCertainty(rule, k, n))} ${markChanceSentence(rule, k, n)}${dropped}` })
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
  const nTried = Number(f.exposed)
  const marks = rule && Number.isInteger(nTried) && nTried > 0 && nTried !== rule.people ? scaledMarks(rule, nTried) : undefined
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-lg gap-0 overflow-y-auto rounded-md border-tv-border p-0 sm:max-w-lg">
        <div className="h-0.5 bg-tv-blue" />
        <div className="grid gap-4 p-5">
          <div>
            <DialogTitle className="text-[15px] font-semibold text-tv-ink">{kind === 'result' ? 'Log your result' : `Log your day-${f.windowDays} count`}</DialogTitle>
            <DialogDescription className="mt-1 text-[12px] text-tv-ink-3">
              {active ? `Your test started on ${new Date(active.createdAt).toLocaleDateString()}, so today is day ${today}. ` : ''}You can log a count on any day. The count on day {end} is your result.
            </DialogDescription>
          </div>

          {rule && (
            <p className="rounded-md border border-tv-border px-3 py-2 text-[12px] text-tv-ink-2" data-testid="marks">
              Your marks for day {rule.days}: <span className="font-semibold text-tv-up">Go</span> at <span className="num font-semibold text-tv-ink">{rule.goAt}</span> or more of {rule.people},{' '}
              <span className="font-semibold text-tv-down">Stop</span> below <span className="num font-semibold text-tv-ink">{rule.stopBelow}</span>.
              {marks && (
                <span className="text-tv-ink-3">
                  {' '}
                  For {nTried} people: Go at {marks.go} or more, Stop below {marks.stop}.
                </span>
              )}
            </p>
          )}

          <div className="grid gap-3">
            <div className="grid gap-1">
              <Label htmlFor="windowDays" className="text-[12px] font-medium text-tv-ink-2">
                1. Which day of the test is this count for?
              </Label>
              <div className="flex items-center gap-2">
                <Input id="windowDays" type="number" inputMode="numeric" min={1} max={30} value={f.windowDays} onChange={upd('windowDays')} className={`${cls} num w-20`} />
                <span className="text-[11px] text-tv-ink-3" data-testid="count-kind">
                  {kind === 'result'
                    ? `Day ${end}: your result. It gets the grade.`
                    : kind === 'check-in'
                      ? `Day ${CHECK_IN_DAY}: your check-in. It can tell you to stop early if it is already a clear Go. Not graded.`
                      : 'A daily count. It shows how the test is going on the chart. Not graded.'}
                </span>
              </div>
            </div>
            <div className="grid gap-1">
              <Label htmlFor="exposed" className="text-[12px] font-medium text-tv-ink-2">
                2. How many people have you offered it to so far?
              </Label>
              <Input id="exposed" type="number" inputMode="numeric" value={f.exposed} onChange={upd('exposed')} className={`${cls} num w-32`} />
              <span className="text-[11px] text-tv-ink-3">Everyone you offered it to, including people who never replied. Filled in from your plan.</span>
            </div>
            <div className="grid gap-1">
              <Label htmlFor="converted" className="text-[12px] font-medium text-tv-ink-2">
                3. How many of them are {counting} on day {f.windowDays || '…'}?
              </Label>
              <Input id="converted" type="number" inputMode="numeric" value={f.converted} onChange={upd('converted')} className={`${cls} num w-32`} />
              <span className="text-[11px] text-tv-ink-3">Count people who used it again, paid, booked or left a deposit.</span>
            </div>
            <div className="grid gap-1">
              <span className="text-[12px] font-medium text-tv-ink-2">4. How do you know?</span>
              <Segmented
                label="How do you know?"
                value={counted}
                onChange={(c) => {
                  setEarly(undefined)
                  setCounted(c)
                }}
                options={[
                  { value: 'did', label: 'I counted what they did', title: 'They used it again, paid, booked or left a deposit. Graded and scored.' },
                  { value: 'said', label: 'They said they would', title: 'A yes in a survey, interview or sign-up form, with no use or payment yet. Kept, not scored.' },
                  { value: 'guess', label: "It's a rough guess", title: 'A guess or a partial count. Kept, not scored.' },
                ]}
              />
              {counted === 'said' && (
                <p className="text-[11px] text-[#8A5300]" data-testid="stated-note">
                  Kept, but not graded or scored. People who say they will use or pay for something often don't, so a yes is weaker evidence than a booking, a deposit or a second use. Next time, ask for one of those.
                </p>
              )}
              {counted === 'guess' && <p className="text-[11px] text-tv-ink-3">Kept for your notes, but not graded or scored.</p>}
            </div>
          </div>
          <details className="rounded-md border border-tv-border px-3 py-2 text-[12px]" data-testid="change-details">
            <summary className="flex min-h-6 cursor-pointer items-center font-medium text-tv-ink-2">Change details (who, offer, price)</summary>
            <p className="mt-1 text-[11px] text-tv-ink-3">Filled in from your idea. They label the result and don't change the grade.</p>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              <Labeled id="cohort" label="Who you tried it with">
                <Input id="cohort" value={f.cohort} onChange={upd('cohort')} maxLength={200} className={cls} />
              </Labeled>
              <Labeled id="price" label="Price">
                <Input id="price" value={f.price} onChange={upd('price')} maxLength={60} className={cls} />
              </Labeled>
              <div className="sm:col-span-2">
                <Labeled id="offer" label="What you offered">
                  <Input id="offer" value={f.offer} onChange={upd('offer')} maxLength={200} className={cls} />
                </Labeled>
              </div>
            </div>
          </details>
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
              {early.days === 0 ? 'You started this test today' : `You started this test ${early.days} day${early.days === 1 ? '' : 's'} ago`}, so a day-{early.window} count can't be in yet. Check the day. If the test really started earlier, click Save anyway: it is graded, and marked as logged on day {early.days}.
            </p>
          )}
          {err && <p className="text-[12px] text-tv-down">{err}</p>}
          {note && !err && <p className="text-[12px] text-tv-up">{note}</p>}

          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" className="border-tv-border shadow-none" onClick={() => onOpenChange(false)}>
              Close
            </Button>
            <Button size="sm" className="bg-tv-blue hover:bg-tv-blue-hover" onClick={submit} disabled={!result}>
              {early ? 'Save anyway' : kind === 'result' ? 'Save result' : 'Save count'}
            </Button>
          </div>

          {saved && !err && !early && (
            <section role="status" aria-label="Your result" className="rounded-md border border-tv-border bg-tv-panel px-3 py-2.5" data-testid="result-card">
              {saved.grade && <div className={cn('text-[22px] font-semibold leading-tight', GRADE_CLS[saved.grade])}>{GRADE_WORD[saved.grade]}</div>}
              <p className="mt-0.5 text-[12px] text-tv-ink-2">{saved.text}</p>
              {saved.grade && <p className="mt-1 text-[11px] text-tv-ink-3">Record what you decided in the list below.</p>}
            </section>
          )}

          {corr && (
            <section aria-label="Update the prediction" className="rounded-md border border-tv-blue/40 px-3 py-2 text-[12px] text-tv-ink-2">
              <p>
                {`${corr.tests} real test${corr.tests === 1 ? '' : 's'} of ${name}: real results came out at about ${corr.factor.toFixed(2)}× the model's prediction.`}
                {otherInputs > 0 && ` ${otherInputs} of them ${otherInputs === 1 ? 'was' : 'were'} run at other inputs, such as an earlier price.`}
              </p>
              <p className="mt-1 text-[11px] text-tv-ink-3">A few tests move the model only part of the way, and never more than 4 times up or down.</p>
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
            </section>
          )}

          {result && rule && past.length > 0 && <TestProgress result={result} rule={rule} outcomes={past} />}

          {past.length > 0 && (
            <div>
              <div className="mb-1 text-[12px] font-semibold text-tv-ink">Counts logged for this test</div>
              <ul className="grid gap-1 text-[11px]">
                {past.map((o) => (
                  <li key={o.loggedAt} className={cn('flex flex-wrap items-center gap-x-2 gap-y-1 rounded-sm border border-tv-border px-2 py-1', o.quality === 'estimated' && 'opacity-60')}>
                    <span className="num font-semibold text-tv-ink">
                      {o.converted}/{o.exposed}
                    </span>
                    <span className="text-tv-ink-3">day {o.windowDays}</span>
                    {o.progress && <span className="text-tv-ink-3" data-testid="daily">daily count, not graded</span>}
                    {o.daysSincePublish !== undefined && (
                      <span className="text-[#8A5300]" title={`Logged ${o.daysSincePublish} day${o.daysSincePublish === 1 ? '' : 's'} after the test started, before day ${o.windowDays}.`}>
                        logged on day {o.daysSincePublish}
                      </span>
                    )}
                    <span className="num text-tv-ink-2">predicted {pct(o.predicted)}</span>
                    {o.checkIn && <span className="font-medium text-tv-blue" title={rule ? checkInReading(rule, o.converted, o.exposed, o.windowDays).sentence : undefined} data-testid="check-in">{rule && checkInReading(rule, o.converted, o.exposed, o.windowDays).call === 'go' ? 'check-in: can stop, Go' : 'check-in: keep going'}</span>}
                    {o.grade && !o.checkIn && !o.progress && o.quality !== 'estimated' && <span className={cn('font-semibold', GRADE_CLS[o.grade])}>{GRADE_WORD[o.grade]}</span>}
                    {o.grade && !o.checkIn && !o.progress && o.quality !== 'estimated' && active?.passRule && gradeCertainty(active.passRule, o.converted, o.exposed).close && (
                      <span className="text-[#8A5300]" title={closeText(gradeCertainty(active.passRule, o.converted, o.exposed)).trim()}>
                        too close to call
                      </span>
                    )}
                    {o.grade && !o.checkIn && !o.progress && o.quality !== 'estimated' && active?.passRule && (
                      <span className="text-tv-ink-3" title={markChanceSentence(active.passRule, o.converted, o.exposed)} data-testid="go-chance">
                        go mark: {chanceText(markChances(active.passRule, o.converted, o.exposed).aboveGo)}
                      </span>
                    )}
                    {o.priceSurvey && <span className="num text-tv-ink-3" title="Price survey range">{surveyMoney(o.priceSurvey.lower, o.priceSurvey.currency)}–{surveyMoney(o.priceSurvey.upper, o.priceSurvey.currency)}</span>}
                    {(o.checkIn || o.quality === 'estimated') && <span className="text-tv-ink-3">{o.checkIn ? 'not scored' : o.stated ? 'said they would, not scored' : 'estimated'}</span>}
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
                    {o.quality !== 'estimated' && !o.checkIn && !o.progress && <DecisionRow o={o} onChange={(d) => void wb.setDecision(active!.id, o.loggedAt, d)} />}
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-[11px] text-tv-ink-3">
                Record what you decided after each result. Over time this shows whether following the grade led to better results. It never changes the grade.
                {decisions.recorded > 0 && ` Decisions recorded for ${decisions.recorded} graded result${decisions.recorded === 1 ? '' : 's'}; ${decisions.followed} followed the grade.`}
              </p>
            </div>
          )}

          <details className="group rounded-md border border-tv-border bg-tv-panel p-3" data-testid="more">
            <summary className="flex min-h-6 cursor-pointer list-none items-center gap-1 text-[12px] font-semibold text-tv-ink [&::-webkit-details-marker]:hidden">
              <ChevronRight className="size-3.5 shrink-0 transition-transform group-open:rotate-90" />
              <span>
                More: how close the predictions have been, backup
                <span className="font-normal text-tv-ink-3">
                  {' '}
                  · {stats.n} real test{stats.n === 1 ? '' : 's'} across {s.savedRuns.length} saved run{s.savedRuns.length === 1 ? '' : 's'}
                  {stats.estimated > 0 && ` · ${stats.estimated} estimated, not scored`}
                </span>
              </span>
            </summary>
            <div className="mt-2 grid gap-3">
              <OutcomeStrip outcomes={past} />
              <div>
                <dl className="num grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-5">
                  {[
                    ['Brier score', stats.n ? stats.meanBrier.toFixed(3) : '—'],
                    ['Log loss', stats.n ? stats.meanLogLoss.toFixed(3) : '—'],
                    ['Inside the range', stats.n ? pct(stats.coverage, 0) : '—'],
                    ['Off by (pts)', stats.n ? `${stats.drift >= 0 ? '+' : ''}${(stats.drift * 100).toFixed(1)}` : '—'],
                    ['Runs with no result', s.savedRuns.length ? pct(stats.abstentionRate, 0) : '—'],
                  ].map(([k, v]) => (
                    <div key={k}>
                      <dt className="font-sans text-tv-ink-3">{k}</dt>
                      <dd className="font-semibold text-tv-ink">{v}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-2 text-[11px] text-tv-ink-3">
                  {stats.n
                    ? 'Brier score and log loss: lower means the predictions were closer to what happened. Off by: real minus predicted, on average; above 0 means real results beat the model.'
                    : `No real tests of ${name} yet. After the first one, the model can be corrected toward what real people did.`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="outline" size="sm" className="h-7 border-tv-border bg-white text-[12px] shadow-none" onClick={() => download(backupFileName(), wb.exportBackup(), 'application/json')}>
                  <Download /> Back up runs
                </Button>
                <Button variant="outline" size="sm" className="h-7 border-tv-border bg-white text-[12px] shadow-none" disabled={!stats.n && !stats.estimated} onClick={() => download(`cruciblefish-outcomes-${stamp}.csv`, ledgerCsv(s.savedRuns), 'text/csv')}>
                  <Download /> Results as CSV
                </Button>
                <Button variant="outline" size="sm" className="h-7 border-tv-border bg-white text-[12px] shadow-none" onClick={() => fileRef.current?.click()}>
                  <Upload /> Restore
                </Button>
                <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => void onImport(e.target.files?.[0])} aria-label="Restore backup file" />
              </div>
            </div>
          </details>

          {wb.unbacked > 0 ? (
            <p className="text-[11px] font-medium text-[#8A5300]">
              {wb.unbacked} logged result{wb.unbacked === 1 ? ' is' : 's are'} only in this browser. Clearing browser data would delete {wb.unbacked === 1 ? 'it' : 'them'}. Open More and click Back up runs to keep a copy.
            </p>
          ) : (
            <p className="text-[11px] text-tv-ink-3">Runs live in this browser only. Back them up (under More) before clearing browser data or switching device.</p>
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
      <Label htmlFor={id} className="text-[12px] font-medium text-tv-ink-2">
        {label}
      </Label>
      {children}
    </div>
  )
}

export type { OutcomeRecord }

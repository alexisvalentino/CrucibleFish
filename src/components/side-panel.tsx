import { useEffect, useRef, useState } from 'react'
import { ChevronRight, Download, FileJson, Globe, Loader2, Play, SendHorizontal, ShieldCheck, Upload, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Segmented } from '@/components/segmented'
import { DEPTH_LABEL } from '@/engine/drivers'
import { GroundingError, STATUS_HELP, customerCsvTemplate, reduceCustomerFile } from '@/engine/privacy'
import { ActionHelp } from '@/components/action-help'
import { askRunGuide } from '@/engine/run-guide'
import { assumptionsFor, PROVENANCE_LABEL, riskRegister, type Provenance, type Risk } from '@/engine/assumptions'
import { SOURCE_TAG } from '@/components/evidence-tag'
import { DEFAULT_MARKET, currencyOf, money, pricingOf } from '@/engine/market'
import { MarketFields, RegulatedKinds } from '@/components/market-fields'
import { DAYS, DEFAULT_MONTHS_KEPT, breakEvenRule, plan, testSize, validPassRule } from '@/engine/advice'
import { ActionChangesBody, PlanBody } from '@/components/plan-card'
import { AiAudit } from '@/components/ai-audit'
import { EvidencePanel } from '@/components/evidence-panel'
import type { Brief, DepthTier, ProfileRecord, RunMode, State } from '@/engine/types'
import { AI_MAX_PROFILES, GUIDE_QUESTION_CHARS, type Workbench } from '@/hooks/use-workbench'
import { getApiToken, setApiToken } from '@/lib/api'
import { cn, pct } from '@/lib/utils'

export function SidePanel({ wb, tab, onTab }: { wb: Workbench; tab: string; onTab: (t: string) => void }) {
  return (
    <Tabs value={tab} onValueChange={onTab} className="flex h-full min-h-0 flex-col gap-0">
      <TabsList className="h-10 w-full shrink-0 justify-start gap-4 rounded-none border-b border-tv-border bg-white px-3 py-0">
        {[
          ['idea', 'Idea & Data'],
          ['watch', 'Watchlist'],
          ['assumptions', 'Assumptions'],
          ['guide', 'Run Guide'],
        ].map(([v, l]) => (
          <TabsTrigger
            key={v}
            value={v}
            className="h-full flex-none rounded-none border-0 border-b-2 border-transparent px-0 text-[13px] font-medium text-tv-ink-3 shadow-none data-[state=active]:border-tv-blue data-[state=active]:text-tv-ink data-[state=active]:shadow-none"
          >
            {l}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value="idea" forceMount className="data-[state=inactive]:hidden min-h-0 flex-1 overflow-y-auto">
        <IdeaTab wb={wb} />
      </TabsContent>
      <TabsContent value="watch" forceMount className="data-[state=inactive]:hidden flex min-h-0 flex-1 flex-col">
        <Watchlist wb={wb} onOpenGuide={() => onTab('guide')} />
      </TabsContent>
      <TabsContent value="assumptions" forceMount className="data-[state=inactive]:hidden flex min-h-0 flex-1 flex-col">
        <Assumptions wb={wb} />
      </TabsContent>
      <TabsContent value="guide" forceMount className="data-[state=inactive]:hidden flex min-h-0 flex-1 flex-col">
        <Guide wb={wb} />
      </TabsContent>
    </Tabs>
  )
}

/* ---------------------------------------------------------------- Idea & Data */

function Field({
  id,
  label,
  value,
  onChange,
  placeholder,
  multiline,
  hint,
  required,
  maxLength,
  showErrors,
}: {
  id: keyof Brief
  label: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
  multiline?: boolean
  hint?: string
  required?: boolean
  /** Matches the server's limit, so the browser never sends text the server would reject. */
  maxLength?: number
  /** Set after a Run press with missing fields, so every empty required field shows its message. */
  showErrors?: boolean
}) {
  // Only flag a required field after the founder has left it, so a fresh form isn't all red.
  const [touched, setTouched] = useState(false)
  const invalid = !!required && (touched || !!showErrors) && !value.trim()
  const cls = cn('border-tv-border bg-white text-[13px] shadow-none focus-visible:ring-0 focus-visible:border-tv-blue', invalid && 'border-tv-down')
  const common = {
    id,
    value,
    maxLength,
    placeholder,
    required,
    'aria-required': required || undefined,
    'aria-invalid': invalid || undefined,
    'aria-describedby': invalid ? `${id}-error` : undefined,
    onBlur: () => setTouched(true),
  }
  return (
    <div className="grid gap-1">
      <Label htmlFor={id} className="text-[11px] font-medium text-tv-ink-2">
        {label}
        {required ? <span className="ml-0.5 text-tv-down" aria-hidden="true">*</span> : <span className="ml-1 font-normal text-tv-ink-3">optional</span>}
      </Label>
      {multiline ? (
        <Textarea {...common} onChange={(e) => onChange(e.target.value)} rows={2} className={cn(cls, 'min-h-0 resize-none')} />
      ) : (
        <Input {...common} onChange={(e) => onChange(e.target.value)} className={cn(cls, 'h-8')} />
      )}
      {invalid && (
        <p id={`${id}-error`} className="text-[11px] text-tv-down">
          {label} is required.
        </p>
      )}
      {hint && <p className="text-[11px] text-tv-ink-3">{hint}</p>}
    </div>
  )
}

/** One numbered step of the brief. Optional steps say so in the title row. */
function Step({ n, title, hint, optional, children }: { n: number; title: string; hint?: string; optional?: boolean; children: React.ReactNode }) {
  return (
    <section className="grid gap-2.5" aria-label={title}>
      <div className="flex items-start gap-2">
        <span className="num mt-px grid size-5 shrink-0 place-items-center rounded-full bg-tv-blue-tint text-[11px] font-semibold text-tv-blue">{n}</span>
        <div className="min-w-0">
          <h3 className="text-[13px] font-semibold text-tv-ink">
            {title}
            {optional && <span className="ml-1.5 text-[11px] font-normal text-tv-ink-3">optional</span>}
          </h3>
          {hint && <p className="text-[11px] leading-snug text-tv-ink-3">{hint}</p>}
        </div>
      </div>
      <div className="grid gap-2.5 pl-7 [&>*]:min-w-0">{children}</div>
    </section>
  )
}

/**
 * Idea & Data, filled in top to bottom: describe the idea, set the market inputs, optionally check
 * the market and set the pass mark, then press the one Run button at the bottom. Nothing here runs
 * the simulation on its own; the button says when the shown result is out of date.
 */
function IdeaTab({ wb }: { wb: Workbench }) {
  const { s, set } = wb
  const b = s.brief
  const upd = (k: keyof Brief) => (v: string) => set('brief', { ...b, [k]: v })
  const missing = (
    [
      ['ideaName', 'idea name'],
      ['targetUsers', 'first users'],
      ['coreOffer', 'core offer'],
      ['currentWorkaround', 'current workaround'],
    ] as const
  ).filter(([k]) => !b[k].trim())
  const ready = missing.length === 0
  const groundingMissing = s.mode === 'customer_data' && !s.grounding
  const aiReady = !!s.apiStatus?.ai
  const aiCap = s.apiStatus?.aiCallCap ?? 100
  // Advanced keeps its own open state; Customer Data mode opens it once so the upload is visible.
  const [advOpen, setAdvOpen] = useState(false)
  useEffect(() => {
    if (s.mode === 'customer_data') setAdvOpen(true)
  }, [s.mode])

  // Missing fields don't disable Run: pressing it shows which fields to fill.
  const blocked = groundingMissing || s.running || !!s.busy
  const [showMissing, setShowMissing] = useState(false)
  // One button, one press: it fetches the AI review when needed and then runs.
  const label = s.running ? `Running ${Math.round(s.progress * 100)}%` : s.busy === 'ai' ? 'Getting AI review…' : 'Run'
  // The page opens on the free local baseline while AI-Assisted is selected.
  const baselineOnly = !!s.result && s.mode === 'ai' && s.result.config.mode !== 'ai'

  return (
    <form
      className="flex min-h-full flex-col"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        if (!ready) {
          // Show every missing field and move focus to the first, instead of failing silently.
          const form = e.currentTarget
          setShowMissing(true)
          form.querySelector<HTMLElement>(`#${missing[0][0]}`)?.focus()
          return
        }
        if (!blocked) wb.runAll()
      }}
    >
      <div className="grid flex-1 gap-5 p-3 [&>*]:min-w-0">
        <Step n={1} title="Describe the idea" hint="Used in the plan, the AI review and the market search. The wording does not change the baseline numbers.">
          <Autofill wb={wb} />
          <Field id="ideaName" label="Idea name" value={b.ideaName} onChange={upd('ideaName')} placeholder="FixFinder" required showErrors={showMissing} maxLength={120} />
          <Field id="targetUsers" label="First users" value={b.targetUsers} onChange={upd('targetUsers')} placeholder="Who you will reach first" required showErrors={showMissing} maxLength={400} />
          <Field id="coreOffer" label="Core offer" value={b.coreOffer} onChange={upd('coreOffer')} placeholder="What it does for them" multiline required showErrors={showMissing} maxLength={800} />
          <Field id="currentWorkaround" label="Current workaround" value={b.currentWorkaround} onChange={upd('currentWorkaround')} placeholder="How they solve it today" required showErrors={showMissing} maxLength={400} />
          <Field id="region" label="Launch region" value={b.region ?? ''} onChange={upd('region')} placeholder="Global" maxLength={120} />
          {/* Like the text above, this doesn't change the numbers: the AI audit and report use it. */}
          <RegulatedKinds m={b.market ?? DEFAULT_MARKET} onChange={(market) => set('brief', { ...b, market })} />
        </Step>

        <Step n={2} title="Set the market inputs" hint="These change the simulation.">
          <MarketFields wb={wb} market={b.market ?? DEFAULT_MARKET} onChange={(market) => set('brief', { ...b, market })} />
        </Step>

        <Step n={3} title="Check the market" optional hint="Search the web for prices, complaints and demand. A fact changes your inputs only when you click Use.">
          <EvidencePanel wb={wb} />
        </Step>

        <Step n={4} title="Decide what counts as a pass" optional hint="Add your cost per person to get a break-even mark, or set your own. Do it before you test, so the result can't move the bar.">
          <PassRuleField wb={wb} />
        </Step>

        <Step n={5} title="Choose how to run">
          <div className="grid gap-1">
            <Segmented<RunMode>
              label="Run mode"
              value={s.mode}
              onChange={(v) => set('mode', v)}
              className="w-full"
              options={[
                { value: 'rule', label: 'Baseline', title: 'Fixed rules only. Same inputs always give the same result. No AI calls.' },
                {
                  value: 'ai',
                  label: 'AI-Assisted',
                  disabled: !aiReady,
                  title: aiReady
                    ? `A model reviews the assumptions for each segment (4 calls, cap ${aiCap}). The rules-only baseline is shown next to it.`
                    : s.apiStatus?.offline
                      ? 'API not reachable. Run `npm run dev` or deploy to Vercel.'
                      : 'Set OPENAI_API_KEY on the server to enable.',
                },
                { value: 'customer_data', label: 'Customer Data', title: 'Start from your own customers, reduced to grouped counts in this browser. Upload a CSV or JSON file under Advanced.' },
              ]}
            />
            <p className="text-[11px] text-tv-ink-3">
              {s.mode === 'ai'
                ? wb.aiReviewNeeded
                  ? `Run asks the AI to review each segment first (4 model calls, ${AI_MAX_PROFILES} profiles at most), then runs once.`
                  : `Uses the AI review you already have (${s.aiReview?.calls ?? 0} calls). Change the idea text or used facts to get a new one.`
                : s.mode === 'customer_data'
                  ? 'Starts from your customer data. Runs in this browser, no AI calls.'
                  : 'Fixed rules, runs in this browser, no AI calls.'}
            </p>
          </div>
          {s.mode === 'ai' && s.aiReview && (
            <details className="rounded-md border border-tv-border bg-white p-2 text-[11px] text-tv-ink-2">
              <summary className="cursor-pointer font-medium text-tv-ink">AI segment rationale</summary>
              <ul className="mt-1.5 grid gap-1">
                {Object.entries(s.aiReview.rationale).map(([seg, why]) => (
                  <li key={seg}>
                    <span className="font-semibold text-tv-ink">{seg}:</span> {why}
                  </li>
                ))}
              </ul>
            </details>
          )}
          <details className="group rounded-md border border-tv-border bg-white" open={advOpen} onToggle={(e) => setAdvOpen(e.currentTarget.open)}>
            <summary className="flex cursor-pointer items-center gap-1 px-2.5 py-2 text-[12px] font-semibold text-tv-ink">
              <ChevronRight className="size-3.5 transition-transform group-open:rotate-90" /> Advanced
              <span className="ml-auto text-[11px] font-normal text-tv-ink-3">
                {DEPTH_LABEL[s.depth]} · {s.seeds} seeds · {s.profiles} profiles
              </span>
            </summary>
            <div className="grid gap-3 border-t border-tv-border p-2.5">
              <div className="flex items-end gap-2">
                <div className="grid flex-1 gap-1">
                  <span className="text-[11px] font-medium text-tv-ink-2">Causal depth</span>
                  <Segmented<DepthTier>
                    label="Causal depth"
                    value={s.depth}
                    onChange={(v) => set('depth', v)}
                    className="w-full"
                    options={[5, 10, 15].map((d) => ({ value: d as DepthTier, label: `${d}`, title: DEPTH_LABEL[d as DepthTier] }))}
                  />
                </div>
                <NumberField label="Seeds" value={s.seeds} min={2} max={12} onChange={(v) => set('seeds', v)} />
                <NumberField label="Profiles" value={s.profiles} min={10} max={400} step={10} onChange={(v) => set('profiles', v)} />
              </div>
              {s.mode === 'ai' && s.profiles > AI_MAX_PROFILES && (
                <p className="text-[11px] text-[#8A5300]">AI-Assisted runs use at most {AI_MAX_PROFILES} profiles. Baseline and Customer Data runs use all {s.profiles}.</p>
              )}
              <p className="text-[11px] text-tv-ink-3">Depth sets how many drivers are shown and attributed; the others still run at their defaults. More seeds make ranges steadier.</p>
              <Grounding wb={wb} />
              {s.apiStatus?.tokenRequired && <ApiTokenField onSaved={() => void wb.refreshStatus()} />}
            </div>
          </details>
        </Step>
      </div>

      {/* The one Run button, always in view at the bottom of the panel. */}
      <div className="sticky bottom-0 z-10 grid gap-1.5 border-t border-tv-border bg-white/95 p-3 backdrop-blur">
        <p role="status" className={cn('text-[11px]', !ready || groundingMissing ? 'text-tv-down' : wb.inputsChanged ? 'font-medium text-[#8A5300]' : 'text-tv-ink-3')}>
          {!ready
            ? `Fill in the ${missing.map(([, l]) => l).join(', ')} to run.`
            : groundingMissing
              ? 'Customer Data mode needs a CSV or JSON file under Advanced.'
              : s.running || s.busy === 'ai'
                ? 'Working… the charts update when the run finishes.'
                : !s.result
                  ? 'Ready. Runs once with everything above.'
                  : baselineOnly
                    ? 'The charts show the rules-only baseline. Run adds the AI review (4 model calls).'
                  : wb.inputsChanged
                    ? 'You changed inputs. The charts show the previous run until you run again.'
                    : 'The charts match these inputs.'}
        </p>
        <Button type="submit" disabled={blocked} className="h-9 w-full bg-tv-blue text-[13px] font-semibold hover:bg-tv-blue-hover">
          {s.running || s.busy === 'ai' ? <Loader2 className="animate-spin" /> : <Play className="fill-current" />}
          {label}
        </Button>
        {/* role="alert" so screen readers announce failures, not just sighted users. */}
        {s.apiError && (
          <p role="alert" className="text-[11px] text-tv-down">
            {s.apiError}
            {s.mode === 'ai' && /AI|OpenAI|model|limit|reach|offline|long/i.test(s.apiError) && (
              <>
                {' '}
                <button type="button" className="font-medium underline" onClick={() => wb.runBaseline()}>
                  Run the baseline instead
                </button>
              </>
            )}
          </p>
        )}
        {s.error && (
          <p role="alert" className="text-[11px] text-tv-down">
            {s.error}
          </p>
        )}
      </div>
    </form>
  )
}

/**
 * Shown only when the server sets CRUCIBLE_API_TOKEN. The token lives in sessionStorage,
 * so it is gone when the tab closes, and it is only ever sent as a Bearer header.
 */
function ApiTokenField({ onSaved }: { onSaved: () => void }) {
  const [value, setValue] = useState('')
  const [saved, setSaved] = useState(() => !!getApiToken())
  const save = (t: string) => {
    setApiToken(t.trim())
    setSaved(!!t.trim())
    setValue('')
    onSaved()
  }
  return (
    <div className="grid gap-1 border-t border-tv-border pt-2.5">
      <Label htmlFor="apiToken" className="text-[12px] font-semibold text-tv-ink">
        API access token
      </Label>
      <p className="text-[11px] text-tv-ink-3">
        This server needs a token for AI and web features. It stays in this browser tab only and is cleared when you close it.
      </p>
      <div className="flex gap-1.5">
        <Input
          id="apiToken"
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && value.trim()) {
              e.preventDefault()
              save(value)
            }
          }}
          placeholder={saved ? 'Token saved for this tab' : 'Paste token'}
          className="h-8 text-[12px]"
        />
        <Button type="button" size="sm" variant="outline" disabled={!value.trim()} onClick={() => save(value)}>
          Save
        </Button>
        {saved && (
          <Button type="button" size="sm" variant="ghost" onClick={() => save('')}>
            Clear
          </Button>
        )}
      </div>
    </div>
  )
}

function NumberField({ label, value, min, max, step = 1, onChange, suffix }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; suffix?: string }) {
  const [draft, setDraft] = useState<string | null>(null)
  const commit = (raw: string) => {
    const n = Math.round(Number(raw) / step) * step
    onChange(Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : value)
    setDraft(null)
  }
  return (
    <label className="grid gap-1">
      <span className="whitespace-nowrap text-[11px] font-medium text-tv-ink-2">{label}</span>
      <span className="flex items-center gap-1">
      <Input
        type="number"
        inputMode="numeric"
        value={draft ?? value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={(e) => commit(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            commit(e.currentTarget.value)
          }
        }}
        className="num h-[30px] w-16 border-tv-border px-2 text-[12px] shadow-none focus-visible:ring-0 focus-visible:border-tv-blue"
      />
      {suffix && <span className="whitespace-nowrap text-[11px] text-tv-ink-3">{suffix}</span>}
      </span>
    </label>
  )
}

/** Fill empty brief fields from the founder's own product page. */
function Autofill({ wb }: { wb: Workbench }) {
  const { s } = wb
  const [url, setUrl] = useState(s.brief.websiteUrl ?? '')
  const ready = !!s.apiStatus?.firecrawl && !!s.apiStatus?.ai
  const af = s.autofilled
  return (
    <section className="grid gap-1.5 rounded-md border border-tv-border bg-white p-2.5">
      <div className="flex items-center gap-1.5">
        <Globe className="size-3.5 text-tv-blue" />
        <label htmlFor="websiteUrl" className="text-[12px] font-semibold text-tv-ink">
          Fill from your website
        </label>
      </div>
      <div className="flex gap-1.5">
        <Input
          id="websiteUrl"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://yourproduct.com"
          inputMode="url"
          className="h-8 border-tv-border text-[12px] shadow-none focus-visible:border-tv-blue focus-visible:ring-0"
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!ready || !url.trim() || !!s.busy}
          onClick={() => void wb.autofill(url.trim())}
          title={ready ? 'Reads one page (1 Firecrawl credit, 1 model call). Only fills empty fields.' : 'Set FIRECRAWL_API_KEY and OPENAI_API_KEY on the server to enable'}
          className="h-8 border-tv-border text-[12px] text-tv-blue shadow-none"
        >
          {s.busy === 'autofill' ? <Loader2 className="animate-spin" /> : 'Fill'}
        </Button>
      </div>
      <p className="text-[11px] text-tv-ink-3">
        {af
          ? af.fields.length
            ? `Filled ${af.fields.length} empty field${af.fields.length === 1 ? '' : 's'} from ${new URL(af.url).hostname}. Check them; nothing you typed was replaced.`
            : 'Nothing new to fill: the page did not state anything for your empty fields.'
          : 'Reads your own page and fills only fields that are empty. Only facts the page states are used.'}
        {af?.injectionWarning && <span className="text-tv-down"> The page contained text that tried to instruct the AI; it was ignored, but check the fields.</span>}
      </p>
    </section>
  )
}

/**
 * Ready-made pass marks. "Suggested" is the model's middle and low case, the same marks used when
 * the founder sets nothing. "Strict" and "Lenient" move the bar up or down from there. Before the
 * first run there is no model range, so fixed marks of 8 and 4 out of 40 stand in.
 */
function passPresets(band: { p10: number; p50: number; p90: number } | undefined, people: number) {
  const mid = band ? Math.max(1, Math.round(band.p50 * people)) : 8
  const low = band ? Math.max(1, Math.min(mid, Math.floor(band.p10 * people))) : 4
  const high = band ? Math.max(mid, Math.ceil(band.p90 * people)) : 12
  const clamp = (go: number, stop: number) => ({ goAt: Math.min(people, Math.max(1, go)), stopBelow: Math.max(0, Math.min(stop, go)) })
  return [
    { id: 'suggested', label: 'Suggested', title: `Go at the model's middle case (${mid}), stop below its low case (${low}). Used when you set nothing.`, ...clamp(mid, low) },
    { id: 'strict', label: 'Strict', title: `Go only at the model's high case (${high}), stop below its middle case (${mid}).`, ...clamp(high, mid) },
    { id: 'lenient', label: 'Lenient', title: `Go at the low case (${low}), stop below half of it (${Math.floor(low / 2)}). For a very early, rough test.`, ...clamp(low, Math.floor(low / 2)) },
  ]
}

/**
 * The founder's own pass marks for the real test, set before testing so the result can't move them.
 * Shows what the test is, what the model expects in people, and what each grade means.
 */
function PassRuleField({ wb }: { wb: Workbench }) {
  const { s, set } = wb
  const r = s.result
  const own = s.brief.passRule
  const market = s.brief.market ?? DEFAULT_MARKET
  const cur = currencyOf(market)
  const econ = s.brief.economics
  // The test size: the founder's own marks keep theirs, otherwise it grows until the go mark is readable.
  const people = testSize(s.brief, r)
  const be = econ ? breakEvenRule(market, econ.costPerPerson, econ.monthsKept, people) : undefined
  const free = pricingOf(market).model === 'free'
  // The model's day-14 range among reached people, as counts out of the test group.
  const day = r?.series[Math.min(DAYS, r.series.length - 1)]
  const band = day ? (day.reached ?? day) : undefined
  const expect = band && { lo: Math.floor(band.p10 * people), mid: Math.round(band.p50 * people), hi: Math.ceil(band.p90 * people) }
  const modelPresets = passPresets(band, people)
  // Break-even comes first when the founder has given a cost: it is what the business needs, not a guess.
  const presets = [
    ...(be?.rule ? [{ id: 'breakeven', label: 'Break-even', title: `Go when enough pay to cover what reaching all ${people} costs (${be.rule.goAt}). Stop below half of that (${be.rule.stopBelow}). Used when you set your own costs.`, ...be.rule }] : []),
    ...modelPresets,
  ]
  // With nothing set, the founder is on break-even if it exists, else the model's suggested marks.
  const fallback = be?.rule ? 'breakeven' : 'suggested'
  const base = presets.find((x) => x.id === fallback)!
  const goAt = own?.goAt ?? base.goAt
  const stopBelow = own?.stopBelow ?? base.stopBelow
  const active = own ? presets.find((x) => x.goAt === own.goAt && x.stopBelow === own.stopBelow)?.id : fallback
  const setRule = (g: number, st: number) => set('brief', { ...s.brief, passRule: { goAt: g, stopBelow: st, people } })
  const setEcon = (e: { costPerPerson: number; monthsKept?: number }) => set('brief', { ...s.brief, economics: e.costPerPerson > 0 ? e : undefined })
  const invalid = own && !validPassRule(own)
  const payWord = free ? 'be active' : 'pay'
  return (
    <section className="grid gap-2 rounded-md border border-tv-border bg-white p-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] font-semibold text-tv-ink">Your pass rule</span>
        <span className="text-[11px] text-tv-ink-3">{own ? 'Your marks' : be?.rule ? 'Using break-even' : 'Using the suggested marks'}</span>
      </div>
      <p className="text-[11px] leading-snug text-tv-ink-2">
        <span className="font-medium text-tv-ink">The test:</span> offer the idea to {people} real people who match your first users. After {DAYS} days, count how many are still using it or paying.
      </p>
      <div className="grid gap-1 rounded-sm bg-tv-panel p-2">
        <span className="text-[11px] font-medium text-tv-ink">Your numbers (optional, recommended)</span>
        <div className="flex flex-wrap items-end gap-2">
          <NumberField label={`Cost to reach one person (${cur})`} value={econ?.costPerPerson ?? 0} min={0} max={100_000} step={0.01} onChange={(v) => setEcon({ costPerPerson: v, monthsKept: econ?.monthsKept })} />
          <NumberField label="Months a customer stays" value={econ?.monthsKept ?? DEFAULT_MONTHS_KEPT} min={1} max={120} onChange={(v) => setEcon({ costPerPerson: econ?.costPerPerson ?? 0, monthsKept: v })} />
        </div>
        <p className="text-[11px] leading-snug text-tv-ink-2">
          {!econ ? (
            'Ads, outreach time or samples, per person you offer it to. With it, the pass mark comes from what the business needs instead of the model’s guess.'
          ) : !be ? (
            free ? 'Set a revenue per active user under Price to work out break-even.' : 'Set a price above zero to work out break-even.'
          ) : be.rule ? (
            <>
              Each customer brings about <span className="num font-semibold text-tv-ink">{money(be.lifetimeRevenue, cur)}</span>, so{' '}
              <span className="num font-semibold text-tv-ink">{pct(be.rate, 1)}</span> of people reached must {payWord} to cover the cost: <span className="num font-semibold text-tv-ink">{be.rule.goAt}</span> of {people}.
            </>
          ) : (
            <span className="text-tv-down">
              Each customer brings about {money(be.lifetimeRevenue, cur)}, less than reaching one person costs. Even all {people} paying wouldn’t cover it. Lower the cost or raise the price before testing.
            </span>
          )}
        </p>
      </div>
      <p className="text-[11px] leading-snug text-tv-ink-2">
        <span className="font-medium text-tv-ink">The model expects:</span>{' '}
        {expect ? (
          <>
            about <span className="num font-semibold text-tv-ink">{expect.mid}</span> of {people}, likely between <span className="num">{expect.lo}</span> and <span className="num">{expect.hi}</span>.
            {wb.inputsChanged && <span className="text-[#8A5300]"> From the last run; run again to update.</span>}
          </>
        ) : (
          <span className="text-tv-ink-3">run once to see the expected range.</span>
        )}
      </p>
      <div className="grid gap-1">
        <Segmented<string>
          label="Pass rule preset"
          value={active ?? 'custom'}
          onChange={(id) => {
            const x = presets.find((y) => y.id === id)
            // The default (break-even, else suggested) is stored as "nothing set", so it keeps following
            // the costs or the model after each change.
            if (x) set('brief', { ...s.brief, passRule: x.id === fallback ? undefined : { goAt: x.goAt, stopBelow: x.stopBelow, people } })
          }}
          className="w-full"
          options={[
            ...presets.map((x) => ({ value: x.id, label: x.label, title: x.title })),
            { value: 'custom', label: 'Custom', title: 'Type your own marks below.', disabled: active !== undefined },
          ]}
        />
        <p className="text-[11px] text-tv-ink-3">{presets.find((x) => x.id === active)?.title ?? 'Your own marks.'}</p>
      </div>
      <div className="flex items-end gap-2">
        <NumberField label="Go at" suffix={`of ${people}`} value={goAt} min={1} max={people} onChange={(v) => setRule(v, Math.min(v, stopBelow))} />
        <NumberField label="Stop below" value={stopBelow} min={0} max={people} onChange={(v) => setRule(Math.max(v, goAt), v)} />
      </div>
      {invalid && <p className="text-[11px] text-tv-down">Stop must be at or below go.</p>}
      <ul className="grid gap-0.5 text-[11px] leading-snug text-tv-ink-2">
        <li>
          <span className="font-semibold text-tv-up">GO</span> · {goAt} or more: build the smallest real version and charge for it.
        </li>
        {goAt - 1 >= stopBelow && (
          <li>
            <span className="font-semibold text-[#8A5300]">FIX</span> · {stopBelow === goAt - 1 ? stopBelow : `${stopBelow} to ${goAt - 1}`}: fix the biggest blocker and test again.
          </li>
        )}
        <li>
          <span className="font-semibold text-tv-down">STOP</span> · fewer than {stopBelow}: change who it's for, the offer or the price first.
        </li>
      </ul>
      <p className="text-[11px] text-tv-ink-3">Frozen when you publish. If you test more or fewer people, the marks scale to match.</p>
    </section>
  )
}

/** A segment is the weakest only when its best seed is below every other segment's worst seed. */
function weakestSegment(r: NonNullable<Workbench['s']['result']>) {
  const sorted = [...r.cohorts].sort((a, b) => a.activeShare - b.activeShare)
  return sorted.length > 1 && sorted[0].high !== undefined && sorted.slice(1).every((c) => sorted[0].high! < c.low!) ? sorted[0].segment : undefined
}

/* ---------------------------------------------------------------- Assumptions */


export function AssumptionsTable({ config, compact = false }: { config: Parameters<typeof assumptionsFor>[0]; compact?: boolean }) {
  const rows = assumptionsFor(config)
  const groups = [...new Set(rows.map((r) => r.group))]
  const count = (p: Provenance) => rows.filter((r) => r.source === p).length
  return (
    <div className="grid gap-2 text-[11px]">
      <p className="text-tv-ink-2">
        Every number the simulation uses and where it comes from:{' '}
        {(['assumption', 'input', 'ai', 'measured'] as Provenance[])
          .filter((p) => count(p))
          .map((p) => `${count(p)} ${PROVENANCE_LABEL[p].toLowerCase()}${count(p) === 1 || p === 'input' || p === 'ai' ? '' : 's'}`)
          .join(', ')}
        . Assumptions are hand-set to give plausible behaviour and have not been fitted to real launches.
      </p>
      {groups.map((g) => (
        <table key={g} className="w-full" aria-label={g}>
          <caption className="pb-0.5 text-left text-[11px] font-semibold text-tv-ink">{g}</caption>
          <tbody>
            {rows
              .filter((r) => r.group === g)
              .map((r) => (
                <tr key={r.name} className="border-b border-[#F0F3FA] align-top">
                  <td className="w-[34%] py-1 pr-2 text-tv-ink">{r.name}</td>
                  <td className="num py-1 pr-2 text-tv-ink-2">
                    {r.value}
                    {!compact && <div className="font-sans text-[10px] text-tv-ink-3">{r.note}</div>}
                  </td>
                  <td className="w-[4.5rem] py-1 text-right">
                    <span className={cn('rounded-sm px-1 py-px text-[10px] font-medium', SOURCE_TAG[r.source])}>{PROVENANCE_LABEL[r.source]}</span>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      ))}
    </div>
  )
}

const RISK_TAG: Record<Risk, string> = {
  high: 'bg-[#FDECEC] text-tv-down',
  medium: 'bg-[#FFF4E0] text-[#9A6200]',
  low: 'bg-[#F0F3FA] text-tv-ink-3',
}

/** The hand-set rates ranked by how much this run leans on them, each with its cheapest check. */
export function RiskRegister({ result, compact = false }: { result: Parameters<typeof riskRegister>[0]; compact?: boolean }) {
  const rows = riskRegister(result)
  if (!rows) return null
  const pc = (v: number) => `${(v * 100).toFixed(1)}%`
  const shown = compact ? rows.filter((x) => x.risk !== 'low') : rows
  return (
    <section className="grid gap-1.5 text-[11px]" aria-label="Assumption risk register" data-testid="risk-register">
      <h3 className="text-[12px] font-semibold text-tv-ink">Which assumptions matter most</h3>
      <p className="text-tv-ink-2">
        Each daily rate moved on its own, about ×1.5 lower and then higher, on this run's seeds, with day-30 active at each end (now {pc(result.final.p50)}). High risk: it moves day-30 active by 5 points or more, or by 2 or more and changes the action. Test the top one first.
      </p>
      {shown.length === 0 && <p className="text-tv-ink-3">No single rate moves this result by 2 points or more.</p>}
      <ol className="grid gap-1.5">
        {shown.map((x) => (
          <li key={x.rate} className="rounded-sm border border-[#F0F3FA] p-1.5" data-risk={x.risk}>
            <div className="flex items-baseline gap-1.5">
              <span className={cn('rounded-sm px-1 py-px text-[10px] font-medium capitalize', RISK_TAG[x.risk])}>{x.risk}</span>
              <span className="font-medium text-tv-ink">{x.name}</span>
              <span className="num ml-auto text-tv-ink-2" title="Day-30 active with this rate about ×1.5 lower, then about ×1.5 higher">
                lower {pc(x.low)} · higher {pc(x.high)}
                {x.flipsTo && <span className="text-tv-down"> · can give {x.flipsTo}</span>}
              </span>
            </div>
            <div className="mt-0.5 text-tv-ink-3">{x.evidence}</div>
            <div className="mt-0.5 text-tv-ink-2">
              <span className="font-medium">Cheapest test:</span> {x.test}
            </div>
          </li>
        ))}
      </ol>
      {compact && rows.length > shown.length && <p className="text-tv-ink-3">{rows.length - shown.length} more rates move it by under 2 points.</p>}
    </section>
  )
}

function Assumptions({ wb }: { wb: Workbench }) {
  const r = wb.s.result
  if (!r) return <Empty text="Run a simulation to see its assumptions." />
  return (
    <div className="grid min-h-0 flex-1 content-start gap-4 overflow-y-auto p-3">
      <RiskRegister result={r} />
      <AssumptionsTable config={r.config} />
    </div>
  )
}

const SCHEMA = ['status', 'ageBand', 'region', 'activeDaysLast30', 'featuresUsed']

function Grounding({ wb }: { wb: Workbench }) {
  const { s, set } = wb
  const ref = useRef<HTMLInputElement>(null)
  const [err, setErr] = useState<string>()
  const [file, setFile] = useState<string>()
  const g = s.grounding

  const downloadTemplate = () => {
    const url = URL.createObjectURL(new Blob([customerCsvTemplate()], { type: 'text/csv' }))
    const a = Object.assign(document.createElement('a'), { href: url, download: 'cruciblefish-customers-template.csv' })
    a.click()
    URL.revokeObjectURL(url)
  }

  const onFile = async (f?: File) => {
    if (!f) return
    setErr(undefined)
    try {
      const report = reduceCustomerFile(await f.text(), f.name)
      setFile(f.name)
      set('grounding', report)
      set('mode', 'customer_data')
    } catch (e) {
      setErr(e instanceof GroundingError ? e.message : 'Could not read that file.')
    } finally {
      if (ref.current) ref.current.value = ''
    }
  }

  return (
    <section className={cn('rounded-md border bg-white p-2.5', g ? 'border-tv-blue' : 'border-tv-border')}>
      <div className="mb-1.5 flex items-center gap-1.5">
        <FileJson className="size-3.5 text-tv-blue" />
        <span className="text-[12px] font-semibold text-tv-ink">Customer data</span>
        {g && (
          <button
            type="button"
            className="ml-auto rounded p-0.5 text-tv-ink-3 hover:bg-tv-panel hover:text-tv-ink"
            aria-label="Remove customer data"
            onClick={() => {
              set('grounding', undefined)
              if (s.mode === 'customer_data') set('mode', 'rule')
              setFile(undefined)
            }}
          >
            <X className="size-3.5" />
          </button>
        )}
      </div>
      {g ? (
        <div className="grid gap-1.5 text-[11px] text-tv-ink-2">
          <div className="flex items-center gap-1.5 font-medium text-tv-ink">
            <ShieldCheck className="size-3.5 text-tv-up" />
            3-way joint counts · PII stripped (n≥5)
          </div>
          <div className="num">
            {file} · {g.priors.rowCount.toLocaleString()} rows → {g.priors.joint3.length} cells
            {g.priors.suppressedRows > 0 && ` · ${g.priors.suppressedRows} rows in small groups rolled into Other`}
            {g.rejectedRows > 0 && ` · ${g.rejectedRows} rejected`}
          </div>
          {(g.piiFields.length > 0 || g.droppedFields.length > 0) && (
            <div>
              Removed before simulation:{' '}
              <span className="num text-tv-down">{[...g.piiFields, ...g.droppedFields].join(', ')}</span>
            </div>
          )}
        </div>
      ) : (
        <>
          <p className="mb-2 text-[11px] text-tv-ink-3">
            A CSV or JSON file of your current customers, 10–10,000 rows, under 1 MB. Reduced to grouped counts in your browser. Raw rows are never stored or sent.
          </p>
          <Button type="button" variant="outline" size="sm" className="h-7 w-full border-dashed border-tv-border text-[12px] text-tv-blue shadow-none" onClick={() => ref.current?.click()}>
            <Upload /> Choose CSV or JSON file
          </Button>
          <button type="button" className="mt-1.5 flex items-center gap-1 text-[11px] text-tv-blue hover:underline" onClick={downloadTemplate}>
            <Download className="size-3" /> Download the CSV template
          </button>
          <details className="mt-1.5 text-[11px] text-tv-ink-3">
            <summary className="cursor-pointer">What each column means</summary>
            <ul className="mt-1 grid gap-0.5">
              <li><b className="text-tv-ink-2">status</b> (required): one of {Object.entries(STATUS_HELP).map(([k, v]) => `${k} (${v})`).join(', ')}.</li>
              <li><b className="text-tv-ink-2">activeDaysLast30</b>: days active in the last 30, from 0 to 30.</li>
              <li><b className="text-tv-ink-2">featuresUsed</b>: features they used, separated by semicolons.</li>
              <li><b className="text-tv-ink-2">ageBand</b>, <b className="text-tv-ink-2">region</b>: optional. Accepted, but they don't change the numbers yet.</li>
              <li>Any other column, such as names or emails, is removed before anything is counted.</li>
            </ul>
          </details>
        </>
      )}
      <div className="mt-2 flex flex-wrap gap-1">
        {SCHEMA.map((k) => (
          <span key={k} className={cn('num rounded-sm px-1.5 py-px text-[10px]', k === 'status' ? 'bg-tv-blue-tint text-tv-blue' : 'bg-tv-panel text-tv-ink-3')}>
            {k}
            {k === 'status' && '*'}
          </span>
        ))}
      </div>
      {err && <p className="mt-1.5 text-[11px] text-tv-down">{err}</p>}
      <input ref={ref} type="file" accept=".csv,text/csv,application/json,.json" aria-label="Customer data file" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
    </section>
  )
}

/* ----------------------------------------------------------------- Watchlist */

const STATE_TAG: Record<State, string> = {
  unaware: 'bg-[#F0F3FA] text-tv-ink-3',
  heard: 'bg-[#F0F3FA] text-tv-ink-2',
  trying: 'bg-tv-blue-tint text-tv-blue',
  using: 'bg-tv-blue text-white',
  paying: 'bg-tv-ink text-white',
  stopped: 'bg-[#FDECEE] text-tv-down',
  left: 'bg-[#FDECEE] text-tv-down',
}

export function StateTag({ state }: { state: State }) {
  return <span className={cn('num rounded-sm px-1.5 py-px text-[10px] font-medium', STATE_TAG[state])}>{state}</span>
}

function Watchlist({ wb, onOpenGuide }: { wb: Workbench; onOpenGuide?: () => void }) {
  const r = wb.s.result
  const [sel, setSel] = useState<ProfileRecord>()
  const [filter, setFilter] = useState<'moved' | 'all'>('moved')
  if (!r) return <Empty text="Run a simulation to populate the watchlist." />
  const profiles = r.profiles.filter((p) => filter === 'all' || p.log.length > 0)
  const wom = new Set(r.events.map((e) => e.profileId))
  const weakest = weakestSegment(r)

  return (
    <>
      <table className="w-full shrink-0 text-[12px]">
        <thead>
          <tr className="border-b border-tv-border text-[11px] text-tv-ink-3">
            <th className="px-3 py-1.5 text-left font-medium">Segment</th>
            <th className="px-2 py-1.5 text-right font-medium">Profiles</th>
            <th className="px-2 py-1.5 text-right font-medium">D30 active</th>
            <th className="px-3 py-1.5 text-right font-medium" title="Lowest and highest across seeds">Seed range</th>
          </tr>
        </thead>
        <tbody>
          {r.cohorts.map((c) => (
            <tr key={c.segment} className="border-b border-[#F0F3FA]">
              <td className="px-3 py-1.5 font-medium text-tv-ink">{c.segment}</td>
              <td className="num px-2 py-1.5 text-right text-tv-ink-2">{c.profiles}</td>
              <td className="num px-2 py-1.5 text-right text-tv-ink">
                {pct(c.activeShare)}
                {weakest === c.segment && <span className="ml-1 font-sans text-[10px] text-tv-down">weakest</span>}
              </td>
              <td className="num px-3 py-1.5 text-right text-[11px] text-tv-ink-3">{c.low !== undefined ? `${pct(c.low, 0)}–${pct(c.high, 0)}` : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex shrink-0 items-center justify-between border-b border-tv-border px-3 py-1.5">
        <span className="text-[11px] font-semibold text-tv-ink">Profiles · seed 1{!weakest && r.cohorts.length > 1 ? ' · segment ranges overlap, so none is clearly weakest' : ''}</span>
        <Segmented
          label="Profile filter"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'moved', label: 'Moved' },
            { value: 'all', label: 'All' },
          ]}
          className="[&_button]:px-2 [&_button]:py-0.5 [&_button]:text-[11px]"
        />
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto">
        {profiles.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              onClick={() => setSel(sel?.id === p.id ? undefined : p)}
              className={cn('grid w-full grid-cols-[3.25rem_1fr_auto] items-center gap-2 border-b border-[#F0F3FA] px-3 py-1.5 text-left hover:bg-white', sel?.id === p.id && 'bg-tv-blue-tint hover:bg-tv-blue-tint')}
            >
              <span className="num text-[11px] font-semibold text-tv-ink">{p.id}</span>
              <span className="truncate text-[12px] text-tv-ink-2">
                {p.segment}
                {wom.has(p.id) && <span className="ml-1.5 text-[10px] text-tv-indigo">· peer-influenced</span>}
              </span>
              <span className="flex items-center gap-1">
                {p.initial !== p.final && (
                  <>
                    <StateTag state={p.initial} />
                    <span className="text-[10px] text-tv-ink-3">→</span>
                  </>
                )}
                <StateTag state={p.final} />
              </span>
            </button>
            {sel?.id === p.id && <ProfileLog p={p} />}
          </li>
        ))}
        {profiles.length === 0 && <Empty text="No profile changed state in this seed." />}
      </ul>
      <AskBar wb={wb} onAsk={(q) => { void wb.askGuide(q); onOpenGuide?.() }} />
    </>
  )
}

function ProfileLog({ p }: { p: ProfileRecord }) {
  return (
    <div className="border-b border-tv-border bg-white px-3 py-2">
      <dl className="num mb-2 grid grid-cols-5 gap-1 text-[10px] text-tv-ink-3">
        {(
          [
            ['Need', p.need],
            ['Price', p.priceSensitivity],
            ['Trust', p.trustNeed],
            ['Peers', p.connectedness],
            ['Engage', p.engagement],
          ] as const
        ).map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd className="text-[11px] font-medium text-tv-ink">{Math.round(v * 100)}</dd>
          </div>
        ))}
      </dl>
      {p.log.length === 0 ? (
        <p className="text-[11px] text-tv-ink-3">Stayed {p.initial} for all 30 days.</p>
      ) : (
        <ol className="grid gap-0.5">
          {p.log.map((l, i) => (
            <li key={i} className="flex items-center gap-1.5 text-[11px]">
              <span className="num w-8 text-tv-ink-3">D{String(l.day).padStart(2, '0')}</span>
              <StateTag state={l.from} />
              <span className="text-tv-ink-3">→</span>
              <StateTag state={l.to} />
              {l.peers.positive >= 2 && <span className="text-[10px] text-tv-indigo">{l.peers.positive} active peers</span>}
              {l.to === 'stopped' && l.peers.friction >= 2 && <span className="text-[10px] text-tv-down">{l.peers.friction} churned peers</span>}
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

/* ----------------------------------------------------------------- Run Guide */

function AskBar({ wb, onAsk }: { wb: Workbench; onAsk?: (q: string) => void }) {
  const [q, setQ] = useState('')
  const [a, setA] = useState<string>()
  const r = wb.s.result
  return (
    <form
      className="shrink-0 border-t border-tv-border bg-white p-2"
      onSubmit={(e) => {
        e.preventDefault()
        if (!r || !q.trim()) return
        if (onAsk) onAsk(q)
        else setA(askRunGuide(q, r))
        setQ('')
      }}
    >
      {a && !onAsk && <p className="mb-2 rounded-sm bg-tv-panel p-2 text-[11px] leading-relaxed text-tv-ink-2">{a}</p>}
      <div className="flex items-center gap-1.5">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask Run Guide… e.g. day 12, P-014 (answer opens in Run Guide)" disabled={!r} className="h-8 border-tv-border text-[12px] shadow-none focus-visible:ring-0 focus-visible:border-tv-blue" />
        <Button type="submit" size="icon-sm" disabled={!r || !q.trim()} className="bg-tv-blue hover:bg-tv-blue-hover" aria-label="Ask">
          <SendHorizontal />
        </Button>
      </div>
    </form>
  )
}

function Guide({ wb }: { wb: Workbench }) {
  const { s, askGuide } = wb
  const r = s.result
  const [q, setQ] = useState('')
  const endRef = useRef<HTMLDivElement>(null)
  const busy = s.busy === 'guide'
  const aiOn = !!s.apiStatus?.ai
  const cap = s.apiStatus?.guideCap ?? 20
  const left = Math.max(0, cap - s.guideUsed)

  useEffect(() => {
    // Braces matter: newer browsers return a Promise from scrollIntoView, and an effect must not return one.
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [s.guideThread.length, busy])

  if (!r) return <Empty text="Run a simulation, then ask anything about it." />

  const pl = plan(s.brief, r)
  // The audit belongs to one result; a new run hides the old one.
  const aud = s.audit?.forRun === r ? s.audit : undefined
  const worst = [...r.drivers].sort((a, b) => a.impact - b.impact)[0]
  // Same test as the Watchlist, so the two tabs never disagree about the weakest segment.
  const lowSeg = weakestSegment(r)
  const suggestions = aiOn
    ? [
        `Why ${r.verdict.action}?`,
        worst ? `How much is ${worst.label} holding it back?` : 'What holds adoption back most?',
        lowSeg ? `Why is ${lowSeg} the weakest segment?` : 'Which segment is weakest?',
        'What should I test first, and what result counts as a pass?',
        r.profiles.find((p) => p.log.length > 1)?.id ?? 'P-001',
      ]
    : ['Why this verdict?', `Day ${r.markers.find((m) => m.kind === 'W')?.day ?? 12}`, r.profiles.find((p) => p.log.length > 1)?.id ?? 'P-001', 'Word of mouth']

  const send = (text: string) => {
    if (!text.trim() || busy) return
    void askGuide(text)
    setQ('')
  }

  return (
    <>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        <details open={s.guideThread.length === 0} className="rounded-md border border-tv-blue/40 bg-white p-2.5">
          <summary className="cursor-pointer text-[12px] font-semibold text-tv-ink">
            <span className="text-tv-blue">{r.verdict.action}</span>: {pl.headline}
          </summary>
          {/* Outside the summary: a button inside it would also open and close the section. */}
          <p className="mt-1.5 text-[12px] text-tv-ink-2">
            {pl.meaning} <ActionHelp current={r.verdict.action} className="align-middle" />
          </p>
          <div className="mt-2 border-t border-tv-border pt-2">
            <PlanBody plan={pl} compact />
          </div>
          {r.changes && (
            <div className="mt-2 border-t border-tv-border pt-2">
              <ActionChangesBody changes={r.changes} current={r.verdict.action} compact />
            </div>
          )}
        </details>
        <AiAudit aiOn={aiOn} busy={s.busy === 'audit'} disabled={!!s.busy || wb.inputsChanged} audit={aud} onAsk={() => void wb.fetchAudit()} />
        {wb.inputsChanged && aiOn && <p className="-mt-2 text-[11px] text-tv-ink-3">Run again to audit the current inputs.</p>}
        <div aria-live="polite" className="space-y-3">
        {s.guideThread.length === 0 && (
          <div className="grid gap-2">
            <p className="text-[12px] text-tv-ink-2">
              {aiOn
                ? 'Ask anything about this run: numbers, days, drivers, segments, the recommendation or what to test next. Answers use only this run’s data.'
                : 'AI is off, so answers come from fixed lookups of this run’s data. Ask about a day, a profile, a segment, word of mouth or the verdict.'}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {suggestions.map((x) => (
                <button
                  key={x}
                  type="button"
                  disabled={busy}
                  onClick={() => send(x)}
                  className="rounded-full border border-tv-border bg-white px-2.5 py-1 text-left text-[11px] text-tv-blue hover:border-tv-blue disabled:opacity-50"
                >
                  {x}
                </button>
              ))}
            </div>
          </div>
        )}
        {s.guideThread.map((m, i) => (
          <div key={i} className={cn('grid gap-1', m.stale && 'opacity-60')}>
            <p className="max-w-[85%] justify-self-end whitespace-pre-wrap rounded-md bg-tv-blue px-2.5 py-1.5 text-[12px] text-white">{m.q}</p>
            <div
              className={cn(
                'rounded-md border bg-white px-2.5 py-2 text-[12px] leading-relaxed',
                m.source === 'error' ? 'border-tv-down/40 text-tv-down' : 'border-tv-border text-tv-ink-2',
              )}
            >
              <p className="whitespace-pre-wrap">{m.a}</p>
              {m.refs && m.refs.length > 0 && (
                <p className="mt-1.5 flex flex-wrap gap-1" aria-label="Run data cited">
                  {m.refs.map((ref) => (
                    <span key={`${ref.kind}:${ref.value}`} className="num rounded-sm bg-tv-panel px-1.5 py-0.5 text-[10px] text-tv-ink-2">
                      {ref.kind === 'day' ? `Day ${ref.value}` : ref.value}
                    </span>
                  ))}
                </p>
              )}
              {m.unmatched && m.unmatched.length > 0 && (
                <p className="mt-1 text-[10px] text-tv-down">Not in this run’s data: {m.unmatched.join(', ')}. Check these numbers before using them.</p>
              )}
              <p className="mt-1 text-[10px] text-tv-ink-3">
                {m.source === 'ai' ? 'AI answer from this run’s data' : m.source === 'local' ? 'Exact lookup, no AI call' : 'Not answered'}
                {m.stale && ' · from an earlier run, numbers may have changed'}
              </p>
            </div>
          </div>
        ))}
        {busy && (
          <p className="flex items-center gap-1.5 text-[12px] text-tv-ink-3">
            <Loader2 className="size-3.5 animate-spin" /> Reading the run…
          </p>
        )}
        </div>
        <div ref={endRef} />
      </div>

      <form
        className="shrink-0 border-t border-tv-border bg-white p-2"
        onSubmit={(e) => {
          e.preventDefault()
          send(q)
        }}
      >
        <div className="flex items-end gap-1.5">
          <Textarea
            value={q}
            maxLength={GUIDE_QUESTION_CHARS}
            rows={1}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                send(q)
              }
            }}
            placeholder={aiOn ? 'Ask about this run…' : 'Ask Run Guide… e.g. day 12, P-014'}
            aria-label="Ask Run Guide"
            className="max-h-24 min-h-8 resize-none border-tv-border py-1.5 text-[12px] shadow-none focus-visible:border-tv-blue focus-visible:ring-0"
          />
          <Button type="submit" size="icon-sm" disabled={!q.trim() || busy} className="bg-tv-blue hover:bg-tv-blue-hover" aria-label="Ask">
            {busy ? <Loader2 className="animate-spin" /> : <SendHorizontal />}
          </Button>
        </div>
        <p className="num mt-1 flex justify-between text-[10px] text-tv-ink-3">
          <span>
            {aiOn
              ? left > 0
                ? `${left} of ${cap} AI questions left for this idea · profile lookups are free`
                : `AI limit reached for this idea · basic answers only`
              : 'No AI calls'}
          </span>
          {q.length > GUIDE_QUESTION_CHARS - 60 && <span>{q.length}/{GUIDE_QUESTION_CHARS}</span>}
        </p>
      </form>
    </>
  )
}
function Empty({ text }: { text: string }) {
  return <p className="p-6 text-center text-[12px] text-tv-ink-3">{text}</p>
}

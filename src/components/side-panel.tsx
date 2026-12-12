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
import { assumptionsFor, PROVENANCE_LABEL, riskRegister, testFirst, TRANSITION_LABEL, type Provenance, type Risk } from '@/engine/assumptions'
import { SOURCE_TAG } from '@/components/evidence-tag'
import { DEFAULT_MARKET, currencyOf, money, pricingOf } from '@/engine/market'
import { MarketFields, RegulatedKinds } from '@/components/market-fields'
import { DAYS, DEFAULT_MONTHS_KEPT, breakEvenRule, plan, testSize, validPassRule } from '@/engine/advice'
import { ActionChangesBody, GoChanges, PassLines, PlanBody } from '@/components/plan-card'
import { actionName } from '@/engine/actions'
import { MORRIS_PATHS } from '@/engine/morris'
import { AiAudit } from '@/components/ai-audit'
import { EvidencePanel } from '@/components/evidence-panel'
import type { Brief, DepthTier, RunMode } from '@/engine/types'
import { AI_MAX_PROFILES, GUIDE_QUESTION_CHARS, type Workbench } from '@/hooks/use-workbench'
import { getApiToken, setApiToken } from '@/lib/api'
import { cn, pct } from '@/lib/utils'
import { CustomersTab, StateTag, weakestSegment } from '@/components/customers-tab'
import { WhatIf } from '@/components/what-if'
export { StateTag }

export function SidePanel({ wb, tab, onTab, guideView, onGuideView }: { wb: Workbench; tab: string; onTab: (t: string) => void; guideView: GuideView; onGuideView: (v: GuideView) => void }) {
  return (
    <Tabs value={tab} onValueChange={onTab} className="flex h-full min-h-0 flex-col gap-0">
      <TabsList className="h-10 w-full shrink-0 justify-start gap-4 rounded-none border-b border-tv-border bg-white px-3 py-0">
        {[
          ['idea', 'Idea & Data'],
          ['watch', 'Customers'],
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
        <CustomersTab wb={wb} onOpenGuide={() => onTab('guide')} />
      </TabsContent>
      <TabsContent value="assumptions" forceMount className="data-[state=inactive]:hidden flex min-h-0 flex-1 flex-col">
        <Assumptions wb={wb} />
      </TabsContent>
      <TabsContent value="guide" forceMount className="data-[state=inactive]:hidden flex min-h-0 flex-1 flex-col">
        <Guide
          wb={wb}
          view={guideView}
          onView={onGuideView}
          onOpenCustomer={(id) => {
            wb.focusProfile(id)
            onTab('watch')
          }}
        />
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
/**
 * An optional step that starts closed, so the required steps and the Run button sit close together.
 * Its header says what's set inside, and it opens on its own once it holds something.
 */
function FoldStep({ n, title, hint, status, hasContent, children }: { n: number; title: string; hint: string; status: string; hasContent: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(hasContent)
  useEffect(() => {
    if (hasContent) setOpen(true)
  }, [hasContent])
  return (
    <details className="group" open={open} onToggle={(e) => setOpen(e.currentTarget.open)} aria-label={title}>
      <summary className="flex cursor-pointer list-none items-start gap-2 [&::-webkit-details-marker]:hidden">
        <span className="num mt-px grid size-5 shrink-0 place-items-center rounded-full bg-tv-blue-tint text-[11px] font-semibold text-tv-blue">{n}</span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1 text-[13px] font-semibold text-tv-ink">
            {title}
            <span className="ml-0.5 text-[11px] font-normal text-tv-ink-3">optional</span>
            <ChevronRight className="ml-auto size-3.5 shrink-0 text-tv-ink-3 transition-transform group-open:rotate-90" />
          </span>
          <span className="block text-[11px] leading-snug text-tv-ink-3">{open ? hint : status}</span>
        </span>
      </summary>
      <div className="mt-2.5 grid gap-2.5 pl-7 [&>*]:min-w-0">{children}</div>
    </details>
  )
}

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

        <Step n={2} title="Set the market inputs" hint="These answers change the simulation. The text in step 1 does not.">
          <MarketFields wb={wb} market={b.market ?? DEFAULT_MARKET} onChange={(market) => set('brief', { ...b, market })} />
        </Step>

        <FoldStep
          n={3}
          title="Check the market"
          hint="Replace guesses with real prices and complaints, from the web or from your own customer calls."
          status={s.evidence?.facts.length ? `${s.evidence.facts.length} facts found, ${s.evidence.facts.filter((f) => f.status === 'accepted').length} used` : 'Find real prices and complaints, from the web or your customer calls.'}
          hasContent={!!s.evidence?.facts.length || s.busy === 'evidence'}
        >
          <EvidencePanel wb={wb} />
        </FoldStep>

        <FoldStep
          n={4}
          title="Decide what counts as a pass"
          hint="How many real people need to keep using it for you to go ahead. Set it before you test."
          status={b.passRule ? `Your marks: go at ${b.passRule.goAt} people, rethink under ${b.passRule.stopBelow}` : b.economics ? 'Using break-even from your costs' : 'Using suggested marks. Open to see the rule or set your own.'}
          hasContent={!!b.passRule || !!b.economics}
        >
          <PassRuleField wb={wb} />
        </FoldStep>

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
                { value: 'customer_data', label: 'Customer Data', title: 'Start from your own customers, reduced to grouped counts in this browser. Upload a CSV or JSON file below.' },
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
              {s.mode !== 'customer_data' && <Grounding wb={wb} />}
              {s.apiStatus?.tokenRequired && <ApiTokenField onSaved={() => void wb.refreshStatus()} />}
            </div>
          </details>
          {/* Customer Data can't run without a file, so the upload sits in view instead of under Advanced. */}
          {s.mode === 'customer_data' && <Grounding wb={wb} />}
        </Step>
      </div>

      {/* The one Run button, always in view at the bottom of the panel. */}
      <div className="sticky bottom-0 z-10 grid gap-1.5 border-t border-tv-border bg-white/95 p-3 backdrop-blur">
        <p role="status" className={cn('text-[11px]', !ready || groundingMissing ? 'text-tv-down' : wb.inputsChanged ? 'font-medium text-[#8A5300]' : 'text-tv-ink-3')}>
          {!ready
            ? `Fill in the ${missing.map(([, l]) => l).join(', ')} to run.`
            : groundingMissing
              ? 'Customer Data mode needs a CSV or JSON file: choose one above.'
              : s.running || s.busy === 'ai'
                ? 'Working… the charts update when the run finishes.'
                : !s.result
                  ? 'Ready. Runs once with everything above.'
                  : baselineOnly
                    ? wb.marketChanged
                      ? 'You changed inputs. The charts show the previous baseline until you run again; Run adds the AI review (4 model calls).'
                      : 'The charts show the rules-only baseline. Run adds the AI review (4 model calls).'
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
  const counted = free ? 'still using it' : 'still using it or paying'
  const why = own ? 'your own marks' : be?.rule ? 'what covers your cost to reach people' : 'what the simulation expects'
  return (
    <section className="grid gap-2 rounded-md border border-tv-border bg-white p-2.5" aria-label="Your pass rule">
      {/* The rule in plain words first: what to do, what to count, and what each count means. */}
      <p className="text-[12px] leading-snug text-tv-ink">
        Offer it to <span className="num font-semibold">{people}</span> real people who match your first users. After <span className="num font-semibold">{DAYS}</span> days, count how many are {counted}.
      </p>
      <PassLines goAt={goAt} stopBelow={stopBelow} />
      <p className="text-[11px] leading-snug text-tv-ink-3">
        These marks come from {why}
        {expect ? (
          <>
            {own || be?.rule ? '. The simulation expects' : ':'} about <span className="num">{expect.mid}</span> of {people} (likely {expect.lo} to {expect.hi}).
            {wb.inputsChanged && <span className="text-[#8A5300]"> From the last run; run again to update.</span>}
          </>
        ) : (
          '.'
        )}{' '}
        Set them before you test, so the result can’t move the bar.
      </p>
      <details className="group rounded-sm border border-tv-border" open={!!own || !!econ || undefined}>
        <summary className="flex min-h-7 cursor-pointer items-center px-2 text-[12px] font-medium text-tv-blue">Change the marks or add your costs</summary>
        <div className="grid gap-2 border-t border-tv-border p-2">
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
      {!expect && <p className="text-[11px] text-tv-ink-3">Run once to see what the simulation expects.</p>}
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
      <p className="text-[11px] text-tv-ink-3">Saved when you click Start test. If you test more or fewer people, the marks scale to match.</p>
        </div>
      </details>
    </section>
  )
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
      {groups.map((g) => {
        const inGroup = rows.filter((r) => r.group === g)
        // When every row of a group has the same note, say it once under the group name instead of on each row.
        const shared = inGroup.length > 1 && inGroup.every((r) => r.note === inGroup[0].note) ? inGroup[0].note : undefined
        return (
        <table key={g} className="w-full" aria-label={g}>
          <caption className="pb-0.5 text-left text-[11px] font-semibold text-tv-ink">
            {g}
            {shared && !compact && <span className="block font-normal text-[11px] text-tv-ink-3">{shared}</span>}
          </caption>
          <tbody>
            {inGroup
              .map((r) => (
                <tr key={r.name} className="border-b border-[#F0F3FA] align-top">
                  <td className="w-[34%] py-1 pr-2 text-tv-ink">{r.name}</td>
                  <td className="num py-1 pr-2 text-tv-ink-2">
                    {r.value}
                    {!compact && !shared && <div className="font-sans text-[11px] text-tv-ink-3">{r.note}</div>}
                  </td>
                  <td className="w-[4.5rem] py-1 text-right">
                    <span className={cn('rounded-sm px-1 py-px text-[11px] font-medium', SOURCE_TAG[r.source])}>{PROVENANCE_LABEL[r.source]}</span>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
        )
      })}
    </div>
  )
}

const GENERIC_EVIDENCE = 'Hand-set, not fitted to real launches.'

const RISK_TAG: Record<Risk, string> = {
  high: 'bg-[#FDECEC] text-tv-down',
  medium: 'bg-[#FFF4E0] text-[#9A6200]',
  low: 'bg-[#F0F3FA] text-tv-ink-3',
}

/** The hand-set rates ranked by how much this run leans on them, each with its cheapest check. */
export function RiskRegister({ result, compact = false, collapseLow = false }: { result: Parameters<typeof riskRegister>[0]; compact?: boolean; collapseLow?: boolean }) {
  const rows = riskRegister(result)
  const [showLow, setShowLow] = useState(false)
  if (!rows) return null
  const pc = (v: number) => `${(v * 100).toFixed(1)}%`
  const hidden = compact || (collapseLow && !showLow)
  const first = testFirst(rows)
  const shown = hidden ? rows.filter((x) => x.risk !== 'low') : rows
  return (
    <section className="grid gap-1.5 text-[11px]" aria-label="Assumption risk register" data-testid="risk-register">
      <h3 className="text-[12px] font-semibold text-tv-ink">Which assumptions matter most</h3>
      <p className="text-tv-ink-2">
        Each daily rate moved on its own, about ×1.5 lower and then higher, on this run's seeds, with day-30 active at each end (now {pc(result.final.p50)}). High risk: it moves day-30 active by 5 points or more, or by 2 or more and changes the action.
        {rows.every((x) => x.evidence === GENERIC_EVIDENCE) && ' All of these rates are hand-set, not fitted to real launches.'}
      </p>
      {first.length > 0 && (
        <div className="rounded-sm border border-tv-border bg-[#F8FAFD] p-1.5" data-testid="test-first">
          <h4 className="font-semibold text-tv-ink">What to test first</h4>
          <p className="text-tv-ink-3">Ranked by how much each guess moves the call for each day its test takes. A guess that can change the call counts double.</p>
          <ol className="mt-1 grid list-decimal gap-1 pl-4">
            {first.map((x) => (
              <li key={x.rate} data-rate={x.rate}>
                <span className="font-medium text-tv-ink">{x.name}.</span> <span className="text-tv-ink-2">{x.reason}</span> <span className="text-tv-ink-2">{x.test}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
      {shown.length === 0 && <p className="text-tv-ink-3">No single rate moves this result by 2 points or more.</p>}
      <ol className="grid gap-1.5">
        {shown.map((x) => (
          <li key={x.rate} className="rounded-sm border border-[#F0F3FA] p-1.5" data-risk={x.risk}>
            <div className="flex items-baseline gap-1.5">
              <span className={cn('rounded-sm px-1 py-px text-[11px] font-medium capitalize', RISK_TAG[x.risk])}>{x.risk}</span>
              <span className="font-medium text-tv-ink">{x.name}</span>
              <span className="num ml-auto text-tv-ink-2" title="Day-30 active with this rate about ×1.5 lower, then about ×1.5 higher">
                lower {pc(x.low)} · higher {pc(x.high)}
                {x.flipsTo && <span className="text-tv-down"> · can give “{actionName(x.flipsTo)}”</span>}
              </span>
            </div>
            {!rows.every((r) => r.evidence === GENERIC_EVIDENCE) && <div className="mt-0.5 text-tv-ink-3">{x.evidence}</div>}
            <div className="mt-0.5 text-tv-ink-2">
              <span className="font-medium">Cheapest test:</span> {x.test}
            </div>
          </li>
        ))}
      </ol>
      {compact && rows.length > shown.length && <p className="text-tv-ink-3">{rows.length - shown.length} more rates move it by under 2 points.</p>}
      {!compact && collapseLow && rows.some((x) => x.risk === 'low') && (
        <button type="button" onClick={() => setShowLow((v) => !v)} aria-expanded={showLow} className="min-h-6 justify-self-start text-[11px] font-medium text-tv-blue hover:underline">
          {showLow ? 'Hide the low-risk rates' : `Show ${rows.filter((x) => x.risk === 'low').length} low-risk rates (move it by under 2 points)`}
        </button>
      )}
    </section>
  )
}

/**
 * The combination check: Morris screening of the hand-set rates, run only when asked because it costs
 * about 60 extra runs. Shows which rates matter through combinations that the register's one-at-a-time
 * moves can miss, and how often the action holds across all the settings tried.
 */
function CombinationPanel({ wb }: { wb: Workbench }) {
  const { s } = wb
  const r = s.result
  if (!r) return null
  const c = s.combination?.forRun === r ? s.combination : undefined
  const blocked = wb.marketChanged ? 'Run again first: your inputs no longer match this result.' : s.running ? 'Running…' : undefined
  const same = c?.actions[r.verdict.action] ?? 0
  const other = c && Object.entries(c.actions).filter(([a]) => a !== r.verdict.action).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))[0]
  const depends = c?.rows.filter((x) => x.dependsOnOthers) ?? []
  const pts = (v: number) => (v * 100).toFixed(1)
  return (
    <section className="grid gap-1.5 text-[11px]" aria-label="Combination check" data-testid="combination-check">
      <h3 className="text-[12px] font-semibold text-tv-ink">Do the rates matter together?</h3>
      <p className="text-tv-ink-2">
        The list above moves one rate at a time. This check moves all 9 together along {MORRIS_PATHS} random paths inside the same ×1.5 margin (Morris screening), on this run&apos;s seeds. It shows which rates matter through combinations, such as a low trial rate hurting more when people also quit sooner. It takes a few seconds and changes nothing about the run.
      </p>
      <Button type="button" size="sm" variant="outline" disabled={!!blocked || s.combinationRunning} title={blocked} onClick={() => wb.runCombination()} className="h-7 justify-self-start px-2 text-[12px]">
        {s.combinationRunning ? <Loader2 className="animate-spin" /> : <Play />} {c ? 'Check again' : 'Check combinations'}
      </Button>
      {blocked && wb.marketChanged && <p className="text-tv-ink-3">{blocked}</p>}
      {c && (
        <div className="grid gap-1" data-testid="combination-result">
          <p className="text-tv-ink">
            {same === c.points
              ? `The action stays “${actionName(r.verdict.action)}” in all ${c.points} settings tried.`
              : `The action stays “${actionName(r.verdict.action)}” in ${same} of ${c.points} settings${other ? ` and is “${actionName(other[0])}” in ${other[1]}` : ''}.`}{' '}
            {depends.length
              ? `${depends.map((x) => TRANSITION_LABEL[x.rate]).join(', ')} ${depends.length === 1 ? 'matters' : 'matter'} more or less depending on where the other rates are, so testing ${depends.length === 1 ? 'it' : 'them'} alone may not settle the call.`
              : 'Each rate moves the result by about the same amount wherever the others are, so the one-at-a-time list above is a fair guide.'}
          </p>
          <table className="w-full text-left" aria-label="Combination check by rate">
            <thead className="text-tv-ink-3">
              <tr>
                <th className="font-medium">Rate</th>
                <th className="text-right font-medium" title="Average size of the change in day-30 active for one step of this rate (μ*)">Typical effect</th>
                <th className="text-right font-medium" title="How much that change varies with the other rates (σ)">Varies by</th>
                <th className="font-medium" />
              </tr>
            </thead>
            <tbody className="num">
              {c.rows.map((x) => (
                <tr key={x.rate} className="border-t border-[#F0F3FA]" data-rate={x.rate}>
                  <td className="font-sans text-tv-ink">{TRANSITION_LABEL[x.rate]}</td>
                  <td className="text-right">{pts(x.muStar)} pts</td>
                  <td className="text-right">{pts(x.sigma)} pts</td>
                  <td className="pl-1.5 font-sans text-[#9A6200]">{x.dependsOnOthers ? 'depends on others' : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-tv-ink-3">One step moves a rate {c.step.toFixed(2)} log-odds. “Depends on others” means its effect varies by at least half its typical size, and the typical size is 1 point or more. {c.paths} paths give a rough screen, not exact shares.</p>
        </div>
      )}
    </section>
  )
}
function Assumptions({ wb }: { wb: Workbench }) {
  const r = wb.s.result
  if (!r) return <Empty text="Run a simulation to see its assumptions." />
  return (
    <div className="grid min-h-0 flex-1 content-start gap-4 overflow-y-auto p-3">
      <RiskRegister result={r} collapseLow />
      <CombinationPanel wb={wb} />
      {/* The full list is reference material, so it starts closed below the ranked risks. */}
      <details className="group rounded-md border border-tv-border bg-white">
        <summary className="flex min-h-8 cursor-pointer items-center gap-1 px-2.5 text-[12px] font-semibold text-tv-ink">
          <ChevronRight className="size-3.5 transition-transform group-open:rotate-90" /> Every number the simulation uses
        </summary>
        <div className="border-t border-tv-border p-2.5">
          <AssumptionsTable config={r.config} />
        </div>
      </details>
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
          <button type="button" className="mt-1 flex min-h-6 items-center gap-1 text-[11px] text-tv-blue hover:underline" onClick={downloadTemplate}>
            <Download className="size-3" /> Download the CSV template
          </button>
          <details className="mt-1.5 text-[11px] text-tv-ink-3">
            <summary className="flex min-h-6 cursor-pointer items-center">What each column means</summary>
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
          <span key={k} className={cn('num rounded-sm px-1.5 py-px text-[11px]', k === 'status' ? 'bg-tv-blue-tint text-tv-blue' : 'bg-tv-panel text-tv-ink-3')}>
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

/* ----------------------------------------------------------------- Run Guide */

export type GuideView = 'plan' | 'try' | 'audit' | 'ask'

/**
 * Run Guide: the verdict on top, then one section at a time. Plan, Try a change, Audit and Ask
 * each did a different job, and stacked in one scroll the chat pushed the rest out of view.
 */
function Guide({ wb, onOpenCustomer, view, onView }: { wb: Workbench; onOpenCustomer: (id: string) => void; view: GuideView; onView: (v: GuideView) => void }) {
  const { s, askGuide } = wb
  const r = s.result
  const [q, setQ] = useState('')
  const endRef = useRef<HTMLDivElement>(null)
  const busy = s.busy === 'guide'
  const aiOn = !!s.apiStatus?.ai
  const cap = s.apiStatus?.guideCap ?? 20
  const left = Math.max(0, cap - s.guideUsed)

  // A question asked from anywhere (a customer card, the Customers ask box, a suggestion) opens Ask,
  // so the answer is in view.
  const prevAsked = useRef(s.guideThread.length)
  useEffect(() => {
    if (s.guideThread.length > prevAsked.current) onView('ask')
    prevAsked.current = s.guideThread.length
  }, [s.guideThread.length, onView])

  useEffect(() => {
    // Braces matter: newer browsers return a Promise from scrollIntoView, and an effect must not return one.
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [s.guideThread.length, busy, view])

  if (!r) return <Empty text="Run a simulation, then ask anything about it." />

  const pl = plan(s.brief, r)
  // The audit belongs to one result; a new run hides the old one.
  const aud = s.audit?.forRun === r ? s.audit : undefined
  const worst = [...r.drivers].sort((a, b) => a.impact - b.impact)[0]
  // Same test as the Customers tab, so the two tabs never disagree about the weakest segment.
  const lowSeg = weakestSegment(r)
  const suggestions = aiOn
    ? [
        `Why “${pl.action}”?`,
        worst ? `How much is ${worst.label} holding it back?` : 'What holds adoption back most?',
        lowSeg ? `Why is ${lowSeg} the weakest segment?` : 'Which segment is weakest?',
        'What should I test first, and what result counts as a pass?',
        'How much should I trust this result?',
        `What happened to ${r.profiles.find((p) => p.log.length > 1)?.id ?? 'P-001'}?`,
      ]
    : ['Why this verdict?', `Day ${r.markers.find((m) => m.kind === 'W')?.day ?? 12}`, `What happened to ${r.profiles.find((p) => p.log.length > 1)?.id ?? 'P-001'}?`, 'Word of mouth']

  const send = (text: string) => {
    if (!text.trim() || busy) return
    void askGuide(text)
    setQ('')
    onView('ask')
  }

  const hasTry = !!(r.changes || r.config.market)
  // A section that doesn't exist for this run falls back to the plan.
  const shown: GuideView = (view === 'try' && !hasTry) || (view === 'audit' && !aiOn) ? 'plan' : view
  const asked = s.guideThread.length

  return (
    <>
      {/* The verdict stays in view whichever section is open. */}
      <div className="shrink-0 border-b border-tv-border px-3 py-2">
        <p className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-tv-blue">
          Your next step · {pl.action} <ActionHelp current={r.verdict.action} />
        </p>
        <p className="text-[13px] font-semibold leading-snug text-tv-ink text-balance" data-testid="next-step-headline">
          {pl.headline}
        </p>
        <p className="mt-0.5 text-[11px] leading-snug text-tv-ink-2">
          Why: about {Math.round(r.final.p50 * 100)} in 100 simulated customers still use it on day 30. {pl.meaning}
        </p>
        <Segmented<GuideView>
          label="Run Guide section"
          value={shown}
          onChange={onView}
          className="mt-2 w-full"
          options={[
            { value: 'plan', label: 'Plan', title: 'The test to run next and what counts as a pass' },
            ...(hasTry ? [{ value: 'try' as const, label: 'Make it a go', title: 'Which single change would help most: price, channel, easier switching, less trust worry or an urgent problem' }] : []),
            ...(aiOn ? [{ value: 'audit' as const, label: aud ? 'Audit ✓' : 'Audit', title: 'An AI review of this run: risks and what to check' }] : []),
            { value: 'ask', label: asked ? `Ask · ${asked}` : 'Ask', title: 'Questions about this run, and to customers from the Customers tab' },
          ]}
        />
      </div>

      {/* Hidden instead of unmounted, so a half-set what-if keeps its choices when you switch away. */}
      <div hidden={shown !== 'plan'} className="min-h-0 flex-1 overflow-y-auto p-3">
        <PlanBody plan={pl} compact />
      </div>

      {hasTry && (
        <div hidden={shown !== 'try'} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
          <GoChanges changes={r.changes} current={r.verdict.action} p50={r.final.p50} band={r.final.p90 - r.final.p10} priority={pl.priority} compact />
          <details className="rounded-md border border-tv-border px-2.5 py-1.5" data-testid="try-details" open={!!s.whatIf || undefined}>
            <summary className="min-h-6 cursor-pointer text-[12px] font-medium text-tv-ink-2">Details: the exact thresholds, and a change partway through</summary>
            <div className="mt-2 space-y-3">
              {r.changes && <ActionChangesBody changes={r.changes} current={r.verdict.action} compact />}
              {r.config.market && (
                <div className={cn(r.changes && 'border-t border-tv-border pt-3')} id="what-if">
                  <WhatIf wb={wb} onOpenCustomer={onOpenCustomer} />
                </div>
              )}
            </div>
          </details>
        </div>
      )}

      {aiOn && (
        <div hidden={shown !== 'audit'} className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
          <AiAudit aiOn={aiOn} busy={s.busy === 'audit'} disabled={!!s.busy || wb.marketChanged} audit={aud} onAsk={() => void wb.fetchAudit()} />
          {wb.marketChanged && <p className="text-[11px] text-tv-ink-3">Run again to audit the current inputs.</p>}
        </div>
      )}

      <div hidden={shown !== 'ask'} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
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
            <p className="max-w-[85%] justify-self-end whitespace-pre-wrap rounded-md bg-tv-blue px-2.5 py-1.5 text-[12px] text-white">
              {m.q}
            </p>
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
                    <span key={`${ref.kind}:${ref.value}`} className="num rounded-sm bg-tv-panel px-1.5 py-0.5 text-[11px] text-tv-ink-2">
                      {ref.kind === 'day' ? `Day ${ref.value}` : ref.value}
                    </span>
                  ))}
                </p>
              )}
              {m.unmatched && m.unmatched.length > 0 && (
                <p className="mt-1 text-[11px] text-tv-down">Not in this run’s data: {m.unmatched.join(', ')}. Check these numbers before using them.</p>
              )}
              <p className="mt-1 text-[11px] text-tv-ink-3">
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
        hidden={shown !== 'ask'}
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
        <p className="num mt-1 flex justify-between text-[11px] text-tv-ink-3">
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

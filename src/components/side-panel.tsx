import { useEffect, useMemo, useRef, useState } from 'react'
import { FileJson, Globe, Loader2, Play, SendHorizontal, ShieldCheck, Upload, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Segmented } from '@/components/segmented'
import { DEPTH_LABEL } from '@/engine/drivers'
import { GroundingError, reduceCustomerJson } from '@/engine/privacy'
import { askRunGuide } from '@/engine/run-guide'
import { buildOntology, ONTOLOGY_LABEL, type OntologyKind } from '@/engine/ontology'
import { BUYER_LABEL, DEFAULT_MARKET, FREQUENCY_LABEL, REFERENCE_PRICE, referencePrice, type Buyer, type Frequency, type MarketInputs } from '@/engine/market'
import { bestPrice } from '@/engine/pricing'
import { plan } from '@/engine/advice'
import { PlanBody } from '@/components/plan-card'
import { EvidencePanel } from '@/components/evidence-panel'
import type { Brief, DepthTier, ProfileRecord, RunMode, State } from '@/engine/types'
import { GUIDE_QUESTION_CHARS, type Workbench } from '@/hooks/use-workbench'
import { cn, pct, signedPct } from '@/lib/utils'

export function SidePanel({ wb, tab, onTab }: { wb: Workbench; tab: string; onTab: (t: string) => void }) {
  return (
    <Tabs value={tab} onValueChange={onTab} className="flex h-full min-h-0 flex-col gap-0">
      <TabsList className="h-10 w-full shrink-0 justify-start gap-4 rounded-none border-b border-tv-border bg-white px-3 py-0">
        {[
          ['idea', 'Idea & Data'],
          ['watch', 'Cohort Watchlist'],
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
      <TabsContent value="idea" className="min-h-0 flex-1 overflow-y-auto">
        <IdeaTab wb={wb} />
      </TabsContent>
      <TabsContent value="watch" className="flex min-h-0 flex-1 flex-col">
        <Watchlist wb={wb} />
      </TabsContent>
      <TabsContent value="guide" className="flex min-h-0 flex-1 flex-col">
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
}: {
  id: keyof Brief
  label: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
  multiline?: boolean
  hint?: string
}) {
  const cls = 'border-tv-border bg-white text-[13px] shadow-none focus-visible:ring-0 focus-visible:border-tv-blue'
  return (
    <div className="grid gap-1">
      <Label htmlFor={id} className="text-[11px] font-medium text-tv-ink-2">
        {label}
      </Label>
      {multiline ? (
        <Textarea id={id} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} rows={2} className={cn(cls, 'min-h-0 resize-none')} />
      ) : (
        <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={cn(cls, 'h-8')} />
      )}
      {hint && <p className="text-[11px] text-tv-ink-3">{hint}</p>}
    </div>
  )
}

function IdeaTab({ wb }: { wb: Workbench }) {
  const { s, set, run } = wb
  const b = s.brief
  const upd = (k: keyof Brief) => (v: string) => set('brief', { ...b, [k]: v })
  const ready = b.ideaName.trim() && b.targetUsers.trim() && b.coreOffer.trim() && b.currentWorkaround.trim()
  const groundingMissing = s.mode === 'customer_data' && !s.grounding
  const aiReady = !!s.apiStatus?.ai
  const aiCap = s.apiStatus?.aiCallCap ?? 100

  return (
    <form
      className="grid gap-4 p-3"
      onSubmit={(e) => {
        e.preventDefault()
        if (ready && !groundingMissing) run({ activeRunId: undefined })
      }}
    >
      <section className="grid gap-2.5">
        <Field id="ideaName" label="Idea name" value={b.ideaName} onChange={upd('ideaName')} placeholder="FixFinder" />
        <Field id="targetUsers" label="Target first users" value={b.targetUsers} onChange={upd('targetUsers')} placeholder="Who you will reach first" />
        <Field id="coreOffer" label="Core offer" value={b.coreOffer} onChange={upd('coreOffer')} placeholder="What it does" multiline />
        <Field
          id="currentWorkaround"
          label="Current workaround"
          value={b.currentWorkaround}
          onChange={upd('currentWorkaround')}
          placeholder="How they solve it today"
          hint="Carried into the suggested real-world tests."
        />
        <Field
          id="region"
          label="Launch region (optional)"
          value={b.region ?? ''}
          onChange={upd('region')}
          placeholder="Global"
          hint={b.region?.trim() ? `Starts in ${b.region.trim()}. Used in the citation search, AI review and report.` : 'Leave empty to treat the idea as global.'}
        />
        <Field id="proposedChange" label="Proposed change (optional)" value={b.proposedChange ?? ''} onChange={upd('proposedChange')} placeholder="Feature diff you are considering" />
      </section>

      <MarketFields wb={wb} market={b.market ?? DEFAULT_MARKET} onChange={(market) => set('brief', { ...b, market })} />

      <Grounding wb={wb} />
      <EvidencePanel wb={wb} />
      <Research wb={wb} />

      <section className="grid gap-2">
        <div className="grid gap-1">
          <span className="text-[11px] font-medium text-tv-ink-2">Run mode</span>
          <Segmented<RunMode>
            label="Run mode"
            value={s.mode}
            onChange={(v) => set('mode', v)}
            className="w-full"
            options={[
              { value: 'rule', label: 'Baseline', title: 'Fixed rules only. Same inputs always give the same result. No AI calls.' },
              {
                value: 'ai',
                label: `AI-Assisted (≤${aiCap})`,
                disabled: !aiReady,
                title: aiReady
                  ? 'Model reviews segment assumptions server-side; capped at 100 calls'
                  : s.apiStatus?.offline
                    ? 'API not reachable. Run `npm run dev` or deploy to Vercel.'
                    : 'Set OPENAI_API_KEY on the server to enable.',
              },
              { value: 'customer_data', label: 'Customer Data' },
            ]}
          />
        </div>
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
        <p className="text-[11px] text-tv-ink-3">
          {DEPTH_LABEL[s.depth]} · {s.profiles} profiles × 30 days × {s.seeds} seeds ·{' '}
          {s.mode === 'ai'
            ? s.aiReview
              ? `AI review applied (${s.aiReview.calls} of ${aiCap} calls); simulation runs locally`
              : 'fetch an AI review first; until then the baseline applies'
            : 'baseline rules, runs locally, zero AI calls'}
        </p>
        {s.mode === 'ai' ? (
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <Button
              type="button"
              disabled={!ready || !!s.busy || s.running}
              onClick={() => void wb.fetchAiReview(4)}
              className="h-9 bg-tv-blue text-[13px] font-semibold hover:bg-tv-blue-hover"
              title="Uses one model call per segment (4 calls), well under the 100-call cap"
            >
              {s.busy === 'ai' && <Loader2 className="animate-spin" />}
              {s.aiReview ? 'Refresh AI review & run' : 'Fetch AI review & run'}
            </Button>
            <Button type="submit" variant="outline" disabled={!ready || s.running} className="h-9 border-tv-border text-[13px] shadow-none">
              <Play className="fill-current" /> Re-run
            </Button>
          </div>
        ) : (
          <Button type="submit" disabled={!ready || groundingMissing || s.running} className="h-9 w-full bg-tv-blue text-[13px] font-semibold hover:bg-tv-blue-hover">
            {s.running ? <Loader2 className="animate-spin" /> : <Play className="fill-current" />}
            {s.running ? `Running ${Math.round(s.progress * 100)}%` : 'Run Simulation'}
          </Button>
        )}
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
        {s.apiError && <p className="text-[11px] text-tv-down">{s.apiError}</p>}
        {!ready && <p className="text-[11px] text-tv-down">Fill in the idea name, target users, core offer and current workaround.</p>}
        {groundingMissing && <p className="text-[11px] text-tv-down">Customer Data mode needs a JSON file above.</p>}
        {s.error && <p className="text-[11px] text-tv-down">{s.error}</p>}
      </section>
    </form>
  )
}

/** The only brief inputs that change the simulation. */
function MarketFields({ market: m, onChange, wb }: { market: MarketInputs; onChange: (m: MarketInputs) => void; wb: Workbench }) {
  const ref = referencePrice(m)
  const pc = wb.s.priceCheck
  // A price check is only shown while it still matches the inputs it was run for.
  const pcFresh = pc && pc.market.buyer === m.buyer && pc.market.frequency === m.frequency && pc.market.trustRisk === m.trustRisk && (pc.market.currentSpend ?? 0) === (m.currentSpend ?? 0)
  const best = pcFresh ? bestPrice(pc.rows) : undefined
  return (
    <section className="grid gap-2.5 rounded-md border border-tv-border bg-white p-2.5">
      <div>
        <span className="text-[12px] font-semibold text-tv-ink">Market inputs</span>
        <p className="text-[11px] text-tv-ink-3">These answers change the simulation. The text fields above do not.</p>
      </div>
      <div className="grid gap-1">
        <span className="text-[11px] font-medium text-tv-ink-2">Who pays</span>
        <Segmented<Buyer>
          label="Who pays"
          value={m.buyer}
          onChange={(buyer) => onChange({ ...m, buyer })}
          className="w-full"
          options={(Object.keys(BUYER_LABEL) as Buyer[]).map((v) => ({ value: v, label: BUYER_LABEL[v] }))}
        />
      </div>
      <div className="grid gap-1">
        <span className="text-[11px] font-medium text-tv-ink-2">How often the problem comes up</span>
        <Segmented<Frequency>
          label="How often the problem comes up"
          value={m.frequency}
          onChange={(frequency) => onChange({ ...m, frequency })}
          className="w-full"
          options={(Object.keys(FREQUENCY_LABEL) as Frequency[]).map((v) => ({ value: v, label: FREQUENCY_LABEL[v] }))}
        />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <MoneyField label="Your price / month (USD)" value={m.pricePerMonth} onCommit={(pricePerMonth) => onChange({ ...m, pricePerMonth })} />
        <MoneyField
          label="They pay today / month (optional)"
          value={m.currentSpend}
          placeholder={`${REFERENCE_PRICE[m.buyer]} (typical)`}
          onCommit={(v) => onChange({ ...m, currentSpend: v > 0 ? v : undefined })}
        />
      </div>
      <label className="flex items-center gap-2 text-[12px] text-tv-ink-2">
        <input type="checkbox" checked={m.trustRisk} onChange={(e) => onChange({ ...m, trustRisk: e.target.checked })} className="size-3.5 accent-[var(--color-tv-blue)]" />
        Handles money, kids, health, home or personal data
      </label>
      <p className="text-[11px] text-tv-ink-3">
        {m.pricePerMonth <= 0
          ? 'Free: nobody can move to paying.'
          : `Price is compared with $${ref}/month${m.currentSpend ? ', what they pay today' : `, a typical ${BUYER_LABEL[m.buyer].toLowerCase()} price`}.`}
      </p>

      <div className="grid gap-1.5 border-t border-tv-border pt-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-tv-ink-2">Not sure on price?</span>
          <Button type="button" variant="outline" size="sm" className="h-7 border-tv-border text-[12px] text-tv-blue shadow-none" onClick={() => wb.checkPrices()}>
            {pcFresh ? 'Re-check prices' : 'Check 7 prices'}
          </Button>
        </div>
        {pcFresh && best ? (
          <>
            <table className="num w-full text-[11px]" aria-label="Price check">
              <thead className="text-tv-ink-3">
                <tr>
                  <th className="text-left font-medium">$/month</th>
                  <th className="text-right font-medium">Paying D30</th>
                  <th className="text-right font-medium">Revenue / 1k people</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {pc.rows.map((row) => {
                  const isBest = row.pricePerMonth === best.pricePerMonth
                  const isMine = row.pricePerMonth === m.pricePerMonth
                  return (
                    <tr key={row.pricePerMonth} className={cn(isBest && 'font-semibold text-tv-blue', !isBest && 'text-tv-ink-2')}>
                      <td className="py-0.5">
                        {row.pricePerMonth}
                        {isMine && <span className="ml-1 font-sans text-[10px] text-tv-ink-3">yours</span>}
                      </td>
                      <td className="text-right">{(row.payingShare * 100).toFixed(1)}%</td>
                      <td className="text-right">${Math.round(row.revenuePer1000).toLocaleString()}</td>
                      <td className="w-12 text-right">
                        {!isMine && (
                          <button type="button" className="font-sans text-[10px] text-tv-blue hover:underline" onClick={() => onChange({ ...m, pricePerMonth: row.pricePerMonth })}>
                            Use
                          </button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <p className="text-[11px] text-tv-ink-3">
              Highest simulated revenue at <span className="font-semibold text-tv-ink">${best.pricePerMonth}/month</span>. This comes from the model's
              hand-set price effect, so treat it as a starting point for a real price test, not a finding.
            </p>
          </>
        ) : (
          <p className="text-[11px] text-tv-ink-3">Runs this setup at 7 monthly prices and compares paying customers and revenue. Runs locally, no AI calls.</p>
        )}
      </div>
    </section>
  )
}

function MoneyField({ label, value, placeholder, onCommit }: { label: string; value?: number; placeholder?: string; onCommit: (v: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const commit = (raw: string) => {
    setDraft(null)
    if (raw.trim() === '') return onCommit(0)
    const v = Number(raw)
    if (Number.isFinite(v)) onCommit(Math.min(100_000, Math.max(0, Math.round(v * 100) / 100)))
  }
  return (
    <label className="grid gap-1">
      <span className="text-[11px] font-medium text-tv-ink-2">{label}</span>
      <Input
        type="number"
        inputMode="decimal"
        min={0}
        step={1}
        value={draft ?? (value || value === 0 ? value : '')}
        placeholder={placeholder}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={(e) => commit(e.target.value)}
        onKeyDown={(e) => {
          // Commit the value instead of submitting the form with the old one.
          if (e.key === 'Enter') {
            e.preventDefault()
            e.currentTarget.blur()
          }
        }}
        className="num h-[30px] border-tv-border px-2 text-[12px] shadow-none focus-visible:border-tv-blue focus-visible:ring-0"
      />
    </label>
  )
}
function NumberField({ label, value, min, max, step = 1, onChange }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const commit = (raw: string) => {
    const n = Math.round(Number(raw) / step) * step
    onChange(Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : value)
    setDraft(null)
  }
  return (
    <label className="grid w-16 gap-1">
      <span className="text-[11px] font-medium text-tv-ink-2">{label}</span>
      <Input
        type="number"
        inputMode="numeric"
        value={draft ?? value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={(e) => commit(e.target.value)}
        className="num h-[30px] border-tv-border px-2 text-[12px] shadow-none focus-visible:ring-0 focus-visible:border-tv-blue"
      />
    </label>
  )
}

function Research({ wb }: { wb: Workbench }) {
  const { s } = wb
  const ready = !!s.apiStatus?.firecrawl
  const ontology = useMemo(() => buildOntology(s.brief, s.citations), [s.brief, s.citations])
  const groups = (Object.keys(ONTOLOGY_LABEL) as OntologyKind[])
    .map((k) => ({ k, items: ontology.items.filter((i) => i.kind === k) }))
    .filter((g) => g.items.length)

  return (
    <section className="rounded-md border border-tv-border bg-white p-2.5">
      <div className="mb-1.5 flex items-center gap-1.5">
        <Globe className="size-3.5 text-tv-blue" />
        <span className="text-[12px] font-semibold text-tv-ink">Market ontology & citations</span>
        <span className="num ml-auto text-[10px] text-tv-ink-3">{s.citations.length}/20</span>
      </div>
      {groups.length ? (
        <dl className="grid gap-1 text-[11px]">
          {groups.map((g) => (
            <div key={g.k} className="grid grid-cols-[6.5rem_1fr] gap-2">
              <dt className="text-tv-ink-3">{ONTOLOGY_LABEL[g.k]}</dt>
              <dd className="flex flex-wrap gap-1">
                {g.items.map((i) => (
                  <span
                    key={i.label}
                    title={i.source === 'citation' ? 'From a citation' : 'From your brief'}
                    className={cn(
                      'rounded-sm px-1.5 py-px',
                      i.source === 'citation' ? 'bg-tv-blue-tint text-tv-blue' : 'bg-tv-panel text-tv-ink-2',
                    )}
                  >
                    {i.label}
                  </span>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="text-[11px] text-tv-ink-3">Competitors, switching costs and trust concerns named in the brief appear here. Shown for context; they do not change results.</p>
      )}
      {s.citations.length > 0 && (
        <ol className="mt-2 grid max-h-36 gap-1 overflow-y-auto border-t border-tv-border pt-2 text-[11px]">
          {s.citations.map((c, i) => (
            <li key={c.url} className="grid grid-cols-[1.25rem_1fr] gap-1">
              <span className="num text-tv-ink-3">[{i + 1}]</span>
              <a href={c.url} target="_blank" rel="noopener noreferrer nofollow" className="truncate text-tv-blue hover:underline" title={c.snippet}>
                {c.title}
              </a>
            </li>
          ))}
        </ol>
      )}
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={!ready || !!s.busy}
        onClick={() => void wb.fetchCitations()}
        title={ready ? 'Search the public web with Firecrawl (server-side)' : 'Set FIRECRAWL_API_KEY on the server to enable'}
        className="mt-2 h-7 w-full border-dashed border-tv-border text-[12px] text-tv-blue shadow-none"
      >
        {s.busy === 'research' ? <Loader2 className="animate-spin" /> : <Globe />}
        {s.citations.length ? 'Refresh public citations' : 'Collect public citations'}
      </Button>
    </section>
  )
}

const SCHEMA = ['status', 'ageBand', 'region', 'activeDaysLast30', 'featuresUsed']

function Grounding({ wb }: { wb: Workbench }) {
  const { s, set } = wb
  const ref = useRef<HTMLInputElement>(null)
  const [err, setErr] = useState<string>()
  const [file, setFile] = useState<string>()
  const g = s.grounding

  const onFile = async (f?: File) => {
    if (!f) return
    setErr(undefined)
    try {
      const report = reduceCustomerJson(await f.text())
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
        <span className="text-[12px] font-semibold text-tv-ink">Customer JSON grounding</span>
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
            10–10,000 rows, under 1 MB. Reduced to grouped counts in your browser. Raw rows are never stored or sent.
          </p>
          <Button type="button" variant="outline" size="sm" className="h-7 w-full border-dashed border-tv-border text-[12px] text-tv-blue shadow-none" onClick={() => ref.current?.click()}>
            <Upload /> Choose JSON file
          </Button>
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
      <input ref={ref} type="file" accept="application/json,.json" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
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

function Watchlist({ wb }: { wb: Workbench }) {
  const r = wb.s.result
  const [sel, setSel] = useState<ProfileRecord>()
  const [filter, setFilter] = useState<'moved' | 'all'>('moved')
  if (!r) return <Empty text="Run a simulation to populate the watchlist." />
  const profiles = r.profiles.filter((p) => filter === 'all' || p.log.length > 0)
  const wom = new Set(r.events.map((e) => e.profileId))

  return (
    <>
      <table className="w-full shrink-0 text-[12px]">
        <thead>
          <tr className="border-b border-tv-border text-[10px] uppercase tracking-wide text-tv-ink-3">
            <th className="px-3 py-1.5 text-left font-medium">Cohort</th>
            <th className="px-2 py-1.5 text-right font-medium">Profiles</th>
            <th className="px-2 py-1.5 text-right font-medium">D30 active</th>
            <th className="px-3 py-1.5 text-right font-medium">Δ</th>
          </tr>
        </thead>
        <tbody>
          {r.cohorts.map((c) => (
            <tr key={c.segment} className="border-b border-[#F0F3FA] hover:bg-white">
              <td className="px-3 py-1.5 font-medium text-tv-ink">{c.segment}</td>
              <td className="num px-2 py-1.5 text-right text-tv-ink-2">{c.profiles}</td>
              <td className="num px-2 py-1.5 text-right text-tv-ink">{pct(c.activeShare)}</td>
              <td className={cn('num px-3 py-1.5 text-right font-medium', c.delta >= 0 ? 'text-tv-up' : 'text-tv-down')}>{signedPct(c.delta)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex shrink-0 items-center justify-between border-b border-tv-border px-3 py-1.5">
        <span className="text-[11px] font-semibold text-tv-ink">Profiles · seed 1</span>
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
      <AskBar wb={wb} />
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
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask Run Guide… e.g. day 12, P-014" disabled={!r} className="h-8 border-tv-border text-[12px] shadow-none focus-visible:ring-0 focus-visible:border-tv-blue" />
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
  const worst = [...r.drivers].sort((a, b) => a.impact - b.impact)[0]
  const lowSeg = [...r.cohorts].sort((a, b) => a.activeShare - b.activeShare)[0]
  const suggestions = aiOn
    ? [
        `Why ${r.verdict.action}?`,
        worst ? `How much is ${worst.label} holding it back?` : 'What holds adoption back most?',
        lowSeg ? `Why is ${lowSeg.segment} the weakest segment?` : 'Which segment is weakest?',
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
          <p className="mt-1.5 text-[12px] text-tv-ink-2">{pl.meaning}</p>
          <div className="mt-2 border-t border-tv-border pt-2">
            <PlanBody plan={pl} compact />
          </div>
        </details>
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

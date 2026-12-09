import { useEffect, useMemo, useRef, useState } from 'react'
import { Loader2, SendHorizontal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Segmented } from '@/components/segmented'
import { describeProfile, findingTags, moveReason, peersAt } from '@/engine/customers'
import type { EnsembleResult, ProfileRecord, State } from '@/engine/types'
import { GUIDE_QUESTION_CHARS, type Workbench } from '@/hooks/use-workbench'
import { cn, pct } from '@/lib/utils'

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

/** A segment is the weakest only when its best seed is below every other segment's worst seed. */
export function weakestSegment(r: EnsembleResult) {
  const sorted = [...r.cohorts].sort((a, b) => a.activeShare - b.activeShare)
  return sorted.length > 1 && sorted[0].high !== undefined && sorted.slice(1).every((c) => sorted[0].high! < c.low!) ? sorted[0].segment : undefined
}

type Filter = 'moved' | 'all' | 'active' | 'stopped'
const ACTIVE: State[] = ['using', 'paying']

function Empty({ text }: { text: string }) {
  return <p className="p-6 text-center text-[12px] text-tv-ink-3">{text}</p>
}

/**
 * Customers: every segment's day-30 range, then each simulated customer from seed 1 with their
 * traits, moves, the contacts behind each move, and a way to ask them about their 30 days.
 */
export function CustomersTab({ wb, onOpenGuide }: { wb: Workbench; onOpenGuide?: () => void }) {
  const r = wb.s.result
  const [sel, setSel] = useState<string>()
  const [filter, setFilter] = useState<Filter>('moved')
  const listRef = useRef<HTMLUListElement>(null)
  const focus = wb.s.focusProfile

  // Another part of the app (a what-if flip, a peer link) can ask to open one customer.
  useEffect(() => {
    if (!focus || !r) return
    setSel(focus)
    if (!r.profiles.find((p) => p.id === focus)?.log.length) setFilter('all')
    wb.focusProfile(undefined)
    requestAnimationFrame(() => listRef.current?.querySelector(`[data-profile="${focus}"]`)?.scrollIntoView({ block: 'nearest' }))
  }, [focus, r, wb])

  const tags = useMemo(() => (r ? findingTags(r) : new Map<string, string[]>()), [r])
  const byId = useMemo(() => new Map((r?.profiles ?? []).map((p) => [p.id, p])), [r])
  if (!r) return <Empty text="Run a simulation to see its customers." />
  const profiles = r.profiles.filter((p) =>
    filter === 'all' ? true : filter === 'moved' ? p.log.length > 0 : filter === 'active' ? ACTIVE.includes(p.final) : p.final === 'stopped' || p.final === 'left',
  )
  const wom = new Set(r.events.map((e) => e.profileId))
  const weakest = weakestSegment(r)
  const open = (id: string) => {
    setSel(id)
    if (!profiles.some((p) => p.id === id)) setFilter('all')
    requestAnimationFrame(() => listRef.current?.querySelector(`[data-profile="${id}"]`)?.scrollIntoView({ block: 'nearest' }))
  }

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
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-1 border-b border-tv-border px-3 py-1.5">
        <span className="text-[11px] font-semibold text-tv-ink">Customers · seed 1{!weakest && r.cohorts.length > 1 ? ' · segment ranges overlap, so none is clearly weakest' : ''}</span>
        <Segmented
          label="Customer filter"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'moved', label: 'Moved', title: 'Customers who changed state at least once' },
            { value: 'active', label: 'Active', title: 'Using or paying on the last day' },
            { value: 'stopped', label: 'Stopped', title: 'Stopped or left by the last day' },
            { value: 'all', label: 'All' },
          ]}
          className="[&_button]:px-2 [&_button]:py-0.5 [&_button]:text-[11px]"
        />
      </div>
      <ul ref={listRef} className="min-h-0 flex-1 overflow-y-auto" aria-label="Customers">
        {profiles.map((p) => (
          <li key={p.id} data-profile={p.id}>
            <button
              type="button"
              aria-expanded={sel === p.id}
              onClick={() => setSel(sel === p.id ? undefined : p.id)}
              className={cn('grid w-full grid-cols-[3.25rem_1fr_auto] items-center gap-2 border-b border-[#F0F3FA] px-3 py-1.5 text-left hover:bg-white', sel === p.id && 'bg-tv-blue-tint hover:bg-tv-blue-tint')}
            >
              <span className="num text-[11px] font-semibold text-tv-ink">{p.id}</span>
              <span className="truncate text-[12px] text-tv-ink-2">
                {p.segment}
                {wom.has(p.id) && <span className="ml-1.5 text-[10px] text-tv-indigo">· peer-influenced</span>}
                {tags.get(p.id)?.map((t) => (
                  <span key={t} className="ml-1.5 text-[10px] text-tv-ink-3" title="Named in a finding in the report">
                    · {t}
                  </span>
                ))}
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
            {sel === p.id && <CustomerCard p={p} byId={byId} wb={wb} onOpen={open} onOpenGuide={onOpenGuide} />}
          </li>
        ))}
        {profiles.length === 0 && <Empty text="No customer in this seed matches this filter." />}
      </ul>
      <AskBar wb={wb} onAsk={(q) => { void wb.askGuide(q); onOpenGuide?.() }} />
    </>
  )
}

function PeerLinks({ ids, onOpen, tone }: { ids: string[]; onOpen: (id: string) => void; tone: 'up' | 'down' }) {
  // A contact drawn twice counts twice, as in the simulation; list it once with ×2.
  const counted = [...ids.reduce((m, id) => m.set(id, (m.get(id) ?? 0) + 1), new Map<string, number>())]
  return (
    <>
      {counted.map(([id, n]) => (
        <button
          key={id}
          type="button"
          onClick={() => onOpen(id)}
          className={cn('num rounded-sm px-1 text-[10px] underline-offset-2 hover:underline', tone === 'up' ? 'text-tv-indigo' : 'text-tv-down')}
          title={`Open ${id}`}
        >
          {id}
          {n > 1 && `×${n}`}
        </button>
      ))}
    </>
  )
}

function CustomerCard({ p, byId, wb, onOpen, onOpenGuide }: { p: ProfileRecord; byId: Map<string, ProfileRecord>; wb: Workbench; onOpen: (id: string) => void; onOpenGuide?: () => void }) {
  return (
    <div className="border-b border-tv-border bg-white px-3 py-2" data-testid="customer-card">
      <p className="mb-1.5 text-[11px] text-tv-ink-2">{describeProfile(p)}</p>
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
        <ol className="grid gap-1">
          {p.log.map((l, i) => {
            const peers = p.contacts ? peersAt(p, l, byId) : undefined
            const pushedUp = l.peers.positive >= 2 && l.to !== 'stopped'
            const pulledOut = l.to === 'stopped' && l.peers.friction >= 2
            return (
              <li key={i} className="grid gap-0.5 text-[11px]">
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="num w-8 text-tv-ink-3">D{String(l.day).padStart(2, '0')}</span>
                  <StateTag state={l.from} />
                  <span className="text-tv-ink-3">→</span>
                  <StateTag state={l.to} />
                  {pushedUp && <span className="text-[10px] text-tv-indigo">{l.peers.positive} active peers</span>}
                  {pulledOut && <span className="text-[10px] text-tv-down">{l.peers.friction} churned peers</span>}
                  {pushedUp && peers && <PeerLinks ids={peers.active} onOpen={onOpen} tone="up" />}
                  {pulledOut && peers && <PeerLinks ids={peers.stopped} onOpen={onOpen} tone="down" />}
                </span>
                <span className="pl-[2.375rem] text-[10px] text-tv-ink-3">{moveReason(p, l)}</span>
              </li>
            )
          })}
        </ol>
      )}
      {p.contacts && (
        <p className="mt-1.5 flex flex-wrap items-center gap-x-1 text-[10px] text-tv-ink-3">
          Contacts: <PeerLinks ids={p.contacts} onOpen={onOpen} tone="up" />
        </p>
      )}
      <AskCustomer p={p} wb={wb} onAsked={onOpenGuide} />
    </div>
  )
}

/** Ask this one customer. The answer opens in the Run Guide thread, marked as fiction. */
function AskCustomer({ p, wb, onAsked }: { p: ProfileRecord; wb: Workbench; onAsked?: () => void }) {
  const [q, setQ] = useState('')
  const busy = wb.s.busy === 'guide'
  const aiOn = !!wb.s.apiStatus?.ai
  const send = (text: string) => {
    if (!text.trim() || busy) return
    void wb.askCustomer(p.id, text)
    setQ('')
    onAsked?.()
  }
  const starters = p.final === 'stopped' || p.final === 'left' ? ['Why did you stop?', 'What would have kept you?'] : ACTIVE.includes(p.final) ? ['Why did you start using it?', 'Would you tell others?'] : ['Why haven’t you tried it?']
  return (
    <form
      className="mt-2 border-t border-tv-border pt-2"
      onSubmit={(e) => {
        e.preventDefault()
        send(q)
      }}
    >
      <div className="mb-1 flex flex-wrap gap-1">
        {aiOn &&
          starters.map((x) => (
            <button key={x} type="button" disabled={busy} onClick={() => send(x)} className="rounded-full border border-tv-border bg-white px-2 py-0.5 text-[10px] text-tv-blue hover:border-tv-blue disabled:opacity-50">
              {x}
            </button>
          ))}
      </div>
      <div className="flex items-center gap-1.5">
        <Input
          value={q}
          maxLength={GUIDE_QUESTION_CHARS}
          onChange={(e) => setQ(e.target.value)}
          placeholder={aiOn ? `Ask ${p.id} about their 30 days…` : `Ask about ${p.id} (exact record, no AI)`}
          aria-label={`Ask ${p.id}`}
          className="h-7 border-tv-border text-[12px] shadow-none focus-visible:border-tv-blue focus-visible:ring-0"
        />
        <Button type="submit" size="icon-sm" disabled={!q.trim() || busy} className="bg-tv-blue hover:bg-tv-blue-hover" aria-label={`Ask ${p.id}`}>
          {busy ? <Loader2 className="animate-spin" /> : <SendHorizontal />}
        </Button>
      </div>
      <p className="mt-1 text-[10px] text-tv-ink-3">
        {aiOn
          ? 'Answers are fiction written from this customer’s record and open in Run Guide. They never change the numbers. Uses a Run Guide question.'
          : 'AI is off, so the answer is this customer’s exact record.'}
      </p>
    </form>
  )
}

function AskBar({ wb, onAsk }: { wb: Workbench; onAsk: (q: string) => void }) {
  const [q, setQ] = useState('')
  const r = wb.s.result
  return (
    <form
      className="shrink-0 border-t border-tv-border bg-white p-2"
      onSubmit={(e) => {
        e.preventDefault()
        if (!r || !q.trim()) return
        onAsk(q)
        setQ('')
      }}
    >
      <div className="flex items-center gap-1.5">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask Run Guide… e.g. day 12, P-014 (answer opens in Run Guide)" disabled={!r} className="h-8 border-tv-border text-[12px] shadow-none focus-visible:ring-0 focus-visible:border-tv-blue" />
        <Button type="submit" size="icon-sm" disabled={!r || !q.trim()} className="bg-tv-blue hover:bg-tv-blue-hover" aria-label="Ask">
          <SendHorizontal />
        </Button>
      </div>
    </form>
  )
}

import { Popover } from 'radix-ui'
import { Info } from 'lucide-react'
import { VERDICT_ORDER, VERDICT_PLAIN, VERDICT_WHEN } from '@/engine/advice'
import type { Verdict } from '@/engine/types'
import { cn } from '@/lib/utils'

/** An "i" button that explains the five actions and the numbers beside them, with this run's action marked. */
export function ActionHelp({ current, className }: { current?: Verdict; className?: string }) {
  return (
    <Popover.Root>
      <Popover.Trigger
        aria-label="What the actions mean"
        className={cn('inline-flex size-6 items-center justify-center rounded-full text-tv-ink-3 hover:bg-tv-panel hover:text-tv-blue focus-visible:outline-2 focus-visible:outline-tv-blue print:hidden', className)}
      >
        <Info className="size-3.5" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          aria-label="What the actions mean"
          align="start"
          sideOffset={6}
          collisionPadding={8}
          className="z-50 max-h-[min(560px,calc(100vh-24px))] w-[min(380px,calc(100vw-16px))] overflow-y-auto rounded-md border border-tv-border bg-white p-3 text-[12px] text-tv-ink-2 shadow-lg"
        >
          <p className="font-semibold text-tv-ink">What the action means</p>
          <p className="mt-0.5 text-[11px] text-tv-ink-3">Every run ends with one of five actions. Each one says what to do next, not whether the idea will succeed.</p>
          <ul className="mt-2 grid gap-1.5">
            {VERDICT_ORDER.map((v) => (
              <li key={v} className={cn('rounded-sm border px-2 py-1.5', v === current ? 'border-tv-blue bg-tv-blue-tint' : 'border-tv-border')}>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-[11px] font-semibold tracking-wide text-tv-blue">{v}</span>
                  {v === current && <span className="rounded-sm bg-tv-blue px-1 text-[10px] text-white">This run</span>}
                </div>
                <p className="text-tv-ink">{VERDICT_PLAIN[v].headline}</p>
                <p className="text-[11px] text-tv-ink-3">Given when: {VERDICT_WHEN[v]}</p>
              </li>
            ))}
          </ul>
          <p className="mt-3 font-semibold text-tv-ink">Reading the numbers</p>
          <dl className="mt-1 grid gap-1 text-[11px]">
            <div>
              <dt className="inline font-semibold text-tv-ink-2">P50 active: </dt>
              <dd className="inline">the middle result. The share of simulated customers still using or paying on day 30.</dd>
            </div>
            <div>
              <dt className="inline font-semibold text-tv-ink-2">P10–P90: </dt>
              <dd className="inline">8 in 10 simulated runs end inside this range. A wide range means the model is unsure.</dd>
            </div>
            <div>
              <dt className="inline font-semibold text-tv-ink-2">Baseline: </dt>
              <dd className="inline">on AI-Assisted runs, the result without the AI review, so you can see what the AI added.</dd>
            </div>
            <div>
              <dt className="inline font-semibold text-tv-ink-2">Brier: </dt>
              <dd className="inline">after you log a real test, how far the prediction was from what happened. 0 is perfect; lower is better.</dd>
            </div>
          </dl>
          <p className="mt-2 border-t border-tv-border pt-2 text-[11px] text-tv-ink-3">These are simulated customers following set rules, not real demand. The 14-day test with real people is what decides.</p>
          <Popover.Arrow className="fill-white" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

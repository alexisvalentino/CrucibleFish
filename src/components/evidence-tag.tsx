import type { EvidenceLabel, Provenance } from '@/engine/assumptions'
import { cn } from '@/lib/utils'

/** Same colours as the Assumptions table, so a label means the same thing everywhere. */
export const SOURCE_TAG: Record<Provenance, string> = {
  assumption: 'bg-[#F0F3FA] text-tv-ink-2',
  input: 'bg-tv-blue-tint text-tv-blue',
  ai: 'bg-[#EEF0FE] text-tv-indigo',
  measured: 'bg-[#E6F4EA] text-tv-up',
}

/** A small label saying what a number rests on, with the detail in a tooltip. */
export function EvidenceTag({ e, className }: { e: EvidenceLabel; className?: string }) {
  return (
    <span
      className={cn('cursor-help whitespace-nowrap rounded-sm px-1 py-px text-[10px] font-medium', SOURCE_TAG[e.source], className)}
      title={e.detail}
      data-testid="evidence-tag"
      data-source={e.source}
    >
      {e.label}
    </span>
  )
}

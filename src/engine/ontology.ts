import type { Brief } from './types'

export type OntologyKind = 'competitor' | 'switchingCost' | 'triggerEvent' | 'trustBlocker'

export interface OntologyItem {
  kind: OntologyKind
  label: string
  /** Where it came from: a brief field or a saved citation. */
  source: 'brief' | 'citation'
  /** Driver ids this item relates to (shown for context only). */
  drivers: string[]
}

export interface MarketOntology {
  items: OntologyItem[]
}

export const ONTOLOGY_LABEL: Record<OntologyKind, string> = {
  competitor: 'Competitors',
  switchingCost: 'Switching costs',
  triggerEvent: 'Trigger events',
  trustBlocker: 'Trust blockers',
}

type Rule = { kind: OntologyKind; re: RegExp; label: (m: RegExpMatchArray) => string; drivers: string[] }

const RULES: Rule[] = [
  // Competitors and incumbent tools named in the workaround or notes
  { kind: 'competitor', re: /\b(facebook|whatsapp|reddit|google|excel|spreadsheets?|notion|craigslist|nextdoor|instagram|tiktok|slack|airtable|quickbooks|rover|wag|uber|amazon|etsy|shopify|linkedin)\b/gi, label: (m) => cap(m[0]), drivers: ['competitor_pressure', 'switching_cost'] },
  { kind: 'competitor', re: /\b(agenc(?:y|ies)|consultants?|freelancers?|incumbents?|existing apps?)\b/gi, label: (m) => cap(m[0]), drivers: ['competitor_pressure'] },
  // Switching costs
  { kind: 'switchingCost', re: /\b(habit|already use|built[- ]in|integrat\w*|migrat\w*|data export|contract|lock[- ]?in|learning curve|set ?up)\b/gi, label: (m) => cap(m[0]), drivers: ['switching_cost', 'onboarding_friction'] },
  { kind: 'switchingCost', re: /\b(asking friends|word of mouth|groups?|manual(?:ly)?|by hand|paper|phone calls?|email threads?)\b/gi, label: (m) => `Familiar workaround: ${m[0].toLowerCase()}`, drivers: ['switching_cost'] },
  // Trigger events
  { kind: 'triggerEvent', re: /\b(first[- ]time|new (?:owner|parent|hire|job|home|business)|moving|move|launch|deadline|tax season|holiday|onboarding|renewal|outage|incident)\b/gi, label: (m) => cap(m[0]), drivers: ['trigger_events', 'workaround_gap'] },
  // Trust blockers
  { kind: 'trustBlocker', re: /\b(vetted|verified|safety|safe|trust\w*|privacy|security|insurance|background check|payments?|money|health|medical|kids?|children|pets?|dogs?|home access|keys)\b/gi, label: (m) => cap(m[0]), drivers: ['trust_blocker'] },
]

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase()

/**
 * Parse the brief (and optional citation snippets) into a typed market ontology.
 * Display only: keyword matches can't tell whether a mention helps or hurts,
 * so they never change simulation results.
 */
export function buildOntology(brief: Brief, citations: Array<{ title: string; snippet: string }> = []): MarketOntology {
  const sources: Array<{ text: string; source: OntologyItem['source'] }> = [
    { text: [brief.currentWorkaround, brief.notes, brief.currentOffering].filter(Boolean).join(' . '), source: 'brief' },
    { text: [brief.targetUsers, brief.coreOffer, brief.proposedChange].filter(Boolean).join(' . '), source: 'brief' },
    ...citations.map((c) => ({ text: `${c.title} . ${c.snippet}`, source: 'citation' as const })),
  ]
  const seen = new Set<string>()
  const items: OntologyItem[] = []
  for (const { text, source } of sources) {
    for (const rule of RULES) {
      for (const m of text.matchAll(rule.re)) {
        const label = rule.label(m)
        const key = `${rule.kind}|${label.toLowerCase()}`
        if (seen.has(key)) continue
        seen.add(key)
        items.push({ kind: rule.kind, label, source, drivers: rule.drivers })
      }
    }
  }

  return { items }
}

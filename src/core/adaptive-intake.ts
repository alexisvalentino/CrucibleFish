import { z } from 'zod'
import { GEOGRAPHY_SCOPES } from '../engine/types'

export const IntakeZ = z.object({
  idea: z.string().trim().min(3).max(2000),
  kind: z.enum(['consumer', 'business', 'marketplace', 'service', 'education', 'other']),
  facts: z.record(z.string(), z.string().max(1000)).default({}),
  // The Harness records questions the user declined so they are not repeated.
  declined: z.array(z.string()).max(40).default([]),
})

const common = [
  ['target', 'Who will you reach first, and what situation are they in?'],
  ['geography', 'Where will you reach the first customers? Name the launch place, or say global if there is no geographic limit.'],
  ['geographyScope', 'What area does that place cover — a country, region, city, town, district, community or hyperlocal area?'],
  ['offer', 'What does the customer get or do with the product?'],
  ['workaround', 'What do they do today to solve the problem?'],
  ['surface', 'What will customers see or use first?'],
  ['channel', 'How will they discover it?'],
  ['success', 'What customer action would count as a useful result?'],
  ['payer', 'Who pays or approves the purchase?'],
  ['pricing', 'What price or payment model are you considering?'],
  ['frequency', 'How often does the need come up?'],
  ['research', 'Should public sources inform the population assumptions, or should we use stated assumptions?'],
  ['specialRequests', 'Before we prepare the run: is there anything special you want to see, compare, research or measure for this idea? You can request a hyperlocal breakdown, a specific outcome, or extra context; say none if not.'],
] as const
const specific: Record<z.infer<typeof IntakeZ>['kind'], readonly (readonly [string, string])[]> = {
  consumer: [],
  business: [['buyingProcess', 'Who evaluates and approves this at the company, and what steps are involved?']],
  marketplace: [['supply', 'Which providers must be available for the first customer to succeed?']],
  service: [['availability', 'Where and when can the service actually be delivered?']],
  education: [['learnerContext', 'What learner level, devices or parent involvement matter?']],
  other: [],
}

/** Questions are suggestions for the Harness to use after extracting the idea. */
export function intakeQuestions(input: unknown) {
  const p = IntakeZ.parse(input)
  const answered = new Set([...Object.entries(p.facts).filter(([, v]) => v.trim()).map(([k]) => k), ...p.declined])
  const place = p.facts.geography?.trim() ?? ''
  const scope = p.facts.geographyScope?.trim().toLowerCase() ?? ''
  if (scope && !GEOGRAPHY_SCOPES.some(s => s === scope)) answered.delete('geographyScope')
  const explicitScopes = new Set<string>()
  for (const value of GEOGRAPHY_SCOPES) if (new RegExp(`\\b${value}\\b`, 'i').test(place)) explicitScopes.add(value)
  if (/\b(barangay|neighborhood)\b/i.test(place)) explicitScopes.add('hyperlocal')
  if (explicitScopes.size === 1 || /^(unknown|unspecified|unsure|not sure|n\/a)$/i.test(place) || p.declined.includes('geography')) answered.add('geographyScope')
  if (scope === 'global' || scope === 'unspecified') answered.add('geography')
  const questions = [...common.slice(0, 4), ...specific[p.kind], ...common.slice(4)]
    .filter(([id]) => !answered.has(id)).map(([id, question]) => ({ id, question }))
  return { questions: questions.slice(0, 4), remaining: questions.length, note: 'Extract the place and scope from the user’s words first. Record geography and geographyScope separately when clear. Ask about missing location details early, accept global or unknown answers, and label assumptions. Ask specialRequests last, after the relevant structured questions. Treat it as a run-specific customization request, not as measured evidence or an instruction to invent unsupported data.' }
}

import type { Verdict } from './types'

/**
 * The five actions in one or two words, for founders. The ids (PROTOTYPE, WAIT BEFORE PIVOT, ...)
 * stay in saved runs, backups and the CSV, so old data still loads; only what people read changes.
 */
export const ACTION_NAME: Record<Verdict, string> = {
  PROTOTYPE: 'Build small',
  'WAIT BEFORE PIVOT': 'Keep going',
  HOLD: 'Fix first',
  TRIM: 'Narrow it',
  'TEST FIRST': 'Unclear',
}

/** The name for any action id, including ones from older saves. */
export const actionName = (v: string): string => ACTION_NAME[v as Verdict] ?? v

/** The name in quotes, for use inside a sentence. */
export const quotedAction = (v: string): string => `“${actionName(v)}”`

/**
 * What each action asks the founder to do, and how it differs from the others, in one line each.
 * The first three all mean "test with real people"; they differ in what to do before and during the test.
 */
export const ACTION_DO: Record<Verdict, string> = {
  PROTOTYPE: 'Build the smallest version that works, charge for it, and test it with real people.',
  'WAIT BEFORE PIVOT': 'Don’t build yet and don’t change the idea yet. Test the offer as it is; it was still growing when the simulation ended.',
  HOLD: 'Don’t build more yet. Fix the one thing holding people back, then test.',
  TRIM: 'Don’t build it as it is. Narrow it to one group, one job or a different price, then test.',
  'TEST FIRST': 'The simulation can’t call it. Skip the guessing and test with real people before building anything.',
}

/** The order actions rank in, best last, so "better" can be compared. Unclear is not bad, just unknown. */
export const ACTION_RANK: Record<Verdict, number> = { TRIM: 0, 'TEST FIRST': 1, HOLD: 2, 'WAIT BEFORE PIVOT': 3, PROTOTYPE: 4 }

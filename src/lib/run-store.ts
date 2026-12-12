import { z } from 'zod'
import type { SavedRun } from '@/engine/types'

/**
 * Storage boundary. The app talks only to this interface so a Supabase-backed
 * implementation (runs table + RLS) can replace localStorage without UI changes.
 */
export interface RunStore {
  list(): Promise<SavedRun[]>
  get(id: string): Promise<SavedRun | undefined>
  save(run: SavedRun): Promise<void>
  remove(id: string): Promise<void>
  /** Replace every saved run, for restoring a backup. */
  replaceAll(runs: SavedRun[]): Promise<void>
}

const KEY = 'cruciblefish.runs.v1'
const MAX_RUNS = 50

export class LocalRunStore implements RunStore {
  private read(): SavedRun[] {
    try {
      const raw = localStorage.getItem(KEY)
      return raw ? (JSON.parse(raw) as SavedRun[]) : []
    } catch {
      return []
    }
  }
  private write(runs: SavedRun[]) {
    localStorage.setItem(KEY, JSON.stringify(runs.slice(0, MAX_RUNS)))
  }
  async list() {
    return this.read()
  }
  async get(id: string) {
    return this.read().find((r) => r.id === id)
  }
  async save(run: SavedRun) {
    // Profile logs are large; keep the first 100 for the inspector.
    const slim: SavedRun = { ...run, result: { ...run.result, profiles: run.result.profiles.slice(0, 100) } }
    const rest = this.read().filter((r) => r.id !== run.id)
    this.write([slim, ...rest])
  }
  async remove(id: string) {
    this.write(this.read().filter((r) => r.id !== id))
  }
  async replaceAll(runs: SavedRun[]) {
    this.write(runs)
  }
}

export const runStore: RunStore = new LocalRunStore()

/**
 * Ask the browser not to clear this site's storage when disk space runs low. Called after the
 * founder saves something worth keeping. Browsers may refuse or decide silently; a backup file is
 * still the only copy that survives clearing browser data. Resolves to whether storage is persistent.
 */
export async function keepStorage(storage: Pick<StorageManager, 'persist' | 'persisted'> | undefined = globalThis.navigator?.storage): Promise<boolean> {
  if (!storage?.persist) return false
  try {
    return (await storage.persisted?.()) || (await storage.persist())
  } catch {
    return false
  }
}

export const newRunId = () =>
  `run_${new Date().toISOString().slice(0, 10).replace(/-/g, '')}_${Math.random().toString(36).slice(2, 8)}`

/** One ID per idea, kept through renames, so its tests stay together. */
export const newExperimentId = () => `exp_${Math.random().toString(36).slice(2, 10)}`

/* ------------------------------------------------------------ Backup / restore */

export const BACKUP_FORMAT = 'cruciblefish.backup.v1'

const BACKUP_AT_KEY = 'cruciblefish.lastBackupAt.v1'

/** When the founder last downloaded a backup in this browser, or undefined if never. */
export function lastBackupAt(): string | undefined {
  try {
    return localStorage.getItem(BACKUP_AT_KEY) ?? undefined
  } catch {
    return undefined
  }
}
export function markBackedUp(at = new Date().toISOString()) {
  try {
    localStorage.setItem(BACKUP_AT_KEY, at)
  } catch {
    // Storage full or blocked: the warning just stays up.
  }
}

/**
 * Logged results that exist only in this browser: every result logged or decided after the last
 * backup. These are the only real evidence in the app, and clearing browser data would lose them.
 */
export function unbackedResults(runs: SavedRun[], backedUpAt: string | undefined): number {
  return runs.reduce((n, r) => {
    const os = r.outcomes ?? (r.outcome ? [r.outcome] : [])
    return n + os.filter((o) => !backedUpAt || o.loggedAt > backedUpAt || (o.decision?.decidedAt ?? '') > backedUpAt).length
  }, 0)
}

/** Everything needed to move saved runs and their logged outcomes to another browser. */
export const backupOf = (runs: SavedRun[]) => JSON.stringify({ format: BACKUP_FORMAT, exportedAt: new Date().toISOString(), runs }, null, 2)

const finite = z.number().refine(Number.isFinite)
const share = finite.refine((v) => v >= 0 && v <= 1)
const Outcome = z.object({
  loggedAt: z.string().max(40),
  quality: z.enum(['measured', 'estimated']).optional(),
  stated: z.boolean().optional(),
  checkIn: z.boolean().optional(),
  progress: z.boolean().optional(),
  grade: z.enum(['GO', 'FIX', 'STOP']).optional(),
  cohort: z.string().max(200),
  offer: z.string().max(200),
  price: z.string().max(60),
  exposed: z.number().int().min(1).max(10_000_000),
  converted: z.number().int().min(0),
  windowDays: z.number().int().min(1).max(90),
  daysSincePublish: z.number().int().min(0).max(100_000).optional(),
  predicted: share,
  brier: finite,
  logLoss: finite,
  covered: z.boolean(),
  priceSurvey: z.object({ responses: z.number().int().min(1).max(100_000), lower: finite, upper: finite, currency: z.string().regex(/^[A-Z]{3}$/).optional() }).optional(),
  decision: z.object({ choice: z.enum(['continue', 'change', 'stop']), note: z.string().max(200).optional(), decidedAt: z.string().max(40) }).optional(),
})

/** Checked shape of a saved run. Only fields the app reads are checked; others pass through. */
const Run = z
  .object({
    id: z.string().regex(/^run_[\w-]{1,40}$/),
    createdAt: z.string().max(40),
    brief: z.object({ ideaName: z.string().max(120), targetUsers: z.string().max(400), coreOffer: z.string().max(800), currentWorkaround: z.string().max(400), experimentId: z.string().regex(/^exp_[a-z0-9]{1,20}$/).optional() }).passthrough(),
    result: z
      .object({
        config: z.object({ mode: z.enum(['rule', 'ai', 'customer_data']), depth: z.union([z.literal(5), z.literal(10), z.literal(15)]), seeds: z.number().int(), profiles: z.number().int(), days: z.number().int() }).passthrough(),
        series: z.array(z.object({ day: z.number().int(), p10: share, p50: share, p90: share }).passthrough()).min(2).max(31),
        final: z.object({ p10: share, p50: share, p90: share }).passthrough(),
        verdict: z.object({ action: z.enum(['WAIT BEFORE PIVOT', 'TEST FIRST', 'PROTOTYPE', 'TRIM', 'HOLD']), reason: z.string().max(600) }),
        drivers: z.array(z.object({ id: z.string(), label: z.string(), impact: finite }).passthrough()).max(15),
        cohorts: z.array(z.object({}).passthrough()).max(8),
        profiles: z.array(z.object({}).passthrough()).max(400),
        events: z.array(z.object({}).passthrough()).max(20_000),
        markers: z.array(z.object({}).passthrough()).max(10),
      })
      .passthrough(),
    outcomes: z.array(Outcome).max(200).optional(),
    outcome: Outcome.optional(),
  })
  .passthrough()

const Backup = z.object({ format: z.literal(BACKUP_FORMAT), runs: z.array(Run).max(MAX_RUNS) })

export class BackupError extends Error {}

/**
 * Read a backup file. Runs already in this browser keep their own copy unless the
 * backup has more logged outcomes for them; nothing is deleted.
 */
export function parseBackup(text: string): SavedRun[] {
  if (text.length > 5_000_000) throw new BackupError('That file is larger than 5 MB.')
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new BackupError('That file is not JSON.')
  }
  const parsed = Backup.safeParse(raw)
  if (!parsed.success) throw new BackupError(`Not a CrucibleFish backup: ${parsed.error.issues[0]?.path.join('.') || 'format'} ${parsed.error.issues[0]?.message ?? ''}`.trim())
  return parsed.data.runs as unknown as SavedRun[]
}

export function mergeRuns(current: SavedRun[], incoming: SavedRun[]): { runs: SavedRun[]; added: number; updated: number } {
  const count = (r: SavedRun) => r.outcomes?.length ?? (r.outcome ? 1 : 0)
  const byId = new Map(current.map((r) => [r.id, r]))
  let added = 0
  let updated = 0
  for (const r of incoming) {
    const have = byId.get(r.id)
    if (!have) {
      byId.set(r.id, r)
      added++
    } else if (count(r) > count(have)) {
      byId.set(r.id, r)
      updated++
    }
  }
  const runs = [...byId.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, MAX_RUNS)
  return { runs, added, updated }
}

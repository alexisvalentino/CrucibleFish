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
}

export const runStore: RunStore = new LocalRunStore()

export const newRunId = () =>
  `run_${new Date().toISOString().slice(0, 10).replace(/-/g, '')}_${Math.random().toString(36).slice(2, 8)}`

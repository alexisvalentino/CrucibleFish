/// <reference lib="webworker" />
import { actionChanges } from './levers'
import { runEnsemble } from './simulate'
import type { EnsembleResult, RunConfig } from './types'

export type WorkerRequest = { id: number; config: RunConfig }
export type WorkerResponse =
  | { id: number; type: 'progress'; done: number; total: number }
  | { id: number; type: 'done'; result: EnsembleResult }
  | { id: number; type: 'error'; message: string }

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const { id, config } = e.data
  const post = (m: WorkerResponse) => (self as unknown as Worker).postMessage(m)
  try {
    const result = runEnsemble(config, (done, total) => post({ id, type: 'progress', done, total }))
    // Uses the full config, including customer priors that the result itself leaves out.
    post({ id, type: 'done', result: { ...result, changes: actionChanges(config, result) } })
  } catch (err) {
    post({ id, type: 'error', message: err instanceof Error ? err.message : String(err) })
  }
}

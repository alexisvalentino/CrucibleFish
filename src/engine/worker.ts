/// <reference lib="webworker" />
import { actionChanges } from './levers'
import { combinationCheck, type CombinationCheck } from './morris'
import { runEnsemble } from './simulate'
import { whatIf, type WhatIfChange, type WhatIfResult } from './whatif'
import type { EnsembleResult, ProfileRecord, RunConfig } from './types'

export type WorkerRequest =
  | { id: number; config: RunConfig }
  /** Seed-paired what-if for the shown run. Never changes that run. */
  | { id: number; config: RunConfig; whatIf: { change: WhatIfChange; fromDay: number; profiles: ProfileRecord[] } }
  /** Morris screening of the hand-set rates for the shown run. Never changes that run. */
  | { id: number; config: RunConfig; combination: { drivers: EnsembleResult['drivers'] } }
export type WorkerResponse =
  | { id: number; type: 'progress'; done: number; total: number }
  | { id: number; type: 'done'; result: EnsembleResult }
  | { id: number; type: 'whatif'; result: WhatIfResult }
  | { id: number; type: 'combination'; result: CombinationCheck }
  | { id: number; type: 'error'; message: string }

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const req = e.data
  const { id, config } = req
  const post = (m: WorkerResponse) => (self as unknown as Worker).postMessage(m)
  try {
    if ('combination' in req) {
      post({ id, type: 'combination', result: combinationCheck(config, req.combination.drivers) })
      return
    }
    if ('whatIf' in req) {
      post({ id, type: 'whatif', result: whatIf(config, { profiles: req.whatIf.profiles }, req.whatIf.change, req.whatIf.fromDay) })
      return
    }
    const result = runEnsemble(config, (done, total) => post({ id, type: 'progress', done, total }))
    // Uses the full config, including customer priors that the result itself leaves out.
    post({ id, type: 'done', result: { ...result, changes: actionChanges(config, result) } })
  } catch (err) {
    post({ id, type: 'error', message: err instanceof Error ? err.message : String(err) })
  }
}

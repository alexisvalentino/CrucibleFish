import { expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { RunService } from '../src/core/service'
import { repeatStudy, studyReport } from '../src/core/adaptive-study'
import { initializeDemos } from './demo-runs'

it('opens both reviewed demos on first launch and respects new runs and deletions', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-demo-'))
  try {
    const runs = path.join(dir, 'runs')
    initializeDemos(dir)
    const svc = new RunService(runs, path.resolve('data/reference/cases.json'))
    const list = svc.list()
    expect(list).toHaveLength(2)
    const [deep, original] = list.map(s => svc.get(s.id)!)
    expect(deep.parent?.id).toBe(original.id)
    expect(deep.reviewDepth).toBe('deep')
    expect(deep.audit?.findings).toHaveLength(8)
    expect(original.audit?.findings).toHaveLength(4)
    for (const run of [deep, original]) {
      expect(run.title).toContain('Demo')
      expect(run.chat).toEqual([])
      expect(run.operationalContext).toBeUndefined()
      expect(run.personas).toHaveLength(100)
      expect(run.founderPlan?.sections).toHaveLength(12)
      expect(run.syntheticComparisons).toHaveLength(1)
      expect(svc.runCompletion(run.id).ready).toBe(true)
      const study = run.adaptiveStudy!
      expect(study.profiles).toHaveLength(400)
      expect(study.journeys).toHaveLength(400)
      expect(studyReport(study).results?.metrics.find(m => m.id === 'resolvedShare')).toMatchObject({ count: 90, denominator: 120 })
      expect(repeatStudy(study).repeatability).toEqual(study.repeatability)
    }
    expect(fs.existsSync(path.join(dir, 'conversation.json'))).toBe(false)
    const personal = svc.create({ title: 'My idea', mode: 'new_startup', brief: { ideaName: 'My idea', targetUsers: 'Owners', coreOffer: 'A different service' }, answers: {}, settings: { seeds: 2, profiles: 10, days: 7 } })
    expect(svc.list()).toHaveLength(3)
    svc.delete(original.id)
    initializeDemos(dir)
    expect(svc.get(original.id)).toBeNull()
    expect(svc.runCompletion(deep.id).ready).toBe(true)
    expect(svc.get(personal.id)?.title).toBe('My idea')
    svc.delete(deep.id); svc.delete(personal.id)
    initializeDemos(dir)
    expect(svc.list()).toEqual([])
  } finally { fs.rmSync(dir, { recursive: true }) }
})

it('leaves existing workspaces alone', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-existing-'))
  try {
    const runs = path.join(dir, 'runs')
    fs.mkdirSync(runs)
    fs.writeFileSync(path.join(runs, 'mine.json'), '{}')
    initializeDemos(dir)
    expect(fs.readdirSync(runs)).toEqual(['mine.json'])
  } finally { fs.rmSync(dir, { recursive: true }) }
})
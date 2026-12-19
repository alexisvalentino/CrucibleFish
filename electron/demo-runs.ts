import fs from 'node:fs'
import path from 'node:path'
import snapshot from '../data/demos/ask-jojo.json'

/** Copy bundled examples once. Ordinary run edits and deletions never touch the fixture. */
export function initializeDemos(dataDir: string) {
  const runs = path.join(dataDir, 'runs')
  const marker = path.join(dataDir, '.demos-initialized')
  if (fs.existsSync(marker)) return
  fs.mkdirSync(runs, { recursive: true })
  if (!fs.readdirSync(runs).length) {
    const { shared, original, deep } = snapshot
    const base = { ...shared, chat: [], notes: [], pinned: [] }
    const id = 'demo-ask-jojo'
    const demos = [
      { ...base, ...original, id, title: 'Ask Jojo (Demo)' },
      { ...base, ...deep, id: 'demo-ask-jojo-deep', title: 'Ask Jojo - Deep review (Demo)', reviewDepth: 'deep',
        parent: { id, changes: 'Same simulated journeys, with a more detailed audit and action plan' } },
    ]
    for (const demo of demos) {
      fs.writeFileSync(path.join(runs, `${demo.id}.json`), JSON.stringify(demo), { flag: 'wx' })
    }
  }
  fs.writeFileSync(marker, '1\n')
}
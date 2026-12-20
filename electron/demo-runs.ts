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
    const { nationwide, enclaves } = snapshot
    const demos = [
      { ...nationwide, id: 'demo-ask-jojo-nationwide', title: 'Ask Jojo - Nationwide Run (Demo)', reviewDepth: 'deep', chat: [], notes: [], pinned: [] },
      { ...enclaves, id: 'demo-ask-jojo-metro-manila-cavite', title: 'Ask Jojo - Affluent Metro Manila & Cavite (Demo)', reviewDepth: 'deep', chat: [], notes: [], pinned: [] },
    ]
    for (const demo of demos) {
      fs.writeFileSync(path.join(runs, `${demo.id}.json`), JSON.stringify(demo), { flag: 'wx' })
    }
  }
  fs.writeFileSync(marker, '1\n')
}
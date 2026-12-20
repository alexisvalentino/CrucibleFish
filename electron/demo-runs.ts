import fs from 'node:fs'
import path from 'node:path'
import snapshot from '../data/demos/rikona.json'

/** Copy the bundled RIKONA example once into an empty workspace. Ordinary run edits and deletions never touch the fixture. */
export function initializeDemos(dataDir: string) {
  const runs = path.join(dataDir, 'runs')
  const marker = path.join(dataDir, '.demos-initialized')
  if (fs.existsSync(marker)) return
  fs.mkdirSync(runs, { recursive: true })
  if (!fs.readdirSync(runs).length) {
    const { rikona } = snapshot
    const demo = { ...rikona, id: 'demo-rikona', title: 'RIKONA (Demo)', reviewDepth: 'deep', chat: [], notes: [], pinned: [] }
    fs.writeFileSync(path.join(runs, `${demo.id}.json`), JSON.stringify(demo), { flag: 'wx' })
  }
  fs.writeFileSync(marker, '1\n')
}
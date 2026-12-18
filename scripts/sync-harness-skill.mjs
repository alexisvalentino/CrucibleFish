import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const source = path.join(root, 'harness-bundle', 'runcrucible', 'SKILL.md')
const destination = path.join(os.homedir(), '.agents', 'skills', 'runcrucible', 'SKILL.md')
fs.mkdirSync(path.dirname(destination), { recursive: true })
fs.copyFileSync(source, destination)
console.log(`Installed runcrucible skill at ${destination}. Start a new Harness chat to load it.`)

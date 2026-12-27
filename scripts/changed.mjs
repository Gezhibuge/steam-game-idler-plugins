// Which plugins to build, as a JSON list for the workflow:
//   node scripts/changed.mjs since <commit>      the ones a pull request changes
//   node scripts/changed.mjs unpublished <index> the ones whose version isn't published yet
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { readEntry } from './lib/entry.mjs'

const [, , mode, value] = process.argv
const idOf = file => /^plugins\/([^/]+)\.json$/.exec(file)?.[1]
let ids
if (mode === 'since') {
  const changed = execFileSync('git', ['diff', '--name-only', '--diff-filter=d', `${value}...HEAD`])
    .toString()
    .split('\n')
  // A change to a plugin kept here counts too, even if its version was forgotten: the check says so.
  const here = changed
    .map(file => /^official\/([^/]+)\//.exec(file)?.[1])
    .filter(id => id && fs.existsSync(`plugins/${id}.json`))
  ids = [...new Set([...changed.map(idOf).filter(Boolean), ...here])]
} else {
  const published = fs.existsSync(value) ? JSON.parse(fs.readFileSync(value, 'utf8')).plugins : []
  ids = fs
    .readdirSync('plugins')
    .map(name => idOf(`plugins/${name}`))
    .filter(Boolean)
    .filter(id => published.find(plugin => plugin.id === id)?.version !== readEntry(id).version)
}
console.log(JSON.stringify(ids))

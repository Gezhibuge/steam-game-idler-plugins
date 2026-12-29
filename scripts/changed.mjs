// Which plugins to build, as a JSON list for the workflow:
//   node scripts/changed.mjs since <commit>      the ones a pull request changes
//   node scripts/changed.mjs unpublished <folder> the ones whose version isn't published yet
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { readEntry } from './lib/entry.mjs'
import { readList } from './lib/list.mjs'
import { isTranslation } from './lib/locales.mjs'

const [, , mode, value] = process.argv
const idOf = file => /^plugins\/([^/]+)\.json$/.exec(file)?.[1]
let ids
if (mode === 'since') {
  const changed = execFileSync('git', ['diff', '--name-only', '--diff-filter=d', `${value}...HEAD`])
    .toString()
    .split('\n')
  const misplaced = changed.find(file => file.startsWith('plugins/') && !idOf(file))
  if (misplaced) throw new Error(`${misplaced} has to be named plugins/<id>.json.`)
  // A change to a plugin kept here counts too, even if its version was forgotten: the check says so.
  // Not its translations: those are collected for the next version (locales.mjs checks them).
  const here = changed
    .filter(file => !isTranslation(file))
    .map(file => /^official\/([^/]+)\//.exec(file)?.[1])
    .filter(id => id && fs.existsSync(`plugins/${id}.json`))
  ids = [...new Set([...changed.map(idOf).filter(Boolean), ...here])]
} else {
  const published = readList(value)
  ids = fs
    .readdirSync('plugins')
    .map(name => idOf(`plugins/${name}`))
    .filter(Boolean)
    .filter(id => published.find(plugin => plugin.id === id)?.version !== readEntry(id).version)
}
console.log(JSON.stringify(ids))

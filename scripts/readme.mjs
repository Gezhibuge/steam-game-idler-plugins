// Writes the list of plugins into the README: node scripts/readme.mjs <folder with the published list>
import fs from 'node:fs'
import { readList } from './lib/list.mjs'
import { withPlugins } from './lib/readme.mjs'

const list = readList(process.argv[2])
if (list.length === 0) throw new Error('there is no published list in that folder.')
fs.writeFileSync('README.md', withPlugins(fs.readFileSync('README.md', 'utf8'), list))
console.log(`listed ${list.length} plugins`)

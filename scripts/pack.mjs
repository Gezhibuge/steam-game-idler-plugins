// Packs a plugin's folder for trying in a development build of SGI:
//   node scripts/pack.mjs <folder> <file.sgi>
import fs from 'node:fs'
import { packLocales } from './lib/locales.mjs'
import { findProblems } from './lib/manifest.mjs'
import { packFolder } from './lib/pack.mjs'
import { writeZip } from './lib/zip.mjs'

const [, , folder, output] = process.argv
const files = packLocales(await packFolder(folder))
const problems = findProblems(files, { isOurs: true })
if (problems.length > 0) {
  console.error(`Fix these first:\n${problems.map(problem => `- ${problem}`).join('\n')}`)
  process.exit(1)
}
fs.writeFileSync(output, writeZip({ 'plugin.zip': writeZip(files) }))
console.log(
  `${output} is ready. It isn't signed, so only a development build of SGI will install it.`,
)

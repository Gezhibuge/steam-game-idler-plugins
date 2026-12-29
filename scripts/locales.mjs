// The translation files of SGI's own plugins:
//   node scripts/locales.mjs          adds new texts to every file, and takes out ones that are gone
//   node scripts/locales.mjs check    says what's wrong with them, in a pull request next to the line
import fs from 'node:fs'
import path from 'node:path'
import { fillFile, hasLocales, LANGUAGES, problemsIn, progressOf, textsOf } from './lib/locales.mjs'
import { readFolder } from './lib/pack.mjs'

const isCheck = process.argv[2] === 'check'
let hasProblems = false
// A name or a text in a file can come from a stranger, and these would end the message or start another.
const escape = text => text.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')
const complain = (file, line, problem) => {
  hasProblems = true
  console.log(
    process.env.GITHUB_ACTIONS
      ? `::error file=${escape(file).replace(/[:,]/g, '')},line=${line}::${escape(problem)}`
      : `${file}:${line} ${problem}`,
  )
}

for (const id of fs.readdirSync('official')) {
  const folder = `official/${id}`
  const files = readFolder(folder, /^(screenshots|\..*)$/)
  if (!hasLocales(files)) continue
  const texts = textsOf(files)
  if (!isCheck) {
    for (const language of Object.keys(LANGUAGES)) {
      const file = path.join(folder, 'locales', `${language}.json`)
      const known = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}
      fs.writeFileSync(file, fillFile(texts, language, known))
    }
  }
  const progress = []
  for (const name of fs.readdirSync(path.join(folder, 'locales'))) {
    if (name === 'index.js') continue
    const file = `${folder}/locales/${name}`
    const [, language] = /^(.+)\.json$/.exec(name) ?? []
    if (!language) {
      complain(file, 1, 'Only the .json files that are already here can be changed.')
      continue
    }
    const contents = fs.readFileSync(file, 'utf8')
    const problems = problemsIn(texts, language, contents)
    for (const { line, problem } of problems) complain(file, line, problem)
    if (problems.length > 0) continue
    const { done, total } = progressOf(texts, JSON.parse(contents))
    if (done > 0) progress.push(`${language} ${Math.floor((done / total) * 100)}%`)
  }
  console.log(`${id}: ${texts.size} texts. ${progress.join(', ') || 'Nothing translated yet'}`)
}
if (hasProblems) process.exitCode = 1

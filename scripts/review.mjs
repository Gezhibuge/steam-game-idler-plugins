// Checks a built plugin and writes what a reviewer needs to know:
//   node scripts/review.mjs <id> <folder with plugin.zip> [folder with the published list]
//
// Runs in a job of its own, because the build before it may have run the developer's code. It reads
// the source again itself, and never runs any of it.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fetchSource, readEntry, sourceLink } from './lib/entry.mjs'
import { readList } from './lib/list.mjs'
import { compareVersions, findProblems, screenshotsIn, riskOf } from './lib/manifest.mjs'
import { readZip } from './lib/zip.mjs'

const [, , id, built, publishedIn] = process.argv
const entry = readEntry(id)
const zip = fs.readFileSync(path.join(built, 'plugin.zip'))
const files = readZip(zip)
const problems = findProblems(files)
const manifest = files['manifest.json'] ? JSON.parse(files['manifest.json']) : {}
const published = readList(publishedIn).find(plugin => plugin.id === id)

if (manifest.id !== id)
  problems.push(`the manifest's id is "${manifest.id}" but the file is plugins/${id}.json.`)
if (manifest.version !== entry.version)
  problems.push(
    `the manifest says ${manifest.version} but plugins/${id}.json says ${entry.version}.`,
  )
if (published && compareVersions(entry.version, published.version) <= 0)
  problems.push(
    `${entry.version} isn't newer than ${published.version}, which is already published.`,
  )

const work = fs.mkdtempSync(path.join(fs.realpathSync(process.env.RUNNER_TEMP ?? '.'), 'review-'))
const { top, commit } = fetchSource(entry, path.join(work, 'source'))
const screenshots = fs.existsSync(path.join(top, 'screenshots'))
  ? screenshotsIn(fs.readdirSync(path.join(top, 'screenshots')))
  : []
if ((manifest.pages ?? []).length > 0 && screenshots.length === 0)
  problems.push('a plugin with a page needs 1 to 5 screenshots of it, in a "screenshots" folder.')
if (screenshots.length > 5) problems.push('a plugin can have up to 5 screenshots.')
for (const name of screenshots)
  if (fs.statSync(path.join(top, 'screenshots', name)).size > 10 * 1024 * 1024)
    problems.push(`screenshots/${name} is larger than 10 MB.`)

// Things worth a look, not proof of anything.
const LOOK_FOR = [
  [/\beval\s*\(|\bnew\s+Function\b/, 'runs text as code'],
  [/\\x[0-9a-f]{2}(\\x[0-9a-f]{2}){15}|_0x[0-9a-f]{4,}/i, 'looks obfuscated'],
  [/[A-Za-z0-9+/]{2000,}={0,2}/, 'has a long encoded block'],
  [
    /shared_secret|identity_secret|AddAuthenticator|steamLoginSecure/i,
    'mentions Steam sign-in secrets',
  ],
  [/type=["']?password|\bpassword\b/i, 'mentions passwords'],
  [/coinhive|cryptonight|stratum\+tcp|\bminer\b/i, 'may be mining'],
  [
    /google-analytics|googletagmanager|mixpanel|segment\.(io|com)|posthog|sentry\.io/i,
    'may be tracking',
  ],
  [/doubleclick\.net|adsbygoogle|adnxs|popads/i, 'may show ads'],
]
const notes = []
const hosts = new Set()
if (zip.length > 10 * 1024 * 1024) notes.push('It is larger than 10 MB. Make sure it needs to be')
if (manifest.permissions?.includes('features-start')) {
  notes.push(
    "**It can start SGI's own features.** Only approve it if it does so when the user asks, never by itself",
  )
}
for (const [name, contents] of Object.entries(files)) {
  if (!/\.(m?js|html|css|json)$/.test(name)) continue
  const text = contents.toString('utf8')
  for (const [pattern, meaning] of LOOK_FOR)
    if (pattern.test(text)) notes.push(`\`${name}\` ${meaning}`)
  for (const [, host] of text.matchAll(/(?:https?|wss?):\/\/([a-z0-9.-]+\.[a-z]{2,})/gi))
    hosts.add(host.toLowerCase())
}

const permissions = manifest.permissions ?? []
const submitter = process.env.PR_AUTHOR
const owner = entry.repo.split('/')[3]
const hasBuild = fs.existsSync(path.join(top, 'package.json'))
const old = new Set(published?.permissions ?? [])
const mark = { normal: '⚪', risky: '🟠', dangerous: '🔴' }
const report = [
  `# ${problems.length > 0 ? '❌' : '✅'} ${manifest.name ?? id} ${entry.version}`,
  `By ${manifest.author ?? 'unknown'}. ${published ? `Update from ${published.version}.` : '**New plugin.**'} [Source at this version](${sourceLink(entry, commit)})`,
  published && published.repo !== entry.repo
    ? `\n> ⚠️ **The repository changed** from ${published.repo}. Make sure this is really the same developer.`
    : '',
  published?.commit && !entry.inHere && published.repo === entry.repo
    ? `\n[Everything that changed since ${published.version}](${entry.repo}/compare/${published.commit}...${commit})`
    : '',
  submitter && submitter.toLowerCase() !== owner.toLowerCase()
    ? `\n> ⚠️ **Sent by ${submitter}, but the repository belongs to ${owner}.** Fine for an organisation or a helper, but check.`
    : '',
  hasBuild
    ? '\n> This one has a build. What users get comes out of it, so read the build scripts and dependencies as well as the code.'
    : '',
  problems.length > 0
    ? `\n## Has to be fixed\n${problems.map(problem => `- ${problem}`).join('\n')}`
    : '',
  `\n## Permissions\n${permissions.length > 0 ? permissions.map(permission => `- ${mark[riskOf(permission)] ?? '❓'} \`${permission}\`${published && !old.has(permission) ? ' **new**' : ''}`).join('\n') : 'None.'}`,
  `\n## Worth a look\n${notes.length > 0 ? notes.map(note => `- ${note}`).join('\n') : 'Nothing stood out. Read the code anyway.'}`,
  hosts.size > 0
    ? `\nSites mentioned: ${[...hosts]
        .sort()
        .map(host => `\`${host}\``)
        .join(', ')}`
    : '',
  `\n## Files\n${Object.entries(files)
    .map(([name, contents]) => `- \`${name}\` ${(contents.length / 1024).toFixed(1)} KB`)
    .join('\n')}`,
  `\nplugin.zip is ${(zip.length / 1024).toFixed(1)} KB, sha256 \`${createHash('sha256').update(zip).digest('hex')}\``,
]
  .filter(Boolean)
  .join('\n')

console.log(report)
if (process.env.GITHUB_STEP_SUMMARY)
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${report}\n\n`)
process.exitCode = problems.length > 0 ? 1 : 0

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
import { compareVersions, findProblems, isOurName, riskOf, screenshotsIn } from './lib/manifest.mjs'
import { describe } from './lib/report.mjs'
import { readZip } from './lib/zip.mjs'

const [, , id, built, publishedIn] = process.argv

// For the check's own page, and for the comment on the pull request (comment.mjs).
const finish = report => {
  const text = describe({ id, ...report })
  console.log(text)
  if (process.env.GITHUB_STEP_SUMMARY)
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n\n`)
  if (process.env.REPORT_TO)
    fs.writeFileSync(process.env.REPORT_TO, JSON.stringify({ id, ...report }))
  process.exit(report.problems.length > 0 ? 1 : 0)
}
const buildProblem = path.join(built, 'problem.txt')
if (fs.existsSync(buildProblem)) finish({ problems: [fs.readFileSync(buildProblem, 'utf8')] })

const entry = readEntry(id)
const zip = fs.readFileSync(path.join(built, 'plugin.zip'))
const files = readZip(zip)
const problems = findProblems(files, { isOurs: entry.inHere })
const manifest = files['manifest.json'] ? JSON.parse(files['manifest.json']) : {}
const published = readList(publishedIn).find(plugin => plugin.id === id)

if (manifest.id !== id)
  problems.push(`the manifest's id is "${manifest.id}" but the file is plugins/${id}.json.`)
if (manifest.version !== entry.version)
  problems.push(
    `the manifest says ${manifest.version} but plugins/${id}.json says ${entry.version}.`,
  )
// Left from the starter projects.
for (const [field, text] of [
  ['id', 'my-plugin'],
  ['name', 'My Plugin'],
  ['author', 'Your name'],
  ['description', "Shows the games you've played the most."],
])
  if (manifest[field] === text) problems.push(`the manifest's "${field}" is still "${text}".`)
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

// SGI sends people there with their problems, so they don't end up in SGI's own issues.
const about = await fetch(
  entry.repo.replace('https://github.com/', 'https://api.github.com/repos/'),
  {
    headers: process.env.GH_TOKEN ? { authorization: `Bearer ${process.env.GH_TOKEN}` } : {},
  },
)
  .then(response => (response.ok ? response.json() : null))
  .catch(() => null)
if (about?.has_issues === false)
  problems.push("issues are turned off in the plugin's repository. Turn them on under Settings.")

// The name people see in a Discord status is the application's, and Discord tells it to anyone. The
// developer can still change it afterwards, so this only catches what's wrong now.
const discordApp = manifest.discordAppId
  ? await fetch(`https://discord.com/api/v10/applications/${manifest.discordAppId}/rpc`)
      .then(async response => {
        if (response.status === 404) return { missing: true }
        return response.ok ? { name: (await response.json()).name } : null
      })
      .catch(() => null)
  : undefined
if (discordApp?.missing)
  problems.push(`Discord has no application with the "discordAppId" ${manifest.discordAppId}.`)
if (discordApp?.name && !entry.inHere && isOurName(discordApp.name))
  problems.push(
    `the Discord application is called "${discordApp.name}". Give it your plugin's name, so it doesn't look like it's made by SGI.`,
  )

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
if (manifest.pro) notes.push(`Only for people with PRO (${manifest.pro})`)
if (!about)
  notes.push("GitHub didn't say whether the repository's issues are on. Check it yourself")
if (about?.archived) notes.push('The repository is archived, so nobody can report problems there')
const translatedNames = Object.entries(manifest.translations ?? {}).filter(([, text]) => text?.name)
if (translatedNames.length > 0)
  notes.push(
    `In other languages it's called ${translatedNames.map(([language, { name }]) => `"${name}" (${language})`).join(', ')}. Make sure none of them passes it off as someone else's`,
  )
if (discordApp?.name)
  notes.push(
    `Its Discord status is shown as "${discordApp.name}". Make sure neither that nor its text and pictures pass it off as someone else's`,
  )
if (discordApp === null)
  notes.push("Discord didn't say what its application is called. Check it yourself")
const hosts = new Set()
if (zip.length > 10 * 1024 * 1024) notes.push('It is larger than 10 MB. Make sure it needs to be')
if (manifest.permissions?.includes('features-start')) {
  notes.push(
    "It can start SGI's own features. Only approve it if it does so when the user asks, never by itself",
  )
}
// Each is harmless enough by itself, which is all the levels look at.
const PRIVATE = {
  clipboard: 'the clipboard, which can hold a password',
  'steam-web-read': "the user's private Steam pages",
}
const seen = Object.keys(PRIVATE).filter(name => manifest.permissions?.includes(name))
if (seen.length > 0 && manifest.permissions.some(name => name.startsWith('net:')))
  notes.push(
    `It can read ${seen.map(name => PRIVATE[name]).join(' and ')}, and send it to a website. Check exactly what it sends`,
  )
if (manifest.permissions?.includes('steam-game-servers'))
  notes.push(
    "It can talk to games' servers, which includes deleting and crafting items. Check every message it sends",
  )
for (const [name, contents] of Object.entries(files)) {
  if (!/\.(m?js|html|css|json)$/.test(name)) continue
  const text = contents.toString('utf8')
  for (const [pattern, meaning] of LOOK_FOR)
    if (pattern.test(text)) notes.push(`${name} ${meaning}`)
  for (const [, host] of text.matchAll(/(?:https?|wss?):\/\/([a-z0-9.-]+\.[a-z]{2,})/gi))
    hosts.add(host.toLowerCase())
}

const permissions = manifest.permissions ?? []
const submitter = process.env.PR_AUTHOR
const owner = entry.repo.split('/')[3]
const hasBuild = fs.existsSync(path.join(top, 'package.json'))
const old = new Set(published?.permissions ?? [])
const isUpdate = published && !entry.inHere && published.repo === entry.repo && published.commit
const warnings = []
if (published && published.repo !== entry.repo)
  warnings.push(
    `The repository changed from ${published.repo}. Make sure this is really the same developer.`,
  )
if (submitter && submitter.toLowerCase() !== owner.toLowerCase())
  warnings.push(
    `Sent by ${submitter}, but the repository belongs to ${owner}. Fine for an organisation or a helper, but check.`,
  )
if (published && !published.pro && manifest.pro)
  warnings.push(
    `This was for everyone and would now need PRO (${manifest.pro}). People without it keep the version they have, but can't update.`,
  )
if (hasBuild)
  warnings.push(
    'This one has a build. What users get comes out of it, so read the build scripts and dependencies as well as the code.',
  )

finish({
  name: manifest.name,
  version: entry.version,
  author: manifest.author,
  problems,
  updateFrom: published?.version ?? null,
  source: sourceLink(entry, commit),
  changes: isUpdate ? `${entry.repo}/compare/${published.commit}...${commit}` : null,
  warnings,
  permissions: permissions.map(name => ({
    name,
    risk: riskOf(name),
    isNew: Boolean(published) && !old.has(name),
  })),
  notes,
  hosts: [...hosts].sort(),
  files: Object.entries(files).map(([name, contents]) => ({ name, size: contents.length })),
  size: zip.length,
  sha256: createHash('sha256').update(zip).digest('hex'),
})

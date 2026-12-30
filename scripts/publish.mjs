// Signs built plugins and updates the list SGI reads:
//   node scripts/publish.mjs <folder of builds> <folder with the published list> <output folder>
//
// The only script that sees the signing key (SIGNING_KEY). It never runs anything of a plugin's, and
// checks each one again first, since the build it came from isn't trusted.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fetchSource, HERE, readEntry, sourceLink } from './lib/entry.mjs'
import { readList, writeList } from './lib/list.mjs'
import { compareVersions, findProblems } from './lib/manifest.mjs'
import { publicKeyOf, sign, verify } from './lib/minisign.mjs'
import { changesFor, olderChanges, readFolder } from './lib/pack.mjs'
import { readZip, writeZip } from './lib/zip.mjs'

const [, , builds, previous, output] = process.argv
const key = process.env.SIGNING_KEY
if (!key) throw new Error("SIGNING_KEY is missing. Add it to the repository's secrets.")
const publicKey = publicKeyOf(key)
let list = readList(previous, publicKey)
const releases = `${HERE}/releases/download`
const releasesTo = path.join(output, 'releases')
fs.mkdirSync(releasesTo, { recursive: true })

// One that was removed from this repository leaves the list. Copies already installed keep working;
// stopping those is what revoking is for.
list = list.filter(({ id }) => fs.existsSync(`plugins/${path.basename(id)}.json`))

// Without a changelog, what the list said about the version before is kept.
function olderIn(folder, { version, source }, old) {
  const found = olderChanges(version, folder)
  if (found) {
    const { older, file } = found
    return { older, changelog: file && `${source.replace('/tree/', '/blob/')}/${file}` }
  }
  const before = old?.changes ? [{ version: old.version, changes: old.changes }] : []
  return { older: [...before, ...(old?.older ?? [])].slice(0, 5), changelog: null }
}

for (const id of fs.existsSync(builds) ? fs.readdirSync(builds) : []) {
  const entry = readEntry(id)
  // Written out again, so what's signed is exactly the files that were checked and nothing else that
  // could be hidden in a zip.
  const files = readZip(fs.readFileSync(path.join(builds, id, 'plugin.zip')))
  const inner = writeZip(files)
  const problems = findProblems(files, { isOurs: entry.inHere })
  const manifest = JSON.parse(files['manifest.json'] ?? '{}')
  if (manifest.id !== id || manifest.version !== entry.version)
    problems.push("its id or version isn't the approved one.")
  const old = list.find(plugin => plugin.id === id)
  if (old && compareVersions(entry.version, old.version) <= 0)
    problems.push(`${old.version} is already published.`)
  if (problems.length > 0) throw new Error(`${id} can't be published:\n${problems.join('\n')}`)

  const signature = sign(inner, key, `${id} ${entry.version}`)
  if (!verify(inner, signature, publicKey))
    throw new Error(`the signature for ${id} doesn't check out.`)
  const sgi = writeZip({ 'plugin.zip': inner, 'plugin.zip.sig': Buffer.from(signature) })

  const tag = `${id}-${entry.version}`
  const folder = path.join(releasesTo, tag)
  fs.mkdirSync(folder)
  fs.writeFileSync(path.join(folder, `${tag}.sgi`), sgi)

  // The approved source is kept too, so it can still be read if the developer's repository goes away.
  // That's the whole repository, also for a plugin in a subfolder, whose build can use files outside it.
  // Everything but git's own folder: `git archive` would let the repository choose what to leave out.
  const work = fs.mkdtempSync(path.join(fs.realpathSync(process.env.RUNNER_TEMP ?? '.'), 'source-'))
  const checkout = path.join(work, 'source')
  const { top, commit } = fetchSource(entry, checkout)
  if (manifest.source !== sourceLink(entry, commit))
    throw new Error(`${id} was built from something else.`)
  const source = readFolder(entry.inHere ? top : checkout, /^\.git$/)
  fs.writeFileSync(path.join(folder, `${tag}-source.zip`), writeZip(source))

  const screenshots = []
  for (const number of [1, 2, 3, 4, 5]) {
    const file = path.join(builds, id, 'screenshots', `${number}.webp`)
    if (!fs.existsSync(file)) break
    const bytes = fs.readFileSync(file)
    if (bytes.toString('latin1', 0, 4) !== 'RIFF' || bytes.toString('latin1', 8, 12) !== 'WEBP')
      throw new Error(`screenshot ${number} of ${id} isn't a WebP image.`)
    screenshots.push(`${tag}-screenshot-${number}.webp`)
    fs.writeFileSync(path.join(folder, screenshots.at(-1)), bytes)
  }

  const iconFile = manifest.icon.symbol ?? manifest.icon.image
  const iconType = {
    svg: 'image/svg+xml',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
  }[iconFile.split('.').pop().toLowerCase()]
  const now = new Date().toISOString()
  const listed = {
    id,
    name: manifest.name,
    author: manifest.author,
    description: manifest.description,
    changes: manifest.changes ?? changesFor(entry.version, top),
    ...olderIn(top, { version: entry.version, source: sourceLink(entry, commit) }, old),
    version: entry.version,
    minAppVersion: manifest.minAppVersion ?? null,
    pro: manifest.pro ?? null,
    permissions: manifest.permissions ?? [],
    icon: manifest.icon,
    iconUrl: `data:${iconType};base64,${files[iconFile].toString('base64')}`,
    official: entry.inHere,
    repo: entry.repo,
    commit,
    source: sourceLink(entry, commit),
    download: `${releases}/${tag}/${tag}.sgi`,
    sha256: createHash('sha256').update(sgi).digest('hex'),
    size: sgi.length,
    // The rest of the translations are only needed once it's installed.
    translations: Object.fromEntries(
      Object.entries(manifest.translations ?? {})
        .filter(([, text]) => text.name || text.description)
        .map(([language, { name, description }]) => [language, { name, description }]),
    ),
    screenshots: screenshots.map(name => `${releases}/${tag}/${name}`),
    added: old?.added ?? now,
    updated: now,
  }
  list = [...list.filter(plugin => plugin.id !== id), listed]
  fs.writeFileSync(
    path.join(folder, 'notes.md'),
    `${manifest.description}\n\nBy ${manifest.author}. [Source](${listed.source})\n\nInstall it from the Plugins page in Steam Game Idler, or download the \`.sgi\` file and use Install from file.\n`,
  )
  console.log(`signed ${tag}`)
}

// Ours are in this repository, so correcting their changelog doesn't take a new version.
list = list.map(plugin =>
  plugin.official
    ? { ...plugin, ...olderIn(`official/${plugin.id}`, plugin, { older: plugin.older }) }
    : plugin,
)

writeList(path.join(output, 'list'), list, key)

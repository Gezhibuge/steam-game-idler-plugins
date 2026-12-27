// Signs built plugins and updates the list SGI reads:
//   node scripts/publish.mjs <folder of builds> <folder with the published index> <output folder>
//
// The only script that sees the signing key (SIGNING_KEY). It never runs anything of a plugin's, and
// checks each one again first, since the build it came from isn't trusted.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fetchSource, HERE, readEntry, sourceLink } from './lib/entry.mjs'
import { compareVersions, findProblems } from './lib/manifest.mjs'
import { publicKeyOf, sign, verify } from './lib/minisign.mjs'
import { readFolder } from './lib/pack.mjs'
import { readZip, writeZip } from './lib/zip.mjs'

const [, , builds, previous, output] = process.argv
const key = process.env.SIGNING_KEY
if (!key) throw new Error("SIGNING_KEY is missing. Add it to the repository's secrets.")
const publicKey = publicKeyOf(key)
const indexFile = path.join(previous, 'index.json')
let index = { format: 1, plugins: [] }
if (fs.existsSync(indexFile)) {
  // Signing it again would make someone else's change to it look approved.
  const bytes = fs.readFileSync(indexFile)
  if (!verify(bytes, fs.readFileSync(`${indexFile}.sig`, 'utf8'), publicKey))
    throw new Error("the published list wasn't signed with this key.")
  index = JSON.parse(bytes)
}
const releases = `${HERE}/releases/download`
const releasesTo = path.join(output, 'releases')
fs.mkdirSync(releasesTo, { recursive: true })
fs.mkdirSync(path.join(output, 'list'), { recursive: true })

// One that was removed from this repository leaves the list. Copies already installed keep working;
// stopping those is what revoking is for.
index.plugins = index.plugins.filter(({ id }) => fs.existsSync(`plugins/${path.basename(id)}.json`))

for (const id of fs.existsSync(builds) ? fs.readdirSync(builds) : []) {
  const entry = readEntry(id)
  // Written out again, so what's signed is exactly the files that were checked and nothing else that
  // could be hidden in a zip.
  const files = readZip(fs.readFileSync(path.join(builds, id, 'plugin.zip')))
  const inner = writeZip(files)
  const problems = findProblems(files)
  const manifest = JSON.parse(files['manifest.json'] ?? '{}')
  if (manifest.id !== id || manifest.version !== entry.version)
    problems.push("its id or version isn't the approved one.")
  const old = index.plugins.find(plugin => plugin.id === id)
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
  // Everything but git's own folder: `git archive` would let the repository choose what to leave out.
  const work = fs.mkdtempSync(path.join(fs.realpathSync(process.env.RUNNER_TEMP ?? '.'), 'source-'))
  const { top, commit } = fetchSource(entry, path.join(work, 'source'))
  if (manifest.source !== sourceLink(entry, commit))
    throw new Error(`${id} was built from something else.`)
  fs.writeFileSync(path.join(folder, `${tag}-source.zip`), writeZip(readFolder(top, /^\.git$/)))

  const photos = []
  for (const number of [1, 2, 3, 4, 5]) {
    const file = path.join(builds, id, 'photos', `${number}.webp`)
    if (!fs.existsSync(file)) break
    const bytes = fs.readFileSync(file)
    if (bytes.toString('latin1', 0, 4) !== 'RIFF' || bytes.toString('latin1', 8, 12) !== 'WEBP')
      throw new Error(`photo ${number} of ${id} isn't a WebP image.`)
    photos.push(`${tag}-photo-${number}.webp`)
    fs.writeFileSync(path.join(folder, photos.at(-1)), bytes)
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
    version: entry.version,
    minAppVersion: manifest.minAppVersion ?? null,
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
    photos: photos.map(name => `${releases}/${tag}/${name}`),
    added: old?.added ?? now,
    updated: now,
  }
  index.plugins = [...index.plugins.filter(plugin => plugin.id !== id), listed]
  fs.writeFileSync(
    path.join(folder, 'notes.md'),
    `${manifest.description}\n\nBy ${manifest.author}. [Source](${listed.source})\n\nInstall it from the Plugins page in Steam Game Idler, or download the \`.sgi\` file and use Install from file.\n`,
  )
  console.log(`signed ${tag}`)
}

index.plugins.sort((a, b) => (a.id < b.id ? -1 : 1))
const list = Buffer.from(JSON.stringify(index, null, 1))
fs.writeFileSync(path.join(output, 'list', 'index.json'), list)
fs.writeFileSync(path.join(output, 'list', 'index.json.sig'), sign(list, key, 'plugin list'))

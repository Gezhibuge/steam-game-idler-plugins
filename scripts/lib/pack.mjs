// Turns a plugin's folder into the files that go in it.
import fs from 'node:fs'
import path from 'node:path'
import { compareVersions } from './manifest.mjs'

// The version is fixed so an icon can't change after a plugin is approved.
const TABLER = 'https://cdn.jsdelivr.net/npm/@tabler/icons@3.35.0/icons/outline'
const LEFT_OUT =
  /^(node_modules|screenshots|package(-lock)?\.json|pnpm-lock\.yaml|[jt]sconfig\.json|.*\.(md|sgi|d\.ts)|LICEN[CS]E.*|\..*)$/i

export function readFolder(folder, leaveOut, prefix = '') {
  const files = {}
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    if (!prefix && leaveOut.test(entry.name)) continue
    const full = path.join(folder, entry.name)
    if (entry.isSymbolicLink())
      throw new Error(`${prefix}${entry.name} is a link, which a plugin can't have.`)
    if (entry.isDirectory())
      Object.assign(files, readFolder(full, leaveOut, `${prefix}${entry.name}/`))
    else files[prefix + entry.name] = fs.readFileSync(full)
  }
  return files
}

const changelogIn = folder => fs.readdirSync(folder).find(name => /^changelog\.md$/i.test(name))
const levelOf = line => /^#+(?=\s)/.exec(line)?.[0].length ?? 0
/** The version a heading is about. */
const versionIn = line => (levelOf(line) > 0 ? line.match(/\d+\.\d+\.\d+/)?.[0] : undefined)

// The part of a CHANGELOG.md about one version: everything under a heading with that version in it,
// like "## 1.2.0" or "## [1.2.0] - 2027-01-05", up to the next heading of the same size.
export function changesFor(version, folder, longest = 5000) {
  const file = changelogIn(folder)
  if (!file) return null
  const lines = fs.readFileSync(path.join(folder, file), 'utf8').split(/\r?\n/)
  const start = lines.findIndex(line => versionIn(line) === version)
  if (start < 0) return null
  const rest = lines.slice(start + 1)
  const end = rest.findIndex(line => levelOf(line) > 0 && levelOf(line) <= levelOf(lines[start]))
  const text = (end < 0 ? rest : rest.slice(0, end)).join('\n').trim()
  return text.length > longest ? `${text.slice(0, longest)}...` : text || null
}

// What the versions before this one changed, newest first. Everyone's SGI downloads the list these go
// in, so it's only a few and not too much of each. `file` is the changelog's name if there's more in it.
const OLDER = 5
const OLDER_LENGTH = 1000
export function olderChanges(version, folder) {
  const file = changelogIn(folder)
  if (!file) return null
  const lines = fs.readFileSync(path.join(folder, file), 'utf8').split(/\r?\n/)
  const versions = [...new Set(lines.map(versionIn).filter(Boolean))]
    .filter(each => compareVersions(each, version) < 0)
    .sort((a, b) => compareVersions(b, a))
  const all = versions
    .map(each => ({ version: each, changes: changesFor(each, folder, OLDER_LENGTH) }))
    .filter(({ changes }) => changes)
  const isCut = all.some(({ changes }) => changes.length > OLDER_LENGTH)
  return { older: all.slice(0, OLDER), file: all.length > OLDER || isCut ? file : null }
}

export async function packFolder(folder) {
  const files = readFolder(folder, LEFT_OUT)
  if (!files['manifest.json']) return files
  const manifest = JSON.parse(files['manifest.json'])
  // `{ "tabler": "message-circle", "color": "#2f6fc4" }` saves a developer drawing an icon.
  const name = manifest.icon?.tabler
  if (name) {
    if (!/^[a-z0-9-]+$/.test(name)) throw new Error(`"${name}" isn't a Tabler icon name.`)
    const response = await fetch(`${TABLER}/${name}.svg`)
    if (!response.ok)
      throw new Error(`Tabler has no icon called "${name}". See https://tabler.io/icons`)
    files['icon.svg'] = Buffer.from(await response.text())
    manifest.icon = { symbol: 'icon.svg', color: manifest.icon.color }
    files['manifest.json'] = Buffer.from(JSON.stringify(manifest, null, 2))
  }
  return files
}

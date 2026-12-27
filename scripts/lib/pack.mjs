// Turns a plugin's folder into the files that go in it.
import fs from 'node:fs'
import path from 'node:path'

// The version is fixed so an icon can't change after a plugin is approved.
const TABLER = 'https://cdn.jsdelivr.net/npm/@tabler/icons@3.35.0/icons/outline'
const LEFT_OUT =
  /^(node_modules|photos|package(-lock)?\.json|pnpm-lock\.yaml|[jt]sconfig\.json|.*\.(md|sgi|d\.ts)|LICEN[CS]E.*|\..*)$/i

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

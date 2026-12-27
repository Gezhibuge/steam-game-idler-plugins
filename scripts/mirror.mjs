// Copies the published list and every file it points at to R2, where SGI looks when GitHub can't be
// reached: node scripts/mirror.mjs <folder with the published list>
//
// SGI checks the signatures itself, so nothing here has to be trusted. Needs CLOUDFLARE_API_TOKEN,
// CLOUDFLARE_ACCOUNT_ID, and GH_TOKEN to read the releases.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { HERE } from './lib/entry.mjs'
import { readList } from './lib/list.mjs'

// Both have to match src-tauri/src/plugins/catalog.rs in SGI.
const PUBLIC = 'https://cdn-steamgameidler.com/plugins/'
const BUCKET = 'steam-game-idler/plugins/'
const RELEASES = `${HERE}/releases/download/`
const TYPES = { '.webp': 'image/webp', '.json': 'application/json' }

const folder = process.argv[2]
if (!process.env.CLOUDFLARE_API_TOKEN) {
  console.log('::warning::Nothing was copied to R2, because CLOUDFLARE_API_TOKEN is missing.')
  process.exit()
}

const upload = (file, key, cache) =>
  execFileSync(
    'npx',
    [
      '--yes',
      'wrangler@4',
      'r2',
      'object',
      'put',
      BUCKET + key,
      `--file=${file}`,
      `--content-type=${TYPES[path.extname(key)] ?? 'application/octet-stream'}`,
      `--cache-control=${cache}`,
      '--remote',
    ],
    { stdio: 'inherit' },
  )

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'mirror-'))
const files = readList(folder)
  .flatMap(({ download, screenshots }) => [download, ...screenshots])
  .map(url => url.slice(RELEASES.length))
for (const key of files) {
  const { ok } = await fetch(PUBLIC + key, { method: 'HEAD' })
  if (ok) continue
  const [tag, name] = key.split('/')
  execFileSync('gh', ['release', 'download', tag, '--pattern', name, '--dir', work, '--clobber'], {
    stdio: 'inherit',
  })
  // A release's files never change, so they can be kept for good.
  upload(path.join(work, name), key, 'public, max-age=31536000, immutable')
}
// Last, so it never points at a file that isn't there yet.
upload(path.join(folder, 'list.json'), 'list.json', 'no-store')
console.log(`R2 has the list and its ${files.length} files.`)

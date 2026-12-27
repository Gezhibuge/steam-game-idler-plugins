// The published list, `list.json`: { "plugins": "<the list, as JSON text>", "signature": "..." }
//
// One file rather than a list and a signature next to it, because GitHub caches each file on its
// own: right after publishing, SGI could get the new list with the old signature.
import fs from 'node:fs'
import path from 'node:path'
import { sign, verify } from './minisign.mjs'

const fileIn = folder => path.join(folder, 'list.json')

// Pass the key wherever the result ends up signed again. Otherwise someone else's change to the list
// would come out looking approved.
export function readList(folder, publicKey) {
  if (!folder || !fs.existsSync(fileIn(folder))) return []
  const { plugins, signature } = JSON.parse(fs.readFileSync(fileIn(folder), 'utf8'))
  if (publicKey && !verify(Buffer.from(plugins), signature, publicKey)) {
    throw new Error("the published list wasn't signed with this key.")
  }
  return JSON.parse(plugins)
}

export function writeList(folder, list, privateKey) {
  const plugins = JSON.stringify([...list].sort((a, b) => (a.id < b.id ? -1 : 1)))
  const signature = sign(Buffer.from(plugins), privateKey, 'plugin list')
  fs.mkdirSync(folder, { recursive: true })
  fs.writeFileSync(fileIn(folder), JSON.stringify({ plugins, signature }))
}

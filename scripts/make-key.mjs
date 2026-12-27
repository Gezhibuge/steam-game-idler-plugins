// Makes the signing key, once: node scripts/make-key.mjs <file to save the private key in>
//
// The private half is only written to that file, never shown. Whoever has it can sign anything as
// approved, and if it's lost nothing new can be signed for the versions of SGI already out there.
import fs from 'node:fs'
import path from 'node:path'
import { makeKeyPair } from './lib/minisign.mjs'

const file = process.argv[2]
if (!file) throw new Error('say where to save it: node scripts/make-key.mjs <file>')
const inRepo =
  !path.relative(process.cwd(), path.resolve(file)).startsWith('..') &&
  !path.isAbsolute(path.relative(process.cwd(), path.resolve(file)))
if (inRepo) throw new Error('save it outside this repository, so it can never be committed.')
const { privateKey, publicKey } = makeKeyPair()
// 'wx' refuses to replace a file, so an existing key can't be overwritten by running this twice.
fs.writeFileSync(file, privateKey, { flag: 'wx', mode: 0o600 })
console.log(
  `Private key saved to ${path.resolve(file)}\nBack it up somewhere safe, then add it to GitHub. Don't show it to anyone.\n\nPublic key, which is fine to share:\n${publicKey}`,
)

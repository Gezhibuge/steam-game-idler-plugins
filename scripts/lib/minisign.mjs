// Signs in the minisign format, which is what SGI checks. Written out here rather than taken from a
// package, because this is the one place that ever holds the private key.
//
// The private key is `base64(8-byte id + 32-byte seed)`, on one line.
import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  randomBytes,
  sign as signEd25519,
  verify as verifyEd25519,
} from 'node:crypto'

const PRIVATE_HEADER = Buffer.from('302e020100300506032b657004220420', 'hex')
const PUBLIC_HEADER = Buffer.from('302a300506032b6570032100', 'hex')
const digest = bytes => createHash('blake2b512').update(bytes).digest()

function parsePrivateKey(text) {
  const bytes = Buffer.from(text.trim(), 'base64')
  if (bytes.length !== 40) throw new Error("the signing key isn't valid")
  const key = createPrivateKey({
    key: Buffer.concat([PRIVATE_HEADER, bytes.subarray(8)]),
    format: 'der',
    type: 'pkcs8',
  })
  return { id: bytes.subarray(0, 8), key }
}

const publicBytes = key =>
  createPublicKey(key).export({ format: 'der', type: 'spki' }).subarray(-32)
const publicText = (id, key) => Buffer.concat([Buffer.from('Ed'), id, key]).toString('base64')

export function makeKeyPair() {
  const { privateKey } = generateKeyPairSync('ed25519')
  const id = randomBytes(8)
  const seed = privateKey.export({ format: 'der', type: 'pkcs8' }).subarray(-32)
  return {
    privateKey: Buffer.concat([id, seed]).toString('base64'),
    publicKey: publicText(id, publicBytes(privateKey)),
  }
}

export function publicKeyOf(privateKey) {
  const { id, key } = parsePrivateKey(privateKey)
  return publicText(id, publicBytes(key))
}

export function sign(bytes, privateKey, comment) {
  const { id, key } = parsePrivateKey(privateKey)
  const signature = signEd25519(null, digest(bytes), key)
  const whole = signEd25519(null, Buffer.concat([signature, Buffer.from(comment)]), key)
  return [
    'untrusted comment: signature for a Steam Game Idler plugin',
    Buffer.concat([Buffer.from('ED'), id, signature]).toString('base64'),
    `trusted comment: ${comment}`,
    whole.toString('base64'),
    '',
  ].join('\n')
}

export function verify(bytes, signatureText, publicKey) {
  const [, first, comment, second] = signatureText.split('\n')
  const signature = Buffer.from(first ?? '', 'base64')
  const known = Buffer.from(publicKey, 'base64')
  if (signature.length !== 74 || known.length !== 42) return false
  if (signature.toString('latin1', 0, 2) !== 'ED') return false
  if (!signature.subarray(2, 10).equals(known.subarray(2, 10))) return false
  const key = createPublicKey({
    key: Buffer.concat([PUBLIC_HEADER, known.subarray(10)]),
    format: 'der',
    type: 'spki',
  })
  const text = (comment ?? '').replace(/^trusted comment: /, '')
  return (
    verifyEd25519(null, digest(bytes), key, signature.subarray(10)) &&
    verifyEd25519(
      null,
      Buffer.concat([signature.subarray(10), Buffer.from(text)]),
      key,
      Buffer.from(second ?? '', 'base64'),
    )
  )
}

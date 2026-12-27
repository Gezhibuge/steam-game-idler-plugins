import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { changesFor } from './lib/pack.mjs'
import { HERE, parseEntry } from './lib/entry.mjs'
import { compareVersions, findProblems, isSafePath, riskOf } from './lib/manifest.mjs'
import { makeKeyPair, publicKeyOf, sign, verify } from './lib/minisign.mjs'
import { readZip, writeZip } from './lib/zip.mjs'

const files = (changes = {}) => ({
  'icon.svg': Buffer.from('<svg/>'),
  'background.js': Buffer.from('1'),
  'manifest.json': Buffer.from(
    JSON.stringify({
      id: 'steam-chat',
      name: 'Steam Chat',
      version: '1.0.0',
      author: 'Someone',
      description: 'Chat with friends.',
      icon: { symbol: 'icon.svg', color: '#2f6fc4' },
      background: 'background.js',
      permissions: ['steam:FriendMessages'],
      ...changes,
    }),
  ),
})

test('a zip comes back as it went in, and is the same every time', () => {
  const input = {
    'b.txt': Buffer.from('b'.repeat(5000)),
    'a/c.txt': Buffer.from('c'),
    'empty.txt': Buffer.alloc(0),
  }
  const zip = writeZip(input)
  assert.deepEqual(readZip(zip), { ...input })
  assert.deepEqual(writeZip(Object.fromEntries(Object.entries(input).reverse())), zip)
  assert.throws(() => readZip(zip, { maxBytes: 100 }))
})

test('a signature only fits its own file, comment and key', () => {
  const { privateKey, publicKey } = makeKeyPair()
  assert.equal(publicKeyOf(privateKey), publicKey)
  const bytes = Buffer.from('plugin')
  const signature = sign(bytes, privateKey, 'steam-chat 1.0.0')
  assert.ok(verify(bytes, signature, publicKey))
  assert.ok(!verify(Buffer.from('other'), signature, publicKey))
  assert.ok(!verify(bytes, signature.replace('1.0.0', '1.0.1'), publicKey))
  assert.ok(!verify(bytes, signature, makeKeyPair().publicKey))
})

test('a good manifest has no problems', () => assert.deepEqual(findProblems(files()), []))

test('bad manifests are caught', () => {
  for (const change of [
    { id: '../evil' },
    { id: 'a--b' },
    { name: 'evil\u202etxt' },
    { version: '1.0' },
    { background: 'missing.js' },
    { permissions: ['everything'] },
    { permissions: ['steam:TwoFactor'] },
    { permissions: ['net:https://example.com'] },
    { pages: [{ id: 'settings', title: 'S', file: 'icon.svg' }] },
    { settings: [{ key: 'a', title: 'A', type: 'number', default: 0, min: 1 }] },
    { icon: { symbol: 'icon.svg', color: 'red' } },
  ]) {
    assert.notDeepEqual(findProblems(files(change)), [], JSON.stringify(change))
  }
  assert.notDeepEqual(findProblems({ ...files(), '../evil.js': Buffer.from('') }), [])
})

test('permissions are rated the way SGI rates them', () => {
  assert.equal(riskOf('net:*.example.com'), 'normal')
  assert.equal(riskOf('steam:Player'), 'normal')
  assert.equal(riskOf('steam:Player:write'), 'risky')
  assert.equal(riskOf('steam:Econ:write'), null)
  assert.equal(riskOf('steam:Econ'), 'risky')
  assert.equal(riskOf('steam:*'), 'risky')
  assert.equal(riskOf('steam-guard'), 'dangerous')
  assert.equal(riskOf('toString'), null)
})

test('paths that leave the plugin are refused', () => {
  for (const path of [
    '',
    '/a',
    'a/../b',
    'a//b',
    'C:/x',
    '.hidden',
    'nul',
    'ui/CON.html',
    'a b',
    'name.',
  ])
    assert.ok(!isSafePath(path), path)
  assert.ok(isSafePath('ui/assets/index-Ab_1.js'))
})

test('the changelog gives only the part about one version', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'changelog-'))
  fs.writeFileSync(
    path.join(folder, 'CHANGELOG.md'),
    '# Changelog\n\n## [1.10.0] - 2027-01-05\n### New\n- A\n\n## 1.1.0\n- B\n\n## 1.0.0\nFirst\n',
  )
  assert.equal(changesFor('1.10.0', folder), '### New\n- A')
  assert.equal(changesFor('1.1.0', folder), '- B')
  assert.equal(changesFor('1.0.0', folder), 'First')
  assert.equal(changesFor('2.0.0', folder), null)
  fs.rmSync(folder, { recursive: true })
})

test('every starter has the same types', () => {
  const types = fs.readFileSync('starters/javascript/sgi.d.ts', 'utf8')
  for (const starter of ['react', 'vue']) {
    assert.equal(fs.readFileSync(`starters/${starter}/src/sgi.d.ts`, 'utf8'), types, starter)
  }
})

test('versions compare as numbers', () => assert.ok(compareVersions('1.10.0', '1.9.0') > 0))

test('only a full commit of a GitHub repository is accepted', () => {
  const entry = {
    repo: 'https://github.com/someone/plugin',
    commit: 'a'.repeat(40),
    version: '1.0.0',
  }
  const parse = change => parseEntry('steam-chat', JSON.stringify({ ...entry, ...change }))
  assert.equal(parse({}).inHere, false)
  for (const change of [
    { repo: 'https://example.com/a/b' },
    { repo: 'https://github.com/a/b/../c' },
    { repo: '--upload-pack=evil' },
    { commit: 'main' },
    { commit: undefined },
    { path: '../..' },
    { version: 'latest' },
    { extra: true },
    { repo: HERE },
  ]) {
    assert.throws(() => parse(change), undefined, JSON.stringify(change))
  }
})

import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { commentFor } from './lib/comment.mjs'
import { changesFor, olderChanges } from './lib/pack.mjs'
import { HERE, parseEntry } from './lib/entry.mjs'
import { compareVersions, findProblems, isSafePath, riskOf } from './lib/manifest.mjs'
import { makeKeyPair, publicKeyOf, sign, verify } from './lib/minisign.mjs'
import { withPlugins } from './lib/readme.mjs'
import { describe, plain } from './lib/report.mjs'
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

test('only a plugin made by SGI can be for PRO, on a plan there is', () => {
  const problems = (pro, isOurs) => findProblems(files({ pro }), { isOurs }).length
  assert.equal(problems('casual', true), 0)
  assert.equal(problems('gamer', true), 0)
  assert.equal(problems(null, false), 0)
  assert.notEqual(problems('platinum', true), 0)
  assert.notEqual(problems('gamer', false), 0)
})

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
    { permissions: ['net:api.steamgameidler.com'] },
    { translations: { German: {} } },
    { translations: { de: { pages: { chat: 'x'.repeat(25) } } } },
    { translations: { de: null } },
    { pro: 'gamer' },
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
  assert.deepEqual(olderChanges('1.10.0', folder), {
    older: [
      { version: '1.1.0', changes: '- B' },
      { version: '1.0.0', changes: 'First' },
    ],
    file: null,
  })
  assert.deepEqual(olderChanges('1.0.0', folder), { older: [], file: null })
  const many = Array.from({ length: 9 }, (_, i) => `## 1.${i}.0\n- ${i}\n`).join('\n')
  fs.writeFileSync(path.join(folder, 'CHANGELOG.md'), many)
  const { older, file } = olderChanges('1.8.0', folder)
  assert.deepEqual(
    older.map(({ version }) => version),
    ['1.7.0', '1.6.0', '1.5.0', '1.4.0', '1.3.0'],
  )
  assert.equal(file, 'CHANGELOG.md')
  fs.writeFileSync(path.join(folder, 'CHANGELOG.md'), `## 1.0.0\n${'long '.repeat(500)}`)
  assert.equal(olderChanges('1.1.0', folder).older[0].changes.length, 1003)
  assert.equal(olderChanges('1.1.0', folder).file, 'CHANGELOG.md')
  fs.rmSync(path.join(folder, 'CHANGELOG.md'))
  assert.equal(olderChanges('1.1.0', folder), null)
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

test('the list in the README', () => {
  const plugin = (id, changes) => ({
    id,
    name: id,
    author: 'Someone',
    description: 'Does a thing.',
    official: false,
    source: `https://github.com/someone/${id}/tree/abc`,
    ...changes,
  })
  const markers = fs.readFileSync('README.md', 'utf8').match(/<!-- plugins:\w+.*?-->/g)
  const readme = `# Top\n\n${markers[0]}\nold\n${markers[1]}\n\nBottom\n`
  const mine = plugin('steam-chat', { name: 'Steam Chat', official: true })

  const first = withPlugins(readme, [mine])
  assert.match(
    first,
    /^\| \*\*\[Steam&nbsp;Chat\]\(\.\/official\/steam-chat\)\*\* \| Does a thing \|$/m,
  )
  assert.match(first, /Nothing here yet/)
  assert.ok(first.startsWith('# Top\n') && first.endsWith('\n\nBottom\n') && !first.includes('old'))
  assert.equal(withPlugins(first, [mine]), first, 'doing it again changes nothing')

  const both = withPlugins(readme, [plugin('zeta'), plugin('alpha'), mine])
  assert.ok(both.indexOf('[alpha]') < both.indexOf('[zeta]'))
  assert.match(
    both,
    /^\| \*\*\[alpha\]\(https:\/\/github\.com\/someone\/alpha\/tree\/abc\)\*\* \| Does a thing \| Someone \|$/m,
  )
  assert.doesNotMatch(both, /Nothing here yet/)

  const windows = withPlugins(readme.replaceAll('\n', '\r\n'), [mine])
  assert.doesNotMatch(windows, /[^\r]\n/)
  assert.throws(() => withPlugins('no markers', [mine]))
})

test('a plugin only gets plain text into the README', () => {
  const markers = fs.readFileSync('README.md', 'utf8').match(/<!-- plugins:\w+.*?-->/g)
  const nasty = '](https://evil.example) <img src=x> ![a](b) | x |\n# Big\n<!-- plugins:end -->'
  const list = withPlugins(markers.join('\n'), [
    {
      id: 'abc',
      name: nasty,
      author: nasty,
      description: nasty,
      official: false,
      source: 'https://github.com/a/b',
    },
  ])
  const line = list.split('\n').find(line => line.startsWith('| **'))
  assert.equal(line.match(/\]\(/g).length, 1)
  assert.doesNotMatch(line, /[<>!]/)
  assert.equal(line.match(/\|/g).length, 4, 'three cells, whatever is in them')
  assert.equal(list.split(markers[1]).length, 2)
})

test('translations can leave things out', () => {
  const translations = {
    de: { settings: { a: { description: 'b' } } },
    'pt-BR': { description: 'c' },
  }
  assert.deepEqual(findProblems(files({ translations })), [])
})

test('a comment says what to fix', () => {
  const runUrl = 'https://github.com/x/y/actions/runs/1'
  const report = { id: 'steam-chat', name: 'Steam Chat', version: '1.0.0', problems: [] }
  const one = { files: ['plugins/steam-chat.json'], reports: [report], passed: true, runUrl }
  assert.match(commentFor(one), /checks passed/)
  const failed = { ...one, passed: false, reports: [{ ...report, problems: ['icon is missing.'] }] }
  assert.match(commentFor(failed), /❌ Steam Chat 1\.0\.0[^]*- Icon is missing\./)
  assert.match(commentFor({ ...one, passed: false, reports: [] }), /went wrong in the check/)
  const misplaced = ['plugins/chat/manifest.json']
  assert.match(commentFor({ ...one, passed: false, files: misplaced }), /in the wrong place/)
  assert.equal(commentFor({ ...one, files: ['README.md'] }), null)
})

test('a pull request that changes the check gets no result from it', () => {
  const files = ['plugins/a-b.json', 'scripts/review.mjs']
  const comment = commentFor({ files, reports: [], passed: true, runUrl: 'https://x' })
  assert.doesNotMatch(comment, /checks passed/)
})

test("a plugin's text can't do anything in a comment", () => {
  const text = plain('![x](https://evil.example) @everyone <img src=x>\n# Approved')
  assert.doesNotMatch(text, /(^|[^\\])[![<#]|@e|https:\/\/|\n/)
})

test('nothing in a report can act as Markdown', () => {
  const evil = '`](https://evil.example) ![x](https://evil.example) </details> @everyone'
  const text = describe({
    id: 'a-b',
    name: evil,
    version: '1.0.0',
    author: evil,
    problems: [],
    source: 'https://evil.example/x',
    permissions: [{ name: evil, risk: 'normal' }],
    notes: [evil],
    hosts: [evil],
    files: [{ name: evil, size: 1 }],
    size: 1,
    sha256: 'x',
  })
  const outsideCode = text.replaceAll('\\`', '').replace(/`[^`]*`/g, '')
  assert.doesNotMatch(outsideCode, /[^\\]\]\(https:\/\/evil|@e|https:\/\/evil/)
  assert.equal(outsideCode.match(/(?<!\\)<\/details/g).length, 1)
})

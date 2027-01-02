import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { ADDED, addedLater, namesIn } from './lib/added.mjs'
import { commentFor } from './lib/comment.mjs'
import { changesFor, olderChanges, readFolder } from './lib/pack.mjs'
import { HERE, parseEntry } from './lib/entry.mjs'
import {
  fillFile,
  isTranslation,
  LANGUAGES,
  packLocales,
  problemsIn,
  textsOf,
} from './lib/locales.mjs'
import { compareVersions, findProblems, isOurName, isSafePath, riskOf } from './lib/manifest.mjs'
import { makeKeyPair, publicKeyOf, sign, verify } from './lib/minisign.mjs'
import { withPlugins } from './lib/readme.mjs'
import { checkRepos } from './lib/repos.mjs'
import { describe, plain } from './lib/report.mjs'
import { missingAnswers } from './lib/template.mjs'
import { carryOut, verdictFor } from './lib/verdict.mjs'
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
    { translations: { de: { name: 'x'.repeat(41) } } },
    { translations: { 'zh-CN': { name: 'Steam-Game-Idler' } } },
    { name: 'SGI Official' },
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
  assert.equal(riskOf('steam-game-servers'), 'risky')
  assert.equal(riskOf('steam-guard'), 'dangerous')
  assert.equal(riskOf('toString'), null)
})

test("a Discord status can use its own application or the user's", () => {
  const problems = change => findProblems(files({ minAppVersion: '6.7.1', ...change })).length
  const permissions = ['discord-status']
  const discordAppId = '123456789012345678'
  assert.equal(problems({ permissions, discordAppId, minAppVersion: undefined }), 1)
  assert.equal(problems({ permissions, discordAppId, minAppVersion: '6.7.0' }), 1)
  assert.equal(problems({ permissions, discordAppId, minAppVersion: '6.10.0' }), 0)
  assert.equal(problems({ permissions, discordAppId: '123456789012345678' }), 0)
  // Without one of its own, users enter theirs, which 6.7.1 can't do.
  assert.equal(problems({ permissions }), 1)
  assert.equal(problems({ permissions, minAppVersion: '6.7.2' }), 0)
  assert.equal(problems({ permissions, discordAppId: 'my app' }), 1)
  assert.equal(problems({ permissions, discordAppId: '12345' }), 1)
  for (const name of ['SGI', 'Steam Game Idler', 'steam-game-idler (Official)'])
    assert.ok(isOurName(name), name)
  for (const name of ['Rich Presence for SGI', 'Steam Idle Stats', '统计', 'SGI 统计'])
    assert.ok(!isOurName(name), name)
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

// What `sgi` had when plugins came out, in 6.7.0. Never add to this: see the test below.
const FIRST = {
  calls:
    `account.steamId appVersion background.call clipboard.read clipboard.write connect features.get
    features.start features.stop fetch files.forget files.list files.pick files.picked files.read
    files.readText files.remove files.saveAs files.write games.list history.get id idle.add idle.get
    idle.remove idle.set idle.stop language notify on openLink openPage platform ready secrets.get
    secrets.remove secrets.set settings.all settings.get settings.set steam.apiKey steam.call
    steam.decode steam.devices steam.encode steam.fetch steam.listen steam.send steam.sendToGame
    storage.get storage.keys storage.remove storage.set theme ui.handle ui.send ui.setBadge
    ui.setRunning ui.setStatus version window.data window.id windows.open`.split(/\s+/),
  events: `activity features-changed idle-changed idle-stopped language-changed settings-changed
    steam-connected steam-disconnected steam-game-message steam-message steam-notification stopping
    theme-changed`.split(/\s+/),
}

test('everything added to the types is listed with its version', () => {
  const text = fs.readFileSync('starters/javascript/sgi.d.ts', 'utf8')
  // The docs show the version from the types, so both have to say the same.
  assert.deepEqual(
    [...new Set([...text.matchAll(/@since ([\d.]+)/g)].map(([, version]) => version))].sort(
      compareVersions,
    ),
    Object.keys(ADDED).sort(compareVersions),
  )
  const types = namesIn(text)
  for (const kind of ['calls', 'events']) {
    const listed = [...FIRST[kind], ...Object.values(ADDED).flatMap(added => added[kind] ?? [])]
    assert.deepEqual(types[kind], listed.sort(), 'add it to scripts/lib/added.mjs and the docs')
  }
})

test('a plugin needs the version its calls came with', () => {
  const uses = code =>
    addedLater({ permissions: [] }, { 'ui/page.js': Buffer.from(code) }).map(({ what }) => what)
  assert.deepEqual(uses('await sgi.discord.setStatus({})'), ['sgi.discord.setStatus'])
  assert.deepEqual(uses('sgi.on("discord-connected",f)'), ['the "discord-connected" event'])
  // One that works without it, one of the plugin's own, and one that was always there.
  assert.deepEqual(
    uses('sgi.discord?.setStatus({}); my.discord.setStatus(); sgi.ui.setStatus()'),
    [],
  )

  const plugin = { ...files(), 'background.js': Buffer.from('sgi.discord.clearStatus()') }
  const [problem, ...others] = findProblems(plugin)
  assert.match(problem, /sgi\.discord\.clearStatus \(6\.7\.1\).*"minAppVersion" to "6\.7\.1"/)
  assert.deepEqual(others, [])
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
    /^\| \*\*\[Steam&nbsp;Chat<img [^>]+>\]\(\.\/official\/steam-chat\)\*\* \| Does a thing \| \[Someone\]\(https:\/\/github\.com\/zevnda\/steam-game-idler\) \|$/m,
  )
  assert.ok(first.startsWith('# Top\n') && first.endsWith('\n\nBottom\n') && !first.includes('old'))
  assert.equal(withPlugins(first, [mine]), first, 'doing it again changes nothing')

  const both = withPlugins(readme, [plugin('zeta'), plugin('alpha'), mine])
  assert.ok(both.indexOf('[alpha]') < both.indexOf('[Steam'))
  assert.ok(both.indexOf('[Steam') < both.indexOf('[zeta]'))
  assert.match(
    both,
    /^\| \*\*\[alpha\]\(https:\/\/github\.com\/someone\/alpha\/tree\/abc\)\*\* \| Does a thing \| \[Someone\]\(https:\/\/github\.com\/someone\) \|$/m,
  )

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
  assert.equal(line.match(/\]\(/g).length, 2, 'only the links made here')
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

test('questions of the template without an answer are found', () => {
  const template = fs.readFileSync('.github/pull_request_template.md', 'utf8')
  const empty = missingAnswers(template, template)
  assert.equal(empty.questions.length, 3)
  assert.ok(empty.hasOpenBoxes)
  assert.deepEqual(missingAnswers(null, template), empty)

  const filled = template
    .replaceAll('-->\n\n###', '-->\nAn answer\n#### With a heading\n\n###')
    .replace(/- \[ \](?=[^]*### Optional)/g, '- [✅ ]')
  const none = { questions: [], hasOpenBoxes: false }
  assert.deepEqual(missingAnswers(filled, template), none)
  assert.deepEqual(missingAnswers(filled.replaceAll('\n', '\r\n'), template), none)
  assert.ok(missingAnswers(filled.replace('[✅ ]', '[ ]'), template).hasOpenBoxes)
})

test('a comment reminds of what is not filled in, without failing it', () => {
  const report = { id: 'a-b', version: '1.0.0', problems: [] }
  const missing = { questions: ['Does it send data anywhere?'], hasOpenBoxes: true }
  const one = { files: ['plugins/a-b.json'], reports: [report], passed: true, runUrl: 'x', missing }
  assert.match(commentFor(one), /Not filled in yet[^]*- Does it send data[^]*checks passed/)
  assert.doesNotMatch(commentFor(one), /don't have to do anything/)
  const others = [
    { missing: { questions: [], hasOpenBoxes: false } },
    { reports: [] },
    { files: [...one.files, 'official/a-b/manifest.json'] },
  ]
  for (const other of others)
    assert.doesNotMatch(commentFor({ ...one, ...other }), /Not filled in yet/)
})

// Runs the weekly check against a pretend GitHub, which keeps its issues between runs.
const weekly = () => {
  const issues = []
  const comments = []
  const github = async (route, { method = 'GET', body } = {}) => {
    if (method === 'GET') return issues
    if (route.endsWith('/comments')) comments.push(body.body)
    else if (method === 'PATCH') Object.assign(issues[route.split('/')[1] - 1], body)
    else
      issues.push({
        number: issues.length + 1,
        state: 'open',
        user: { login: 'github-actions[bot]' },
        ...body,
      })
  }
  const entry = { id: 'a-b', repo: 'https://github.com/someone/thing' }
  const run = (about, entries = [entry]) =>
    checkRepos({
      github,
      entries,
      aboutRepo: async () => {
        if (about instanceof Error) throw about
        return about
      },
    })
  return { issues, comments, run }
}
const WORKS = { has_issues: true, archived: false }
const NO_ISSUES = { has_issues: false, archived: false }

test("a repository that can't take reports gets one issue, until it's fixed", async () => {
  const { issues, comments, run } = weekly()
  await run(WORKS)
  assert.equal(issues.length, 0)
  await run(NO_ISSUES)
  await run(NO_ISSUES)
  assert.equal(issues.length, 1)
  assert.match(issues[0].body, /\n@someone, issues are turned off/)
  // GitHub being down says nothing about the repository.
  assert.equal(await run(new Error('500')), 1)
  assert.equal(issues[0].state, 'open')
  await run(null)
  assert.deepEqual(
    issues.map(issue => issue.state),
    ['closed', 'open'],
  )
  assert.match(issues[1].title, /can't be found/)
  assert.equal(comments.length, 0)
  await run(WORKS)
  assert.equal(issues[1].state, 'closed')
  assert.match(comments[0], /fixed/)
  await run(null)
  assert.equal(issues.length, 3, 'when it happens again')
  await run(null, [])
  assert.match(comments[1], /removed/)
})

test('an issue a person closed stays closed', async () => {
  const { issues, run } = weekly()
  await run(NO_ISSUES)
  issues[0].state = 'closed'
  await run(NO_ISSUES)
  assert.equal(issues.length, 1)
})

test("someone else's issue is never taken for ours", async () => {
  const { issues, run } = weekly()
  await run(NO_ISSUES)
  issues[0].user.login = 'someone'
  await run(WORKS)
  assert.equal(issues[0].state, 'open')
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

const translated = (german, manifest = {}) => ({
  ...files({ pages: [{ id: 'chat', title: 'Chat', file: 'background.js' }], ...manifest }),
  'locales/index.js': fs.readFileSync('official/steam-chat/locales/index.js'),
  'background.js': Buffer.from(
    "t('Hello {name}', { name })\nmany('{count} game', '{count} games', n)\n[...rich(\"It\\'s {link}\")]\nconst X = later('You\\u2019re in')\nplugin.t('Not this')",
  ),
  'locales/de-DE.json': Buffer.from(JSON.stringify(german)),
})

test('texts are collected from the code and the manifest', () => {
  assert.deepEqual(
    [...textsOf(translated({})).keys()],
    [
      'Steam Chat',
      'Chat with friends.',
      'Chat',
      'Hello {name}',
      '{count} games',
      "It's {link}",
      'You\u2019re in',
    ],
  )
  const code = text => ({ ...translated({}), 'background.js': Buffer.from(text) })
  assert.throws(() => textsOf(code('t(`Hello ${name}`)')), /plain text/)
  assert.throws(() => textsOf(code("t('{count} a')\nmany('{count} b', '{count} a', 1)")), /both/)
})

test('translations are packed for the plugin and for SGI', async () => {
  const packed = packLocales(
    translated({
      'Steam Chat': 'Steam-Chat',
      'Chat with friends.': 'Mit Freunden chatten.',
      'Hello {name}': 'Hallo {name}',
      '{count} games': { one: '', other: '' },
      Chat: '',
    }),
  )
  assert.equal(packed['locales/de-DE.json'], undefined)
  const { translations } = JSON.parse(packed['manifest.json'])
  assert.deepEqual(translations, {
    'de-DE': { name: 'Steam-Chat', description: 'Mit Freunden chatten.' },
  })
  assert.deepEqual(findProblems(packed), [])
  const url = `data:text/javascript;base64,${packed['locales/index.js'].toString('base64')}`
  const { LOCALES } = await import(url)
  assert.deepEqual(Object.keys(LOCALES['de-DE']), [
    'Steam Chat',
    'Chat with friends.',
    'Hello {name}',
  ])
  // Other plugins can have a locales folder that works in some other way.
  const others = { ...translated({}), 'locales/index.js': Buffer.from('export default {}') }
  assert.equal(packLocales(others), others)
})

test('a file keeps what was translated and has what is new', () => {
  const texts = textsOf(translated({}))
  const german = JSON.parse(fillFile(texts, 'de-DE', { Chat: 'Chat', 'Gone now': 'Weg' }))
  assert.equal(german.Chat, 'Chat')
  assert.equal(german['Gone now'], undefined)
  assert.deepEqual(german['{count} games'], { one: '', other: '' })
  assert.equal(JSON.parse(fillFile(texts, 'zh-CN'))['{count} games'], '')
  assert.deepEqual(Object.keys(JSON.parse(fillFile(texts, 'ru-RU'))['{count} games']), [
    'one',
    'few',
    'many',
  ])
})

test('mistakes in a translation are found on their line', () => {
  const texts = textsOf(translated({}))
  const problems = (translations, language = 'de-DE') =>
    problemsIn(texts, language, JSON.stringify(translations, null, 2))
  const wrong = [
    [{ 'Hello {name}': 'Hallo' }, /missing \{name\}/],
    [{ 'Hello {name}': 'Hallo {name} {nom}' }, /has \{nom\}/],
    [{ 'Hello {name}': 'Hallo {name} https://evil.example' }, /link/],
    [{ 'Hello {name}': '{name} discord.gg/abc' }, /link/],
    [{ 'Hello {name}': '{name} \u202eabc' }, /can.t be seen/],
    [{ 'Hello {name}': '{name} <img src=x>' }, /</],
    [{ 'Hello {name}': '**{name}**' }, /\*\*/],
    [{ Hallo: 'x' }, /no text "Hallo"/],
    [{ Chat: 'x'.repeat(25) }, /longer than the 24/],
    [{ Chat: 5 }, /between quotes/],
    [{ '{count} games': '{count} Spiele' }, /needs one, other/],
    [{ '{count} games': { one: 'Ein Spiel', other: '' } }, /needs all/],
  ]
  for (const [translations, expected] of wrong) {
    const found = problems(translations)
    assert.ok(
      found.some(({ problem }) => expected.test(problem)),
      JSON.stringify([translations, found]),
    )
    assert.equal(found[0].line, 2)
  }
  assert.deepEqual(problems({ '{count} games': { one: 'Ein Spiel', other: '{count} Spiele' } }), [])
  assert.match(problems({}, 'xx-XX')[0].problem, /no language/)
  const [broken] = problemsIn(texts, 'de-DE', '{\n  "Chat": "a"\n  "x": "b"\n}')
  assert.match(broken.problem, /valid JSON/)
  assert.equal(broken.line, 3)
})

test('the plugins kept here have the same translate.js and complete files', () => {
  const [first, ...rest] = fs.readdirSync('official').map(id => `official/${id}`)
  const read = folder => fs.readFileSync(`${folder}/translate.js`, 'utf8')
  for (const folder of rest) assert.equal(read(folder), read(first), folder)
  for (const folder of [first, ...rest]) {
    const all = readFolder(folder, /^(screenshots|\..*)$/)
    const texts = [...textsOf(all).keys()]
    for (const language of Object.keys(LANGUAGES)) {
      const translations = JSON.parse(all[`locales/${language}.json`])
      const missing = texts.filter(text => !(text in translations))
      assert.deepEqual(missing, [], `${folder}: run node scripts/locales.mjs`)
    }
  }
})

test('numbers take the right form', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'translate-'))
  fs.mkdirSync(`${folder}/locales`)
  fs.writeFileSync(`${folder}/package.json`, '{ "type": "module" }')
  fs.copyFileSync('official/steam-chat/translate.js', `${folder}/translate.js`)
  const slavic = { one: '{count} one', few: '{count} few', many: '{count} many' }
  const LOCALES = {
    'ru-RU': { '{count} games': slavic, 'Hi {name}': 'Privet {name}' },
    'pl-PL': { '{count} games': slavic },
    'fr-FR': { '{count} games': { one: '{count} one', other: '{count} other' } },
    'zh-CN': { '{count} games': '{count} x' },
  }
  fs.writeFileSync(
    `${folder}/locales/index.js`,
    `export const LOCALES = ${JSON.stringify(LOCALES)}`,
  )
  const { many, rich, t } = await import(pathToFileURL(`${folder}/translate.js`))
  const say = (language, ...counts) => {
    globalThis.sgi = { language }
    return counts.map(count => many('{count} game', '{count} games', count)).join(', ')
  }
  assert.equal(say('en-US', 0, 1, 2), '0 games, 1 game, 2 games')
  assert.equal(say('it-IT', 1, 2), '1 game, 2 games', 'not translated')
  assert.equal(
    say('ru-RU', 1, 2, 5, 11, 12, 21, 22, 111, 1.5),
    '1 one, 2 few, 5 many, 11 many, 12 many, 21 one, 22 few, 111 many, 1.5 few',
  )
  assert.equal(say('pl-PL', 1, 2, 5, 12, 21, 22), '1 one, 2 few, 5 many, 12 many, 21 many, 22 few')
  assert.equal(say('fr-FR', 0, 1, 2), '0 one, 1 one, 2 other')
  assert.equal(say('zh-CN', 1, 2), '1 x, 2 x')
  globalThis.sgi = { language: 'ru-RU' }
  assert.equal(t('Hi {name}', { name: '{name} $&' }), 'Privet {name} $&')
  assert.deepEqual(rich('Hi {name}', { name: 7 }), ['Privet ', 7])
  delete globalThis.sgi
  assert.deepEqual(isTranslation('official/steam-chat/locales/zh-CN.json'), true)
  assert.deepEqual(isTranslation('official/steam-chat/locales/index.js'), false)
})

test('a translation gets a comment of its own', () => {
  const one = {
    files: ['official/steam-chat/locales/zh-CN.json'],
    reports: [],
    runUrl: 'https://x',
  }
  assert.match(commentFor({ ...one, passed: true }), /Thank you/)
  assert.match(commentFor({ ...one, passed: false }), /Files changed/)
  const more = [...one.files, 'official/steam-chat/background.js']
  assert.doesNotMatch(commentFor({ ...one, files: more, passed: true }), /Thank you/)
})

test('a review is posted with its points', () => {
  const approved = verdictFor({ verdict: 'approved', notes: '- One\r\n\r\nTwo\n' })
  assert.match(approved, /^### ✅[^]*\*\*Worth mentioning\*\*\n- One\n- Two\n\n/)
  assert.doesNotMatch(verdictFor({ verdict: 'approved', notes: '' }), /Worth mentioning/)
  const refused = verdictFor({ verdict: 'not approved', reasons: 'Too close to PRO', notes: 'x' })
  assert.match(refused, /^### ❌[^]*\*\*Reason\*\*\n- Too close to PRO\n\n\*\*Worth/)
})

test("a review that doesn't add up isn't posted", () => {
  assert.throws(() => verdictFor({ verdict: 'needs changes', reasons: ' \n' }), /at least one/)
  assert.throws(() => verdictFor({ verdict: 'approved', reasons: 'It breaks' }), /notes/)
  assert.throws(() => verdictFor({ verdict: 'toString' }), /isn't one of/)
})

// A pretend GitHub with one pull request. `fails` is the change that goes wrong, `did` the ones that didn't.
const pretend = ({ files, check = 'success', comments = [], fails, ...pull } = {}) => {
  const did = []
  const github = async (route, { method = 'GET', body } = {}) => {
    if (method !== 'GET') {
      const step = `${method} ${route}`
      if (fails && step.includes(fails)) throw new Error('GitHub said no')
      did.push([step, body])
      return null
    }
    if (route.includes('/files'))
      return files ?? [{ filename: 'plugins/a-b.json', status: 'added' }]
    if (route.includes('/comments')) return comments
    if (route.includes('/runs')) return { workflow_runs: check ? [{ conclusion: check }] : [] }
    return {
      number: 8,
      state: 'open',
      merged: false,
      head: { sha: 'abc' },
      base: { ref: 'main' },
      ...pull,
    }
  }
  return { github, did, steps: () => did.map(([step]) => step) }
}
const MERGE = 'PUT pulls/8/merge'
const PUBLISH = 'POST actions/workflows/publish.yml/dispatches'
const COMMENT = 'POST issues/8/comments'
const CLOSE = 'PATCH pulls/8'
const approve = { pr: '8', verdict: 'approved', head: 'abc', title: 'feat: add a b' }
const refuse = { pr: '8', verdict: 'not approved', head: 'abc', reasons: 'Too close to PRO' }

test('an approved plugin is merged, published and only then announced', async () => {
  const one = pretend()
  await carryOut({ ...approve, github: one.github })
  assert.deepEqual(one.steps(), [MERGE, PUBLISH, COMMENT])
  assert.equal(one.did[0][1].sha, 'abc')
  assert.equal(one.did[0][1].commit_title, 'feat: add a b (#8)')
  assert.equal(one.did[0][1].commit_message, '')
})

test('the other outcomes never merge', async () => {
  const refused = pretend()
  await carryOut({ ...refuse, github: refused.github })
  assert.deepEqual(refused.steps(), [COMMENT, CLOSE])
  const changes = pretend()
  await carryOut({ ...refuse, verdict: 'needs changes', github: changes.github })
  assert.deepEqual(changes.steps(), [COMMENT])
})

test("a pull request that shouldn't be merged is left alone", async () => {
  const plugin = { filename: 'plugins/a-b.json', status: 'added' }
  for (const [reason, github, input] of [
    [/changed since/, { head: { sha: 'new' } }],
    [
      /more than/,
      { files: [plugin, { filename: '.github/workflows/check.yml', status: 'modified' }] },
    ],
    [/more than/, { files: [{ ...plugin, status: 'removed' }] }],
    [/more than/, { files: [{ filename: 'plugins/a/b.json', status: 'added' }] }],
    [/more than/, { files: [] }],
    [/checks/, { check: 'failure' }],
    [/checks/, { check: null }],
    [/closed/, { state: 'closed' }],
    [/title/, {}, { title: '' }],
    [/title/, {}, { title: 'feat: a\nb' }],
    [/number/, {}, { pr: '8/merge' }],
    [/changed since/, {}, { head: undefined }],
    [/GitHub said no/, { fails: 'merge' }],
  ]) {
    const one = pretend(github)
    await assert.rejects(carryOut({ ...approve, ...input, github: one.github }), reason)
    assert.deepEqual(one.steps(), [])
  }
})

test('running it again after it stopped halfway does the rest, once', async () => {
  const merged = { state: 'closed', merged: true }
  const again = pretend(merged)
  await carryOut({ ...approve, github: again.github })
  assert.deepEqual(again.steps(), [PUBLISH, COMMENT])

  const body = verdictFor(refuse)
  const posted = { comments: [{ user: { login: 'github-actions[bot]' }, body }] }
  const close = pretend(posted)
  await carryOut({ ...refuse, github: close.github })
  assert.deepEqual(close.steps(), [CLOSE])
  // Somebody else can't stop it by posting the same text.
  const copied = pretend({ comments: [{ user: { login: 'someone' }, body }] })
  await carryOut({ ...refuse, github: copied.github })
  assert.deepEqual(copied.steps(), [COMMENT, CLOSE])
  await assert.rejects(carryOut({ ...refuse, github: pretend(merged).github }), /already merged/)
})

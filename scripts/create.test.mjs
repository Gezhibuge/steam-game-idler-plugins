// The `npm create sgi-plugin` tool (create/), with the starter projects as they are here.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import test from 'node:test'
import {
  filesFor,
  idFrom,
  isEmpty,
  nameFrom,
  problemWithName,
  readTarball,
  STARTERS,
  typesFor,
} from '../create/lib.mjs'
import { isId } from './lib/manifest.mjs'

// GitHub makes its download the same way.
const repository = readTarball(
  execFileSync('git', ['archive', '--format=tar.gz', '--prefix=repo-main/', 'HEAD', 'starters'], {
    maxBuffer: 1e8,
  }),
)

test('the download has every file, unchanged', () => {
  const names = execFileSync('git', ['ls-tree', '-r', '--name-only', 'HEAD', 'starters'])
    .toString()
    .trim()
    .split('\n')
  assert.deepEqual(Object.keys(repository).sort(), names.sort())
  const lock = execFileSync('git', ['show', 'HEAD:starters/react/package-lock.json'], {
    maxBuffer: 1e8,
  })
  assert.ok(lock.equals(repository['starters/react/package-lock.json']))
})

// npm only takes what's on the list, so a new file that isn't there breaks the tool for everyone.
test('every file of the tool is published', () => {
  const { files } = JSON.parse(fs.readFileSync('create/package.json', 'utf8'))
  const here = fs.readdirSync('create').filter(name => name.endsWith('.mjs'))
  assert.deepEqual(files.toSorted(), here.sort())
})

test('a name becomes an id SGI accepts', () => {
  assert.equal(idFrom("  Sam's Café: Chat! "), 'sam-s-cafe-chat')
  for (const name of ['My Plugin', 'a--b', 'x'.repeat(40), `${'ab '.repeat(13)}c`]) {
    assert.equal(problemWithName(name), null, name)
    assert.ok(isId(idFrom(name)), name)
  }
  for (const name of ['', 'ab', '挂卡', 'x'.repeat(41), 'a\tbcd']) assert.ok(problemWithName(name))
})

test('an empty folder can be used, and suggests a name', () => {
  assert.equal(nameFrom('trade-helper_2'), 'Trade Helper 2')
  assert.equal(nameFrom('--'), '')
  assert.ok(isEmpty([]))
  assert.ok(isEmpty(['.git', 'LICENSE']))
  assert.ok(!isEmpty(['.git', 'README.md']))
  // Whatever counts as nothing must never be replaced.
  for (const path of Object.keys(repository))
    assert.ok(!isEmpty([path.split('/').slice(2).join('/')]), path)
})

for (const starter of Object.keys(STARTERS)) {
  test(`a new ${starter} plugin has its own name everywhere`, () => {
    const name = `Sam's "$&" Chat`
    const files = filesFor(repository, starter, { name, author: 'Sam' })
    const manifest = JSON.parse(files['manifest.json'] ?? files['public/manifest.json'])
    assert.deepEqual([manifest.id, manifest.name, manifest.author], ['sam-s-chat', name, 'Sam'])
    if (files['package.json']) {
      assert.equal(JSON.parse(files['package.json']).name, 'sam-s-chat')
      const lock = JSON.parse(files['package-lock.json'])
      assert.deepEqual([lock.name, lock.packages[''].name], ['sam-s-chat', 'sam-s-chat'])
    }
    if (files['background.js'])
      assert.ok(files['background.js'].includes(String.raw`'Sam\'s "$&" Chat started'`))
    for (const [path, bytes] of Object.entries(files))
      assert.doesNotMatch(bytes.toString(), /my-(\w+-)?plugin|My (\w+ )?Plugin|Your name/, path)
    assert.ok(files['sgi.d.ts'] ?? files['src/sgi.d.ts'])
  })
}

test('a description replaces the example, and its translation', () => {
  const read = description =>
    JSON.parse(
      filesFor(repository, 'javascript', { name: 'Chat', author: 'Sam', description })[
        'manifest.json'
      ],
    )
  const given = read('Says "hi" for $1.')
  assert.equal(given.description, 'Says "hi" for $1.')
  assert.equal(given.translations.de.description, undefined)
  assert.ok(given.translations.de.settings.count.description)
  assert.ok(read('').translations.de.description)
})

test('the types go where the old ones are, with a config if there is none', () => {
  const paths = (...there) => Object.keys(typesFor(repository, path => there.includes(path))).sort()
  assert.deepEqual(paths('sgi.d.ts', 'jsconfig.json'), ['sgi.d.ts'])
  assert.deepEqual(paths('src', 'tsconfig.json'), ['src/sgi.d.ts'])
  assert.deepEqual(paths(), ['jsconfig.json', 'sgi.d.ts'])
})

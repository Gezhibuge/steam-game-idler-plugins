// `plugins/<id>.json`: which version of which repository is approved.
//
// { "repo": "https://github.com/someone/their-plugin", "commit": "<40 characters>", "version": "1.2.0" }
//
// "path" is for a plugin that isn't in the root of its repository. A plugin kept in this repository
// leaves "commit" out: it's built from whatever was merged.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { isId, isSafePath, isVersion } from './manifest.mjs'

export const HERE = 'https://github.com/zevnda/steam-game-idler-plugins'
const REPO = /^https:\/\/github\.com\/[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/
const FIELDS = ['repo', 'commit', 'version', 'path']

export function parseEntry(id, json) {
  let entry
  try {
    entry = JSON.parse(json)
  } catch (error) {
    throw new Error(`plugins/${id}.json isn't valid JSON: ${error.message}`)
  }
  const fail = problem => {
    throw new Error(`plugins/${id}.json: ${problem}`)
  }
  if (!isId(id))
    fail("the file name must be the plugin's id, 3-40 characters of a-z, 0-9 and single dashes.")
  const extra = Object.keys(entry).filter(field => !FIELDS.includes(field))
  if (extra.length > 0) fail(`unknown field "${extra[0]}".`)
  if (!REPO.test(entry.repo ?? '') || entry.repo.endsWith('.git'))
    fail('"repo" must look like https://github.com/you/your-plugin.')
  if (!isVersion(entry.version)) fail('"version" must look like 1.2.3.')
  const inHere = entry.repo === HERE
  if (inHere ? entry.commit !== undefined : !/^[0-9a-f]{40}$/.test(entry.commit ?? '')) {
    fail(
      inHere
        ? 'a plugin in this repository has no "commit".'
        : '"commit" must be the full 40-character commit id.',
    )
  }
  if (entry.path !== undefined && !isSafePath(entry.path))
    fail('"path" must be a plain folder path.')
  return { id, inHere, ...entry }
}

export const readEntry = id =>
  parseEntry(id, fs.readFileSync(`plugins/${path.basename(id)}.json`, 'utf8'))

// Someone else's repository is only ever read by this, never run.
export function fetchSource(entry, folder) {
  const git = (...args) =>
    execFileSync('git', args, { cwd: folder, stdio: ['ignore', 'pipe', 'inherit'] })
      .toString()
      .trim()
  const commit = entry.inHere
    ? execFileSync('git', ['rev-parse', 'HEAD']).toString().trim()
    : entry.commit
  fs.mkdirSync(folder, { recursive: true })
  git('init', '-q')
  git('config', 'core.symlinks', 'false')
  git('config', 'core.autocrlf', 'false')
  if (entry.inHere) {
    git('fetch', '-q', '--depth', '1', process.cwd(), commit)
  } else {
    // GitHub also hands out commits from anyone's fork of a repository as if they were in it, so
    // the commit has to be on one of the repository's own branches or tags. Files are left for
    // later (`blob:none`), which keeps this small even for a repository with a long history.
    git('remote', 'add', 'origin', entry.repo)
    git(
      'fetch',
      '-q',
      '--filter=blob:none',
      '--tags',
      'origin',
      '+refs/heads/*:refs/remotes/origin/*',
    )
    let found = ''
    try {
      found = git('for-each-ref', '--count=1', '--contains', commit)
    } catch {
      // Git has never heard of the commit.
    }
    if (!found)
      throw new Error(
        `commit ${commit} isn't on any branch or tag of ${entry.repo}. Push it there first.`,
      )
  }
  git('checkout', '-q', commit)
  const top = path.join(folder, entry.path ?? '.')
  if (!fs.existsSync(top))
    throw new Error(`the repository has no "${entry.path}" folder at that commit.`)
  return { top, commit }
}

export const sourceLink = ({ repo, path: folder }, commit) =>
  `${repo}/tree/${commit}${folder ? `/${folder}` : ''}`

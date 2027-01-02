// Checks that people can still report problems at every plugin's repository: node scripts/repos.mjs
//
// Runs every week from repos.yml, with permission to write issues.
import fs from 'node:fs'
import path from 'node:path'
import { readEntry } from './lib/entry.mjs'
import { checkRepos } from './lib/repos.mjs'

const { GH_TOKEN, GITHUB_REPOSITORY } = process.env
const headers = { authorization: `Bearer ${GH_TOKEN}`, accept: 'application/vnd.github+json' }

const github = async (route, { method = 'GET', body } = {}) => {
  const response = await fetch(`https://api.github.com/repos/${GITHUB_REPOSITORY}/${route}`, {
    method,
    headers,
    body: body && JSON.stringify(body),
  })
  if (!response.ok)
    throw new Error(`${method} ${route}: ${response.status} ${await response.text()}`)
  return response.json()
}

const aboutRepo = async repo => {
  const url = repo.replace('https://github.com/', 'https://api.github.com/repos/')
  const response = await fetch(url, { headers })
  // 451 is one that was taken down for legal reasons.
  if (response.status === 404 || response.status === 451) return null
  if (!response.ok) throw new Error(`GitHub said ${response.status}, so this is for next time.`)
  return response.json()
}

const entries = fs.readdirSync('plugins').map(file => readEntry(path.basename(file, '.json')))
const unclear = await checkRepos({ github, aboutRepo, entries, log: console.log })
if (unclear > 0) process.exitCode = 1

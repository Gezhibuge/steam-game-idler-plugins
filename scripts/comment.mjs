// Puts the result of a check on its pull request: node scripts/comment.mjs <folder with the reports>
//
// Runs from comment.yml, with permission to comment.
import fs from 'node:fs'
import path from 'node:path'
import { commentFor, MARKER } from './lib/comment.mjs'
import { missingAnswers } from './lib/template.mjs'

const { GH_TOKEN, GITHUB_REPOSITORY, GITHUB_EVENT_PATH } = process.env
const { workflow_run: run } = JSON.parse(fs.readFileSync(GITHUB_EVENT_PATH, 'utf8'))

const github = async (route, options = {}) => {
  const response = await fetch(`https://api.github.com/repos/${GITHUB_REPOSITORY}/${route}`, {
    ...options,
    headers: { authorization: `Bearer ${GH_TOKEN}`, accept: 'application/vnd.github+json' },
  })
  if (!response.ok) throw new Error(`${route}: ${response.status} ${await response.text()}`)
  return response.status === 204 ? null : response.json()
}
const everyPage = async route => {
  const all = []
  for (let page = 1; ; page++) {
    const items = await github(`${route}?per_page=100&page=${page}`)
    all.push(...items)
    if (items.length < 100) return all
  }
}

// GitHub leaves the pull request out of the event when it comes from a fork.
const head = encodeURIComponent(`${run.head_repository.owner.login}:${run.head_branch}`)
const pulls = await github(`pulls?state=open&head=${head}`)
const pull = pulls.find(pull => pull.head.sha === run.head_sha)
if (!pull) {
  console.log('It was closed, or has newer commits with a check of their own.')
  process.exit()
}

const folder = process.argv[2]
const reports = (fs.existsSync(folder) ? fs.readdirSync(folder, { recursive: true }) : [])
  .filter(name => path.basename(name) === 'report.json')
  .flatMap(name => {
    try {
      return JSON.parse(fs.readFileSync(path.join(folder, name), 'utf8'))
    } catch {
      return []
    }
  })
const files = (await everyPage(`pulls/${pull.number}/files`)).map(file => file.filename)
const body = commentFor({
  files,
  reports,
  passed: run.conclusion === 'success',
  runUrl: run.html_url,
  missing: missingAnswers(pull.body, fs.readFileSync('.github/pull_request_template.md', 'utf8')),
})

// A new one each time rather than a change to the old one, which the author wouldn't be told about.
const comments = await everyPage(`issues/${pull.number}/comments`)
const old = comments.filter(
  comment => comment.user.login === 'github-actions[bot]' && comment.body.startsWith(MARKER),
)
if (body) {
  await github(`issues/${pull.number}/comments`, { method: 'POST', body: JSON.stringify({ body }) })
}
for (const comment of old) await github(`issues/comments/${comment.id}`, { method: 'DELETE' })
console.log(body ?? "It doesn't change any plugins.")

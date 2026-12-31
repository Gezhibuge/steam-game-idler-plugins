// Puts the outcome of a review on its pull request, from verdict.yml: node scripts/verdict.mjs
//
// It doesn't merge or close anything.
import { verdictFor } from './lib/verdict.mjs'

const { GH_TOKEN, GITHUB_REPOSITORY, PR, VERDICT, REASONS, NOTES, HEAD } = process.env

if (!/^[1-9]\d*$/.test(PR ?? '')) throw new Error(`"${PR}" isn't the number of a pull request.`)
const body = verdictFor({ verdict: VERDICT, reasons: REASONS, notes: NOTES })

const github = async (route, options = {}) => {
  const response = await fetch(`https://api.github.com/repos/${GITHUB_REPOSITORY}/${route}`, {
    ...options,
    headers: { authorization: `Bearer ${GH_TOKEN}`, accept: 'application/vnd.github+json' },
  })
  if (!response.ok) throw new Error(`${route}: ${response.status} ${await response.text()}`)
  return response.json()
}

const pull = await github(`pulls/${PR}`)
if (pull.state !== 'open') throw new Error(`#${PR} is already closed.`)
// What was reviewed isn't what would be merged any more.
if (HEAD && pull.head.sha !== HEAD)
  throw new Error(`#${PR} has changed since the review: it's at ${pull.head.sha}, not ${HEAD}.`)

await github(`issues/${PR}/comments`, { method: 'POST', body: JSON.stringify({ body }) })
console.log(body)

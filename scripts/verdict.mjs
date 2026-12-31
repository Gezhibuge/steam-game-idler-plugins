// Carries out what a review decided, from verdict.yml: node scripts/verdict.mjs
import { carryOut } from './lib/verdict.mjs'

const { GH_TOKEN, GITHUB_REPOSITORY, PR, VERDICT, HEAD, TITLE, REASONS, NOTES } = process.env

const github = async (route, { method = 'GET', body } = {}) => {
  const response = await fetch(`https://api.github.com/repos/${GITHUB_REPOSITORY}/${route}`, {
    method,
    headers: { authorization: `Bearer ${GH_TOKEN}`, accept: 'application/vnd.github+json' },
    body: body && JSON.stringify(body),
  })
  const text = await response.text()
  if (!response.ok) throw new Error(`${method} ${route}: ${response.status} ${text}`)
  return text ? JSON.parse(text) : null
}

await carryOut({
  github,
  pr: PR,
  verdict: VERDICT,
  head: HEAD,
  title: TITLE,
  reasons: REASONS,
  notes: NOTES,
  log: console.log,
})

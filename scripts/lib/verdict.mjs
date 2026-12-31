// What happens to a pull request once someone has read the code.
export const DOCS = 'https://steamgameidler.com/docs/plugins/submitting'

const VERDICTS = {
  approved: {
    title: '✅ Thanks for submitting your plugin, it has been approved',
    next: "It's being published now, and shows up on SGI's Plugins page in a few minutes.",
  },
  'needs changes': {
    title: '🛠️ Thanks for submitting your plugin, it needs a few changes before it can be approved',
    reasons: 'What has to change',
    next: "Push the changes to your repository, then put the new commit's id in your file here. We'll look at it again after that.",
  },
  'not approved': {
    title: '❌ Thanks for submitting your plugin, unfortunately it has not been approved',
    reasons: 'Reason',
    next: 'If you think we got something wrong, reply here. We still read it when this is closed.',
  },
}

/** One point per line, with or without a dash in front. */
const pointsIn = text =>
  (text ?? '')
    .split(/\r?\n/)
    .map(line => line.trim().replace(/^[-*]\s+/, ''))
    .filter(Boolean)

export function verdictFor({ verdict, reasons, notes }) {
  const known = Object.hasOwn(VERDICTS, verdict) ? VERDICTS[verdict] : null
  if (!known) throw new Error(`"${verdict}" isn't one of: ${Object.keys(VERDICTS).join(', ')}.`)
  const why = pointsIn(reasons)
  if (known.reasons && why.length === 0) throw new Error(`"${verdict}" needs at least one reason.`)
  // They'd be left out without anyone noticing.
  if (!known.reasons && why.length > 0)
    throw new Error("An approved plugin can't have reasons. Put them in the notes.")

  const list = (title, points) =>
    points.length > 0 ? [`**${title}**\n${points.map(point => `- ${point}`).join('\n')}`] : []
  return [
    `### ${known.title}`,
    ...list(known.reasons, why),
    ...list('Worth mentioning', pointsIn(notes)),
    known.next,
    `[What gets approved](${DOCS}#what-gets-approved) · [How submitting works](${DOCS})`,
  ].join('\n\n')
}

const everyPage = async (github, route) => {
  const all = []
  for (let page = 1; ; page++) {
    const items = await github(`${route}?per_page=100&page=${page}`)
    all.push(...items)
    if (items.length < 100) return all
  }
}

/** Throws unless merging does nothing more than add or update plugins that passed their check. */
async function assertMergeable(github, pull) {
  const files = await everyPage(github, `pulls/${pull.number}/files`)
  const other = files.find(
    file =>
      !/^plugins\/[^/]+\.json$/.test(file.filename) || !['added', 'modified'].includes(file.status),
  )
  if (other || files.length === 0)
    throw new Error(
      `It does more than add or update plugins (${other?.filename}). Merge it by hand.`,
    )
  // Newest first.
  const { workflow_runs: runs } = await github(
    `actions/workflows/check.yml/runs?event=pull_request&head_sha=${pull.head.sha}`,
  )
  if (runs[0]?.conclusion !== 'success') throw new Error("Its automatic checks haven't passed.")
}

/**
 * Everything that can go wrong comes before the comment, so nobody is told about something that didn't
 * happen. When a step fails, running it again does what's left.
 */
export async function carryOut({
  github,
  pr,
  verdict,
  head,
  title,
  reasons,
  notes,
  log = () => {},
}) {
  if (!/^[1-9]\d*$/.test(pr ?? '')) throw new Error(`"${pr}" isn't the number of a pull request.`)
  const body = verdictFor({ verdict, reasons, notes })
  const pull = await github(`pulls/${pr}`)
  // What was reviewed isn't what would be merged any more.
  if (pull.head.sha !== head)
    throw new Error(`#${pr} has changed since the review: it's at ${pull.head.sha}, not ${head}.`)

  const comments = await everyPage(github, `issues/${pr}/comments`)
  // Only true when this ran before and stopped after the comment.
  const isPosted = comments.some(
    comment => comment.user.login === 'github-actions[bot]' && comment.body === body,
  )
  if (pull.state !== 'open' && !pull.merged && !isPosted)
    throw new Error(`#${pr} is already closed.`)
  if (pull.merged && verdict !== 'approved') throw new Error(`#${pr} is already merged.`)

  if (verdict === 'approved') {
    if (!pull.merged) {
      const subject = (title ?? '').trim()
      if (!subject || /[\r\n]/.test(subject))
        throw new Error('Give the commit a title of one line.')
      if (pull.state !== 'open') throw new Error(`#${pr} is already closed.`)
      await assertMergeable(github, pull)
      await github(`pulls/${pr}/merge`, {
        method: 'PUT',
        body: {
          merge_method: 'squash',
          // GitHub refuses if something was pushed in the meantime.
          sha: head,
          commit_title: subject.endsWith(`(#${pr})`) ? subject : `${subject} (#${pr})`,
          commit_message: '',
        },
      })
      log(`Merged #${pr}.`)
    }
    // GitHub doesn't start workflows for what another workflow merged. Starting it twice is harmless:
    // it only publishes what isn't out yet.
    await github('actions/workflows/publish.yml/dispatches', {
      method: 'POST',
      body: { ref: pull.base.ref },
    })
    log('Started publishing.')
  }

  if (!isPosted) await github(`issues/${pr}/comments`, { method: 'POST', body: { body } })
  log(body)

  if (verdict === 'not approved' && pull.state === 'open') {
    await github(`pulls/${pr}`, { method: 'PATCH', body: { state: 'closed' } })
    log(`Closed #${pr}.`)
  }
}

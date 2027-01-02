// Notices when a plugin's repository can't take reports any more. Its plugin keeps working, because SGI
// has its own copy, but "Report a problem" and "View source" lead nowhere.
//
// There's one issue for each, which closes by itself. One that a person closed stays closed for as long
// as the problem is the same, so that's how to leave a plugin as it is.

const PROBLEMS = {
  gone: {
    title: "its repository can't be found",
    text: "the repository of your plugin can't be found. It may have been deleted or made private, so people can't see the code or report problems.\n\nIf it's still around, please make it public again. If it moved, submit a new version from its new address.",
  },
  archived: {
    title: 'its repository is archived',
    text: "the repository of your plugin is archived, so people can't report problems there.\n\nIf you still maintain it, please unarchive it under **Settings > General**.",
  },
  'issues-off': {
    title: 'issues are turned off in its repository',
    text: "issues are turned off in the repository of your plugin, so people can't report problems there.\n\nPlease turn them back on under **Settings > General > Features**.",
  },
}

const MARKER = /^<!-- repository check: (\S+) (\S+) -->/
const markerOf = (id, problem) => `<!-- repository check: ${id} ${problem} -->`

/** `about` is what GitHub says about the repository, or null when it says there is none. */
export function problemOf(about) {
  if (!about) return 'gone'
  if (about.archived) return 'archived'
  return about.has_issues === false ? 'issues-off' : null
}

export function issueFor({ id, repo }, problem) {
  const { title, text } = PROBLEMS[problem]
  return {
    title: `${id}: ${title}`,
    body: `${markerOf(id, problem)}\n@${repo.split('/')[3]}, ${text}\n\nPlugin: \`${id}\`\nRepository: ${repo}\n\nThe plugin keeps working in the meantime. This is checked every week, and closes by itself once it's fixed. If you don't want to maintain the plugin any more, tell us here.`,
  }
}

/**
 * `aboutRepo` throws when GitHub gives no clear answer. That plugin is then left for the next time,
 * and the others still get checked. Gives back how many were left.
 */
export async function checkRepos({ github, aboutRepo, entries, log = () => {} }) {
  const issues = []
  for (let page = 1; ; page++) {
    const items = await github(`issues?state=all&per_page=100&page=${page}`)
    issues.push(...items)
    if (items.length < 100) break
  }
  // Anyone can write the marker into an issue of their own.
  const ours = issues
    .filter(issue => issue.user.login === 'github-actions[bot]' && !issue.pull_request)
    .flatMap(issue => {
      const [, id, problem] = issue.body?.match(MARKER) ?? []
      return id && problem !== 'done' ? [{ ...issue, id, problem }] : []
    })

  const finish = async (issue, comment) => {
    await github(`issues/${issue.number}`, {
      method: 'PATCH',
      body: { state: 'closed', body: issue.body.replace(MARKER, markerOf(issue.id, 'done')) },
    })
    if (comment && issue.state === 'open')
      await github(`issues/${issue.number}/comments`, { method: 'POST', body: { body: comment } })
    log(`${issue.id}: #${issue.number} is done.`)
  }

  let unclear = 0
  for (const entry of entries.filter(entry => !entry.inHere)) {
    let problem
    try {
      problem = problemOf(await aboutRepo(entry.repo))
    } catch (error) {
      unclear++
      log(`${entry.id}: ${error.message}`)
      continue
    }
    const known = ours.filter(issue => issue.id === entry.id)
    for (const issue of known.filter(issue => issue.problem !== problem))
      await finish(issue, problem ? null : "That's fixed, thank you.")
    if (!problem) log(`${entry.id}: fine.`)
    else if (known.some(issue => issue.problem === problem)) log(`${entry.id}: still ${problem}.`)
    else {
      await github('issues', { method: 'POST', body: issueFor(entry, problem) })
      log(`${entry.id}: ${problem}, opened an issue.`)
    }
  }
  const ids = new Set(entries.map(entry => entry.id))
  for (const issue of ours.filter(issue => !ids.has(issue.id)))
    await finish(issue, 'The plugin was removed, so this is done.')
  return unclear
}

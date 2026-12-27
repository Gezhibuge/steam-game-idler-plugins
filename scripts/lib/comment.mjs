// The comment a pull request gets after its check.
import { isId } from './manifest.mjs'
import { describe, plain } from './report.mjs'

export const MARKER = '<!-- plugin check -->'
const DOCS = 'https://steamgameidler.com/docs/plugins/submitting'
// GitHub's own limit is 65,536 characters.
const MAX_LENGTH = 60_000

const isPluginFile = file => /^(plugins|official)\//.test(file)

/** Null when there's nothing to say, which is any pull request that isn't about plugins. */
export function commentFor({ files, reports, passed, runUrl }) {
  if (!files.some(isPluginFile)) return null
  const footer = `[Log](${runUrl}) · [How submitting works](${DOCS})`
  // One that changes the check itself could make it say anything.
  if (!files.every(isPluginFile)) {
    return `${MARKER}\n**This changes more than plugins**, so we'll check it by hand. To submit a plugin, only add or change its file in \`plugins/\`.\n\n${footer}`
  }
  const known = reports.filter(report => isId(report?.id) && Array.isArray(report.problems))
  const parts = known.map(describe)
  const misplaced = files.find(
    file => file.startsWith('plugins/') && !/^plugins\/[^/]+\.json$/.test(file),
  )
  if (misplaced)
    parts.push(`❌ ${plain(misplaced)} is in the wrong place. Name it \`plugins/<id>.json\`.`)

  const isFine = passed && known.every(report => report.problems.length === 0)
  if (!isFine && parts.length === 0)
    parts.push('❌ Something went wrong in the check itself. The log below shows what.')
  parts.push(
    isFine
      ? "**The automatic checks passed.** Next, someone reads the code. This usually takes less than a day, and you don't have to do anything until then."
      : "**Some things need fixing.** If something has to change in your plugin, push it to your repository and put the new commit's id in your file here. The check runs again after every change to this pull request.",
  )
  const body = parts.join('\n\n')
  const short = body.length > MAX_LENGTH ? `${body.slice(0, MAX_LENGTH)}...` : body
  return `${MARKER}\n${short}\n\n${footer}`
}

// The comment a pull request gets after its check.
import { isTranslation } from './locales.mjs'
import { isId } from './manifest.mjs'
import { describe, plain } from './report.mjs'

export const MARKER = '<!-- plugin check -->'
const TRANSLATING = 'https://github.com/zevnda/steam-game-idler-plugins/blob/main/TRANSLATING.md'
const DOCS = 'https://steamgameidler.com/docs/plugins/submitting'
// GitHub's own limit is 65,536 characters.
const MAX_LENGTH = 60_000

const isPluginFile = file => /^(plugins|official)\//.test(file)

// Only a reminder: the answers may be somewhere else in the description, which only a person can tell.
function reminderOf({ questions, hasOpenBoxes }) {
  const open = [
    ...questions,
    ...(hasOpenBoxes ? ["The checklist has boxes that aren't ticked"] : []),
  ]
  if (open.length === 0) return []
  return [
    `**Not filled in yet**\n${open.map(item => `- ${item}`).join('\n')}\n\nEdit this pull request's description to add them under their headings, so the review doesn't have to wait for them. This comment stays the same when you do.`,
  ]
}

/** Null when there's nothing to say, which is any pull request that isn't about plugins. */
export function commentFor({ files, reports, passed, runUrl, missing }) {
  if (!files.some(isPluginFile)) return null
  const footer = `[Log](${runUrl}) · [How submitting works](${DOCS})`
  // One that changes the check itself could make it say anything.
  if (!files.every(isPluginFile)) {
    return `${MARKER}\n**This changes more than plugins**, so we'll check it by hand. To submit a plugin, only add or change its file in \`plugins/\`.\n\n${footer}`
  }
  if (files.every(isTranslation)) {
    const text = passed
      ? '**Thank you, the automatic checks passed.** Next, someone reads the translation. It reaches everyone with the next version of the plugin.'
      : '**Something in the translation needs fixing.** Open **Files changed** above: each problem is shown under its line. The check runs again after every change to this pull request.'
    return `${MARKER}\n${text}\n\n[Log](${runUrl}) · [How translating works](${TRANSLATING})`
  }
  const known = reports.filter(report => isId(report?.id) && Array.isArray(report.problems))
  const parts = known.map(describe)
  const misplaced = files.find(
    file => file.startsWith('plugins/') && !/^plugins\/[^/]+\.json$/.test(file),
  )
  if (misplaced)
    parts.push(`❌ ${plain(misplaced)} is in the wrong place. Name it \`plugins/<id>.json\`.`)

  // Not for a pull request that only removes one, which has no reports, or for SGI's own.
  const reminder =
    missing && known.length > 0 && files.every(file => file.startsWith('plugins/'))
      ? reminderOf(missing)
      : []

  const isFine = passed && known.every(report => report.problems.length === 0)
  if (!isFine && parts.length === 0)
    parts.push('❌ Something went wrong in the check itself. The log below shows what.')
  parts.push(
    ...reminder,
    isFine
      ? `**The automatic checks passed.** Next, someone reads the code. This usually takes less than a day${reminder.length > 0 ? '.' : ", and you don't have to do anything until then."}`
      : "**Some things need fixing.** If something has to change in your plugin, push it to your repository and put the new commit's id in your file here. The check runs again after every change to this pull request.",
  )
  const body = parts.join('\n\n')
  const short = body.length > MAX_LENGTH ? `${body.slice(0, MAX_LENGTH)}...` : body
  return `${MARKER}\n${short}\n\n${footer}`
}

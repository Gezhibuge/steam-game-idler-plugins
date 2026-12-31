// The comment a pull request gets once someone has read the code.
export const DOCS = 'https://steamgameidler.com/docs/plugins/submitting'

const VERDICTS = {
  approved: {
    title: '✅ Thanks for submitting your plugin, it has been approved',
    next: "It shows up on SGI's Plugins page a few minutes after this is merged.",
  },
  'needs changes': {
    title: '🛠️ Thanks for submitting your plugin, it needs a few changes before it can be approved',
    reasons: 'What has to change',
    next: "Push the changes to your repository, then put the new commit's id in your file here. We'll look at it again after that.",
  },
  'not approved': {
    title: '❌ Thanks for submitting your plugin, unfortunately it has not been approved',
    reasons: 'Reason',
    next: 'If you think we got something wrong, reply here.',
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

// Which questions of the pull request template still have no answer.
//
// The questions come from the template itself, so changing it there is enough.

const HEADING = /^#{1,6}\s+(.+?)\s*$/
const nameOf = line => line.match(HEADING)?.[1].toLowerCase()

// What's written under each of the template's headings. People can use headings of their own in an answer.
function sectionsOf(text, known) {
  const sections = new Map()
  let current
  for (const line of text.replace(/<!--[^]*?-->/g, '').split(/\r?\n/)) {
    const name = nameOf(line)
    if (name && known.has(name)) sections.set((current = name), [])
    else if (current) sections.get(current).push(line)
  }
  return sections
}

/** The questions without an answer, and whether the checklist has a box that isn't ticked. */
export function missingAnswers(body, template) {
  const headings = template.split(/\r?\n/).flatMap(line => line.match(HEADING)?.[1] ?? [])
  const sections = sectionsOf(body ?? '', new Set(headings.map(heading => heading.toLowerCase())))
  const textOf = heading => (sections.get(heading.toLowerCase()) ?? []).join('\n').trim()
  const checklist = textOf('Checklist')
  return {
    questions: headings.filter(heading => heading.endsWith('?') && !textOf(heading)),
    // Anything in a box counts as ticked. Not everyone uses an x.
    hasOpenBoxes: !checklist || /^\s*[-*+]\s*\[\s*\]/m.test(checklist),
  }
}

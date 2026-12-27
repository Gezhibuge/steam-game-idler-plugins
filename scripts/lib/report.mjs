// What a reviewer needs to know about a plugin, as Markdown. Used for the check's own page and for the
// comment on the pull request.
//
// Nearly all of it was written by the plugin's developer, so it's treated as anyone's text: shortened,
// and unable to be a link, a picture, a heading or a mention.

const MARK = { normal: '⚪', risky: '🟠', dangerous: '🔴' }
const SOURCE = /^https:\/\/github\.com\/[A-Za-z0-9-]+\/[A-Za-z0-9._-]+(\/[A-Za-z0-9._/-]*)?$/
const MAX_LINES = 40

export const plain = (text, max = 400) => {
  const line = String(text).replace(/\s+/g, ' ').trim()
  const short = line.length > max ? `${line.slice(0, max)}...` : line
  return short
    .replace(/[\\`*_[\]()#!|~<>]/g, character => `\\${character}`)
    .replaceAll('@', '@\u200b')
    .replaceAll('://', ':\u200b//')
}
const code = text =>
  `\`${String(text)
    .replace(/[`\s]+/g, ' ')
    .trim()
    .slice(0, 120)}\``
const link = (label, url) => (SOURCE.test(url) ? `[${label}](${url})` : plain(url))
const sentence = text => {
  const line = String(text).trim()
  return plain(line.charAt(0).toUpperCase() + line.slice(1))
}
const array = value => (Array.isArray(value) ? value : [])
const kilobytes = bytes => `${(Number(bytes) / 1024).toFixed(1)} KB`

const bullets = (items, line) => {
  const all = array(items)
  const shown = all.slice(0, MAX_LINES).map(item => `- ${line(item)}`)
  if (all.length > MAX_LINES) shown.push(`- and ${all.length - MAX_LINES} more`)
  return shown.join('\n')
}

export function describe(report) {
  const { problems, name, id, version, author, updateFrom, source, changes } = report
  const failed = array(problems).length > 0
  const parts = [
    `### ${failed ? '❌' : '✅'} ${plain(name || id, 60)} ${plain(version ?? '', 20)}`.trim(),
  ]
  // One that couldn't be built has nothing more to tell.
  if (source) {
    const kind = updateFrom ? `Update from ${plain(updateFrom, 20)}.` : '**New plugin.**'
    const compare = changes ? ` · ${link('What changed', changes)}` : ''
    parts.push(
      `By ${plain(author ?? 'unknown', 60)}. ${kind} ${link('Source at this version', source)}${compare}`,
    )
  }
  if (failed) parts.push(`**Has to be fixed**\n${bullets(problems, sentence)}`)
  for (const warning of array(report.warnings)) parts.push(`> ⚠️ ${plain(warning)}`)
  if (!source) return parts.join('\n\n')

  parts.push(
    `**Permissions**\n${
      bullets(
        report.permissions,
        permission =>
          `${MARK[permission.risk] ?? '❓'} ${code(permission.name)}${permission.isNew ? ' **new**' : ''}`,
      ) || 'None'
    }`,
    `**Worth a look**\n${bullets(report.notes, note => plain(note)) || 'Nothing stood out. The code still gets read.'}`,
  )
  if (array(report.hosts).length > 0)
    parts.push(`Sites mentioned: ${report.hosts.slice(0, MAX_LINES).map(code).join(', ')}`)
  parts.push(
    `<details>\n<summary>${array(report.files).length} files, ${kilobytes(report.size)}</summary>\n\n${bullets(report.files, file => `${code(file.name)} ${kilobytes(file.size)}`)}\n\nsha256 ${code(report.sha256)}\n</details>`,
  )
  return parts.join('\n\n')
}

// The list of plugins in the README, made from the published list so it can't fall behind.
const START = '<!-- plugins:start - written by scripts/readme.mjs, so changes here get replaced -->'
const END = '<!-- plugins:end -->'

// Names and descriptions are written by plugin developers. They're only ever plain text: no links,
// pictures or HTML of their own.
const plain = text =>
  String(text)
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[\\`*_{}[\]<>()#|~!&]/g, character => `&#${character.codePointAt(0)};`)

const row = cells => `| ${cells.join(' | ')} |`
const table = (columns, rows) =>
  [row(columns), `|${'---|'.repeat(columns.length)}`, ...rows.map(row)].join('\n')

// A plugin kept here links to its folder as it is now, instead of at one version.
const linkOf = ({ id, official, source }) => (official ? `./official/${id}` : source)

// The owner of its repository, never an address the developer wrote, which could be someone else's.
const authorLink = ({ official, source }) =>
  official
    ? 'https://github.com/zevnda/steam-game-idler'
    : source.match(/^https:\/\/github\.com\/[A-Za-z0-9-]+/)?.[0]

// GitHub makes the first column as narrow as it can, which would break most names in two.
const onOneLine = text => text.replaceAll(' ', '&nbsp;')

// The same badge SGI shows. Only for plugins made here, and never from what a developer wrote.
const BADGE =
  '<img src="./.github/official.svg" alt="Official" title="Official" width="22" align="absmiddle">'

const cells = plugin => {
  const { name, author, description, official, pro } = plugin
  const by = onOneLine(plain(author))
  const profile = authorLink(plugin)
  const title = `${onOneLine(plain(name))}${official ? BADGE : ''}`
  return [
    `**[${title}](${linkOf(plugin)})**${pro ? onOneLine(` (PRO ${plain(pro)})`) : ''}`,
    plain(description.replace(/\.\s*$/, '')),
    profile ? `[${by}](${profile})` : by,
  ]
}

// GitHub doesn't count pictures when it decides how wide a column is, so the badge of the longest name
// would end up under it. Spaces around the heading make room: one is about half as wide as a letter.
function nameHeading(plugins) {
  const longest = Math.max(0, ...plugins.filter(p => p.official).map(p => p.name.length))
  const spaces = '&nbsp;'.repeat(Math.max(0, longest - 1))
  return `${spaces}Plugin${spaces}`
}

export function pluginList(plugins) {
  const sorted = [...plugins].sort((a, b) => a.name.localeCompare(b.name, 'en'))
  return [
    `Plugins with${BADGE} are made by SGI, and all others by the community`,
    table([nameHeading(sorted), 'What it does', 'Author'], sorted.map(cells)),
  ].join('\n\n')
}

export function withPlugins(readme, plugins) {
  const from = readme.indexOf(START)
  const to = readme.indexOf(END)
  if (from < 0 || to < from)
    throw new Error('README.md has lost the markers its list goes between.')
  // Keeps the file's own line endings.
  const newline = readme.includes('\r\n') ? '\r\n' : '\n'
  const list = `${START}\n\n${pluginList(plugins)}\n\n`.replaceAll('\n', newline)
  return readme.slice(0, from) + list + readme.slice(to)
}

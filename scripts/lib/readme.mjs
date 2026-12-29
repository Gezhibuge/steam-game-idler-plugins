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

// GitHub makes the first column as narrow as it can, which would break most names in two.
const onOneLine = text => text.replaceAll(' ', '&nbsp;')

const cells = plugin => {
  const { name, description, pro } = plugin
  return [
    `**[${onOneLine(plain(name))}](${linkOf(plugin)})**${pro ? onOneLine(` (PRO ${plain(pro)})`) : ''}`,
    plain(description.replace(/\.\s*$/, '')),
  ]
}

export function pluginList(plugins) {
  const sorted = [...plugins].sort((a, b) => a.name.localeCompare(b.name, 'en'))
  const official = sorted.filter(plugin => plugin.official)
  const community = sorted.filter(plugin => !plugin.official)
  const columns = ['Plugin', 'What it does']
  return [
    '### Official',
    table(columns, official.map(cells)),
    '### Community',
    community.length > 0
      ? table(
          [...columns, 'Author'],
          community.map(plugin => [...cells(plugin), plain(plugin.author)]),
        )
      : 'Nothing here yet. Yours could be the first, see [Building a Plugin](#building-a-plugin).',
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

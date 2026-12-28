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

const line = ({ name, author, description, official, source, pro }) =>
  `* **[${plain(name)}](${source})**${official ? '' : ` by ${plain(author)}`}${pro ? ` (PRO ${plain(pro)})` : ''} - ${plain(description.replace(/\.\s*$/, ''))}`

// A plugin kept here links to its folder as it is now, instead of at one version.
const linkOf = ({ id, official, source }) => (official ? `./official/${id}` : source)

export function pluginList(plugins) {
  const lines = wanted =>
    plugins
      .filter(({ official }) => official === wanted)
      .sort((a, b) => a.name.localeCompare(b.name, 'en'))
      .map(plugin => line({ ...plugin, source: linkOf(plugin) }))
  const community = lines(false)
  return [
    '## Made by SGI',
    ...lines(true),
    '## Made by the Community',
    ...(community.length > 0
      ? community
      : [
          'Nothing here yet. Yours could be the first, see [Building a Plugin](#building-a-plugin).',
        ]),
  ]
    .join('\n')
    .replace(/^## .*$/gm, '\n$&\n')
    .trim()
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

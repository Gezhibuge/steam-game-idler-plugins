import { gunzipSync } from 'node:zlib'

/** Each folder in `starters/`, and what it's called when choosing. */
export const STARTERS = {
  javascript: { label: 'JavaScript', hint: 'Nothing to install or build' },
  react: { label: 'React', hint: 'With TypeScript and Tailwind' },
  vue: { label: 'Vue', hint: 'With TypeScript and Tailwind' },
}

/** "My Plugin!" -> "my-plugin". Can still be too short, so check it with `problemWithName`. */
export const idFrom = name =>
  name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 40)
    .replace(/^-+|-+$/g, '')

/** "my-plugin" -> "My Plugin", to suggest a name for a folder that's already there. */
export const nameFrom = folder =>
  folder
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map(word => word[0].toUpperCase() + word.slice(1))
    .join(' ')

// What can be in a folder before there's anything of somebody's own. No starter has a file like these.
const UNIMPORTANT = ['.git', '.gitattributes', '.DS_Store', 'Thumbs.db', 'desktop.ini', 'LICENSE']
/** Whether a folder with these files in it is as good as empty, such as a repository that was just made. */
export const isEmpty = names => names.every(name => UNIMPORTANT.includes(name))

/** Why SGI wouldn't accept a plugin with this name, or null. */
export function problemWithName(name) {
  if ([...name].length > 40) return 'Names can be up to 40 characters.'
  if (/\p{Cc}/u.test(name)) return "Names can't have special characters like tabs in them."
  // The id is made from the name, and has to be 3 to 40 of these.
  if (idFrom(name).length < 3) return 'Use at least 3 letters or numbers (a-z, 0-9).'
  return null
}

/** The files in a .tar.gz from GitHub, by path. Leaves out the folder everything is in. */
export function readTarball(bytes) {
  const tar = gunzipSync(bytes)
  const text = (start, length) =>
    tar
      .toString('utf8', start, start + length)
      .split('\0')[0]
      .trim()
  const files = {}
  for (let at = 0; at + 512 <= tar.length && tar[at] !== 0;) {
    const size = parseInt(text(at + 124, 12), 8) || 0
    const [folder, name] = [text(at + 345, 155), text(at, 100)]
    const type = String.fromCharCode(tar[at + 156])
    if (type === '0' || type === '\0') {
      const path = (folder ? `${folder}/${name}` : name).split('/').slice(1).join('/')
      files[path] = tar.subarray(at + 512, at + 512 + size)
    }
    // A header of 512 bytes, then the contents, filled up to a multiple of that.
    at += 512 + Math.ceil(size / 512) * 512
  }
  return files
}

const escapeRegExp = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The files of a new plugin, from the repository's. Keeps the example's description if there's none. */
export function filesFor(repository, starter, { name, author, description }) {
  const folder = `starters/${starter}/`
  const files = Object.fromEntries(
    Object.entries(repository)
      .filter(([path]) => path.startsWith(folder))
      .map(([path, bytes]) => [path.slice(folder.length), bytes])
      // They're written to disk, so nothing may point outside the new folder.
      .filter(([path]) => path && !path.includes('\\') && !path.split('/').includes('..')),
  )
  const manifestPath = Object.keys(files).find(path => /^(public\/)?manifest\.json$/.test(path))
  if (!manifestPath) throw new Error(`The ${starter} starter project couldn't be found.`)
  const before = JSON.parse(files[manifestPath])
  const replace = (path, changes) => {
    if (!files[path]) return
    let text = files[path].toString('utf8')
    for (const [from, to] of changes) text = text.replaceAll(from, () => to)
    files[path] = Buffer.from(text)
  }
  const id = idFrom(name)
  // As text, to keep how the file looks.
  replace(manifestPath, [
    [`"id": ${JSON.stringify(before.id)}`, `"id": ${JSON.stringify(id)}`],
    [`"name": ${JSON.stringify(before.name)}`, `"name": ${JSON.stringify(name)}`],
    [`"author": ${JSON.stringify(before.author)}`, `"author": ${JSON.stringify(author)}`],
    ...(description
      ? [
          [
            `"description": ${JSON.stringify(before.description)}`,
            `"description": ${JSON.stringify(description)}`,
          ],
          // The example's own text in other languages, which would now say something else.
          ...Object.values(before.translations ?? {}).map(({ description: translated }) => [
            new RegExp(`\\s*"description": ${escapeRegExp(JSON.stringify(translated))},`, 'g'),
            '',
          ]),
        ]
      : []),
  ])
  for (const path of ['package.json', 'package-lock.json'])
    replace(path, [[`"name": ${JSON.stringify(before.id)}`, `"name": ${JSON.stringify(id)}`]])
  replace('README.md', [[`# ${before.name}\n`, `# ${name}\n`]])
  replace('background.js', [
    [`'${before.name} started'`, `'${`${name} started`.replace(/[\\']/g, '\\$&')}'`],
  ])
  return files
}

/** What `types` writes in a plugin's folder: `has` says whether a file is there. */
export function typesFor(repository, has) {
  const known = ['src/sgi.d.ts', 'sgi.d.ts'].find(has)
  const path = known ?? (has('src') ? 'src/sgi.d.ts' : 'sgi.d.ts')
  const files = { [path]: repository['starters/javascript/sgi.d.ts'] }
  // Without one of these, an editor doesn't look at the types.
  if (!has('jsconfig.json') && !has('tsconfig.json'))
    files['jsconfig.json'] = repository['starters/javascript/jsconfig.json']
  if (Object.values(files).some(bytes => !bytes)) throw new Error("The types couldn't be found.")
  return files
}

// SGI's own plugins in other languages. Each has a locales/ folder with one file per language, which
// people fill in and send as a pull request (see TRANSLATING.md). The English text stays in the code
// and the manifest, and is collected from there, so the files always list exactly what can be translated.
//
// When a plugin is packed, what's in those files goes into locales/index.js for its code (translate.js)
// and into the manifest for what SGI shows itself.

// SGI's languages, with the forms a word takes after a number. translate.js picks one of them. Where
// there's one form, a translation is just text.
export const LANGUAGES = {
  'de-DE': ['one', 'other'],
  'es-ES': ['one', 'other'],
  'fr-FR': ['one', 'other'],
  'it-IT': ['one', 'other'],
  'pl-PL': ['one', 'few', 'many'],
  'pt-BR': ['one', 'other'],
  'ru-RU': ['one', 'few', 'many'],
  'tr-TR': ['one', 'other'],
  'zh-CN': ['other'],
}

// Settings that are only a name, which is the same in every language.
const NAMES = ['Epic Games Store', 'GOG', 'itch.io', 'IndieGala']

const INDEX = 'locales/index.js'
const MARKER = '// Filled in when this is packed'
const localeOf = file => /^locales\/([^/]+)\.json$/.exec(file)?.[1]

/** Whether a file in this repository is one people fill in. */
export const isTranslation = file => /^official\/[^/]+\/locales\/[^/]+\.json$/.test(file)

/** Whether a plugin's files are set up for this. */
export const hasLocales = files => files[INDEX]?.toString('utf8').startsWith(MARKER) ?? false

// ---- What there is to translate ----

const TEXT = String.raw`'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"`
const CALL = new RegExp(
  String.raw`(?<![\w$]|(?<!\.\.)\.)(t|later|rich|many)\(\s*(?:(${TEXT})(?:\s*,\s*(${TEXT}))?|(\`))`,
  'g',
)
const read = literal =>
  literal
    .slice(1, -1)
    .replace(/\\(?:u([0-9a-f]{4})|(.))/gi, (_, code, other) =>
      code ? String.fromCharCode(parseInt(code, 16)) : other === 'n' ? '\n' : other,
    )

/** Every text SGI shows from the manifest: [{ text, most }], where `most` is how long it can be. */
const manifestTexts = manifest =>
  [
    { text: manifest.name, most: 40 },
    { text: manifest.description, most: 300 },
    ...(manifest.pages ?? []).map(page => ({ text: page.title, most: 24 })),
    ...(manifest.settings ?? []).flatMap(setting => [
      { text: setting.title, most: 80 },
      { text: setting.description },
      ...(setting.options ?? []).map(option => ({ text: option.label })),
    ]),
  ].filter(({ text }) => text && !NAMES.includes(text))

/** The texts of a plugin by their English: { isPlural, most }. */
export function textsOf(files) {
  const texts = new Map()
  const add = (text, { isPlural = false, most = Infinity } = {}) => {
    const known = texts.get(text)
    if (known && known.isPlural !== isPlural)
      throw new Error(`"${text}" is used both with and without many().`)
    texts.set(text, { isPlural, most: Math.min(most, known?.most ?? Infinity) })
  }
  for (const { text, most } of manifestTexts(JSON.parse(files['manifest.json'])))
    add(text, { most })
  for (const [name, contents] of Object.entries(files)) {
    if (!name.endsWith('.js') || name === INDEX || name === 'translate.js') continue
    for (const [, call, first, second, template] of contents.toString('utf8').matchAll(CALL)) {
      if (template)
        throw new Error(`${name}: ${call}() needs plain text with {names}, not a template.`)
      if (call === 'many' && !second)
        throw new Error(`${name}: many() needs both forms of ${first}.`)
      add(read(call === 'many' ? second : first), { isPlural: call === 'many' })
    }
  }
  return texts
}

// ---- The files people fill in ----

const emptyFor = (language, isPlural) => {
  const forms = LANGUAGES[language]
  return isPlural && forms.length > 1 ? Object.fromEntries(forms.map(form => [form, ''])) : ''
}

/** A language's file with every text in it: what's translated already, and "" for the rest. */
export function fillFile(texts, language, translations = {}) {
  const filled = {}
  for (const [text, { isPlural }] of texts) {
    const empty = emptyFor(language, isPlural)
    const known = translations[text]
    filled[text] =
      typeof empty === 'string' ? (typeof known === 'string' ? known : '') : { ...empty, ...known }
  }
  return `${JSON.stringify(filled, null, 2)}\n`
}

const placeholders = text => [...new Set(text.match(/\{\w+\}/g) ?? [])].sort()
const amount = (text, mark) => text.split(mark).length - 1

/** What's wrong with one translation, or nothing. */
function problemWith(english, translation, { most, form }) {
  if (typeof translation !== 'string') return 'has to be text between quotes'
  if (!translation) return null
  if (!translation.trim()) return 'is only spaces. Leave it "" if it isn\'t translated'
  const wanted = placeholders(english)
  const found = placeholders(translation)
  // "One item" says how many by itself.
  const missing = wanted.filter(
    name => !found.includes(name) && !(form === 'one' && name === '{count}'),
  )
  if (missing.length > 0) return `is missing ${missing.join(' and ')}`
  const extra = found.filter(name => !wanted.includes(name))
  if (extra.length > 0) return `has ${extra.join(' and ')}, which the English doesn't`
  if (/[{}]/.test(translation.replace(/\{\w+\}/g, ''))) return 'has a { or } too many'
  for (const mark of ['**', '`'])
    if (amount(translation, mark) !== amount(english, mark))
      return `needs as many ${mark} as the English`
  // The Discord ones start a line that's shown larger or smaller.
  if (/^(-?#+ )?/.exec(translation)[0] !== /^(-?#+ )?/.exec(english)[0])
    return 'has to start with the same # signs as the English'
  if (
    /https?:|www\.|\b[\w-]+\.(com|net|org|gg|io|me|ru|cn|xyz)\b/i.test(
      translation.replace(/itch\.io/gi, ''),
    ) &&
    !/https?:|www\.|\.\w{2,3}\b/i.test(english)
  )
    return "has a link or web address, which the English doesn't"
  if (/<[a-z/!@#]/i.test(translation) && !/<[a-z/!@#]/i.test(english))
    return "has a <, which the English doesn't"
  // Includes the characters that reverse text or can't be seen.
  if (
    /[\p{Cc}\u200b\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/u.test(
      translation.replace(/\n/g, ''),
    )
  )
    return 'has a character that can\u2019t be seen'
  if ([...translation].length > most)
    return `is longer than the ${most} characters SGI has room for`
  if ([...translation].length > english.length * 4 + 20) return 'is much longer than the English'
  return null
}

/** Every problem in one language's file: [{ line, problem }]. */
export function problemsIn(texts, language, contents) {
  const problems = []
  const lineOf = key => {
    const at = contents.indexOf(`${JSON.stringify(key)}:`)
    return at < 0 ? 1 : contents.slice(0, at).split('\n').length
  }
  if (!LANGUAGES[language])
    return [{ line: 1, problem: `SGI has no language called "${language}".` }]
  let translations
  try {
    translations = JSON.parse(contents)
  } catch (error) {
    const at = Number(/position (\d+)/.exec(error.message)?.[1] ?? 0)
    const line = contents.slice(0, at).split('\n').length
    return [
      {
        line,
        problem: `This isn't valid JSON. Look for a missing quote or comma near line ${line}.`,
      },
    ]
  }
  for (const [text, translation] of Object.entries(translations)) {
    const about = texts.get(text)
    const report = (problem, form) =>
      problems.push({
        line: lineOf(text),
        problem: `The translation of "${text}"${form ? ` (${form})` : ''} ${problem}.`,
      })
    if (!about) {
      problems.push({
        line: lineOf(text),
        problem: `The plugin has no text "${text}". Only change what's on the right.`,
      })
      continue
    }
    const empty = emptyFor(language, about.isPlural)
    if (typeof empty === 'string') {
      const problem = problemWith(text, translation, about)
      if (problem) report(problem)
      continue
    }
    const forms = Object.keys(empty)
    if (
      typeof translation !== 'object' ||
      translation === null ||
      Object.keys(translation).sort().join() !== [...forms].sort().join()
    ) {
      report(`needs ${forms.join(', ')}`)
      continue
    }
    const values = Object.values(translation)
    if (values.some(Boolean) && !values.every(Boolean))
      report(`needs all of ${forms.join(', ')}, or none`)
    for (const form of forms) {
      const problem = problemWith(text, translation[form], { ...about, form })
      if (problem) report(problem, form)
    }
  }
  return problems
}

const isTranslated = value =>
  typeof value === 'string' ? value !== '' : Object.values(value).every(Boolean)

/** How much of a file is done: { done, total }. */
export const progressOf = (texts, translations) => ({
  done: [...texts.keys()].filter(text => translations[text] && isTranslated(translations[text]))
    .length,
  total: texts.size,
})

// ---- Packing ----

// The part of a manifest's "translations" for one language, with only what's translated.
function manifestIn(manifest, translations) {
  const compact = object => {
    const kept = Object.entries(object).filter(([, value]) => value)
    return kept.length > 0 ? Object.fromEntries(kept) : undefined
  }
  const all = (list, entry) => compact(Object.fromEntries((list ?? []).map(entry)))
  return compact({
    name: translations[manifest.name],
    description: translations[manifest.description],
    pages: all(manifest.pages, page => [page.id, translations[page.title]]),
    settings: all(manifest.settings, setting => [
      setting.key,
      compact({
        title: translations[setting.title],
        description: translations[setting.description],
        options: all(setting.options, option => [option.value, translations[option.label]]),
      }),
    ]),
  })
}

/** Puts the translations where the plugin and SGI read them. Leaves the files they came from out. */
export function packLocales(files) {
  if (!hasLocales(files)) return files
  const texts = textsOf(files)
  const packed = { ...files }
  const manifest = JSON.parse(files['manifest.json'])
  const locales = {}
  for (const file of Object.keys(files).filter(localeOf).sort()) {
    const language = localeOf(file)
    const contents = files[file].toString('utf8')
    delete packed[file]
    const problems = problemsIn(texts, language, contents)
    if (problems.length > 0) throw new Error(`${file}: ${problems[0].problem}`)
    const translations = Object.fromEntries(
      Object.entries(JSON.parse(contents)).filter(([, value]) => isTranslated(value)),
    )
    if (Object.keys(translations).length === 0) continue
    locales[language] = translations
    const shown = manifestIn(manifest, translations)
    if (shown) manifest.translations = { ...manifest.translations, [language]: shown }
  }
  packed[INDEX] = Buffer.from(
    `${MARKER.replace('Filled in when this is packed', 'Filled in from the plugin\u2019s translation files')}\nexport const LOCALES = ${JSON.stringify(locales, null, 1)}\n`,
  )
  packed['manifest.json'] = Buffer.from(JSON.stringify(manifest, null, 2))
  return packed
}

// Checks a plugin's manifest and files. SGI checks them again itself (src-tauri/src/plugins/ in the
// app's repo) and has the final say; this is so a developer hears about a problem in their pull
// request instead of from a user. Keep the two in step.

import { addedLater } from './added.mjs'

const ID = /^(?!-)(?!.*--)[a-z0-9-]{3,40}(?<!-)$/
const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/
const DEVICE = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i
const HOST = /^(\*|(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)*)$/
const SCREENSHOT = /^[\w-]+\.(png|jpe?g|webp)$/i
const FIXED = {
  notifications: 'normal',
  clipboard: 'normal',
  idle: 'normal',
  features: 'normal',
  'features-start': 'risky',
  'discord-status': 'normal',
  secrets: 'normal',
  'steam-messages': 'risky',
  'steam-game-servers': 'risky',
  'steam-web-read': 'normal',
  'steam-web': 'risky',
  'steam-guard': 'dangerous',
}
const NORMAL_SERVICES = [
  'Community',
  'FamilyGroups',
  'FriendsList',
  'GameNotifications',
  'Parties',
  'Player',
  'PublishedFile',
  'SteamNotification',
  'StoreBrowse',
  'StoreQuery',
  'UserGameActivity',
  'UserGameNotes',
  'UserNews',
  'UserReviews',
  'Video',
]

// The names in a "screenshots" folder that are screenshots, in the order they're shown.
export const screenshotsIn = names => names.filter(name => SCREENSHOT.test(name)).sort()

export const isId = value => typeof value === 'string' && ID.test(value)
export const isVersion = value => typeof value === 'string' && VERSION.test(value)

// Whether something calls itself SGI. "Something for SGI" is fine.
export const isOurName = name =>
  // With other letters in it, it may as well say "statistics for SGI"
  !/\p{L}/u.test(name.replace(/[a-z]/gi, '')) &&
  /^(the|official)*(sgi|steamgameidler)(app|official)*$/.test(
    name.toLowerCase().replace(/[^a-z]/g, ''),
  )

/** What a plugin is called, first in the developer's own language. */
export const namesOf = ({ name, translations }) =>
  [name, ...Object.values(translations ?? {}).map(text => text?.name)].filter(
    text => typeof text === 'string',
  )

export const compareVersions = (a, b) => {
  const [x, y] = [a, b].map(version => version.split('.').map(Number))
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]
}

export const isSafePath = path =>
  typeof path === 'string' &&
  path.length > 0 &&
  path.length <= 200 &&
  path.split('/').every(part => /^(?!\.)[A-Za-z0-9._-]+(?<!\.)$/.test(part) && !DEVICE.test(part))

// SGI's own services, which no plugin can reach.
const isOwnHost = host =>
  /(^|\.)(steamgameidler\.com|apibase\.vercel\.app|leaderboard\.cdn-steamgameidler\.com)$/.test(
    host,
  )

// 'normal', 'risky' or 'dangerous', or null for one SGI doesn't have.
export function riskOf(permission) {
  if (typeof permission !== 'string') return null
  if (Object.hasOwn(FIXED, permission)) return FIXED[permission]
  const [kind, value] = [
    permission.slice(0, permission.indexOf(':')),
    permission.slice(permission.indexOf(':') + 1),
  ]
  if (kind === 'net') return HOST.test(value) && !isOwnHost(value) ? 'normal' : null
  if (kind !== 'steam' || value.toLowerCase().startsWith('twofactor')) return null
  // Only a service that's harmless to read has changing things as a separate permission.
  if (value.endsWith(':write')) return NORMAL_SERVICES.includes(value.slice(0, -6)) ? 'risky' : null
  if (value !== '*' && !/^[A-Za-z0-9]+$/.test(value)) return null
  return NORMAL_SERVICES.includes(value) ? 'normal' : 'risky'
}

const isLabel = (value, max) =>
  typeof value === 'string' &&
  value.trim().length > 0 &&
  [...value].length <= max &&
  // Includes the characters that reverse text, which can disguise a name.
  !/[\p{Cc}\u200e\u200f\u202a-\u202e\u2066-\u2069]/u.test(value)

// Every problem found, so a developer can fix them all at once. Empty when it's fine. `isOurs` is for a
// plugin kept in this repository.
export function findProblems(files, { isOurs = false } = {}) {
  const problems = []
  const check = (ok, problem) => ok || problems.push(problem)
  for (const name of Object.keys(files))
    check(
      isSafePath(name),
      `"${name}" isn't an allowed file name. Use a-z, 0-9, dots, dashes and underscores.`,
    )
  const lower = Object.keys(files).map(name => name.toLowerCase())
  check(
    new Set(lower).size === lower.length,
    'two files have names that only differ in upper and lower case.',
  )
  if (!files['manifest.json']) return [...problems, 'manifest.json is missing.']
  let manifest
  try {
    manifest = JSON.parse(files['manifest.json'])
  } catch (error) {
    return [...problems, `manifest.json isn't valid JSON: ${error.message}`]
  }

  check(isId(manifest.id), '"id" must be 3-40 characters of a-z, 0-9 and single dashes.')
  check(isLabel(manifest.name, 40), '"name" must be 1-40 characters.')
  // Only the obvious ones. The reviewer gets a list of the names for the rest.
  check(
    isOurs || !namesOf(manifest).some(isOurName),
    'a plugin can\'t be called SGI or Steam Game Idler, also not in "translations".',
  )
  check(isLabel(manifest.author, 60), '"author" must be 1-60 characters.')
  check(isLabel(manifest.description, 300), '"description" must be 1-300 characters.')
  check(
    manifest.changes === undefined ||
      (typeof manifest.changes === 'string' && manifest.changes.length <= 1000),
    '"changes" must be text of up to 1000 characters.',
  )
  check(isVersion(manifest.version), '"version" must look like 1.2.3.')
  check(
    manifest.minAppVersion === undefined || isVersion(manifest.minAppVersion),
    '"minAppVersion" must look like 1.2.3.',
  )
  check(
    manifest.scope === undefined || ['account', 'app'].includes(manifest.scope),
    '"scope" must be "account" or "app".',
  )
  // The PRO plan it needs. SGI does the rest: it only installs and runs it for people who have that plan.
  check(
    [undefined, null, 'casual', 'gamer'].includes(manifest.pro),
    '"pro" must be "casual" or "gamer".',
  )
  check(isOurs || !manifest.pro, 'only plugins made by SGI can use "pro".')
  const pages = manifest.pages ?? []
  const settings = manifest.settings ?? []
  check(manifest.background || pages.length > 0, 'a plugin needs a "background" script or a page.')
  check(pages.length <= 8, 'a plugin can have up to 8 pages.')
  check(
    !(settings.length > 0 && manifest.settingsPage),
    'use either "settings" or "settingsPage", not both.',
  )
  const seen = new Set()
  for (const page of pages) {
    check(
      isId(page.id) && page.id !== 'settings' && !seen.has(page.id),
      `page id "${page.id}" must be unique, 3-40 of a-z, 0-9 and dashes, and not "settings".`,
    )
    check(isLabel(page.title, 24), `page "${page.id}" needs a title of 1-24 characters.`)
    seen.add(page.id)
  }
  const keys = new Set()
  for (const setting of settings) {
    check(
      typeof setting.key === 'string' &&
        setting.key &&
        setting.key.length <= 60 &&
        !keys.has(setting.key),
      `setting key "${setting.key}" must be unique and 1-60 characters.`,
    )
    check(isLabel(setting.title, 80), `setting "${setting.key}" needs a title of 1-80 characters.`)
    check(
      hasValidDefault(setting),
      `setting "${setting.key}" needs a "type" SGI knows and a "default" that fits it.`,
    )
    keys.add(setting.key)
  }
  for (const permission of manifest.permissions ?? []) {
    check(riskOf(permission) !== null, `SGI has no "${permission}" permission.`)
  }
  check(
    manifest.discordAppId === undefined || /^\d{17,20}$/.test(manifest.discordAppId),
    '"discordAppId" must be your Discord application\'s ID, in quotes.',
  )
  const worksOn = isVersion(manifest.minAppVersion) ? manifest.minAppVersion : '0.0.0'
  const tooNew = addedLater(manifest, files).filter(
    ({ version }) => compareVersions(worksOn, version) < 0,
  )
  if (tooNew.length > 0) {
    const newest = tooNew
      .map(({ version }) => version)
      .sort(compareVersions)
      .at(-1)
    const list = tooNew.map(({ what, version }) => `${what} (${version})`).join(', ')
    problems.push(
      `it uses things older versions of SGI don't have: ${list}. Set "minAppVersion" to "${newest}" or newer.`,
    )
  }
  for (const [language, text] of Object.entries(manifest.translations ?? {})) {
    if (typeof text !== 'object' || text === null) {
      problems.push(`translations: "${language}" must be an object.`)
      continue
    }
    const fits = (values, max) =>
      Object.values(values ?? {}).every(value => value === undefined || isLabel(value, max))
    const settingsText = Object.values(text.settings ?? {})
    check(
      /^[a-z]{2,3}(-[A-Z]{2})?$/.test(language),
      `translations: "${language}" must be a language code like "de" or "de-DE".`,
    )
    check(
      fits({ name: text.name }, 40) &&
        fits({ description: text.description }, 300) &&
        fits(text.pages, 24) &&
        fits(
          settingsText.map(setting => setting?.title),
          80,
        ),
      `translations: "${language}" has text that's empty or longer than what it replaces can be.`,
    )
  }
  const icon = manifest.icon ?? {}
  check(
    icon.image || (icon.symbol && /^#[0-9a-f]{6}$/i.test(icon.color ?? '')),
    '"icon" needs an "image", or a "symbol" (or "tabler" name) with a "color" like #1a2b3c.',
  )
  const used = [
    icon.symbol ?? icon.image,
    manifest.background,
    manifest.settingsPage,
    ...pages.map(page => page.file),
  ]
  for (const file of used.filter(Boolean))
    check(files[file], `${file} is in the manifest but not in the plugin.`)
  return problems
}

function hasValidDefault({ type, default: value, options, min, max }) {
  switch (type) {
    case 'switch':
      return typeof value === 'boolean'
    case 'text':
      return typeof value === 'string'
    case 'number':
      return typeof value === 'number' && value >= (min ?? -Infinity) && value <= (max ?? Infinity)
    case 'select':
      return Array.isArray(options) && options.some(option => option.value === value)
    default:
      return false
  }
}

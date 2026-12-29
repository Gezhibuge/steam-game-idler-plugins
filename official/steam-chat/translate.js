// Shows this plugin's text in the language SGI is set to. The translations are in locales/, and anything
// that isn't translated yet stays in English. Each of SGI's own plugins has the same copy of this file.
//
// scripts/locales.mjs finds the texts by reading the code, so they have to be written out in the call.

import { LOCALES } from './locales/index.js'

const language = () => (sgi.language ?? 'en-US').split('-')[0]
const find = text => LOCALES[sgi.language]?.[text]

// Which form a word takes after a number. Background scripts don't have Intl.PluralRules.
const slavic = isOne => count => {
  const [last, lastTwo] = [count % 10, count % 100]
  if (isOne(count, last, lastTwo)) return 'one'
  // A part of one, like 1.5, takes this one too.
  if (count % 1 !== 0 || (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14))) return 'few'
  return 'many'
}
const upToTwo = count => (count < 2 ? 'one' : 'other')
const FORMS = {
  fr: upToTwo,
  pt: upToTwo,
  pl: slavic(count => count === 1),
  ru: slavic((count, last, lastTwo) => last === 1 && lastTwo !== 11),
}
const formOf = count => (FORMS[language()] ?? (count => (count === 1 ? 'one' : 'other')))(count)

// In one go, so that a name with something like {count} in it stays as it is.
const fill = (text, values) =>
  text.replace(/\{(\w+)\}/g, (all, name) => (Object.hasOwn(values, name) ? String(values[name]) : all))

/** t('Hello {name}', { name }) */
export const t = (text, values = {}) => fill(find(text) || text, values)

/** many('{count} game', '{count} games', count) */
export function many(one, other, count, values = {}) {
  const found = find(other)
  const text = (typeof found === 'object' ? found[formOf(count)] : found) || (count === 1 ? one : other)
  return fill(text, { count, ...values })
}

/** For a text that's kept somewhere first. Show it with t(). */
export const later = text => text

/** The pieces of a text with an element in it: rich('Made by {link}', { link: element }) */
export const rich = (text, values) =>
  t(text)
    .split(/(\{\w+\})/)
    .filter(Boolean)
    .map(piece => values[piece.slice(1, -1)] ?? piece)

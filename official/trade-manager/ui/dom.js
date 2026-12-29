// Small helpers for building the pages. Everything is set as text, never as HTML: names, notes and item
// names are written by other people.

import { many, t } from '../translate.js'
import { icon } from './icons.js'

/** make('div.class', { title: 'x', onclick }, ...children) */
export function make(what, props = {}, ...children) {
  const [tag, ...classes] = what.split('.')
  const element = document.createElement(tag)
  if (classes.length > 0) element.className = classes.join(' ')
  if (tag === 'button') element.type = 'button'
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined) continue
    if (name in element) element[name] = value
    else element.setAttribute(name, value)
  }
  element.append(...children.filter(child => child !== null && child !== undefined && child !== false))
  return element
}

export const page = document.getElementById('page')
export const show = (...children) => page.replaceChildren(...children.filter(Boolean))

/** `kind` is '', 'primary', 'danger', 'warning' or 'ghost'. */
export const button = (text, onclick, { kind = '', symbol } = {}) =>
  make(`button.sgi-button${kind && `.${kind}`}`, { onclick }, symbol && icon(symbol), text)

export const empty = (symbol, text, ...more) => make('div.sgi-empty', {}, icon(symbol), make('p', {}, text), ...more)
export const spinner = () => make('div.sgi-empty', {}, make('span.sgi-spinner', { role: 'status', 'aria-label': t('Loading') }))

const NO_PICTURE = 'fef49e7fa7e1997310d705b2a6158ff8dc1cdfeb'
export const face = person =>
  make(`span.face${person.isOnline ? '.online' : ''}`, {}, make('img', {
    alt: '',
    loading: 'lazy',
    src: `https://avatars.steamstatic.com/${/^0*$/.test(person.avatar ?? '') ? NO_PICTURE : person.avatar}_medium.jpg`,
  }))

export const pictureOf = (item, size) =>
  item.icon
    ? make('img.picture', { alt: '', loading: 'lazy', src: `https://community.steamstatic.com/economy/image/${item.icon}/${size}fx${size}f` })
    : make('span.picture')

// Steam's numbers for currencies, and the ones it counts in whole units instead of hundredths.
const CURRENCIES = {
  1: 'USD', 2: 'GBP', 3: 'EUR', 4: 'CHF', 5: 'RUB', 6: 'PLN', 7: 'BRL', 8: 'JPY', 9: 'NOK', 10: 'IDR',
  11: 'MYR', 12: 'PHP', 13: 'SGD', 14: 'THB', 15: 'VND', 16: 'KRW', 17: 'TRY', 18: 'UAH', 19: 'MXN',
  20: 'CAD', 21: 'AUD', 22: 'NZD', 23: 'CNY', 24: 'INR', 25: 'CLP', 26: 'PEN', 27: 'COP', 28: 'ZAR',
  29: 'HKD', 30: 'TWD', 31: 'SAR', 32: 'AED', 34: 'ARS', 35: 'ILS', 37: 'KZT', 38: 'KWD', 39: 'QAR',
  40: 'CRC', 41: 'UYU',
}
const WHOLE = [8, 15, 16, 25]

let currency = 1
/** What prices are in. background.js finds out from Steam and sends it along. */
export function setCurrency(code) {
  currency = code ?? currency
}
export const money = amount =>
  new Intl.NumberFormat(sgi.language, {
    style: 'currency',
    currency: CURRENCIES[currency] ?? 'USD',
    currencyDisplay: 'narrowSymbol',
  }).format(WHOLE.includes(currency) ? amount : amount / 100)

/** What advice.js found, in words. */
export function warningText({ kind, amount, days }) {
  if (kind === 'nothing') return t('You get nothing back for this.')
  if (kind === 'loss') return t('You would lose about {amount}.', { amount: money(amount) })
  return many(
    'This account is only {count} day old. Many scams come from new accounts.',
    'This account is only {count} days old. Many scams come from new accounts.',
    days,
  )
}

/** On the button that has to be pressed twice. */
export const givesWhat = count => many('Give {count} item?', 'Give {count} items?', count)
export const holdText = days =>
  many('Steam would hold the items for {count} day.', 'Steam would hold the items for {count} days.', days)

const UNITS = [['year', 31536000], ['month', 2592000], ['day', 86400], ['hour', 3600], ['minute', 60]]
export function ago(seconds) {
  const past = Math.max(60, Date.now() / 1000 - seconds)
  const [unit, length] = UNITS.find(([, length]) => past >= length)
  return new Intl.RelativeTimeFormat(sgi.language, { numeric: 'auto' }).format(-Math.floor(past / length), unit)
}

/** What's worth knowing about someone, in one line. */
export function about(person) {
  const known = []
  if (person.level !== null && person.level !== undefined) known.push(t('Level {level}', { level: person.level }))
  if (person.isFriend) known.push(t('your friend'))
  const days = person.createdAt ? (Date.now() / 1000 - person.createdAt) / 86400 : null
  if (!person.isFriend && days !== null) known.push(t('account made {when}', { when: ago(person.createdAt) }))
  const text = known.join(', ')
  return text && text[0].toUpperCase() + text.slice(1)
}

/** Says something briefly at the bottom of the page. */
export function say(text) {
  document.querySelector('.toast')?.remove()
  const toast = make('div.toast', { role: 'status' }, text)
  document.body.append(toast)
  setTimeout(() => toast.remove(), 4000)
}

// The old way of copying, since it needs no permission: it's what pressing Ctrl+C does.
export function copy(text) {
  const box = make('textarea', { value: text })
  document.body.append(box)
  box.select()
  document.execCommand('copy')
  box.remove()
}

/** Turns a button into a second press, for something that can't be undone. */
export function askAgain(element, question) {
  if (element.classList.contains('warning')) return true
  element.classList.remove('primary')
  element.classList.add('warning')
  element.replaceChildren(question)
  return false
}

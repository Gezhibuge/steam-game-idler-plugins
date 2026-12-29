// Small helpers for building the page. Everything is set as text, never as HTML: names and messages are
// written by other people.

import { later, t } from '../translate.js'
import { icon } from './icons.js'

export const $ = id => document.getElementById(id)

/** make('div.class', { title: 'x', onclick }, ...children) */
export function make(what, props = {}, ...children) {
  const [tag, ...classes] = what.split('.')
  const element = document.createElement(tag)
  element.className = classes.join(' ')
  if (tag === 'button') element.type = 'button'
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined) continue
    if (name in element) element[name] = value
    else element.setAttribute(name, value)
  }
  element.append(...children.filter(child => child !== null && child !== undefined && child !== false))
  return element
}

export const iconButton = (name, label, onclick) =>
  make('button.sgi-button.ghost.icon', { 'aria-label': label, 'data-tooltip': label, onclick }, icon(name))

const [OFFLINE, ONLINE, BUSY, AWAY] = [later('Offline'), later('Online'), later('Busy'), later('Away')]
// By Steam's number for each.
const STATES = [OFFLINE, ONLINE, BUSY, AWAY, AWAY, ONLINE, ONLINE]

export const nameOf = person => person.nickname || person.name
export const isOnline = person => person.playing || (person.state > 0 && person.state < 7)

export function statusOf(person) {
  if (person.playing) return person.game ? t('Playing {game}', { game: person.game }) : t('In a game')
  if (isOnline(person)) return t(STATES[person.state])
  return person.lastOnline ? t('Last online {when}', { when: ago(person.lastOnline) }) : t(OFFLINE)
}

function ago(seconds) {
  const minutes = Math.max(1, Math.round((Date.now() / 1000 - seconds) / 60))
  const [amount, unit] =
    minutes < 60
      ? [minutes, 'minute']
      : minutes < 60 * 24
        ? [Math.round(minutes / 60), 'hour']
        : minutes < 60 * 24 * 30
          ? [Math.round(minutes / 60 / 24), 'day']
          : minutes < 60 * 24 * 365
            ? [Math.round(minutes / 60 / 24 / 30), 'month']
            : [Math.round(minutes / 60 / 24 / 365), 'year']
  return new Intl.RelativeTimeFormat(sgi.language, { numeric: 'auto' }).format(-amount, unit)
}

export const timeOf = seconds =>
  new Date(seconds * 1000).toLocaleTimeString(sgi.language, { hour: '2-digit', minute: '2-digit' })

const dayNumber = date => Math.round(new Date(date).setHours(0, 0, 0, 0) / 86400000)

/** Today, Yesterday, a weekday or a date. */
export function dayOf(seconds) {
  const date = new Date(seconds * 1000)
  const days = dayNumber(Date.now()) - dayNumber(date)
  if (days < 2) {
    const name = new Intl.RelativeTimeFormat(sgi.language, { numeric: 'auto' }).format(-days, 'day')
    return name[0].toLocaleUpperCase(sgi.language) + name.slice(1)
  }
  if (days < 7) return date.toLocaleDateString(sgi.language, { weekday: 'long' })
  return date.toLocaleDateString(sgi.language, { dateStyle: 'medium' })
}

const shortDay = seconds => {
  const days = dayNumber(Date.now()) - dayNumber(seconds * 1000)
  if (days < 1) return timeOf(seconds)
  const how = days < 7 ? { weekday: 'short' } : { day: 'numeric', month: 'short' }
  return new Date(seconds * 1000).toLocaleDateString(sgi.language, how)
}
export { shortDay }

const NO_PICTURE = 'fef49e7fa7e1997310d705b2a6158ff8dc1cdfeb'

/** Someone's picture, with a dot for whether they're there. */
export function face(person, { dot = true } = {}) {
  const status = !dot ? '' : person.playing ? '.playing' : isOnline(person) ? `.online` : '.offline'
  const picture = make('img', {
    alt: '',
    src: `https://avatars.steamstatic.com/${person.avatar || NO_PICTURE}_medium.jpg`,
  })
  return make(`span.face${status}`, {}, picture)
}

/** A group's picture, or its initials. */
export function badgeOf(group) {
  const initials = [...group.name.matchAll(/(^|\s)(\S)/g)].slice(0, 2).map(match => match[2])
  const element = make('span.face.group', {}, initials.join('').toLocaleUpperCase())
  if (group.avatar) {
    const picture = make('img', {
      alt: '',
      src: `https://avatars.steamstatic.com/${group.avatar}_medium.jpg`,
      onerror: () => picture.remove(),
    })
    element.append(picture)
  }
  return element
}

/** Says something briefly at the bottom of the page. */
export function say(text) {
  document.querySelector('.toast')?.remove()
  const toast = make('div.toast', { role: 'status' }, text)
  document.body.append(toast)
  setTimeout(() => toast.remove(), 3500)
}

/** Runs something that can fail, and says why if it does. */
export async function attempt(action) {
  try {
    return await action()
  } catch (error) {
    say(error.message)
    return undefined
  }
}

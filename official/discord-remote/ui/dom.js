// Small helpers for building the page. Everything is set as text, never as HTML: server and game names
// are written by other people.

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

/** `kind` is '', 'primary', 'danger', 'ghost' or 'small'. Join two with a dot. */
export const button = (text, onclick, { kind = '', symbol } = {}) =>
  make(`button.sgi-button${kind && `.${kind}`}`, { onclick }, symbol && icon(symbol), text)

export const link = (text, url) => make('button.link', { onclick: () => sgi.openLink(url) }, text, icon('external-link'))

/** Runs something with its button off, and says under it if it fails. */
export async function act(control, work) {
  const row = control.closest('.row') ?? control
  row.parentElement.querySelector('.problem')?.remove()
  control.disabled = true
  try {
    await work()
  } catch (error) {
    row.after(make('p.problem', {}, error.message))
  }
  control.disabled = false
}

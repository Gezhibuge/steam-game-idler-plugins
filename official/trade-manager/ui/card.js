// One trade offer, as every page draws it.

import { later, t } from '../translate.js'
import { about, ago, face, holdText, make, money, pictureOf, warningText } from './dom.js'
import { icon } from './icons.js'

const RATINGS = { good: ['success', later('Good for you')], careful: ['warning', later('Be careful')] }

/** Everything to watch out for, in one box. */
export const warning = notes =>
  make('div.sgi-notice.warning', {}, icon('warning'), make('div', {}, ...notes.map(note => make('p', {}, note))))

export function drawItem(item) {
  const price = item.value === null || item.value === undefined ? null : make('b', {}, money(item.value))
  const label = item.missing
    ? make('span.danger', {}, t('No longer available'))
    : item.label && make(`span.${item.tone}`, {}, item.label)
  return make(
    'div.item',
    { title: item.name },
    pictureOf(item, 96),
    make(
      'div.text',
      {},
      make('b', {}, item.amount > 1 ? `${item.name} x${item.amount}` : item.name),
      make('span.quiet', {}, item.type.replace(/ Trading Card$/, '')),
      (price || label) && make('span.facts', {}, price, label),
    ),
  )
}

const side = (title, items, total) =>
  make(
    'section',
    {},
    make('header', {}, make('span.quiet', {}, title), total !== null && total !== undefined && items.length > 0 && make('b', { title: t('About, going by the Steam Market') }, money(total))),
    items.length > 0 ? make('div.items', {}, ...items.map(drawItem)) : make('p.quiet', {}, t('Nothing')),
  )

/** `when` and `status` go in the corner. `buttons` go below, the ones after null to the right. */
export function drawOffer(offer, { status, when = ago(offer.createdAt), left = [], right = [] } = {}) {
  const [tone, text] = RATINGS[offer.rating] ?? []
  const { person } = offer
  const notes = [
    ...(offer.warnings ?? []).map(warningText),
    // Only yours to know before accepting: an old offer has been through it.
    ...(left.length > 0 && person.holdDays > 0 ? [holdText(person.holdDays)] : []),
  ]
  return make(
    'article.sgi-card',
    {},
    make(
      'header.who',
      {},
      face(person),
      make('div.text', {}, make('b', {}, person.name), make('span.quiet', {}, about(person))),
      status && make('span.sgi-badge', {}, status),
      !status && text && make(`span.sgi-badge.${tone}`, {}, t(text)),
      make('span.quiet', {}, when),
    ),
    make(
      'div.sides',
      {},
      side(t('You give'), offer.give, offer.giveTotal),
      make('span.swap', {}, icon('exchange')),
      side(t('You get'), offer.get, offer.getTotal),
    ),
    offer.note && make('p.note', {}, offer.note),
    notes.length > 0 && warning(notes),
    (left.length > 0 || right.length > 0) && make('footer', {}, ...left, make('span.gap'), ...right),
  )
}

/** Runs something with the offer's buttons off, and says so on it if it fails. */
export async function act(event, action) {
  const card = event.currentTarget.closest('article')
  const buttons = [...card.querySelectorAll('button')]
  card.querySelector('.problem')?.remove()
  for (const each of buttons) each.disabled = true
  try {
    return await action()
  } catch (error) {
    card.append(make('p.problem', {}, error.message))
    for (const each of buttons) each.disabled = false
    return undefined
  }
}

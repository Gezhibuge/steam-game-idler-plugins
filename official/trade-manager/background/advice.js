// What to make of an offer. Everything here only looks at what it's given, so each rule can be read and
// tested by itself. The first two decide what may be accepted without asking, so they're strict:
// anything unclear is left for the user.

import { t } from '../translate.js'

const ACTIVE = 2 // Steam's trade_offer_state for one waiting for an answer.
const NEW_ACCOUNT_DAYS = 30

/** Takes Steam's own offer: it has to say plainly that nothing leaves and something arrives. */
export const isGift = raw =>
  raw.trade_offer_state === ACTIVE &&
  raw.is_our_offer === false &&
  (raw.items_to_give === undefined ||
    (Array.isArray(raw.items_to_give) && raw.items_to_give.length === 0)) &&
  Array.isArray(raw.items_to_receive) &&
  raw.items_to_receive.length > 0 &&
  !raw.items_to_receive.some(item => item.missing)

/**
 * Whether an offer swaps spare trading cards for as many missing ones, game for game. `owned` is how
 * many you have of each card, by market name.
 */
export function isFairSwap(offer, owned) {
  const { give, get } = offer
  if (give.length === 0 || give.length !== get.length) return false
  if (![...give, ...get].every(item => item.card?.appId && item.marketName && item.amount === 1 && !item.missing)) {
    return false
  }
  const sets = items => items.map(setOf).sort().join()
  if (sets(give) !== sets(get)) return false

  const giving = count(give)
  const getting = count(get)
  // One of each stays with you, and each one you get is a card you don't have.
  return (
    [...giving].every(([name, amount]) => (owned.get(name) ?? 0) > amount) &&
    [...getting].every(([name, amount]) => amount === 1 && !owned.has(name))
  )
}

function count(items) {
  const counts = new Map()
  for (const { marketName, amount } of items) counts.set(marketName, (counts.get(marketName) ?? 0) + amount)
  return counts
}

/** The spare cards two people could swap so that both gain one they don't have, game for game. */
export function findSwaps(mine, theirs) {
  const spares = (items, others) => {
    const counts = count(items)
    const theirCounts = count(others)
    const seen = new Set()
    return items.filter(item => {
      if (counts.get(item.marketName) < 2 || theirCounts.has(item.marketName) || seen.has(item.marketName)) return false
      seen.add(item.marketName)
      return true
    })
  }
  const cards = items => items.filter(item => item.card?.appId && item.marketName)
  const waiting = new Map()
  for (const item of spares(cards(theirs), cards(mine))) {
    const set = setOf(item)
    waiting.set(set, [...(waiting.get(set) ?? []), item])
  }
  const give = []
  const get = []
  for (const item of spares(cards(mine), cards(theirs))) {
    const match = waiting.get(setOf(item))?.shift()
    if (!match) continue
    give.push(item)
    get.push(match)
  }
  return { give, get }
}

/** What the items on one side are worth together, or null if that isn't known for all of them. */
export const total = (items, by = 'value') =>
  items.some(item => item[by] === null || item[by] === undefined)
    ? null
    : items.reduce((sum, item) => sum + item[by] * item.amount, 0)

/** How much more you give than you get, or null if it isn't worth mentioning. */
function lossOf({ give, get }) {
  const giving = total(give)
  const getting = total(get)
  if (giving === null || getting === null || getting >= giving) return null
  const usdGiving = total(give, 'usd')
  const usdGetting = total(get, 'usd')
  // A few cents either way is normal for cards. Without Steam's guess in dollars there's no telling how
  // much a number in another currency is, so only a big difference counts.
  const isBig =
    usdGiving !== null && usdGetting !== null
      ? usdGiving - usdGetting >= 50 && getting < giving * 0.7
      : getting < giving * 0.5
  return isBig ? giving - getting : null
}

/** Notes on single items: a card you'd be left without, or one you need. */
export function labelItems(offer, owned, missing) {
  const giving = count(offer.give)
  const getting = count(offer.get)
  const give = offer.give.map(item => {
    const have = owned.get(item.marketName) ?? 0
    if (!item.card || have === 0) return item
    // The same card can be on both sides.
    const left = have - giving.get(item.marketName) + (getting.get(item.marketName) ?? 0)
    if (left <= 0) return { ...item, label: t('Your last one'), tone: 'warning' }
    return { ...item, label: t('You have {count}', { count: have }), tone: 'muted' }
  })
  const get = offer.get.map(item => {
    if (!item.card) return item
    const needed = missing.get(setOf(item))
    if (needed?.map(bareName).includes(bareName(item.name))) {
      const arriving = offer.get.filter(other => other.card && setOf(other) === setOf(item)).map(other => bareName(other.name))
      const completes = needed.every(name => arriving.includes(bareName(name)))
      return { ...item, label: completes ? t('Completes the set') : t('You need this'), tone: 'success' }
    }
    const have = owned.get(item.marketName) ?? 0
    return have > 0 ? { ...item, label: t('You have {count}', { count: have }), tone: 'muted' } : item
  })
  return { ...offer, give, get }
}

/** Which set of cards one belongs to: a game's, or the foil one it has too. */
export const setOf = ({ card }) => `${card.appId}/${card.foil ? 'foil' : ''}`
// Steam adds to some cards' names, but not on the page that lists the set.
const bareName = name => name.replace(/\s*\((Foil|Trading Card|Foil Trading Card)\)$/i, '')

/** { rating: 'good' | 'careful' | null, warnings: [{ kind, ... }] } */
export function judge(offer, person, now) {
  const { give, get } = offer
  const giving = total(give)
  const getting = total(get)
  const warnings = []
  const loss = lossOf(offer)
  if (give.length > 0 && get.length === 0) warnings.push({ kind: 'nothing' })
  else if (loss !== null) warnings.push({ kind: 'loss', amount: loss })
  if (give.length > 0 && person.createdAt > 0) {
    const days = Math.floor((now - person.createdAt) / (24 * 60 * 60))
    if (days < NEW_ACCOUNT_DAYS) warnings.push({ kind: 'new', days })
  }
  if (warnings.length > 0) return { rating: 'careful', warnings }
  const isGood = give.length === 0 || (giving !== null && getting !== null && getting >= giving)
  return { rating: isGood && get.length > 0 ? 'good' : null, warnings }
}

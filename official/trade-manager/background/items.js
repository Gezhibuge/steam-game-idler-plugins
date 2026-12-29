// Reads items and inventories into the small shape the rest of the plugin uses.

import { t } from '../translate.js'
import { me, remember, steam } from './steam.js'

const PAGE = 2000
const MOST_PAGES = 10

export const COMMUNITY = '753'
// Where each game keeps its items: app id, then context id.
const CONTEXTS = { 753: '6', 730: '2', 440: '2', 570: '2' }

/** `about` is Steam's description of the item, which several identical ones share. */
export function readItem(asset, about = {}) {
  const tag = category => about.tags?.find(tag => tag.category === category)
  const isCard = tag('item_class')?.internal_name === 'item_class_2'
  return {
    appId: String(asset.appid),
    contextId: String(asset.contextid),
    assetId: String(asset.assetid),
    amount: Number(asset.amount ?? 1),
    name: about.market_name || about.name || t('Unknown item'),
    marketName: about.market_hash_name || '',
    type: about.type || '',
    icon: about.icon_url || '',
    // For a trading card, the game it belongs to. Foil cards make a set of their own.
    card: isCard
      ? {
          appId: String(about.market_fee_app ?? tag('Game')?.internal_name?.replace('app_', '') ?? ''),
          foil: tag('cardborder')?.internal_name === 'cardborder_1',
        }
      : null,
    // Steam's own guess at what it's worth, in US cents, which only comes with an offer.
    usd: asset.est_usd === undefined ? null : Number(asset.est_usd),
    // What it costs on the market, once that's looked up.
    value: null,
  }
}

export const describe = descriptions => {
  const known = new Map(descriptions.map(about => [`${about.classid}_${about.instanceid}`, about]))
  return asset => known.get(`${asset.classid}_${asset.instanceid}`)
}

async function load(key) {
  const [steamId, appId] = key.split('/')
  const readPage = steamId === me ? readOwn : readTheirs
  const items = []
  let start
  for (let page = 0; page < MOST_PAGES; page++) {
    const reply = await readPage(steamId, appId, start)
    const aboutOf = describe(reply.descriptions ?? [])
    for (const asset of reply.assets ?? []) {
      const about = aboutOf(asset)
      if (about?.tradable) items.push(readItem(asset, about))
    }
    if (!reply.more_items || !reply.last_assetid) break
    start = reply.last_assetid
  }
  return items
}

const readOwn = (steamId, appId, start) =>
  steam('Econ.GetInventoryItemsWithDescriptions', {
    steamid: steamId,
    appid: Number(appId),
    contextid: CONTEXTS[appId],
    get_descriptions: true,
    language: 'english',
    count: PAGE,
    filters: { tradable_only: true },
    ...(start && { start_assetid: start }),
  })

// That one only answers for your own account, so someone else's is read the way their profile shows it.
async function readTheirs(steamId, appId, start) {
  const query = new URLSearchParams({ l: 'english', count: PAGE, ...(start && { start_assetid: start }) })
  const response = await sgi.steam.fetch(
    `https://steamcommunity.com/inventory/${steamId}/${appId}/${CONTEXTS[appId]}?${query}`,
  )
  if (response.status === 403) throw new Error(t('Their inventory is private.'))
  if (response.status === 429) throw new Error(t('Steam says that\u2019s too many inventories at once. Try again in a few minutes.'))
  if (!response.ok) throw new Error(t('Steam answered {code}', { code: response.status }))
  // Nothing at all when there are no items from this game.
  return (await response.json()) ?? {}
}

const inventory = remember(2, load)

/** What someone could trade from one game. */
export const itemsOf = (steamId, appId = COMMUNITY) => inventory(`${steamId}/${appId}`)
export const forgetItems = () => Object.keys(CONTEXTS).forEach(appId => inventory.forget(`${me}/${appId}`))

/** How many of each of your cards you have, by market name, which is different for a foil one. */
export async function countCards(steamId) {
  const counts = new Map()
  for (const item of await itemsOf(steamId)) {
    if (item.card) counts.set(item.marketName, (counts.get(item.marketName) ?? 0) + item.amount)
  }
  return counts
}

/** The names of the cards you're missing from a game's set, or null if Steam doesn't say. */
export const missingCards = remember(10, async key => {
  const [appId, foil] = key.split('/')
  const page = `https://steamcommunity.com/profiles/${me}/gamecards/${appId}/?l=english${foil ? '&border=1' : ''}`
  const response = await sgi.steam.fetch(page)
  if (!response.ok) throw new Error(t('Steam answered {code}', { code: response.status }))
  const cards = (await response.text()).split(/<div class="badge_card_set_card /).slice(1)
  if (cards.length === 0) return null
  return cards
    .filter(card => card.startsWith('unowned'))
    .map(card => card.match(/badge_card_set_title[^>]*>([\s\S]*?)<div style/)?.[1] ?? '')
    .map(title => unescape(title.replace(/<div[\s\S]*?<\/div>/g, '').trim()))
})

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const unescape = text =>
  text.replace(/&(?:#(\d+)|(\w+));/g, (all, code, name) =>
    code ? String.fromCodePoint(Number(code)) : (ENTITIES[name] ?? all),
  )

// Steam's number for the account's currency. The pages know which that is and how to write it.
export let currency = null
let busyUntil = 0

/**
 * What one costs on the Steam Market right now, in the account's currency, or null if nobody is selling
 * one. In hundredths, or whole units for a currency without them.
 */
const priceOf = remember(60, async key => {
  if (Date.now() < busyUntil) throw new Error('Steam is busy')
  const [appId, ...rest] = key.split('/')
  const name = rest.join('/')
  const query = new URLSearchParams({
    q: 'Load',
    qp: JSON.stringify([Number(appId), name]),
    currency: currency ?? 1,
  })
  const response = await sgi.steam.fetch(`https://steamcommunity.com/market/orderbook?${query}`, {
    headers: { referer: `https://steamcommunity.com/market/listings/${appId}/${encodeURIComponent(name)}` },
  })
  // Asking on would only make it last longer.
  if (response.status === 429) busyUntil = Date.now() + 2 * 60 * 1000
  if (!response.ok) throw new Error(t('Steam answered {code}', { code: response.status }))
  const book = (await response.json()).data?.data ?? {}
  currency = book.eCurrency ?? currency
  return book.amtMinSellOrder ?? null
})

const MOST_PRICES = 30
const AT_ONCE = 4

/** The same items with their prices filled in. Never fails: a price is only extra. */
export async function withPrices(items) {
  const keyOf = item => `${item.appId}/${item.marketName}`
  const waiting = [...new Set(items.filter(item => item.marketName).map(keyOf))].slice(0, MOST_PRICES)
  const prices = new Map()
  const work = async () => {
    while (waiting.length > 0) {
      const key = waiting.shift()
      prices.set(key, await priceOf(key).catch(() => null))
    }
  }
  await Promise.all(Array.from({ length: AT_ONCE }, work))
  return items.map(item => ({ ...item, value: prices.get(keyOf(item)) ?? null }))
}

// The background half of Trade Manager. It looks for trade offers, answers and sends them when you say
// so, and accepts gifts and fair card swaps for you if you've turned that on. The pages (ui/) only draw.
//
//   background/offers.js   reading, answering and sending offers
//   background/advice.js   the rules: what's a gift, what's a fair swap, what looks like a scam
//   background/items.js    inventories, card sets and prices
//   background/people.js   who's on the other side

import { findSwaps, isFairSwap, isGift, judge, labelItems, setOf, total } from './background/advice.js'
import { countCards, currency, itemsOf, missingCards, withPrices } from './background/items.js'
import * as offers from './background/offers.js'
import { friendIds, lookUp, meet, personOf } from './background/people.js'
import { isPerson, me, now, steam, toAccountId, toSteamId } from './background/steam.js'
import { many, t } from './translate.js'

const MOST_SETS = 5 // Looked up for one offer. Each is a page to load.

let received = [] // Offers with everything the pages show about them.
let sent = []
let problem = null

/** Adds who it's from, what's worth knowing about each item, and what to make of it. */
async function study(found) {
  const person = await lookUp(found.steamId)
  const priced = await withPrices([...found.give, ...found.get])
  const offer = {
    ...found,
    give: priced.slice(0, found.give.length),
    get: priced.slice(found.give.length),
  }
  const cards = [...offer.give, ...offer.get].some(item => item.card)
  // None of this is needed to answer the offer, so it's shown without when Steam won't say.
  const owned = cards ? await countCards(me).catch(() => new Map()) : new Map()
  const missing = new Map()
  const sets = new Set(offer.get.filter(item => item.card).map(setOf))
  for (const set of [...sets].slice(0, MOST_SETS)) missing.set(set, await missingCards(set).catch(() => null))
  const labelled = labelItems(offer, owned, missing)
  return {
    ...labelled,
    person,
    giveTotal: total(offer.give),
    getTotal: total(offer.get),
    ...judge(offer, person, now()),
  }
}

async function remember(offer, outcome) {
  const history = await sgi.storage.get('history', [])
  const entry = { ...offer, warnings: [], person: offer.person ?? personOf(offer.steamId), outcome, at: now() }
  await sgi.storage.set('history', [entry, ...history].slice(0, 50))
}

async function accept(offer, automatic = false) {
  const { needsConfirming } = await offers.answer(offer, 'accept')
  const outcome = needsConfirming ? 'confirm' : automatic ? 'auto' : 'accepted'
  console.log(`offer ${offer.id}: ${outcome}`)
  await remember(offer, outcome)
  return outcome
}

// Until a swap is confirmed in the Steam app, the cards in it are still in your inventory. They're kept
// here so the same spare isn't promised twice. Offers don't last longer than this.
const PROMISED_FOR = 15 * 24 * 60 * 60
const promised = async () =>
  (await sgi.storage.get('promised', [])).filter(swap => swap.at > now() - PROMISED_FOR)

async function promise({ give, get }) {
  const names = items => items.map(item => item.marketName)
  await sgi.storage.set('promised', [...(await promised()), { give: names(give), get: names(get), at: now() }])
}

/** Your cards as they'll be once every accepted swap is confirmed. */
async function cardsToSpare() {
  const owned = new Map(await countCards(me))
  const add = (name, amount) => owned.set(name, (owned.get(name) ?? 0) + amount)
  for (const { give, get } of await promised()) {
    for (const name of give) add(name, -1)
    for (const name of get) add(name, 1)
  }
  return owned
}

/** Accepts what the user asked to have accepted. Gives back the offers that are still waiting. */
async function acceptAutomatically(found, settings) {
  if (!settings.autoGifts && !settings.autoSwaps) return found
  const friends = settings.friendsOnly ? await friendIds() : null
  const waiting = []
  for (const each of found) {
    const { raw, offer } = each
    waiting.push(each)
    if (friends && !friends.has(offer.steamId)) continue
    const gift = settings.autoGifts && isGift(raw)
    // Counted again for every offer, since the one before may have used up a spare.
    const swap = !gift && settings.autoSwaps && raw.is_our_offer === false && isFairSwap(offer, await cardsToSpare())
    if (!gift && !swap) continue
    // Tried once: one Steam won't accept is left for the user rather than retried forever.
    const key = `tried:${offer.id}`
    if (await sgi.storage.get(key)) continue
    await sgi.storage.set(key, now())
    try {
      await meet([offer.steamId])
      const outcome = await accept(offer, true)
      if (swap && outcome === 'confirm') await promise(offer)
      waiting.pop()
      if (settings.notify) {
        const from = personOf(offer.steamId).name
        const items = offer.get.map(item => item.name).join(', ')
        await sgi.notify(
          gift ? t('Accepted a gift from {name}', { name: from }) : t('Accepted a card swap with {name}', { name: from }),
          outcome === 'confirm' ? t('{items}. Confirm it in the Steam app.', { items }) : items,
        )
      }
    } catch (error) {
      console.warn(`offer ${offer.id}: ${error.message}`)
    }
  }
  return waiting
}

async function announce(settings) {
  const seen = await sgi.storage.get('seen', [])
  const fresh = received.filter(offer => !seen.includes(offer.id))
  if (fresh.length === 0) return
  await sgi.storage.set('seen', [...seen, ...fresh.map(offer => offer.id)].slice(-200))
  if (!settings.notify) return
  for (const offer of fresh) {
    await sgi.notify(
      t('Trade offer from {name}', { name: offer.person.name }),
      offer.rating === 'careful'
        ? t('Look at this one carefully before you accept it.')
        : t('You give {give}, you get {get}', {
            give: many('{count} item', '{count} items', offer.give.length),
            get: many('{count} item', '{count} items', offer.get.length),
          }),
    )
  }
}

const overview = async () => {
  const { autoGifts, autoSwaps, friendsOnly } = await sgi.settings.all()
  return { received, sent, problem, currency, automatic: { gifts: autoGifts, swaps: autoSwaps, friendsOnly } }
}

async function show() {
  await sgi.ui.setBadge(received.length)
  await sgi.ui.setStatus(
    problem ??
      (received.length > 0
        ? many('{count} offer waiting', '{count} offers waiting', received.length)
        : t('No offers waiting')),
  )
  await sgi.ui.send('offers', await overview())
}

// Steam says when something happens, so this is only for the time it doesn't.
const CHECK_ANYWAY = 10 * 60 * 1000
// Time for the offer to be ready, and for several notifications at once to share one check.
const SETTLE = 1500

let nextCheck
let checking = null

// Everyone who asks while one is running shares it, so two can't both accept the same gift.
function check() {
  checking ??= runCheck().finally(() => (checking = null))
  return checking
}

async function runCheck() {
  clearTimeout(nextCheck)
  const settings = await sgi.settings.all()
  nextCheck = setTimeout(check, CHECK_ANYWAY)
  try {
    const found = await offers.getOffers()
    const waiting = await acceptAutomatically(found.received, settings)
    received = await Promise.all(waiting.map(({ offer }) => study(offer)))
    sent = await Promise.all(found.sent.map(({ offer }) => study(offer)))
    problem = null
    await announce(settings)
  } catch (error) {
    problem = t("Couldn't check for offers. {reason}", { reason: error.message })
    console.warn(problem)
  }
  await show()
}

const find = (list, id) => {
  const offer = list.find(offer => offer.id === id)
  if (!offer) throw new Error(t('This offer is no longer there.'))
  return offer
}

/** What someone is likely to paste: a trade link. */
async function openLink(text) {
  const [, partner] = text.match(/[?&]partner=(\d{1,10})\b/) ?? []
  const [, token] = text.match(/[?&]token=([\w-]{1,20})/) ?? []
  if (!partner) throw new Error(t('That doesn\u2019t look like a trade link.'))
  const steamId = toSteamId(partner)
  if (!isPerson(steamId) || steamId === me) throw new Error(t('That\u2019s your own trade link.'))
  return { ...(await lookUp(steamId)), token: token ?? null }
}

// What the pages can ask for.
sgi.ui.handle('offers', overview)
sgi.ui.handle('history', async () => ({ history: await sgi.storage.get('history', []), currency }))
sgi.ui.handle('refresh', check)
sgi.ui.handle('accept', async id => {
  const outcome = await accept(find(received, id))
  received = received.filter(offer => offer.id !== id)
  await show()
  return outcome
})
sgi.ui.handle('decline', async id => {
  const offer = find(received, id)
  await offers.answer(offer, 'decline')
  await remember(offer, 'declined')
  received = received.filter(offer => offer.id !== id)
  await show()
})
sgi.ui.handle('cancel', async id => {
  const offer = find(sent, id)
  await offers.answer(offer, 'cancel')
  await remember(offer, 'cancelled')
  sent = sent.filter(offer => offer.id !== id)
  await show()
})
sgi.ui.handle('trade-link', async () => {
  const { trade_offer_access_token: token } = await steam('Econ.GetTradeOfferAccessToken', { generate_new_token: false })
  if (!token) throw new Error(t('Steam hasn\u2019t given you a trade link yet.'))
  return `https://steamcommunity.com/tradeoffer/new/?partner=${toAccountId(me)}&token=${token}`
})
sgi.ui.handle('friends', async () => {
  const friends = [...(await friendIds())]
  await meet(friends)
  return friends.map(personOf)
})
sgi.ui.handle('person', lookUp)
sgi.ui.handle('link', openLink)
sgi.ui.handle('items', ({ steamId, appId }) => itemsOf(steamId ?? me, appId))
sgi.ui.handle('swaps', async steamId => findSwaps(await itemsOf(me), await itemsOf(steamId)))
sgi.ui.handle('judge', async ({ steamId, give, get }) => {
  const offer = await study({ steamId, give, get })
  return { give: offer.give, get: offer.get, warnings: offer.warnings, currency }
})
sgi.ui.handle('send', async offer => {
  const countered = received.find(({ id }) => id === offer.counterTo)
  const { needsConfirming } = await offers.send(offer)
  // Steam takes the old one away, which would otherwise look like it vanished.
  if (countered) await remember(countered, 'countered')
  await check()
  return needsConfirming ? 'confirm' : 'sent'
})

// What it's about doesn't matter: a new offer sends one, and so does someone accepting yours.
let settling = null
sgi.on('steam-notification', () => {
  settling ??= setTimeout(async () => {
    settling = null
    // One that's already running may have asked Steam just before this happened.
    await checking
    await check()
  }, SETTLE)
})

sgi.on('settings-changed', check)
// The notes on items are written when an offer is looked at, so that's done again.
sgi.on('language-changed', check)
await sgi.steam.listen({ notifications: ['SteamNotificationClient.NotificationsReceived#1'] })
await check()

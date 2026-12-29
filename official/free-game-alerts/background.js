// Looks for games that stores are giving away, and notifies about each one once. The page (ui/) shows
// what this found.
//
// Epic and GOG are asked directly. The rest come from GamerPower, a website where people keep a list of
// giveaways. It wants a link back, which is at the top of the page.

import { later, many, t } from './translate.js'

const EPIC =
  'https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions?locale=en-US&country=US&allowCountries=US'
const GOG =
  'https://catalog.gog.com/v1/catalog?limit=20&price=between:0,0&discounted=eq:true&productType=in:game,pack&countryCode=US&currencyCode=USD&locale=en-US'
const GAMERPOWER = 'https://www.gamerpower.com/api/giveaways?type=game'

const MINUTE = 60 * 1000

async function getJson(url) {
  const response = await sgi.fetch(url)
  if (!response.ok) throw new Error(`${new URL(url).hostname} answered ${response.status}`)
  return response.json()
}

// A game: { id, title, setting, store, image, url, start, end, endsThatDay }, where start and end are times
// or null, and `setting` is the one that turns its store on. With `endsThatDay` only the day is known.
async function epicGames() {
  const { data } = await getJson(EPIC)
  const games = []
  for (const game of data.Catalog.searchStore.elements) {
    // Ones that haven't started yet are listed separately.
    const { promotionalOffers: now = [], upcomingPromotionalOffers: later = [] } = game.promotions ?? {}
    const offer = [...now, ...later]
      .flatMap(group => group.promotionalOffers)
      // The percentage is what's left to pay. Others here are ordinary sales.
      .find(offer => offer.discountSetting.discountPercentage === 0 && Date.parse(offer.endDate) > Date.now())
    if (!offer) continue
    const image = ['OfferImageWide', 'DieselStoreFrontWide'].map(type => game.keyImages.find(each => each.type === type))
    games.push({
      id: `epic:${game.id}`,
      title: game.title,
      setting: 'epic',
      store: 'Epic Games Store',
      image: (image.find(Boolean) ?? game.keyImages[0])?.url ?? null,
      url: epicPage(game),
      start: Date.parse(offer.startDate),
      end: Date.parse(offer.endDate),
    })
  }
  return games
}

// Epic keeps the address of a game's page in one of three places, and sometimes in none of them.
function epicPage(game) {
  const slug = [
    game.productSlug?.replace(/\/home$/, ''),
    game.offerMappings?.[0]?.pageSlug,
    game.catalogNs?.mappings?.[0]?.pageSlug,
  ].find(slug => slug && slug !== '[]')
  return slug ? `https://store.epicgames.com/p/${slug}` : 'https://store.epicgames.com/free-games'
}

// GOG doesn't say when one ends.
async function gogGames() {
  const { products } = await getJson(GOG)
  return products.map(game => ({
    id: `gog:${game.id}`,
    title: game.title,
    setting: 'gog',
    store: 'GOG',
    image: game.coverHorizontal ?? null,
    url: game.storeLink ?? 'https://www.gog.com',
    start: null,
    end: null,
  }))
}

// Titles there look like "Labyrinthine Dreams (Itch.io) Giveaway".
const GIVEAWAY = /^(.*?)\s*(?:\(([^()]*)\))?\s*(?:PC\s+)?Giveaway$/i

async function gamerPowerGames() {
  const response = await sgi.fetch(GAMERPOWER)
  // Its answer when there's nothing at all.
  if (response.status === 201) return []
  if (!response.ok) throw new Error(`www.gamerpower.com answered ${response.status}`)
  const games = []
  for (const giveaway of await response.json()) {
    const [, title, named] = GIVEAWAY.exec(giveaway.title) ?? [null, giveaway.title]
    const store = storeOf(giveaway.platforms.split(', '), named)
    // Keys run out, and often need points or a newsletter first.
    if (!store || giveaway.status !== 'Active' || /\bkey\b/i.test(giveaway.title)) continue
    const end = Date.parse(`${giveaway.end_date.replace(' ', 'T')}Z`) // "N/A" if it isn't known
    games.push({
      id: `gamerpower:${giveaway.id}`,
      title,
      ...store,
      image: giveaway.image,
      url: giveaway.open_giveaway_url,
      start: null,
      end: Number.isNaN(end) ? null : end,
      endsThatDay: true,
    })
  }
  return games
}

function storeOf(platforms, named) {
  // SGI itself has Steam's.
  if (platforms.includes('Steam')) return null
  if (!platforms.includes('PC')) {
    const isMobile = platforms.includes('Epic Games Store')
    return isMobile ? { setting: 'mobile', store: later('Epic Games Store (mobile)') } : null
  }
  if (platforms.includes('Epic Games Store')) return { setting: 'epic', store: 'Epic Games Store' }
  if (platforms.includes('GOG')) return { setting: 'gog', store: 'GOG' }
  if (platforms.includes('Itch.io')) return { setting: 'itch', store: 'itch.io' }
  if (/indiegala/i.test(named)) return { setting: 'indiegala', store: 'IndieGala' }
  return { setting: 'other', store: named || later('Other stores') }
}

const sources = {
  Epic: { find: epicGames, settings: ['epic'] },
  GOG: { find: gogGames, settings: ['gog'] },
  GamerPower: { find: gamerPowerGames, settings: ['epic', 'gog', 'itch', 'indiegala', 'mobile', 'other'] },
}

// The same game on the same store, whoever listed it.
const nameOf = game => `${game.setting}:${game.title.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')}`

let games = []
let failed = []
let checkedAt = null
let nextCheck
let checking = null

const hasStarted = game => (game.start ?? 0) <= Date.now()
const hasEnded = game => game.end !== null && game.end <= Date.now()

const overview = async () => {
  const claimed = await sgi.storage.get('claimed', [])
  const current = games.filter(game => !hasEnded(game)).map(game => ({ ...game, claimed: claimed.includes(game.id) }))
  return {
    now: current.filter(hasStarted),
    later: current.filter(game => !hasStarted(game)),
    failed: failed.length > 0,
    checkedAt,
  }
}

// More than this many at once are one notification.
const SEPARATELY = 3

async function tellAbout(fresh) {
  if (fresh.length > SEPARATELY) {
    const names = fresh.slice(0, SEPARATELY).map(game => game.title)
    return sgi.notify(
      many('{count} new free game', '{count} new free games', fresh.length),
      many('{names} and {count} more', '{names} and {count} more', fresh.length - SEPARATELY, { names: names.join(', ') }),
    )
  }
  for (const game of fresh) await sgi.notify(t('{game} is free on {store}', { game: game.title, store: t(game.store) }))
}

// Everyone who asks while one is running shares it.
function check() {
  checking ??= runCheck().finally(() => (checking = null))
  return checking
}

async function runCheck() {
  clearTimeout(nextCheck)
  const settings = await sgi.settings.all()

  const found = new Map()
  failed = []
  for (const [name, source] of Object.entries(sources)) {
    if (!source.settings.some(setting => settings[setting] !== 'off')) continue
    let list
    // One being down mustn't hide the others' games.
    try {
      list = (await source.find()).map(game => ({ ...game, from: name }))
    } catch (error) {
      failed.push(name)
      list = games.filter(game => game.from === name)
      console.warn(`${name}: ${error.message}`)
    }
    // The stores themselves come first, as they know the exact times.
    for (const game of list) {
      if (settings[game.setting] !== 'off' && !found.has(nameOf(game))) found.set(nameOf(game), game)
    }
  }
  games = [...found.values()]
  checkedAt = Date.now()

  // Sooner if a game is about to become free, so you hear about it when it does.
  const starts = games.filter(game => !hasStarted(game)).map(game => game.start - Date.now() + MINUTE)
  nextCheck = setTimeout(check, Math.min(Number(settings.hours) * 60 * MINUTE, ...starts))

  const seen = await sgi.storage.get('seen', [])
  const free = games.filter(game => hasStarted(game) && !hasEnded(game))
  const fresh = free.filter(game => !seen.includes(game.id) && !seen.includes(nameOf(game)))
  if (fresh.length > 0) {
    console.log(`new free games: ${fresh.map(game => `${game.title} (${game.store})`).join(', ')}`)
    await sgi.storage.set('seen', [...seen, ...fresh.flatMap(game => [game.id, nameOf(game)])].slice(-1000))
  }
  await tellAbout(fresh.filter(game => settings[game.setting] === 'notify'))
  await showStatus()
  await sgi.ui.send('games', await overview())
}

function showStatus() {
  const free = games.filter(game => hasStarted(game) && !hasEnded(game))
  return sgi.ui.setStatus(
    failed.length > 0
      ? t("Couldn't check every store ({stores}), trying again later", { stores: failed.join(', ') })
      : free.length > SEPARATELY
        ? many('{count} free game right now', '{count} free games right now', free.length)
        : free.length > 0
          ? t('Free now: {games}', { games: free.map(game => game.title).join(', ') })
          : t('No free games right now'),
  )
}

// What the page can ask for.
sgi.ui.handle('games', overview)
sgi.ui.handle('check', check)
sgi.ui.handle('claimed', async ({ id, claimed }) => {
  const others = (await sgi.storage.get('claimed', [])).filter(each => each !== id)
  await sgi.storage.set('claimed', claimed ? [...others, id].slice(-200) : others)
  await sgi.ui.send('games', await overview())
})

sgi.on('settings-changed', check)
sgi.on('language-changed', showStatus)
await check()

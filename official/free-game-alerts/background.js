// Looks for games Epic and GOG are giving away, and notifies about each one once.
//
// The simplest kind of plugin: no pages, only this script. The settings are listed in manifest.json
// and SGI draws them.

const EPIC =
  'https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions?locale=en-US&country=US&allowCountries=US'
const GOG =
  'https://catalog.gog.com/v1/catalog?limit=20&price=between:0,0&discounted=eq:true&productType=in:game,pack&countryCode=US&currencyCode=USD&locale=en-US'

async function getJson(url) {
  const response = await sgi.fetch(url)
  if (!response.ok) throw new Error(`${new URL(url).hostname} answered ${response.status}`)
  return response.json()
}

// Epic lists upcoming giveaways too, so a game only counts once its offer has started.
async function epicGames() {
  const { data } = await getJson(EPIC)
  const now = Date.now()
  return data.Catalog.searchStore.elements
    .filter(game =>
      (game.promotions?.promotionalOffers ?? [])
        .flatMap(group => group.promotionalOffers)
        .some(
          offer =>
            offer.discountSetting.discountPercentage === 0 &&
            Date.parse(offer.startDate) <= now &&
            Date.parse(offer.endDate) > now,
        ),
    )
    .map(game => ({ id: `epic:${game.id}`, title: game.title, store: 'Epic Games Store' }))
}

async function gogGames() {
  const { products } = await getJson(GOG)
  return products.map(game => ({ id: `gog:${game.id}`, title: game.title, store: 'GOG' }))
}

const stores = { epic: epicGames, gog: gogGames }

let nextCheck

async function check() {
  clearTimeout(nextCheck)
  const settings = await sgi.settings.all()
  nextCheck = setTimeout(check, Number(settings.hours) * 60 * 60 * 1000)

  const seen = await sgi.storage.get('seen', [])
  const found = []
  const failed = []
  for (const [name, findGames] of Object.entries(stores)) {
    if (!settings[name]) continue
    // One store being down mustn't hide the other's games.
    try {
      found.push(...(await findGames()))
    } catch (error) {
      failed.push(name)
      console.warn(`${name}: ${error.message}`)
    }
  }

  const fresh = found.filter(game => !seen.includes(game.id))
  for (const game of fresh) {
    await sgi.notify(`${game.title} is free on ${game.store}`)
    console.log(`new free game: ${game.title} (${game.store})`)
  }
  if (fresh.length > 0) {
    await sgi.storage.set('seen', [...seen, ...fresh.map(game => game.id)].slice(-200))
  }
  await sgi.ui.setStatus(
    failed.length > 0
      ? `Couldn't check ${failed.join(' or ')}, trying again later`
      : found.length > 0
        ? `Free now: ${found.map(game => game.title).join(', ')}`
        : 'No free games right now',
  )
}

sgi.on('settings-changed', check)
await check()

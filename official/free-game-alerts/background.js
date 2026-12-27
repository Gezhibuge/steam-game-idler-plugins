// Looks for games Epic and GOG are giving away, and notifies about each one once. The page (ui/) shows
// what this found.

const EPIC =
  'https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions?locale=en-US&country=US&allowCountries=US'
const GOG =
  'https://catalog.gog.com/v1/catalog?limit=20&price=between:0,0&discounted=eq:true&productType=in:game,pack&countryCode=US&currencyCode=USD&locale=en-US'

const MINUTE = 60 * 1000

async function getJson(url) {
  const response = await sgi.fetch(url)
  if (!response.ok) throw new Error(`${new URL(url).hostname} answered ${response.status}`)
  return response.json()
}

// A game: { id, title, store, image, url, start, end }, where start and end are times or null.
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
    store: 'GOG',
    image: game.coverHorizontal ?? null,
    url: game.storeLink ?? 'https://www.gog.com',
    start: null,
    end: null,
  }))
}

const stores = { epic: epicGames, gog: gogGames }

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

// Everyone who asks while one is running shares it.
function check() {
  checking ??= runCheck().finally(() => (checking = null))
  return checking
}

async function runCheck() {
  clearTimeout(nextCheck)
  const settings = await sgi.settings.all()

  const found = []
  failed = []
  for (const [name, findGames] of Object.entries(stores)) {
    if (!settings[name]) continue
    // One store being down mustn't hide the other's games.
    try {
      found.push(...(await findGames()))
    } catch (error) {
      failed.push(name)
      found.push(...games.filter(game => game.id.startsWith(`${name}:`)))
      console.warn(`${name}: ${error.message}`)
    }
  }
  games = found
  checkedAt = Date.now()

  // Sooner if a game is about to become free, so you hear about it when it does.
  const starts = games.filter(game => !hasStarted(game)).map(game => game.start - Date.now() + MINUTE)
  nextCheck = setTimeout(check, Math.min(Number(settings.hours) * 60 * MINUTE, ...starts))

  const seen = await sgi.storage.get('seen', [])
  const free = games.filter(game => hasStarted(game) && !hasEnded(game))
  const fresh = free.filter(game => !seen.includes(game.id))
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
      : free.length > 0
        ? `Free now: ${free.map(game => game.title).join(', ')}`
        : 'No free games right now',
  )
  await sgi.ui.send('games', await overview())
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
await check()

// Shows the games background.js found. Titles come from the stores, so they're only ever set as text.

import { rich, t } from '../translate.js'
import { storeIcon } from './stores.js'

await sgi.ready
const page = document.getElementById('page')

function make(what, props = {}, ...children) {
  const [tag, ...classes] = what.split('.')
  const element = document.createElement(tag)
  if (classes.length > 0) element.className = classes.join(' ')
  Object.assign(element, props)
  element.append(...children.filter(Boolean))
  return element
}

const inWords = (amount, unit) => new Intl.RelativeTimeFormat(sgi.language, { numeric: 'auto' }).format(amount, unit)
/** "in 3 days", "5 minutes ago" */
function relative(time) {
  const minutes = (time - Date.now()) / 60000
  const [length, unit] = Math.abs(minutes) < 60 ? [1, 'minute'] : Math.abs(minutes) < 48 * 60 ? [60, 'hour'] : [1440, 'day']
  return inWords(Math.round(minutes / length), unit)
}
/** "today", "in 3 days" */
const inDays = time =>
  inWords(Math.round((new Date(time).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86400000), 'day')
// A weekday is enough for the coming week.
const dateOf = time => {
  const day = time - Date.now() < 6 * 86400000 ? { weekday: 'long' } : { day: 'numeric', month: 'long' }
  return new Date(time).toLocaleString(sgi.language, { ...day, hour: 'numeric', minute: '2-digit' })
}

function card(game, isFree) {
  const picture = make('div.picture')
  if (game.image) {
    const image = make('img', { alt: '', src: game.image })
    image.onerror = () => image.remove()
    picture.append(image)
  }
  const when = isFree
    ? game.end &&
      (game.endsThatDay
        ? make('span.left', {}, t('Ends {when}', { when: inDays(game.end) }))
        : make('span.left', { title: dateOf(game.end) }, t('Ends {when}', { when: relative(game.end) })))
    : make('span', {}, t('Free from {date}', { date: dateOf(game.start) }))

  const claimed = make('button.sgi-button.icon.tick', {
    type: 'button',
    title: game.claimed ? t('Claimed') : t('Mark as claimed'),
    ariaLabel: t('Claimed'),
    ariaPressed: String(game.claimed),
    innerHTML: '<i class="sgi-icon-check"></i>',
    onclick: () => sgi.background.call('claimed', { id: game.id, claimed: !game.claimed }),
  })
  const open = make(
    `button.sgi-button${isFree && !game.claimed ? '.primary' : ''}`,
    { type: 'button', onclick: () => sgi.openLink(game.url) },
    isFree && !game.claimed
      ? game.store === 'Other stores'
        ? t('Claim on the store')
        : t('Claim on {store}', { store: game.store.split(' ')[0] })
      : t('Open store page'),
  )
  return make(
    `article${isFree && game.claimed ? '.claimed' : ''}`,
    {},
    picture,
    make(
      'div.details',
      {},
      make('b', { title: game.title }, game.title),
      make('div.facts', {}, make('span.store', {}, storeIcon(game.store), t(game.store)), when),
      make('div.buttons', {}, open, isFree && claimed),
    ),
  )
}

// The big stores first, then by name.
const FIRST = ['Epic Games Store', 'GOG']
const rank = store => (FIRST.includes(store) ? FIRST.indexOf(store) : FIRST.length)
const compareStores = (a, b) => rank(a) - rank(b) || a.localeCompare(b)

let picked = null // The store to show, or null for all of them.

const section = (title, games, isFree) =>
  games.length > 0 && [make('h2.sgi-title', {}, title), make('div.games', {}, ...games.map(game => card(game, isFree)))]

function draw({ now, later, failed, checkedAt }) {
  const checkNow = make('button.sgi-button', { type: 'button' }, t('Check now'))
  checkNow.onclick = () => {
    checkNow.disabled = true
    // Draws this again when it's done, with the button back on.
    void sgi.background.call('check')
  }
  // Claimed ones last, so what's left to do comes first.
  now.sort((a, b) => a.claimed - b.claimed || compareStores(a.store, b.store))
  const stores = [...new Set(now.map(game => game.store))].sort(compareStores)
  // The last game of the picked store may be gone by now.
  if (!stores.includes(picked)) picked = null
  const isPicked = game => picked === null || game.store === picked
  const filter = (store, count) =>
    make(
      'button.filter',
      {
        type: 'button',
        ariaPressed: String(store === picked),
        onclick: () => {
          picked = store
          draw({ now, later, failed, checkedAt })
          // Drawn anew, so the keyboard would start at the top again.
          page.querySelector('.filter[aria-pressed="true"]').focus()
        },
      },
      store && storeIcon(store),
      store ? t(store) : t('All'),
      make('span', {}, String(count)),
    )
  page.replaceChildren(
    ...[
      make(
        'header',
        {},
        make('h2.sgi-title', {}, t('Free now')),
        checkedAt &&
          make(
            'span.sgi-muted',
            {},
            ...rich('Checked {when} with {link}', {
              when: Date.now() - checkedAt < 60000 ? t('just now') : relative(checkedAt),
              // Its terms want a link for using its list.
              link: make('button.link', { type: 'button', onclick: () => sgi.openLink('https://www.gamerpower.com') }, 'GamerPower'),
            }),
          ),
        checkNow,
      ),
      ...(failed ? [make('p.sgi-notice.warning', {}, t('Not every store answered, so something may be missing.'))] : []),
      stores.length > 1 &&
        make(
          'div.filters',
          {},
          filter(null, now.length),
          ...stores.map(store => filter(store, now.filter(game => game.store === store).length)),
        ),
      now.length > 0
        ? make('div.games', {}, ...now.filter(isPicked).map(game => card(game, true)))
        : make('p.sgi-empty', {}, t('Nothing is free right now. You\u2019ll get a notification when something is.')),
      ...(section(t('Coming up'), later.filter(isPicked), false) || []),
    ].filter(Boolean),
  )
}

const refresh = async () => draw(await sgi.background.call('games'))
sgi.on('games', draw)
sgi.on('language-changed', refresh)
await refresh()
// Keeps "ends in 3 hours" true while the page stays open.
setInterval(refresh, 60 * 1000)

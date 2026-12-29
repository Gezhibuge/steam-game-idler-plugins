import { t } from '../translate.js'

// Before this, sgi.language isn't known yet.
await sgi.ready
const list = document.querySelector('#games')

function row(game) {
  const name = document.createElement('span')
  // textContent, never innerHTML, for anything that came from somewhere else.
  name.textContent = game.name
  const time = document.createElement('span')
  time.className = 'sgi-muted'
  time.textContent = t('{count} hours', { count: Math.round(game.playtimeMinutes / 60) })
  const element = document.createElement('div')
  element.className = 'sgi-row'
  element.append(name, time)
  return element
}

async function load() {
  try {
    const games = await sgi.background.call('most-played')
    if (games.length === 0) list.textContent = t('Open the Games page in SGI first, then refresh.')
    else list.replaceChildren(...games.map(row))
  } catch (error) {
    list.textContent = t('Something went wrong: {reason}', { reason: error.message })
  }
}

async function show() {
  document.querySelector('#title').textContent = t('Most played')
  document.querySelector('#refresh').textContent = t('Refresh')
  list.textContent = t('Loading...')
  await load()
}

document.querySelector('#refresh').addEventListener('click', load)
sgi.on('settings-changed', load)
sgi.on('language-changed', show)
await show()

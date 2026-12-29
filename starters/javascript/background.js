// The background script. It runs from when an account signs in until it signs out, whether or not
// your page is open.
import { t } from './translate.js'

async function mostPlayed() {
  const { count } = await sgi.settings.all()
  const games = await sgi.games.list()
  await sgi.ui.setStatus(t('{count} games', { count: games.length }))
  return games.sort((a, b) => b.playtimeMinutes - a.playtimeMinutes).slice(0, count)
}

// Answers sgi.background.call('most-played') in ui/page.js.
sgi.ui.handle('most-played', mostPlayed)

console.log('My Plugin started')

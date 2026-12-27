// The background script. It runs from when an account signs in until it signs out, whether or not
// your page is open.

async function mostPlayed() {
  const { count } = await sgi.settings.all()
  const games = await sgi.games.list()
  await sgi.ui.setStatus(`${games.length} games`)
  return games.sort((a, b) => b.playtimeMinutes - a.playtimeMinutes).slice(0, count)
}

// Answers sgi.background.call('most-played') in ui/page.js.
sgi.ui.handle('most-played', mostPlayed)

console.log('My Plugin started')

const list = document.querySelector('#games')

function row(game) {
  const name = document.createElement('span')
  // textContent, never innerHTML, for anything that came from somewhere else.
  name.textContent = game.name
  const time = document.createElement('span')
  time.className = 'sgi-muted'
  time.textContent = `${Math.round(game.playtimeMinutes / 60)} hours`
  const element = document.createElement('div')
  element.className = 'sgi-row'
  element.append(name, time)
  return element
}

async function load() {
  try {
    const games = await sgi.background.call('most-played')
    if (games.length === 0) list.textContent = 'Open the Games page in SGI first, then refresh.'
    else list.replaceChildren(...games.map(row))
  } catch (error) {
    list.textContent = `Something went wrong: ${error.message}`
  }
}

document.querySelector('#refresh').addEventListener('click', load)
sgi.on('settings-changed', load)
await load()

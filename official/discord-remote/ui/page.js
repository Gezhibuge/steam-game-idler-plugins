// Shows whatever stage Discord Remote is at. Everything it knows comes from background.js.
//
//   setup.js   connecting a bot and picking a server
//   board.js   what's going on once it's connected
//   dom.js     helpers

import { t } from '../translate.js'
import { drawBoard } from './board.js'
import { make } from './dom.js'
import { drawServers, drawSetup, drawTrouble } from './setup.js'

await sgi.ready
const main = document.getElementById('main')

let latest
let stage
// Picking another server while one is already connected.
let isChanging = false

function draw(state) {
  latest = state
  // Drawn again on every change, except setting up: that would wipe a half-pasted token.
  if (state.status === 'setup' && stage === 'setup') return
  stage = state.status
  if (state.status !== 'ready') isChanging = false

  // A dropped connection keeps the board up, since it's usually back in seconds.
  const isWaiting = state.status === 'connecting' && !state.server
  if (isWaiting) {
    main.replaceChildren(make('div.waiting', {}, make('span.sgi-spinner'), t('Connecting to Discord...')))
  } else if (state.status === 'setup') main.replaceChildren(drawSetup())
  else if (state.status === 'problem') main.replaceChildren(drawTrouble(state))
  else if (state.status === 'choose' || isChanging) {
    main.replaceChildren(drawServers(state, isChanging ? () => changeServer(false) : null))
  } else {
    const { scrollTop } = document.documentElement
    main.replaceChildren(drawBoard(state, () => changeServer(true)))
    document.documentElement.scrollTop = scrollTop
  }
}

function changeServer(on) {
  isChanging = on
  draw(latest)
}

sgi.on('state', state => {
  // The server that was picked is connected, so there's nothing left to pick.
  if (isChanging && state.server !== latest.server) isChanging = false
  draw(state)
})
sgi.on('language-changed', async () => {
  stage = null // Setting up is drawn again too.
  draw(await sgi.background.call('state'))
})
draw(await sgi.background.call('state'))
// Idling can change without a command, from SGI itself.
setInterval(async () => {
  if (['ready', 'connecting'].includes(latest.status) && !isChanging) draw(await sgi.background.call('state'))
}, 15 * 1000)

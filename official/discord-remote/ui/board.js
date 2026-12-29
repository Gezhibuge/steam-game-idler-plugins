// What's going on once it's connected: the bot, what SGI is doing, the commands and what they answered.

import { act, button, make } from './dom.js'
import { icon } from './icons.js'
import { badge } from './setup.js'

const COMMANDS = [
  ['/setup', 'Choose what to get notified about, and where'],
  ['/status', 'What\u2019s idling and running, with buttons to control it'],
  ['/start', 'Start Card Farming, the Achievement Unlocker or the Automatic Idler'],
  ['/stop', 'Stop one of them'],
  ['/idle start', 'Idle a game by name'],
  ['/idle stop', 'Stop one game, or everything started from Discord'],
]
const SYMBOLS = { cardFarming: 'cards', achievementUnlocker: 'medal', autoIdle: 'hourglass' }
const GAMES_SHOWN = 8

const cover = ({ appId, name, ours }) => {
  const picture = make('img', { alt: '', src: `https://shared.steamstatic.com/store_item_assets/steam/apps/${appId}/header.jpg` })
  // Newer games keep it somewhere else, and the name is enough.
  picture.onerror = () => picture.remove()
  return make('div.cover', { title: ours ? `${name}, started from Discord` : name }, make('span', {}, name), picture, ours && make('span.ours', {}, icon('slash')))
}

function nowCard({ idling, features }) {
  const ours = idling.filter(game => game.ours).length
  const stop = button('Stop Discord\u2019s games', () => act(stop, () => sgi.background.call('stopAll')), { kind: 'small.danger', symbol: 'stop' })
  const hidden = idling.length - GAMES_SHOWN
  return make(
    'section.sgi-card',
    {},
    make(
      'div.row.top',
      {},
      make('h2', {}, idling.length === 0 ? 'Nothing is idling' : `Idling ${idling.length} of 32`),
      ours > 0 && stop,
    ),
    idling.length > 0
      ? make('div.covers', {}, ...idling.slice(0, hidden > 0 ? GAMES_SHOWN - 1 : GAMES_SHOWN).map(cover), hidden > 0 && make('div.cover.more', {}, `+${hidden + 1}`))
      : make('p.quiet', {}, 'Start a game with /idle start, or from SGI itself.'),
    make(
      'div.features',
      {},
      ...features.map(({ id, name, running, line }) =>
        make(
          `div.feature${running ? '.on' : ''}`,
          {},
          make('span.symbol', {}, icon(SYMBOLS[id])),
          make('div.text', {}, make('b', {}, name), make('span.quiet', {}, line)),
        ),
      ),
    ),
  )
}

// Setting them up happens in Discord, so this only says how it stands.
function noticesCard({ notices }) {
  const { isDone, isPaused, channel, count, problem } = notices
  const [title, text] = problem
    ? ['Notifications aren\u2019t arriving', problem]
    : !isDone
      ? ['Get notified in Discord', 'Card drops, achievements, free games and more. Type /setup in your server to choose.']
      : isPaused
        ? ['Notifications are paused', 'Type /setup in your server to turn them back on.']
        : ['Notifications are on', `${count} ${count === 1 ? 'kind' : 'kinds'}, sent to #${channel}. Type /setup in your server to change them.`]
  return make(
    `section.sgi-card.notices${problem ? '.bad' : isDone && !isPaused ? '.on' : ''}`,
    {},
    make('span.symbol', {}, icon(problem ? 'warning' : 'bell')),
    make('div.text', {}, make('b', {}, title), make('span.quiet', {}, text)),
  )
}

function commandsCard() {
  return make(
    'section.sgi-card',
    {},
    make('h2', {}, 'Commands'),
    ...COMMANDS.map(([command, text]) => make('div.command', {}, make('div', {}, make('code', {}, command)), make('span.quiet', {}, text))),
  )
}

function historyCard({ log }) {
  const time = at => new Date(at * 1000).toLocaleTimeString(sgi.language, { hour: '2-digit', minute: '2-digit' })
  return make(
    'section.sgi-card.history',
    {},
    make('h2', {}, 'Recent commands'),
    log.length > 0
      ? make('div.log', {}, ...log.map(({ command, reply, at }) => make('div.entry', {}, make('div.row', {}, make('code.grow', {}, command), make('span.quiet', {}, time(at))), make('p', {}, reply))))
      : make('p.sgi-empty', {}, 'Commands you use show up here.'),
  )
}

export function drawBoard(state, onChangeServer) {
  const { status, bot, owner, server, servers } = state
  const name = servers.find(({ id }) => id === server)?.name ?? 'Discord'
  const isReady = status === 'ready'
  return make(
    'div.board',
    {},
    make(
      'header.bot',
      {},
      badge(bot ?? { name: 'Discord' }),
      make(
        'div.text',
        {},
        make('h1', {}, bot?.name ?? 'Your bot'),
        make('p', {}, make(`span.dot${isReady ? '.on' : ''}`), isReady ? `Online in ${name}` : 'Connecting to Discord...'),
      ),
      owner && make('span.only', { title: 'Nobody else can use its commands, even in the same server' }, icon('shield'), `Only answers ${owner.name}`),
      servers.length > 1 && button('Change server', onChangeServer),
      button('Disconnect', () => sgi.background.call('forget'), { kind: 'danger' }),
    ),
    make('div.columns', {}, make('div.main', {}, noticesCard(state), nowCard(state), commandsCard()), historyCard(state)),
  )
}

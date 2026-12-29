// What's going on once it's connected: the bot, what SGI is doing, the commands and what they answered.

import { later, many, t } from '../translate.js'
import { act, button, make } from './dom.js'
import { icon } from './icons.js'
import { badge } from './setup.js'

const COMMANDS = [
  ['/setup', later('Choose what to get notified about, and where')],
  ['/status', later('What\u2019s idling and running, with buttons to control it')],
  ['/start', later('Start Card Farming, the Achievement Unlocker or the Automatic Idler')],
  ['/stop', later('Stop one of them')],
  ['/idle start', later('Idle a game by name')],
  ['/idle stop', later('Stop one game, or everything started from Discord')],
]
const SYMBOLS = { cardFarming: 'cards', achievementUnlocker: 'medal', autoIdle: 'hourglass' }
const GAMES_SHOWN = 8

const cover = ({ appId, name, ours }) => {
  const picture = make('img', { alt: '', src: `https://shared.steamstatic.com/store_item_assets/steam/apps/${appId}/header.jpg` })
  // Newer games keep it somewhere else, and the name is enough.
  picture.onerror = () => picture.remove()
  return make('div.cover', { title: ours ? t('{game}, started from Discord', { game: name }) : name }, make('span', {}, name), picture, ours && make('span.ours', {}, icon('slash')))
}

function nowCard({ idling, features }) {
  const ours = idling.filter(game => game.ours).length
  const stop = button(t('Stop Discord\u2019s games'), () => act(stop, () => sgi.background.call('stopAll')), { kind: 'small.danger', symbol: 'stop' })
  const hidden = idling.length - GAMES_SHOWN
  return make(
    'section.sgi-card',
    {},
    make(
      'div.row.top',
      {},
      make('h2', {}, idling.length === 0 ? t('Nothing is idling') : t('Idling {count} of 32', { count: idling.length })),
      ours > 0 && stop,
    ),
    idling.length > 0
      ? make('div.covers', {}, ...idling.slice(0, hidden > 0 ? GAMES_SHOWN - 1 : GAMES_SHOWN).map(cover), hidden > 0 && make('div.cover.more', {}, `+${hidden + 1}`))
      : make('p.quiet', {}, t('Start a game with /idle start, or from SGI itself.')),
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
    ? [t('Notifications aren\u2019t arriving'), problem]
    : !isDone
      ? [t('Get notified in Discord'), t('Card drops, achievements, free games and more. Type /setup in your server to choose.')]
      : isPaused
        ? [t('Notifications are paused'), t('Type /setup in your server to turn them back on.')]
        : [
            t('Notifications are on'),
            many(
              '{count} kind, sent to {channel}. Type /setup in your server to change them.',
              '{count} kinds, sent to {channel}. Type /setup in your server to change them.',
              count,
              { channel: `#${channel}` },
            ),
          ]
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
    make('h2', {}, t('Commands')),
    ...COMMANDS.map(([command, text]) => make('div.command', {}, make('div', {}, make('code', {}, command)), make('span.quiet', {}, t(text)))),
  )
}

function historyCard({ log }) {
  const time = at => new Date(at * 1000).toLocaleTimeString(sgi.language, { hour: '2-digit', minute: '2-digit' })
  return make(
    'section.sgi-card.history',
    {},
    make('h2', {}, t('Recent commands')),
    log.length > 0
      ? make('div.log', {}, ...log.map(({ command, reply, at }) => make('div.entry', {}, make('div.row', {}, make('code.grow', {}, command), make('span.quiet', {}, time(at))), make('p', {}, reply))))
      : make('p.sgi-empty', {}, t('Commands you use show up here.')),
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
        make('h1', {}, bot?.name ?? t('Your bot')),
        make('p', {}, make(`span.dot${isReady ? '.on' : ''}`), isReady ? t('Online in {server}', { server: name }) : t('Connecting to Discord...')),
      ),
      owner && make('span.only', { title: t('Nobody else can use its commands, even in the same server') }, icon('shield'), t('Only answers {name}', { name: owner.name })),
      servers.length > 1 && button(t('Change server'), onChangeServer),
      button(t('Disconnect'), () => sgi.background.call('forget'), { kind: 'danger' }),
    ),
    make('div.columns', {}, make('div.main', {}, noticesCard(state), nowCard(state), commandsCard()), historyCard(state)),
  )
}

// Connecting a bot, picking a server, and what to do when Discord can't be reached.

import { act, button, link, make } from './dom.js'
import { icon } from './icons.js'

const APPS = 'https://discord.com/developers/applications'

// What a reply looks like in Discord, so it's clear what all this is for.
const preview = () =>
  make(
    'div.preview',
    { 'aria-hidden': 'true' },
    make('div.typed', {}, make('code', {}, '/idle start'), ' Portal 2'),
    make(
      'div.reply',
      {},
      make('span.face', {}, icon('slash')),
      make(
        'div',
        {},
        make('div.name', {}, make('b', {}, 'Your bot'), make('span.app', {}, 'APP')),
        make('div.answer', {}, 'Started ', make('b', {}, 'Portal 2'), '. 3 idling.'),
      ),
    ),
  )

const step = (title, text, ...more) => make('li', {}, make('div.title', {}, title), make('p.quiet', {}, text), ...more)

export function drawSetup() {
  const input = make('input.sgi-input', { type: 'password', placeholder: 'Paste your bot token', 'aria-label': 'Bot token' })
  const connect = button('Connect', () => act(connect, () => sgi.background.call('connect', input.value)), { kind: 'primary' })
  // A handler set this way must not return false: that cancels the key, whatever it was.
  input.onkeydown = event => {
    if (event.key === 'Enter') connect.click()
  }
  return make(
    'div.setup',
    {},
    make(
      'section.pitch',
      {},
      make('h1', {}, 'Control SGI from Discord'),
      make('p.quiet', {}, 'Get notified about card drops, achievements and free games, and start or stop SGI\u2019s features from any device with Discord on it.'),
      preview(),
      make('p.safe', {}, icon('shield'), 'The bot is your own, and it only answers you.'),
    ),
    make(
      'section.sgi-card',
      {},
      make(
        'ol.steps',
        {},
        step(link('Create an app on Discord', `${APPS}?new_application=true`), 'Give it any name, then press Create. That\u2019s what your bot will be called.'),
        step(link('Open your app\u2019s Bot page', `${APPS}/select/bot`), 'Press Reset Token, then copy the token it shows. You only get to see it once.'),
        step(
          'Paste the token here',
          'It works like a password, so never share it. SGI keeps it in your system\u2019s secure storage.',
          make('div.row', {}, input, connect),
        ),
      ),
      make('p.quiet.guide', {}, 'Want pictures? ', link('This guide', 'https://discordjs.guide/legacy/preparations/app-setup'), ' shows the same steps.'),
    ),
  )
}

/** `onBack` is only there when a server is already connected. */
export function drawServers({ bot, server, servers }, onBack) {
  const none = servers.length === 0
  const rows = servers.map(({ id, name, picture }) => {
    const isCurrent = id === server
    const pick = button(isCurrent ? 'Connected' : 'Use this one', () => act(pick, () => sgi.background.call('choose', id)), { kind: 'small' })
    pick.disabled = isCurrent
    return make('div', {}, make('div.row.server', {}, badge({ name, picture }), make('b.grow', {}, name), pick))
  })
  return make(
    'div.single',
    {},
    make(
      'div',
      {},
      make('h1', {}, none ? `Add ${bot.name} to your server` : 'Pick a server'),
      make('p.quiet', {}, none ? 'This page moves on by itself once the bot has joined.' : 'Commands only work in the one you pick. A private server of your own is best.'),
    ),
    rows.length > 0 && make('div.sgi-card.servers', {}, ...rows),
    make(
      'div.row',
      {},
      button('Add to a server', () => sgi.background.call('invite'), { kind: none ? 'primary' : '' }),
      onBack ? button('Back', onBack, { kind: 'ghost' }) : button('Use a different bot', () => sgi.background.call('forget'), { kind: 'ghost' }),
    ),
  )
}

/** A bot's or server's picture, or its first letter while there isn't one. */
export function badge({ name, picture }) {
  const element = make('span.badge', { 'aria-hidden': 'true' }, [...name][0]?.toLocaleUpperCase() ?? '?')
  if (picture) {
    const image = make('img', { alt: '', src: picture, onerror: () => image.remove() })
    element.append(image)
  }
  return element
}

export const drawTrouble = ({ problem }) =>
  make(
    'div.single',
    {},
    make('span.trouble', {}, icon('warning')),
    make('div', {}, make('h1', {}, 'Discord isn\u2019t connected'), make('p.quiet', {}, problem)),
    make(
      'div.row',
      {},
      button('Try again', () => sgi.background.call('retry'), { kind: 'primary' }),
      button('Set up again', () => sgi.background.call('forget'), { kind: 'ghost' }),
    ),
  )

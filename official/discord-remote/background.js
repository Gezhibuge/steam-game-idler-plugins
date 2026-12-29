// The background half of Discord Remote. It connects to Discord as the user's own bot and runs the
// commands people type in their server. The page (ui/) only draws and asks.
//
//   background/panels.js    what the bot's messages look like
//   background/notices.js   the notifications
//   background/setup.js     the /setup panels
//
// The bot's token is as good as a password for it, so it goes in SGI's secure storage and never to the
// page once it's saved.

import { createNotices } from './background/notices.js'
import { beside, button, COLORS, command, howLong, line, list, message, picture, plain, row, setCommandIds, words } from './background/panels.js'
import { createSetup } from './background/setup.js'
import { later, many, t } from './translate.js'

const API = 'https://discord.com/api/v10'
const GATEWAY = 'wss://gateway.discord.gg'
const GUILDS = 1 // The one thing the bot needs to be told about: which servers it's in.
const ADMINISTRATOR = 8n
const WRITING = 1024n | 2048n // View Channel and Send Messages, for the notifications.
// Discord closes with these when trying again can't help.
const FATAL = {
  4004: later("Discord didn't accept the token. Reset it on the Bot page and paste the new one."),
  4010: later('Discord refused the connection.'),
  4011: later('Discord refused the connection.'),
  4012: later('Discord refused the connection. Discord Remote may need an update.'),
  4013: later('Discord refused the connection. Discord Remote may need an update.'),
  4014: later('Discord refused the connection. Discord Remote may need an update.'),
}
const now = () => Math.floor(Date.now() / 1000)

const state = {
  // 'setup', 'connecting', 'choose' (no server picked yet), 'ready' or 'problem'
  status: 'setup',
  problem: null,
  bot: null, // { id, name, picture }, by its app's ID
  // Who made the bot: { id, name }. It only listens to them.
  owner: null,
  servers: [], // [{ id, name, picture }]
  server: await sgi.storage.get('server'),
}
let token = await sgi.secrets.get('token')
let botUser = null

const CDN = 'https://cdn.discordapp.com'
// One that has no picture of its own gets the one Discord shows for it.
const pictureOf = ({ id, avatar }) =>
  avatar ? `${CDN}/avatars/${id}/${avatar}.png?size=128` : `${CDN}/embed/avatars/${(BigInt(id) >> 22n) % 6n}.png`

async function change(changes) {
  Object.assign(state, changes)
  const server = state.servers.find(({ id }) => id === state.server)
  await sgi.ui.setRunning(state.status === 'ready')
  await sgi.ui.setStatus(
    state.status === 'ready' ? t('Connected to {server}', { server: server?.name ?? 'Discord' }) : (state.problem ?? null),
  )
  await sgi.ui.send('state', await overview())
}

async function discord(method, path, body, auth = token) {
  const response = await sgi.fetch(API + path, {
    method,
    headers: {
      authorization: `Bot ${auth}`,
      'user-agent': `DiscordBot (https://steamgameidler.com, ${sgi.version})`,
      ...(body && { 'content-type': 'application/json' }),
    },
    body: body && JSON.stringify(body),
  })
  if (response.status === 401) throw new Error(t(FATAL[4004]))
  if (!response.ok) {
    const { status } = response
    // With too many requests it says how long to wait, in seconds.
    const { retry_after: wait } = status === 429 ? await response.json().catch(() => ({})) : {}
    throw Object.assign(new Error(t('Discord answered {code}', { code: status })), { status, retryAfter: wait && Math.ceil(wait * 1000) })
  }
  return response.status === 204 ? null : response.json()
}

// ---- Games ----

let games = [] // [{ appId, name, lastPlayed }]
let gamesReadAt = 0

// SGI's own list, which has family-shared games too. It's empty until SGI has loaded this account's
// games once, so Steam is asked until then.
async function ownedGames() {
  if (now() - gamesReadAt < 60 && games.length > 0) return games
  games = await sgi.games.list()
  if (games.length === 0) {
    const reply = await sgi.steam.call('Player.GetOwnedGames#1', {
      steamid: sgi.account.steamId,
      include_appinfo: true,
      include_played_free_games: true,
    })
    games = (reply.message?.games ?? []).map(game => ({ appId: game.appid, name: game.name ?? '', lastPlayed: 0 }))
  }
  gamesReadAt = now()
  return games
}

// An exact name first, then names that start with it, then names that contain it.
export function findGames(all, text) {
  const wanted = text.trim().toLowerCase()
  if (!wanted) return []
  const byId = all.filter(game => String(game.appId) === wanted)
  const exact = all.filter(game => game.name.toLowerCase() === wanted)
  if (byId.length + exact.length > 0) return [...exact, ...byId]
  const starts = all.filter(game => game.name.toLowerCase().startsWith(wanted))
  const contains = all.filter(game => game.name.toLowerCase().includes(wanted) && !starts.includes(game))
  return [...starts, ...contains]
}

// What this plugin has idling: { appId: { name, since } }. SGI has the final say, because its Idling
// page can stop a game too.
async function mine() {
  const started = await sgi.storage.get('started', {})
  const { mine, idling } = await sgi.idle.get()
  return {
    idling,
    started: Object.fromEntries(Object.entries(started).filter(([id]) => mine.includes(Number(id)))),
  }
}

// Returns everything that's idling once it's done.
async function setMine(started) {
  await sgi.storage.set('started', started)
  const { idling } = await sgi.idle.set(Object.entries(started).map(([id, { name }]) => ({ appId: Number(id), name })))
  return idling
}

// A game that was claimed a moment ago isn't in SGI's list yet, but Steam knows it.
async function nameOf(appId) {
  const known = (await ownedGames().catch(() => [])).find(game => game.appId === appId)
  if (known?.name) return known.name
  const reply = await sgi.steam
    .call('Player.GetOwnedGames#1', {
      steamid: sgi.account.steamId,
      include_appinfo: true,
      include_played_free_games: true,
      appids_filter: [appId],
    })
    .catch(() => null)
  return reply?.message?.games?.find(game => game.appid === appId)?.name || t('App {id}', { id: appId })
}

// ---- SGI's own features ----

const FEATURES = {
  cardFarming: {
    name: later('Card Farming'),
    nothing: later('There was nothing to farm. Either no games have card drops left, or your settings skip them.'),
    line: ({ cardsDropped, games }) =>
      [
        many('{count} card dropped', '{count} cards dropped', cardsDropped),
        many('farming {count} game', 'farming {count} games', games.length),
      ].join(', '),
    stats: ({ cardsDropped }) => `**${t('Cards dropped:')}** ${cardsDropped}`,
    game: game => `${plain(game.name)}: ${many('{count} drop left', '{count} drops left', game.dropsLeft)}`,
  },
  achievementUnlocker: {
    name: later('Achievement Unlocker'),
    nothing: later('There was nothing to unlock. Add games to the Achievement Unlocker in SGI first.'),
    line: ({ unlocked, games }) =>
      [
        many('{count} unlocked', '{count} unlocked', unlocked),
        many('working on {count} game', 'working on {count} games', games.length),
      ].join(', '),
    stats: ({ unlocked }) => `**${t('Unlocked:')}** ${unlocked}`,
    game: game => `${plain(game.name)}: ${many('{count} to go', '{count} to go', game.achievementsLeft)}`,
  },
  autoIdle: {
    name: later('Automatic Idler'),
    nothing: later('There was nothing to idle. Add games to the Automatic Idler in SGI first.'),
    line: ({ games }) => many('Idling {count} game', 'Idling {count} games', games.length),
  },
}

const toggle = (feature, { running }, panel) =>
  button(running ? t('Stop') : t('Start'), `${running ? 'stop' : 'start'}:${feature}:${panel}`)

const wait = ms => new Promise(resolve => setTimeout(resolve, ms))

// Returns what went wrong, or null.
async function startFeature(feature) {
  notices.expect(feature)
  try {
    await sgi.features.start(feature)
  } catch (error) {
    if (error.code === 'needs_cookies') {
      return t("Card Farming isn't connected yet. Open it in SGI and connect it once, then try again.")
    }
    throw error
  }
  // It says it started before it knows whether there's anything to do, and stops again if not.
  for (let i = 0; i < 4; i++) {
    await wait(1500)
    const { running, games } = (await sgi.features.get())[feature]
    if (!running) return t(FEATURES[feature].nothing)
    if (games.length > 0) break
  }
  return null
}

// One feature's numbers and games.
async function featurePanel(feature, problem) {
  const state = (await sgi.features.get())[feature]
  const { stats, game } = FEATURES[feature]
  const name = t(FEATURES[feature].name)
  const isOff = t('Not running.')
  const { running, games, startedAt, waiting } = state
  const numbers = [stats(state), `**${t('Games waiting:')}** ${waiting}`, `**${t('Started:')}** <t:${Math.floor(startedAt / 1000)}:R>`]
  const top = `# ${name}\n${problem ?? (running ? numbers.join('\n') : isOff)}`
  return {
    title: name,
    text: problem ?? (running ? FEATURES[feature].line(state) : isOff),
    color: problem ? COLORS.bad : running ? COLORS.good : undefined,
    blocks: [
      running && games.length > 0 ? beside(top, picture(games[0].appId)) : words(top),
      line,
      ...(running ? [words(games.length > 0 ? list(games.map(game), 15) : t('Getting started...')), line] : []),
      row(button(t('Refresh'), `show::${feature}`), toggle(feature, state, feature)),
    ],
  }
}

// Every feature with its own button, then every game that's idling.
async function statusPanel(problem) {
  const [features, { started, idling }, all] = await Promise.all([
    sgi.features.get(),
    mine(),
    ownedGames().catch(() => []),
  ])
  const games = idling.map(id => {
    const name = plain(started[id]?.name ?? all.find(game => game.appId === id)?.name ?? t('App {id}', { id }))
    return started[id] ? `${name}: ${howLong(now() - started[id].since)}` : name
  })
  const busy = Object.entries(FEATURES).filter(([id]) => features[id].running)
  return {
    title: 'Steam Game Idler',
    text: problem ?? [many('{count} idling', '{count} idling', idling.length), ...busy.map(([, { name }]) => t('{feature} running', { feature: t(name) }))].join(', '),
    color: problem ? COLORS.bad : idling.length > 0 || busy.length > 0 ? COLORS.good : undefined,
    blocks: [
      words(`# Steam Game Idler${problem ? `\n${problem}` : ''}`),
      line,
      ...Object.entries(FEATURES).map(([id, { name, line }]) =>
        beside(
          `### ${t(name)}\n${features[id].running ? line(features[id]) : t('Not running')}`,
          toggle(id, features[id], 'status'),
        ),
      ),
      line,
      words(idling.length === 0 ? `### ${t('Nothing is idling')}` : `### ${t('Idling {count} of 32', { count: idling.length })}\n${list(games, 20)}`),
      row(button(t('Refresh'), 'show::status')),
    ],
  }
}

const panel = (name, problem) => (name === 'status' ? statusPanel(problem) : featurePanel(name, problem))

// ---- Commands ----

// The commands' names are English in every language, since that's what the docs and people helping each other use.
// Discord refuses all of them if one description is too long.
const about = text => t(text).slice(0, 100)
const sub = (name, description, options = []) => ({ type: 1, name, description: about(description), options })
// Hidden from everyone but server admins. That's only to keep the list tidy: whoever can see them, the
// bot answers its owner and nobody else (see onInteraction).
const describe = (name, description, options = []) => ({
  name,
  description: about(description),
  options,
  default_member_permissions: '0',
})
const feature = (description, required) => ({
  type: 3,
  name: 'feature',
  description: about(description),
  required,
  choices: Object.entries(FEATURES).map(([value, { name }]) => ({ name: t(name), value })),
})
const game = () => ({ type: 3, name: 'game', description: about(later('The name of the game')), autocomplete: true })
const allCommands = () => [
  describe('status', later("See what's idling and running, with buttons to control it"), [
    feature(later('See more about one feature'), false),
  ]),
  describe('start', later("Start one of SGI's features"), [feature(later('What to start'), true)]),
  describe('stop', later("Stop one of SGI's features"), [feature(later('What to stop'), true)]),
  describe('idle', later('Idle your Steam games'), [
    sub('start', later('Start idling a game'), [{ ...game(), required: true }]),
    sub('stop', later('Stop one game, or all the ones started from Discord'), [game()]),
  ]),
  describe('setup', later('Choose what to get notified about, and where')),
]

// The Automatic Idler has no numbers of its own, so the whole picture is more useful.
const panelFor = feature => (feature in FEATURES && feature !== 'autoIdle' ? feature : 'status')

async function start(feature, show) {
  if ((await sgi.features.get())[feature].running) return panel(show)
  return panel(show, await startFeature(feature))
}

async function stop(feature, show) {
  notices.expect(feature)
  await sgi.features.stop(feature)
  return panel(show)
}

const commands = {
  async 'idle start'(text) {
    const found = findGames(await ownedGames(), text)
    if (found.length === 0) return { text: t('You don\'t own a game called "{game}".', { game: plain(text) }), color: COLORS.bad }
    const game = found[0]
    if (found.length > 1 && game.name.toLowerCase() !== text.trim().toLowerCase()) {
      return { text: t(found.length > 5 ? later('Which one? {games} and more') : later('Which one? {games}'), {
          games: found.slice(0, 5).map(({ name }) => plain(name)).join(', '),
        }),
      }
    }
    const name = plain(game.name)
    const { started } = await mine()
    if (started[game.appId]) return { text: t('{game} is already idling.', { game: name }), appId: game.appId }
    const idling = await setMine({ ...started, [game.appId]: { name: game.name, since: now() } })
    if (!idling.includes(game.appId)) {
      return { text: t('{game} is waiting for a free place. Steam allows 32 games at once.', { game: name }), appId: game.appId }
    }
    return { text: `${t('Started {game}.', { game: name })} ${many('{count} idling.', '{count} idling.', idling.length)}`, color: COLORS.good, appId: game.appId }
  },
  async 'idle stop'(text) {
    const { started, idling } = await mine()
    const names = Object.entries(started).map(([id, { name }]) => ({ appId: Number(id), name }))
    if (names.length === 0) {
      return {
        text:
          idling.length > 0
            ? t('Nothing was started from Discord. SGI is idling other games, which you can see with {command}.', { command: command('status') })
            : t('Nothing is idling.'),
      }
    }
    if (!text) {
      await setMine({})
      return { text: t('Stopped {games}.', { games: names.map(({ name }) => plain(name)).join(', ') }) }
    }
    const [game] = findGames(names, text)
    if (!game) return { text: t('"{game}" wasn\'t started from Discord.', { game: plain(text) }), color: COLORS.bad }
    const { [game.appId]: _, ...rest } = started
    await setMine(rest)
    return { text: t('Stopped {games}.', { games: plain(game.name) }), appId: game.appId }
  },
  status: feature => panel(panelFor(feature)),
  start: feature => start(feature, panelFor(feature)),
  stop: feature => stop(feature, panelFor(feature)),
}

async function attempt(name, work) {
  try {
    return await work()
  } catch (error) {
    console.warn(`${name}: ${error.message}`)
    return {
      text: t("That didn't work. SGI may be reconnecting to Steam, so try again in a minute."),
      color: COLORS.bad,
    }
  }
}

// ---- Notifications ----

// Discord doesn't say whether the bot may write somewhere, so this works it out the way Discord does: what its roles
// allow, then what the channel changes for everyone, for those roles, and for the bot itself.
async function canWriteIn(channelId) {
  const { server } = state
  const [roles, member, channel] = await Promise.all([
    discord('GET', `/guilds/${server}/roles`),
    discord('GET', `/guilds/${server}/members/${botUser}`),
    discord('GET', `/channels/${channelId}`),
  ])
  // The role everyone has goes by the server's ID.
  const allowed = roles
    .filter(({ id }) => id === server || member.roles.includes(id))
    .reduce((all, { permissions }) => all | BigInt(permissions), 0n)
  if (allowed & ADMINISTRATOR) return true
  const changes = channel.permission_overwrites ?? []
  const apply = (current, some) =>
    some.reduce((all, { allow }) => all | BigInt(allow), some.reduce((all, { deny }) => all & ~BigInt(deny), current))
  const result = [
    changes.filter(({ id }) => id === server),
    changes.filter(({ id }) => member.roles.includes(id)),
    changes.filter(({ id }) => id === botUser),
  ].reduce(apply, allowed)
  return (result & WRITING) === WRITING
}

const notices = await createNotices({ discord, owner: () => state.owner?.id, canWriteIn, nameOf, changed: () => change({}) })
const setup = createSetup(notices)

async function trySetup(work) {
  try {
    return await work()
  } catch (error) {
    console.warn(`setup: ${error.message}`)
    return [{ text: t("That didn't work. Try again in a minute with {command}.", { command: command('setup') }), color: COLORS.bad }]
  }
}

const HIDDEN = 64 // Only the person who asked sees it.

const answer = ({ id, token }, body) => discord('POST', `/interactions/${id}/${token}/callback`, body)
const fillIn = ({ token }, reply) =>
  discord('PATCH', `/webhooks/${state.bot.id}/${token}/messages/@original`, message(reply))

async function onInteraction(interaction) {
  // The commands only exist in the chosen server. This is for one that was chosen before.
  if (!state.server || interaction.guild_id !== state.server) return
  // These commands control the owner's Steam account, so nobody else gets to use them, whatever a server
  // allows. Discord always says who it really is.
  const user = interaction.member?.user
  if (!state.owner || user?.id !== state.owner.id) {
    if (interaction.type === 4) return answer(interaction, { type: 8, data: { choices: [] } })
    return answer(interaction, {
      type: 4,
      data: { content: t('Only the person this bot belongs to can use it.'), flags: 64 },
    })
  }
  if (interaction.type === 3) return onButton(interaction)
  const { data } = interaction
  if (interaction.type === 2 && data.name === 'setup') {
    await answer(interaction, { type: 5, data: { flags: HIDDEN } })
    return fillIn(interaction, await trySetup(setup.open))
  }
  const chosen = data.options?.find(option => option.type === 1)
  const name = chosen ? `${data.name} ${chosen.name}` : data.name
  // Each command takes one thing at most: a game's name, or one of FEATURES.
  const [option] = (chosen ?? data).options ?? []
  const text = String(option?.value ?? '')

  if (interaction.type === 4) {
    // Suggestions while a game's name is being typed.
    const from =
      name === 'idle stop'
        ? Object.entries((await mine()).started).map(([appId, { name }]) => ({ appId, name }))
        : await ownedGames()
    // Discord shows 25 at most, so before anything's typed it gets the last ones played.
    const recent = () => [...from].sort((a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0))
    const found = text ? findGames(from, text) : recent()
    const choices = found
      .filter(game => game.name)
      .slice(0, 25)
      .map(game => ({ name: game.name.slice(0, 100), value: game.name.slice(0, 100) }))
    return answer(interaction, { type: 8, data: { choices } })
  }
  if (interaction.type !== 2 || !commands[name]) return
  if (option?.name === 'feature' && !FEATURES[text]) return

  // Discord only waits 3 seconds, so say it's being worked on and fill in the answer after.
  await answer(interaction, { type: 5 })
  const reply = await attempt(name, () => commands[name](text))
  await remember(`/${name}${text && ` ${FEATURES[text] ? t(FEATURES[text].name) : text}`}`, reply)
  await fillIn(interaction, reply)
}

async function onButton(interaction) {
  const { custom_id: id, values, resolved } = interaction.data
  if (id.startsWith('setup:')) {
    await answer(interaction, { type: 6 })
    const panels = await trySetup(() => setup.press(id, values, resolved?.channels))
    return panels && fillIn(interaction, panels)
  }
  const [action, feature, show] = id.split(':')
  if (show !== 'status' && !FEATURES[show]) return
  if (action !== 'show' && !FEATURES[feature]) return
  await answer(interaction, { type: 6 })
  const work = { show: () => panel(show), start: () => start(feature, show), stop: () => stop(feature, show) }[action]
  if (!work) return
  const reply = await attempt(id, work)
  if (action !== 'show') {
    const name = t(FEATURES[feature].name)
    await remember(action === 'start' ? t('Start {feature}', { feature: name }) : t('Stop {feature}', { feature: name }), reply)
  }
  await fillIn(interaction, reply)
}

async function remember(used, { title, text }) {
  const log = await sgi.storage.get('log', [])
  const reply = `${title ? `${title}: ` : ''}${text}`
    .replace(/<(\/[^:>]+):\d+>/g, '$1')
    .replace(/\\(.)|\*\*/g, '$1')
    .slice(0, 300)
  const entry = { command: used, reply, at: now() }
  await sgi.storage.set('log', [entry, ...log].slice(0, 30))
  await change({})
}

// ---- The connection ----

let socket = null
let session = null // { id, url }, to carry on where a dropped connection left off
let sequence = null
let heartbeat = null
let answered = true
let retryIn = 1000
let retryTimer = null

function disconnect() {
  notices.gone()
  clearTimeout(retryTimer)
  clearInterval(heartbeat)
  const old = socket
  socket = null
  old?.close(4000)
}

function connect() {
  disconnect()
  if (!token) return
  const current = new WebSocket(`${session?.url ?? GATEWAY}/?v=10&encoding=json`)
  socket = current
  const send = message => current.send(JSON.stringify(message))
  current.onmessage = ({ data }) => {
    if (socket === current) return onMessage(JSON.parse(data), send)
  }
  current.onclose = ({ code }) => {
    // One that was replaced on purpose has nothing more to say.
    if (socket !== current) return
    socket = null
    notices.gone()
    clearInterval(heartbeat)
    if (FATAL[code]) return change({ status: 'problem', problem: t(FATAL[code]) })
    // Discord no longer knows this session, so start a new one.
    if (code === 4007 || code === 4009) session = null
    retryTimer = setTimeout(connect, retryIn)
    retryIn = Math.min(retryIn * 2, 60 * 1000)
    return change({ status: 'connecting' })
  }
}

function beat(send) {
  // No answer to the last one means the connection is dead, whatever it looks like.
  if (!answered) return void connect()
  answered = false
  send({ op: 1, d: sequence })
}

async function onMessage({ op, t, s, d }, send) {
  if (s !== null && s !== undefined) sequence = s
  if (op === 10) {
    answered = true
    clearInterval(heartbeat)
    heartbeat = setInterval(() => beat(send), d.heartbeat_interval)
    setTimeout(() => socket && beat(send), d.heartbeat_interval * Math.random())
    send(
      session
        ? { op: 6, d: { token, session_id: session.id, seq: sequence } }
        : {
            op: 2,
            d: { token, intents: GUILDS, properties: { os: sgi.platform, browser: 'SGI', device: 'SGI' } },
          },
    )
  } else if (op === 11) answered = true
  else if (op === 1) send({ op: 1, d: sequence })
  else if (op === 7) connect()
  else if (op === 9) {
    if (!d) session = null
    // Discord asks for a short, uneven wait here.
    setTimeout(connect, 1000 + Math.random() * 4000)
  } else if (op === 0) await onEvent(t, d)
}

// What the bot is doing, under its name in the member list.
let presence = null
let presenceTimer = null

function showPresence() {
  clearTimeout(presenceTimer)
  // Card farming stops and starts games all the time.
  presenceTimer = setTimeout(async () => {
    const current = socket
    const { idling, paused } = await sgi.idle.get()
    const text = paused
      ? t('Paused')
      : idling.length > 0
        ? many('Idling {count} game', 'Idling {count} games', idling.length)
        : t('Watching over SGI')
    if (state.status !== 'ready' || text === presence || socket !== current) return
    presence = text
    const activity = { name: 'Custom Status', type: 4, state: text }
    current.send(JSON.stringify({ op: 3, d: { since: null, activities: [activity], status: 'online', afk: false } }))
  }, 5000)
}

async function onEvent(type, data) {
  if (type === 'READY' || type === 'RESUMED') {
    presence = null
    showPresence()
  }
  switch (type) {
    case 'READY':
      session = { id: data.session_id, url: data.resume_gateway_url }
      retryIn = 1000
      // An old app's bot has another ID than the app itself.
      botUser = data.user.id
      state.bot = { id: data.application.id, name: data.user.username, picture: pictureOf(data.user) }
      return refreshServers()
    case 'RESUMED':
      retryIn = 1000
      await change({ status: state.server ? 'ready' : 'choose' })
      return state.server && notices.ready()
    case 'GUILD_CREATE':
      if (!state.servers.some(({ id }) => id === data.id)) return refreshServers()
      return
    case 'GUILD_DELETE':
      // `unavailable` is only Discord having trouble, not the bot being removed.
      if (!data.unavailable) return refreshServers()
      return
    case 'INTERACTION_CREATE':
      return onInteraction(data)
  }
}

async function findOwner() {
  const { owner, team } = await discord('GET', '/applications/@me')
  // A bot can belong to a team, which has an owner of its own.
  const id = team?.owner_user_id ?? owner?.id
  if (!id) throw new Error(t("Discord didn't say who the bot belongs to."))
  const user = team?.members?.find(member => member.user.id === id)?.user ?? owner
  return { id, name: user.global_name || user.username }
}

async function refreshServers() {
  try {
    state.owner = await findOwner()
    const servers = (await discord('GET', '/users/@me/guilds')).map(({ id, name, icon }) => ({
      id,
      name,
      picture: icon ? `${CDN}/icons/${id}/${icon}.png?size=128` : null,
    }))
    if (state.server && !servers.some(({ id }) => id === state.server)) {
      state.server = null
      notices.gone()
      await sgi.storage.remove('server')
    }
    state.servers = servers
    // With one there's nothing to choose. With more, it's up to the user: anyone can add a bot that
    // was left public to a server of their own.
    const only = servers.length === 1 ? servers[0].id : null
    if (state.server || only) await chooseServer(state.server ?? only)
    else await change({ status: 'choose', problem: null })
  } catch (error) {
    await change({ status: 'problem', problem: error.message })
  }
}

async function addCommands(server) {
  const registered = await discord('PUT', `/applications/${state.bot.id}/guilds/${server}/commands`, allCommands())
  if (Array.isArray(registered)) setCommandIds(registered)
}

async function chooseServer(id) {
  if (!state.servers.some(server => server.id === id)) throw new Error(t("The bot isn't in that server."))
  if (state.server && state.server !== id) {
    await discord('PUT', `/applications/${state.bot.id}/guilds/${state.server}/commands`, []).catch(() => {})
  }
  await addCommands(id)
  await sgi.storage.set('server', id)
  // The channel is in the other server.
  if (state.server && state.server !== id) await notices.save({ channel: null, isDone: false, problem: null })
  await change({ server: id, status: 'ready', problem: null })
  await notices.ready()
}

// ---- What the page can ask for ----

async function overview() {
  const [{ started, idling }, features, all] = await Promise.all([
    mine().catch(() => ({ started: {}, idling: [] })),
    sgi.features.get().catch(() => null),
    ownedGames().catch(() => []),
  ])
  return {
    ...state,
    idling: idling.map(appId => ({
      appId,
      name: started[appId]?.name ?? all.find(game => game.appId === appId)?.name ?? t('App {id}', { id: appId }),
      // Whether it was started from Discord.
      ours: appId in started,
    })),
    features: Object.entries(FEATURES).map(([id, { name, line }]) => ({
      id,
      name: t(name),
      running: features?.[id].running ?? false,
      line: features?.[id].running ? line(features[id]) : t('Not running'),
    })),
    log: await sgi.storage.get('log', []),
    notices: {
      isDone: notices.settings.isDone,
      isPaused: notices.settings.isPaused,
      channel: notices.settings.channel?.name ?? null,
      count: notices.settings.on.length,
      problem: notices.settings.problem,
    },
  }
}

sgi.ui.handle('state', overview)
sgi.ui.handle('connect', async pasted => {
  const next = String(pasted).trim().replace(/^Bot\s+/i, '')
  // A token has three parts. The client secret, the easiest thing to copy by mistake, has one.
  if (next.split('.').length !== 3) {
    throw new Error(t("That isn't a bot token. Copy it from the Bot page, not the OAuth2 page."))
  }
  const me = await discord('GET', '/users/@me', undefined, next)
  await sgi.secrets.set('token', next)
  token = next
  session = null
  retryIn = 1000
  await change({ status: 'connecting', problem: null, bot: { id: me.id, name: me.username, picture: pictureOf(me) } })
  connect()
})
sgi.ui.handle('invite', () =>
  sgi.openLink(
    `https://discord.com/oauth2/authorize?client_id=${state.bot.id}&scope=bot%20applications.commands&permissions=${WRITING}`,
  ),
)
sgi.ui.handle('choose', chooseServer)
sgi.ui.handle('retry', async () => {
  session = null
  await change({ status: 'connecting', problem: null })
  connect()
})
sgi.ui.handle('forget', async () => {
  if (state.server && state.bot) {
    // Otherwise the commands would stay in the server and never answer.
    await discord('PUT', `/applications/${state.bot.id}/guilds/${state.server}/commands`, []).catch(() => {})
  }
  disconnect()
  session = null
  token = null
  await sgi.secrets.remove('token')
  await sgi.storage.remove('server')
  await notices.forget()
  await change({ status: 'setup', problem: null, bot: null, owner: null, servers: [], server: null })
})
sgi.ui.handle('stopAll', async () => {
  await setMine({})
  await change({})
})

sgi.on('idle-changed', showPresence)
sgi.on('language-changed', async () => {
  showPresence()
  if (state.status === 'ready') await addCommands(state.server).catch(error => console.warn(`commands: ${error.message}`))
  await change({})
})
// "Stop" on SGI's Idling page.
sgi.on('idle-stopped', () => sgi.storage.set('started', {}).then(() => change({})))

// SGI starts with nothing idling, so nothing from last time is still going.
await sgi.storage.set('started', {})
await change({ status: token ? 'connecting' : 'setup' })
connect()

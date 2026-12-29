// The notifications: what there is to hear about, what each one looks like, and sending them to the channel that was
// picked with /setup (setup.js).

import { beside, COLORS, command, count, howLong, linkButton, list, message, picture, plain, row, thumbnail, words } from './panels.js'

const now = () => Math.floor(Date.now() / 1000)

/** Card Farming can drop several at once, and turning in items is one at a time. These are put in one message. */
const SOON = 5 * 1000
const BURST = 20 * 1000
/** However long a burst goes on, something is said about it after this. */
const LONGEST_BURST = 2 * 60 * 1000
/** Steam drops everyone for a few minutes each week, and most drops are over in seconds. */
const TROUBLE_AFTER = 2 * 60 * 1000
/** What can't be sent is tried again, but nobody needs to hear about this morning's cards tonight. */
const RETRY_AFTER = 30 * 1000
const TOO_OLD = 6 * 60 * 60
const MOST_WAITING = 50
const MINUTE = 60 * 1000

const panel = (title, text, { color, appId, accessory, buttons } = {}) => {
  const content = `### ${title}\n${text}`
  const right = accessory ?? (appId ? picture(appId) : null)
  return { color, blocks: [right ? beside(content, right) : words(content), ...(buttons ? [row(...buttons)] : [])] }
}

// Adds up what's about the same game: [{ name, appId, count }], in the order they came.
function byGame(items) {
  const games = new Map()
  for (const { appId, name, count } of items) {
    const game = games.get(appId) ?? { appId, name, count: 0 }
    games.set(appId, { ...game, count: game.count + count })
  }
  return [...games.values()]
}
const total = items => items.reduce((sum, item) => sum + item.count, 0)
const perGame = (items, thing) => list(byGame(items).map(({ name, count: number }) => `${plain(name)}: ${count(number, thing)}`), 10)

const FEATURE_NAMES = { cardFarming: 'Card Farming', achievementUnlocker: 'Achievement Unlocker', autoIdle: 'Automatic Idler' }

/**
 * Every notification there is. `about` is what /setup says about it. `make` turns what happened into a panel, and
 * `example` is something that could have, so what /setup shows is exactly what gets sent. `on` and `ping` are what a
 * new user starts with. The names are saved, so they can't change.
 */
export const NOTICES = {
  online: {
    name: 'SGI is online',
    about: 'When SGI starts and is watching over things',
    on: true,
    example: [{ names: ['Card drops', 'Free games claimed', 'Steam connection'], idling: 3 }],
    make: ([{ names, idling }]) =>
      panel(
        'Online and monitoring',
        `${idling > 0 ? `${count(idling, 'game')} idling right now.` : 'Nothing is idling right now.'}\n\n**I'll tell you about**\n${names.map(name => `- ${name}`).join('\n')}\n\n-# See what's going on with ${command('status')}, or change this with ${command('setup')}`,
        { color: COLORS.good },
      ),
  },
  offline: {
    name: 'SGI is closing',
    about: 'When SGI closes or this account signs out',
    on: true,
    example: [{ reason: 'closing' }],
    make: ([{ reason }]) =>
      reason === 'closing'
        ? panel('SGI was closed', 'Nothing is idling until you open it again', { color: COLORS.bad })
        : panel('Your account signed out', 'Sign in again in SGI to carry on', { color: COLORS.bad }),
  },
  drops: {
    name: 'Card drops',
    about: 'Each trading card that drops while farming',
    on: true,
    wait: BURST,
    example: [{ appId: 620, name: 'Portal 2', count: 1, left: 2 }],
    make: items => {
      const games = byGame(items)
      if (games.length > 1) return panel(`${total(items)} cards dropped`, perGame(items, 'card'), { color: COLORS.good, appId: games[0].appId })
      const { left } = items.at(-1)
      const more = left > 0 ? `${count(left, 'card')} left to drop` : left === 0 ? 'That was the last one' : ''
      return panel(total(items) === 1 ? 'Card dropped' : `${total(items)} cards dropped`, `**${plain(games[0].name)}**\n${more}`, {
        color: COLORS.good,
        appId: games[0].appId,
      })
    },
  },
  achievements: {
    name: 'Achievements unlocked',
    about: 'Which ones, and in which game',
    on: true,
    wait: SOON,
    example: [
      {
        appId: 620,
        name: 'Portal 2',
        count: 1,
        achievements: [
          {
            name: 'Wake Up Call',
            text: 'Survive the manual override',
            percent: 73.9,
            icon: 'https://cdn.cloudflare.steamstatic.com/steamcommunity/public/images/apps/620/SURVIVE_CONTAINER_RIDE.jpg',
          },
        ],
      },
    ],
    make: items => {
      const all = items.flatMap(({ achievements }) => achievements)
      const games = byGame(items)
      if (total(items) === 1 && all.length === 1) {
        const [{ name, text, percent, icon }] = all
        const rarity = percent > 0 ? ` · ${percent.toFixed(1)}% of players have it` : ''
        return panel('Achievement unlocked', `**${plain(name)}**${text ? `\n${plain(text)}` : ''}\n-# ${plain(games[0].name)}${rarity}`, {
          color: COLORS.good,
          accessory: icon ? thumbnail(icon) : picture(games[0].appId),
        })
      }
      const text =
        games.length > 1
          ? list(items.flatMap(({ name: game, achievements }) => achievements.map(({ name }) => `**${plain(name)}** · ${plain(game)}`)), 10)
          : `**${plain(games[0].name)}**\n${list(all.map(({ name }) => plain(name)), 10)}`
      return panel(`${count(total(items), 'achievement')} unlocked`, text, { color: COLORS.good, appId: games[0].appId })
    },
  },
  freeGames: {
    name: 'Free games claimed',
    about: 'A free game was added to your Steam account',
    on: true,
    ping: true,
    wait: SOON,
    example: [{ appId: 620, name: 'Portal 2', count: 1 }],
    make: items => {
      const [first, ...more] = byGame(items)
      if (more.length > 0) return panel(`${more.length + 1} free games claimed`, list([first, ...more].map(({ name }) => plain(name)), 10), { color: COLORS.good, appId: first.appId })
      return panel('Free game claimed', `**${plain(first.name)}**\nIt's in your Steam library now`, {
        color: COLORS.good,
        appId: first.appId,
        buttons: [linkButton('Store page', `https://store.steampowered.com/app/${first.appId}`)],
      })
    },
  },
  started: {
    name: 'Features starting',
    about: 'Card Farming, the Achievement Unlocker or Automatic Idler started',
    example: [{ feature: 'cardFarming' }],
    make: ([{ feature }]) => panel(`${FEATURE_NAMES[feature]} started`, `Stop it any time with ${command('stop')}`),
  },
  stopped: {
    name: 'Features finishing',
    about: 'One of them finished or was stopped, and what it got done',
    on: true,
    ping: true,
    example: [{ feature: 'cardFarming', done: 12, seconds: 3 * 60 * 60 + 25 * 60 }],
    make: ([{ feature, done, seconds }]) => {
      const what = { cardFarming: 'card', achievementUnlocker: 'achievement' }[feature]
      const verb = feature === 'cardFarming' ? 'dropped' : 'unlocked'
      return panel(
        `${FEATURE_NAMES[feature]} stopped`,
        [...(what ? [`**${count(done, what)} ${verb}**`] : []), `It ran for ${seconds < 60 ? 'less than a minute' : howLong(seconds)}`].join('\n'),
        { color: done > 0 ? COLORS.good : undefined },
      )
    },
  },
  rotated: {
    name: 'Games rotated',
    about: 'The Automatic Idler moved on to other games',
    wait: SOON,
    example: [{ count: 3 }],
    make: items => panel('Games rotated', `The Automatic Idler started ${count(total(items), 'new game')}`),
  },
  badges: {
    name: 'Badges crafted',
    about: 'From the Inventory Manager',
    wait: BURST,
    example: [{ appId: 620, name: 'Portal 2', count: 1 }],
    make: items => panel(total(items) === 1 ? 'Badge crafted' : `${total(items)} badge levels crafted`, perGame(items, 'level'), { color: COLORS.good, appId: items[0].appId }),
  },
  boosters: {
    name: 'Booster packs made',
    about: 'By you or from your daily list',
    wait: BURST,
    example: [{ appId: 620, name: 'Portal 2', count: 1 }],
    make: items => panel(total(items) === 1 ? 'Booster pack made' : `${total(items)} booster packs made`, perGame(items, 'pack'), { color: COLORS.good, appId: items[0].appId }),
  },
  listed: {
    name: 'Items listed',
    about: 'On the Steam Community Market',
    wait: BURST,
    example: [{ count: 14 }],
    make: items => panel(`${count(total(items), 'item')} listed`, 'They\u2019re on the Steam Community Market. You may need to confirm them in your Steam app', { color: COLORS.good }),
  },
  gems: {
    name: 'Items turned into gems',
    about: 'How many gems you got',
    wait: BURST,
    example: [{ count: 340 }],
    make: items => panel(`${count(total(items), 'gem')} received`, 'For the items you turned in', { color: COLORS.good }),
  },
  paused: {
    name: 'Paused by another device',
    about: 'You started playing somewhere else, so Steam pauses idling',
    on: true,
    example: [{ paused: true }],
    make: ([{ paused }]) =>
      paused
        ? panel('Idling is paused', 'You\u2019re playing on another device, and Steam only counts one at a time. I\u2019ll carry on by myself once you stop')
        : panel('Idling again', 'You stopped playing on the other device', { color: COLORS.good }),
  },
  connection: {
    name: 'Steam connection',
    about: 'Steam has been unreachable for 2 minutes, and when it\u2019s back',
    on: true,
    ping: true,
    example: [{ since: null }],
    make: ([{ since, seconds }]) =>
      seconds === undefined
        ? panel('Steam connection lost', `Nothing is idling${since ? ` since <t:${since}:t>` : ''}. I keep trying, and I'll tell you when it's back`, { color: COLORS.bad })
        : panel('Connected to Steam again', `It was gone for ${howLong(seconds)}`, { color: COLORS.good }),
  },
  daily: {
    name: 'Daily summary',
    about: 'Once a day, everything SGI got done since the last one',
    on: true,
    example: [{ idleSecs: 74 * 60 * 60, cards: 9, achievements: 4, freeGames: 1 }],
    make: ([{ idleSecs, ...day }]) => {
      const lines = [
        idleSecs >= 6 * 60 && `**${count(Math.round(idleSecs / 360) / 10, 'hour')}** idled`,
        ...Object.entries(DAILY).map(([type, thing]) => day[type] > 0 && `**${count(day[type], thing[0])}** ${thing[1]}`),
      ]
      return panel('Your day with SGI', lines.filter(Boolean).join('\n'), { color: COLORS.good })
    },
  },
}

// What the summary counts, by `activity` type.
const DAILY = {
  cards: ['card', 'dropped'],
  achievements: ['achievement', 'unlocked'],
  freeGames: ['free game', 'claimed'],
  badges: ['badge level', 'crafted'],
  boosters: ['booster pack', 'made'],
  gems: ['gem', 'received'],
  itemsListed: ['item', 'listed'],
}
// Which notification an `activity` belongs to, where that isn't the same name.
const NOTICE_OF = { cards: 'drops', itemsListed: 'listed', gamesRotated: 'rotated' }

const START = {
  channel: null, // { id, name }
  on: Object.keys(NOTICES).filter(id => NOTICES[id].on),
  ping: Object.keys(NOTICES).filter(id => NOTICES[id].ping),
  hour: 20, // For the daily summary, by the clock of the computer SGI is on.
  isPaused: false,
  // Whether /setup was finished. Nothing is sent before that.
  isDone: false,
  problem: null,
}

export const exampleOf = id => NOTICES[id].make(NOTICES[id].example)

/**
 * `discord(method, path, body)` asks Discord, `owner()` is who to ping, `canWriteIn(channelId)` is about the bot,
 * `nameOf(appId)` finds a game's name and `changed` is called when the page should show something else.
 */
export async function createNotices({ discord, owner, canWriteIn, nameOf, changed }) {
  const settings = { ...START, ...(await sgi.storage.get('notices', {})) }
  // One that a later version of this plugin dropped mustn't be sent back to Discord.
  settings.on = settings.on.filter(id => NOTICES[id])
  settings.ping = settings.ping.filter(id => NOTICES[id])

  async function save(changes) {
    Object.assign(settings, changes)
    await sgi.storage.set('notices', settings)
    await changed()
  }

  const wants = id => settings.isDone && !settings.isPaused && settings.channel !== null && settings.on.includes(id)

  // ---- Sending ----

  let outbox = [] // [{ body, at }]
  let isSending = false
  // Discord isn't connected yet, or was disconnected.
  let isReady = false

  const post = (body, channel = settings.channel) => discord('POST', `/channels/${channel.id}/messages`, body)

  const whatsWrong = ({ status }, { name }) =>
    status === 404
      ? `#${name} is gone. Type /setup to pick another channel.`
      : `I'm not allowed to write in #${name}. In that channel's permissions, add me and allow View Channel and Send Messages.`
  const isRefused = ({ status }) => status === 403 || status === 404

  function send(id, items) {
    if (!wants(id)) return
    const ping = settings.ping.includes(id) ? owner() : undefined
    outbox = [...outbox, { body: message(NOTICES[id].make(items), { ping }), at: now() }].slice(-MOST_WAITING)
    return deliver()
  }

  async function deliver() {
    if (isSending || !isReady) return
    isSending = true
    try {
      while (outbox.length > 0 && isReady) {
        const [next] = outbox
        if (now() - next.at < TOO_OLD && settings.channel && !settings.isPaused) await post(next.body)
        outbox = outbox.filter(other => other !== next)
        if (settings.problem) await save({ problem: null })
      }
    } catch (error) {
      if (isRefused(error)) {
        outbox = []
        await save({ problem: whatsWrong(error, settings.channel) })
      } else {
        // Too many at once, or no internet. Something Discord doesn't understand would block the rest forever.
        if (error.status === 400) outbox = outbox.slice(1)
        console.warn(`a notification has to wait: ${error.message}`)
        setTimeout(deliver, error.retryAfter ?? RETRY_AFTER)
      }
    } finally {
      isSending = false
    }
  }

  // ---- Putting together what belongs together ----

  const bursts = new Map() // By notification: { items, since, timer }

  function collect(id, item) {
    if (!wants(id)) return
    const { items = [], since = Date.now(), timer } = bursts.get(id) ?? {}
    clearTimeout(timer)
    const finish = () => {
      const { items } = bursts.get(id)
      bursts.delete(id)
      return send(id, items)
    }
    const wait = Math.min(NOTICES[id].wait, Math.max(0, since + LONGEST_BURST - Date.now()))
    bursts.set(id, { items: [...items, item], since, timer: setTimeout(finish, wait) })
  }

  // ---- What happens in SGI ----

  // Who asked for something already knows, so what's done from Discord isn't told: { cardFarming: until }
  const expected = {}
  const isExpected = feature => (expected[feature] ?? 0) > Date.now()

  let features = await sgi.features.get().catch(() => null)
  // The Automatic Idler doesn't say when it started.
  const startedAt = {}

  async function onFeatures(next) {
    const before = features
    features = next
    if (!before) return
    for (const feature of Object.keys(FEATURE_NAMES)) {
      const [was, is] = [before[feature], next[feature]]
      if (!was.running && is.running) {
        startedAt[feature] = is.startedAt || Date.now()
        if (!isExpected(feature)) await send('started', [{ feature }])
      } else if (was.running && !is.running) {
        const done = was.cardsDropped ?? was.unlocked ?? 0
        const seconds = startedAt[feature] ? Math.floor((Date.now() - startedAt[feature]) / 1000) : 0
        // One that had nothing to do stops again right away.
        if (!isExpected(feature) && (done > 0 || seconds > 30)) await send('stopped', [{ feature, done, seconds }])
      }
    }
  }
  for (const feature of Object.keys(FEATURE_NAMES)) if (features?.[feature].running) startedAt[feature] = features[feature].startedAt || Date.now()

  async function achievementsOf(appId, ids) {
    const reply = await sgi.steam.call('Player.GetGameAchievements#1', { appid: appId, language: 'english' })
    const known = new Map((reply.message?.achievements ?? []).map(one => [one.internal_name, one]))
    return ids.map(id => {
      const { localized_name: name, localized_desc: text, icon, player_percent_unlocked: percent } = known.get(id) ?? {}
      return {
        name: name || id,
        text,
        percent: Number(percent) || 0,
        icon: icon && `https://cdn.cloudflare.steamstatic.com/steamcommunity/public/images/apps/${appId}/${icon.includes('.') ? icon : `${icon}.jpg`}`,
      }
    })
  }

  async function onActivity({ type, appId, count, achievementIds }) {
    await countToday(type, count)
    const id = NOTICE_OF[type] ?? type
    if (!NOTICES[id] || !wants(id)) return
    const item = { appId, count, name: appId ? await nameOf(appId) : '' }
    if (type === 'cards') {
      // SGI counts the drop first and works out what's left right after.
      item.left = (await sgi.features.get().catch(() => null))?.cardFarming.games.find(game => game.appId === appId)?.dropsLeft
    }
    if (type === 'achievements') {
      item.achievements = await achievementsOf(appId, achievementIds).catch(() => achievementIds.map(name => ({ name })))
    }
    return collect(id, item)
  }

  let isPaused = false
  async function onIdling({ idling, paused }) {
    idlingNow = paused ? 0 : idling.length
    if (paused === undefined || paused === isPaused) return
    isPaused = paused
    return send('paused', [{ paused }])
  }

  let trouble = null // { since, timer, isTold }
  function onDisconnected() {
    clearTimeout(trouble?.timer)
    const since = now()
    trouble = { since, isTold: false }
    trouble.timer = setTimeout(() => {
      if (trouble?.since !== since) return
      trouble.isTold = true
      return send('connection', [{ since }])
    }, TROUBLE_AFTER)
  }
  function onConnected() {
    const was = trouble
    trouble = null
    clearTimeout(was?.timer)
    if (was?.isTold) return send('connection', [{ seconds: now() - was.since }])
  }

  // ---- The daily summary ----

  // Everything since the last one: { since, idleSecs, cards, ... }
  let today = await sgi.storage.get('today', { since: now(), idleSecs: 0 })
  let idlingNow = 0
  let lastTick = Date.now()

  function countToday(type, count) {
    if (!DAILY[type]) return
    today = { ...today, [type]: (today[type] ?? 0) + count }
    return sgi.storage.set('today', today)
  }

  async function startDay() {
    today = { since: now(), idleSecs: 0 }
    await sgi.storage.set('today', today)
  }

  async function tick() {
    // A computer that was asleep wasn't idling anything.
    const passed = Math.min(Date.now() - lastTick, 2 * MINUTE) / 1000
    lastTick = Date.now()
    today.idleSecs += trouble ? 0 : Math.round(passed * idlingNow)
    const due = new Date()
    due.setHours(settings.hour, 0, 0, 0)
    // The last time it should have been sent, which can be yesterday. If SGI was closed then, it's sent late.
    if (due.getTime() > Date.now()) due.setDate(due.getDate() - 1)
    if (today.since * 1000 >= due.getTime()) return sgi.storage.set('today', today)
    const { since: _, ...day } = today
    await startDay()
    const isEmpty = day.idleSecs < 6 * 60 && !Object.keys(DAILY).some(type => day[type] > 0)
    if (!isEmpty) return send('daily', [day])
  }

  sgi.on('activity', onActivity)
  sgi.on('features-changed', onFeatures)
  sgi.on('idle-changed', onIdling)
  sgi.on('steam-disconnected', onDisconnected)
  sgi.on('steam-connected', onConnected)
  setInterval(tick, MINUTE)

  // There are a few seconds left, so what's still being put together goes along with it.
  sgi.on('stopping', async ({ reason }) => {
    const unfinished = [...bursts]
    bursts.clear()
    for (const [id, { items, timer }] of unfinished) {
      clearTimeout(timer)
      await send(id, items)
    }
    await send('offline', [{ reason }])
  })

  let hasGreeted = false
  async function greet() {
    const { idling } = await sgi.idle.get().catch(() => ({ idling: [] }))
    const names = settings.on.filter(id => id !== 'online' && id !== 'offline').map(id => NOTICES[id].name)
    return send('online', [{ names: names.length > 0 ? names : ['Nothing else yet'], idling: idling.length }])
  }

  const start = await sgi.idle.get().catch(() => null)
  if (start) {
    idlingNow = start.paused ? 0 : start.idling.length
    isPaused = start.paused ?? false
  }

  return {
    settings,
    save,
    startDay,
    /** The connection to Discord is up. Says hello the first time, not after every hiccup. */
    async ready() {
      isReady = true
      if (!hasGreeted) {
        hasGreeted = true
        await greet()
      }
      return deliver()
    },
    gone: () => (isReady = false),
    expect: feature => (expected[feature] = Date.now() + 30 * 1000),
    /** What's wrong with writing in a channel, or null. */
    async problemWith(channel) {
      try {
        if (await canWriteIn(channel.id)) return null
        return whatsWrong({ status: 403 }, channel)
      } catch (error) {
        if (isRefused(error)) return whatsWrong(error, channel)
        throw error
      }
    },
    /** Sends something now, and answers with what went wrong, or null. */
    async test(panels, ping) {
      try {
        await post(message(panels, { ping: ping ? owner() : undefined }))
        if (settings.problem) await save({ problem: null })
        return null
      } catch (error) {
        if (isRefused(error)) return whatsWrong(error, settings.channel)
        throw error
      }
    },
    greet,
    async forget() {
      outbox = []
      isReady = false
      hasGreeted = false
      for (const { timer } of bursts.values()) clearTimeout(timer)
      bursts.clear()
      Object.assign(settings, START)
      await sgi.storage.remove('notices')
    },
  }
}

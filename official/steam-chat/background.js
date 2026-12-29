// The background half of Steam Chat. It hears new messages, answers for you while you idle, and does
// everything the pages ask for. The pages (ui/) only draw.
//
// It runs once for each signed-in account, so everything here is about that one account.
//
//   background/people.js     friends, requests, nicknames and favorites
//   background/groups.js     group chats and their rooms
//   background/messages.js   reading and sending
//   shared/text.js           Steam's markup, used by the pages too

import * as groups from './background/groups.js'
import * as messages from './background/messages.js'
import * as people from './background/people.js'
import { me, now, steam, toSteamId } from './background/steam.js'
import { plain } from './shared/text.js'
import { many, t } from './translate.js'

const EMOTICONS = 9331 // The message that brings the user's emoticons and stickers.
const PREVIEWS = 15

// Per chat. A friend's chat is their SteamID, a group's is "group/room".
const unread = new Map()
const last = new Map() // { at, text }
let muted = new Set()

// When a page last said its chat was being looked at. A page can't be relied on to say when that stops,
// since it may be closed or behind another window by then. So nothing is assumed from before: each
// message is shown first, and a page that's being looked at says so within a moment.
const ANSWER_TIME = 500
const looked = new Map() // chat -> when

async function isRead(chat, since) {
  await new Promise(resolve => setTimeout(resolve, ANSWER_TIME))
  return (looked.get(chat) ?? 0) >= since
}

const isMuted = chat => muted.has(groups.isGroupChat(chat) ? groups.groupOf(chat)?.id : chat)

async function loadConversations() {
  const { message_sessions: sessions } = await steam('FriendMessages.GetActiveMessageSessions')
  for (const session of sessions) {
    const chat = toSteamId(session.accountid_friend)
    last.set(chat, { at: session.last_message ?? 0, text: '' })
    unread.set(chat, session.unread_message_count ?? 0)
  }
  // Steam doesn't say what the last message was, so it's looked up for the ones at the top.
  const recent = [...last].sort(([, a], [, b]) => b.at - a.at).slice(0, PREVIEWS)
  await Promise.all(
    recent.map(async ([chat, { at }]) => {
      const newest = (await messages.history(chat)).messages.at(-1)
      if (newest) last.set(chat, { at, text: preview(newest) })
    }),
  )
}

const preview = message => {
  const text = plain(message.text)
  return message.mine ? t('You: {message}', { message: text }) : text
}

const overview = () => ({
  me: people.self(),
  requests: people.listRequests(),
  friends: people.listFriends().map(friend => ({
    ...friend,
    id: friend.steamId,
    muted: muted.has(friend.steamId),
    unread: unread.get(friend.steamId) ?? 0,
    lastMessage: last.get(friend.steamId)?.at ?? 0,
    preview: last.get(friend.steamId)?.text ?? '',
  })),
  groups: groups.listGroups().map(group => ({ ...group, muted: muted.has(group.id) })),
})

async function showChanges() {
  const { friends, groups } = overview()
  // A group counts as one: only whether it has something new is known, not how much.
  const waiting =
    friends.reduce((sum, friend) => sum + (friend.muted ? 0 : friend.unread), 0) +
    groups.filter(group => !group.muted && group.rooms.some(room => room.unread)).length
  await sgi.ui.setBadge(waiting)
  await sgi.ui.setStatus(waiting > 0 ? many('{count} unread', '{count} unread', waiting) : null)
  await sgi.ui.send('overview', overview())
}

async function markRead(chat) {
  if (groups.isGroupChat(chat)) {
    const room = groups.roomOf(chat)
    if (!room?.unread) return
    room.unread = false
    await messages.markRead(chat, room.lastMessage)
  } else {
    if (!unread.get(chat)) return
    unread.set(chat, 0)
    await messages.markRead(chat, last.get(chat)?.at ?? now())
  }
  await showChanges()
}

async function autoReply(steamId, settings) {
  if (!settings.autoReply || !settings.replyText.trim()) return
  const { idling } = await sgi.idle.get()
  if (idling.length === 0) return

  const key = `replied:${steamId}`
  if (now() - (await sgi.storage.get(key, 0)) < Number(settings.replyWait) * 60) return
  // Saved first: two messages arriving together must only get one reply.
  await sgi.storage.set(key, now())
  const message = await messages.send(steamId, settings.replyText, true)
  last.set(steamId, { at: message.at, text: preview(message) })
  await sgi.ui.send('message', { chat: steamId, message })
}

async function hearFriend(message) {
  const steamId = message.steamid_friend
  if (message.chat_entry_type === messages.TYPING) return sgi.ui.send('typing', { chat: steamId })
  if (message.chat_entry_type !== messages.TEXT) return
  if (!people.isFriend(steamId)) await people.loadFriends()

  const text = message.message || message.message_no_bbcode || ''
  const shown = messages.present({
    // An echo is something you sent from another device.
    from: message.local_echo ? me : steamId,
    at: message.rtime32_server_timestamp ?? now(),
    ordinal: message.ordinal,
    text,
  })
  last.set(steamId, { at: shown.at, text: preview(shown) })
  if (!shown.mine) unread.set(steamId, (unread.get(steamId) ?? 0) + 1)
  const sentAt = Date.now()
  await sgi.ui.send('message', { chat: steamId, message: shown })
  if (shown.mine) return showChanges()

  const wasRead = await isRead(steamId, sentAt)
  await showChanges()
  const settings = await sgi.settings.all()
  if (settings.notify && !wasRead && !muted.has(steamId)) {
    await sgi.notify(people.nameOf(steamId), plain(text))
  }
  // A trade isn't someone talking to you.
  if (!/^\[tradeoffer\b/i.test(text)) await autoReply(steamId, settings)
}

async function hearGroup(message) {
  const chat = `${message.chat_group_id}/${message.chat_id}`
  // The ones without text announce things like someone joining.
  if (!message.message) return
  if (!groups.roomOf(chat)) await groups.loadGroups()
  const room = groups.roomOf(chat)
  if (!room) return
  await people.meet([message.steamid_sender])

  const shown = messages.present({
    from: message.steamid_sender,
    at: message.timestamp,
    ordinal: message.ordinal,
    text: message.message,
  })
  Object.assign(room, { lastMessage: shown.at, lastText: shown.text, lastFrom: message.steamid_sender })
  if (!shown.mine) room.unread = true
  const sentAt = Date.now()
  await sgi.ui.send('message', { chat, message: shown })
  if (shown.mine) return showChanges()

  const wasRead = await isRead(chat, sentAt)
  await showChanges()
  if (wasRead || isMuted(chat)) return

  const { groupNotify } = await sgi.settings.all()
  const { mention_all: all, mention_here: here, mention_accountids: some = [] } = message.mentions ?? {}
  const mentioned = all || here || some.some(accountId => toSteamId(accountId) === me)
  if (groupNotify === 'all' || (groupNotify === 'mentions' && mentioned)) {
    await sgi.notify(groups.groupOf(chat).name, `${shown.from.name}: ${plain(shown.text)}`)
  }
}

const heard = {
  'FriendMessagesClient.IncomingMessage#1': hearFriend,
  'FriendMessagesClient.MessageReaction#1': message =>
    sgi.ui.send('reaction', { chat: message.steamid_friend, ...messages.readReaction(message) }),
  // Read on another device.
  'FriendMessagesClient.NotifyAckMessageEcho#1': async message => {
    unread.set(message.steamid_partner, 0)
    await showChanges()
  },
  'ChatRoomClient.NotifyIncomingChatMessage#1': hearGroup,
  'ChatRoomClient.NotifyMessageReaction#1': message =>
    sgi.ui.send('reaction', {
      chat: `${message.chat_group_id}/${message.chat_id}`,
      ...messages.readReaction(message),
    }),
  // Joined or left a group.
  'ChatRoomClient.NotifyChatGroupUserStateChanged#1': async () => {
    await groups.loadGroups()
    await showChanges()
  },
}
sgi.on('steam-notification', ({ method, message }) => message && heard[method]?.(message))

// Steam sends the stickers only as an answer to this, not from a service like the rest.
let emoticons = { emoticons: [], stickers: [] }
sgi.on('steam-message', ({ msgType, message }) => {
  if (msgType !== EMOTICONS || !message) return
  const read = list =>
    list
      .map(({ name, time_last_used: used = 0 }) => ({ name: name.replace(/:/g, ''), used }))
      .sort((a, b) => a.name.localeCompare(b.name))
  emoticons = { emoticons: read(message.emoticons), stickers: read(message.stickers) }
  return sgi.ui.send('emoticons', emoticons)
})
const askForEmoticons = () => sgi.steam.send(EMOTICONS - 1, {}, { awaitReply: false })

// What the pages can ask for.
const handlers = {
  overview: async () => ({ ...overview(), lastChat: await sgi.storage.get('lastChat') }),
  emoticons: () => {
    askForEmoticons()
    return emoticons
  },
  open: async ({ chat, remember }) => {
    if (remember) await sgi.storage.set('lastChat', chat)
    return messages.history(chat)
  },
  older: ({ chat, before }) => messages.history(chat, before),
  members: chat => groups.openGroup(chat),
  send: async ({ chat, text }) => {
    const message = await messages.send(chat, text)
    const room = groups.roomOf(chat)
    if (room) Object.assign(room, { lastMessage: message.at, lastText: message.text, lastFrom: me })
    else last.set(chat, { at: message.at, text: preview(message) })
    // To every window, so a chat that's open in two shows it in both.
    await sgi.ui.send('message', { chat, message })
    await showChanges()
  },
  typing: chat => messages.sendTyping(chat),
  react: async ({ chat, id, ...reaction }) => {
    await messages.react(chat, reaction)
    await sgi.ui.send('reaction', { chat, id, ...reaction, mine: true })
  },
  looking: async chat => {
    looked.set(chat, Date.now())
    await markRead(chat)
  },
  favorite: ({ id, on }) => people.setFavorite(id, on),
  nickname: ({ steamId, nickname }) => people.setNickname(steamId, nickname),
  mute: async ({ id, on }) => {
    if (on) muted.add(id)
    else muted.delete(id)
    await sgi.storage.set('muted', [...muted])
  },
  remove: steamId => people.removeFriend(steamId),
  block: steamId => people.block(steamId),
  leave: groupId => groups.leaveGroup(groupId),
  find: text => people.findPerson(text),
  add: steamId => people.addFriend(steamId),
}
// These change what the list shows.
const CHANGES = ['favorite', 'nickname', 'mute', 'remove', 'block', 'leave', 'add']
for (const [name, handler] of Object.entries(handlers)) {
  sgi.ui.handle(name, async data => {
    const answer = await handler(data)
    if (CHANGES.includes(name)) await showChanges()
    return answer
  })
}

muted = new Set(await sgi.storage.get('muted', []))
await sgi.steam.listen({ notifications: Object.keys(heard), messages: [EMOTICONS] })
await people.loadFriends()
// One part failing mustn't take the rest with it.
for (const load of [loadConversations, groups.loadGroups, askForEmoticons]) {
  await load().catch(error => console.warn(error.message))
}
await showChanges()

// Accepting requests by itself. Ones from before it was turned on were left waiting by the user, so they
// stay that way. That's saved, so that a request which arrived while SGI was closed isn't one of them.
let leftWaiting = new Set(await sgi.storage.get('leftWaiting', []))
const decided = new Set() // Nobody is looked at twice, unless the settings change.
sgi.on('settings-changed', () => decided.clear())
sgi.on('language-changed', showChanges)

/** Returns the names of who was accepted. */
async function acceptRequests() {
  const { autoAccept, acceptLevel } = await sgi.settings.all()
  const requests = people.listRequests()
  if (!autoAccept) {
    const waiting = requests.map(person => person.steamId)
    if (waiting.length !== leftWaiting.size || waiting.some(steamId => !leftWaiting.has(steamId))) {
      leftWaiting = new Set(waiting)
      await sgi.storage.set('leftWaiting', waiting)
    }
    return []
  }
  const accepted = []
  for (const { steamId, name } of requests) {
    if (leftWaiting.has(steamId) || decided.has(steamId)) continue
    try {
      const lowest = Number(acceptLevel)
      if (lowest > 0 && (await people.levelOf(steamId)) < lowest) {
        decided.add(steamId)
        continue
      }
      // Before asking: a full friends list would otherwise be tried again every minute.
      decided.add(steamId)
      if ((await people.addFriend(steamId)) === 'added') accepted.push(name)
    } catch (error) {
      console.warn(`friend request from ${steamId}: ${error.message}`)
    }
  }
  return accepted
}

// Who's online, what they're playing, and new friend requests.
let known = new Set(people.listRequests().map(person => person.steamId))
setInterval(async () => {
  try {
    await people.loadFriends()
    const accepted = await acceptRequests()
    const requests = people.listRequests()
    const fresh = requests.filter(person => !known.has(person.steamId))
    known = new Set(requests.map(person => person.steamId))
    if (fresh.length > 0 && (await sgi.settings.get('notify'))) {
      for (const person of fresh) await sgi.notify(t('New friend request'), person.name)
    }
    if (accepted.length > 0 && (await sgi.settings.get('notify'))) {
      for (const name of accepted) await sgi.notify(t('Friend request accepted'), name)
    }
    await showChanges()
  } catch (error) {
    console.warn(error.message)
  }
}, 60 * 1000)

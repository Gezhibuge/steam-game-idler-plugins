// Reading and sending, for friends and groups alike. A chat's id is a friend's SteamID, or "group/room".

import { isGroupChat } from './groups.js'
import { avatarOf, meet, nameOf } from './people.js'
import { me, steam, toAccountId, toSteamId } from './steam.js'

export const TEXT = 1 // Steam's chat_entry_type for an ordinary message.
export const TYPING = 2

const PAGE = 50
const EMOTICON = 1 // Steam's reaction_type. 2 is a sticker.

const target = chat => {
  const [group, room] = chat.split('/')
  return room ? { chat_group_id: group, chat_id: room } : { steamid: chat }
}

/** A message the way the pages want it. */
export function present({ from, at, ordinal = 0, text, reactions = [], auto = false }) {
  return {
    // Steam tells messages apart by the second they were sent and their place within it.
    id: `${at}.${ordinal}`,
    at,
    ordinal,
    text,
    auto,
    reactions,
    mine: from === me,
    from: { steamId: from, name: nameOf(from), avatar: avatarOf(from) },
  }
}

const nameOfReaction = reaction => reaction.replace(/^:|:$/g, '')

/** The newest messages, oldest first, or the ones before `before`. */
export async function history(chat, before) {
  if (isGroupChat(chat)) {
    const { messages, more_available: more } = await steam('ChatRoom.GetMessageHistory', {
      ...target(chat),
      max_count: PAGE,
      ...(before && { last_time: before.at, last_ordinal: before.ordinal }),
    })
    // The rest announce things like someone joining.
    const written = messages.filter(message => !message.deleted && message.message)
    await meet(written.map(message => toSteamId(message.sender)))
    return {
      more: more ?? false,
      messages: written.reverse().map(message =>
        present({
          from: toSteamId(message.sender),
          at: message.server_timestamp,
          ordinal: message.ordinal,
          text: message.message,
          reactions: message.reactions.map(reaction => ({
            type: reaction.reaction_type,
            name: nameOfReaction(reaction.reaction),
            count: reaction.num_reactors ?? 1,
            mine: reaction.has_user_reacted ?? false,
          })),
        }),
      ),
    }
  }

  const { messages, more_available: more } = await steam('FriendMessages.GetRecentMessages', {
    steamid1: me,
    steamid2: chat,
    count: PAGE,
    most_recent_conversation: false,
    bbcode_format: true,
    ...(before && { time_last: before.at, ordinal_last: before.ordinal }),
  })
  return {
    more: more ?? false,
    messages: messages.reverse().map(message =>
      present({
        from: toSteamId(message.accountid),
        at: message.timestamp,
        ordinal: message.ordinal,
        text: message.message ?? '',
        reactions: message.reactions.map(reaction => ({
          type: reaction.reaction_type,
          name: nameOfReaction(reaction.reaction),
          count: reaction.reactors.length,
          mine: reaction.reactors.includes(toAccountId(me)),
        })),
      }),
    ),
  }
}

export async function send(chat, text, auto = false) {
  const reply = isGroupChat(chat)
    ? await steam('ChatRoom.SendChatMessage', { ...target(chat), message: text })
    : await steam('FriendMessages.SendMessage', {
        ...target(chat),
        chat_entry_type: TEXT,
        message: text,
        contains_bbcode: false,
      })
  return present({
    from: me,
    at: reply.server_timestamp,
    ordinal: reply.ordinal,
    // With what Steam changed, such as links and emoticons marked as such.
    text: reply.modified_message || text,
    auto,
  })
}

export const sendTyping = steamId =>
  sgi.steam.call(
    'FriendMessages.SendMessage#1',
    { steamid: steamId, chat_entry_type: TYPING },
    { awaitReply: false },
  )

export async function react(chat, { at, ordinal, type = EMOTICON, name, add }) {
  await steam(isGroupChat(chat) ? 'ChatRoom.UpdateMessageReaction' : 'FriendMessages.UpdateMessageReaction', {
    ...target(chat),
    server_timestamp: at,
    ordinal,
    reaction_type: type,
    reaction: type === EMOTICON ? `:${name}:` : name,
    is_add: add,
  })
}

/** Steam's own apps show the chat as read too. Steam doesn't answer this one. */
export const markRead = (chat, at) =>
  isGroupChat(chat)
    ? sgi.steam.call('ChatRoom.AckChatMessage#1', { ...target(chat), timestamp: at }, { awaitReply: false })
    : sgi.steam.call(
        'FriendMessages.AckMessage#1',
        { steamid_partner: chat, timestamp: at },
        { awaitReply: false },
      )

/** What a reaction someone added or took away looks like to the pages. */
export const readReaction = message => ({
  id: `${message.server_timestamp}.${message.ordinal ?? 0}`,
  type: message.reaction_type,
  name: nameOfReaction(message.reaction),
  add: message.is_add ?? false,
  mine: message.reactor === me,
})

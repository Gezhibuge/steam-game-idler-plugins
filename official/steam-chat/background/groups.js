// Group chats. A group has one or more rooms, and a chat is always one room: its id is "group/room".

import { t } from '../translate.js'
import { hex, me, steam, toSteamId } from './steam.js'
import { isFavorite, loadPeople, meet, nameOf, peopleNamed } from './people.js'
import { plain } from '../shared/text.js'

// Steam sends the whole list, however long, and each person has to be looked up.
const MOST_MEMBERS = 200

const groups = new Map()

export const isGroupChat = chat => chat.includes('/')
export const groupOf = chat => groups.get(chat.split('/')[0])
export const roomOf = chat => groupOf(chat)?.rooms.find(room => room.id === chat)

function read({ group_summary: about, user_chat_group_state: mine = {} }) {
  const seen = new Map((mine.user_chat_room_state ?? []).map(room => [room.chat_id, room]))
  return {
    id: about.chat_group_id,
    name: about.chat_group_name || t('Group chat'),
    avatar: hex(about.chat_group_avatar_sha),
    active: about.active_member_count ?? 0,
    mainRoom: `${about.chat_group_id}/${about.default_chat_id}`,
    // Voice-only rooms have nothing to read.
    rooms: (about.chat_rooms ?? [])
      .filter(room => !room.voice_allowed || room.time_last_message)
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
      .map(room => ({
        id: `${about.chat_group_id}/${room.chat_id}`,
        name: room.chat_name || t('Main room'),
        lastMessage: room.time_last_message ?? 0,
        lastText: room.last_message ?? '',
        lastFrom: room.accountid_last_message ? toSteamId(room.accountid_last_message) : null,
        unread: (seen.get(room.chat_id)?.time_first_unread ?? 0) > 0,
      })),
  }
}

export async function loadGroups() {
  const { chat_room_groups: found } = await steam('ChatRoom.GetMyChatRoomGroups')
  groups.clear()
  for (const pair of found ?? []) {
    const group = read(pair)
    if (group.rooms.length > 0) groups.set(group.id, group)
  }
  await meet([...groups.values()].flatMap(group => group.rooms.map(room => room.lastFrom ?? me)))
}

export const listGroups = () =>
  [...groups.values()].map(group => ({
    ...group,
    favorite: isFavorite(group.id),
    rooms: group.rooms.map(({ lastText, lastFrom, ...room }) => ({
      ...room,
      preview: !lastText
        ? ''
        : lastFrom === me
          ? t('You: {message}', { message: plain(lastText) })
          : `${nameOf(lastFrom)}: ${plain(lastText)}`,
    })),
  }))

/** Steam only sends what happens in a group, such as people joining, to those looking at it. */
export async function openGroup(chat) {
  const group = groupOf(chat)
  const { chat_states: states } = await steam('ChatRoom.SetSessionActiveChatRoomGroups', {
    chat_group_ids: [group.id],
    chat_groups_data_requested: [group.id],
  })
  const members = states?.[0]?.members ?? []
  const shown = members
    .sort((a, b) => (b.rank ?? 0) - (a.rank ?? 0))
    .slice(0, MOST_MEMBERS)
    .map(member => toSteamId(member.accountid))
  await loadPeople(shown)
  return { total: members.length, shown: peopleNamed(shown) }
}

export async function leaveGroup(groupId) {
  await steam('ChatRoom.LeaveChatRoomGroup', { chat_group_id: groupId })
  groups.delete(groupId)
}

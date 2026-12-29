// Friends, friend requests, nicknames and favorites.

import { t } from '../translate.js'
import { hex, isPerson, me, steam, toAccountId, toSteamId } from './steam.js'

// Steam's efriendrelationship.
const REQUEST = 2
const FRIEND = 3

const people = new Map() // steamId -> { steamId, name, avatar, state, playing, game, lastOnline }
const nicknames = new Map() // steamId -> nickname
let friends = []
let requests = []
let favorites = [] // As Steam keeps them: { accountid } or { chat_group_id }.

export const nameOf = steamId => nicknames.get(steamId) || people.get(steamId)?.name || steamId
export const avatarOf = steamId => people.get(steamId)?.avatar ?? ''
export const isFriend = steamId => friends.includes(steamId)

export async function loadPeople(steamIds) {
  // Steam answers for up to 100 people at a time.
  for (let i = 0; i < steamIds.length; i += 100) {
    const { accounts } = await steam('Player.GetPlayerLinkDetails', {
      steamids: steamIds.slice(i, i + 100),
    })
    for (const { public_data: person, private_data: status = {} } of accounts) {
      people.set(person.steamid, {
        steamId: person.steamid,
        name: person.persona_name || person.steamid,
        avatar: hex(person.sha_digest_avatar),
        state: status.persona_state ?? 0,
        playing: Boolean(status.game_id && status.game_id !== '0'),
        game: status.game_extra_info || '',
        lastOnline: status.last_seen_online ?? 0,
      })
    }
  }
}

/** Looks up only the people not seen before. */
export const meet = steamIds =>
  loadPeople([...new Set(steamIds)].filter(steamId => isPerson(steamId) && !people.has(steamId)))

export async function loadFriends() {
  const [{ friendslist }, nicknameList, favoriteList] = await Promise.all([
    steam('FriendsList.GetFriendsList'),
    steam('Player.GetNicknameList'),
    steam('FriendsList.GetFavorites'),
  ])
  const everyone = (friendslist?.friends ?? []).filter(friend => isPerson(friend.ulfriendid))
  const having = relationship =>
    everyone.filter(friend => friend.efriendrelationship === relationship).map(friend => friend.ulfriendid)
  await loadPeople([me, ...having(FRIEND), ...having(REQUEST)])
  friends = having(FRIEND)
  requests = having(REQUEST)
  favorites = favoriteList.favorites ?? []
  nicknames.clear()
  for (const { accountid, nickname } of nicknameList.nicknames ?? []) {
    if (nickname) nicknames.set(toSteamId(accountid), nickname)
  }
}

const describe = steamId => ({
  ...(people.get(steamId) ?? { steamId, name: steamId, avatar: '', state: 0 }),
  nickname: nicknames.get(steamId) ?? '',
})
export const self = () => describe(me)
export const listFriends = () => friends.map(steamId => ({ ...describe(steamId), favorite: isFavorite(steamId) }))
export const listRequests = () => requests.map(describe)
export const peopleNamed = steamIds => steamIds.map(describe)

const sameFavorite = id => entry =>
  isPerson(id) ? entry.accountid === toAccountId(id) : entry.chat_group_id === id

/** `id` is a friend's SteamID or a group's id. */
export const isFavorite = id => favorites.some(sameFavorite(id))

export async function setFavorite(id, on) {
  // Asked for again first: it may have changed on another device, and this replaces the whole list.
  const current = (await steam('FriendsList.GetFavorites')).favorites ?? []
  const others = current.filter(entry => !sameFavorite(id)(entry))
  const entry = isPerson(id) ? { accountid: toAccountId(id) } : { chat_group_id: id }
  favorites = on ? [...others, entry] : others
  await steam('FriendsList.SetFavorites', { favorites })
}

export async function setNickname(steamId, nickname) {
  await steam('Player.SetPerFriendPreferences', {
    preferences: { accountid: toAccountId(steamId), nickname },
  })
  if (nickname) nicknames.set(steamId, nickname)
  else nicknames.delete(steamId)
}

export async function removeFriend(steamId) {
  await steam('Player.RemoveFriend', { steamid: steamId })
  friends = friends.filter(id => id !== steamId)
  requests = requests.filter(id => id !== steamId)
}

export async function block(steamId) {
  await steam('Player.IgnoreFriend', { steamid: steamId })
  friends = friends.filter(id => id !== steamId)
  requests = requests.filter(id => id !== steamId)
}

/** Someone's Steam level, which is 0 if their profile is private. */
export async function levelOf(steamId) {
  const response = await sgi.fetch(`https://steamcommunity.com/miniprofile/${toAccountId(steamId)}/json`)
  if (!response.ok) throw new Error(t('Steam answered {code}', { code: response.status }))
  return (await response.json()).level ?? 0
}

/** Sends a request, or accepts the one they sent. */
export async function addFriend(steamId) {
  if (steamId === me) throw new Error(t('That\u2019s you.'))
  if (isFriend(steamId)) throw new Error(t('You\u2019re already friends.'))
  await steam('Player.AddFriend', { steamid: steamId })
  await loadFriends()
  return isFriend(steamId) ? 'added' : 'sent'
}

/** Takes what someone is likely to paste: a profile link, a SteamID or a friend code. */
export async function findPerson(text) {
  const [, kind, name] = text.trim().match(/(?:steamcommunity\.com\/(profiles|id)\/)?([\w-]+)\/?$/) ?? []
  if (!name) throw new Error(t('That doesn\u2019t look like a profile link or friend code.'))
  let steamId = null
  if (isPerson(name) && name.length === 17) steamId = name
  else if (kind !== 'id' && /^\d{1,10}$/.test(name)) steamId = toSteamId(name)
  else {
    const page = await (await sgi.fetch(`https://steamcommunity.com/id/${name}/?xml=1`)).text()
    steamId = page.match(/<steamID64>(\d{17})<\/steamID64>/)?.[1]
  }
  if (steamId) await loadPeople([steamId])
  if (!people.has(steamId)) throw new Error(t('Nobody was found with that.'))
  return describe(steamId)
}

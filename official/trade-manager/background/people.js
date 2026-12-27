// Who's on the other side of a trade.

import { isPerson, remember, steam, webApi } from './steam.js'

const FRIEND = 3 // Steam's efriendrelationship.
const people = new Map() // steamId -> { steamId, name, avatar, state, playing, createdAt }

const hex = base64 =>
  [...atob(base64 ?? '')].map(c => c.charCodeAt(0).toString(16).padStart(2, '0')).join('')

export async function meet(steamIds) {
  const unknown = [...new Set(steamIds)].filter(steamId => !people.has(steamId))
  // Steam answers for up to 100 people at a time.
  for (let i = 0; i < unknown.length; i += 100) {
    const { accounts } = await steam('Player.GetPlayerLinkDetails', {
      steamids: unknown.slice(i, i + 100),
    })
    for (const { public_data: person, private_data: status = {} } of accounts ?? []) {
      people.set(person.steamid, {
        steamId: person.steamid,
        name: person.persona_name || person.steamid,
        avatar: hex(person.sha_digest_avatar),
        isOnline: (status.persona_state ?? 0) > 0,
        createdAt: status.time_created ?? 0,
      })
    }
  }
}

export const personOf = steamId => people.get(steamId) ?? { steamId, name: steamId, avatar: '' }

export const friendIds = remember(1, async () => {
  const { friendslist } = await steam('FriendsList.GetFriendsList')
  return new Set(
    (friendslist?.friends ?? [])
      .filter(friend => friend.efriendrelationship === FRIEND && isPerson(friend.ulfriendid))
      .map(friend => friend.ulfriendid),
  )
})

const levelOf = remember(60, async steamId => {
  const { player_level: level } = await webApi('IPlayerService/GetSteamLevel/v1', { steamid: steamId })
  return level ?? null
})

const DAY = 24 * 60 * 60
const holdOf = remember(60, async steamId => {
  const holds = await webApi('IEconService/GetTradeHoldDurations/v1', { steamid_target: steamId })
  return Math.ceil((holds.both_escrow?.escrow_end_duration_seconds ?? 0) / DAY)
})

/** Everything worth knowing before trading with someone. What Steam won't say is null. */
export async function lookUp(steamId) {
  await meet([steamId])
  const [level, holdDays, friends] = await Promise.all([
    levelOf(steamId).catch(() => null),
    holdOf(steamId).catch(() => null),
    friendIds().catch(() => new Set()),
  ])
  return { ...personOf(steamId), level, holdDays, isFriend: friends.has(steamId) }
}

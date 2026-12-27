// The small things every other file here needs for talking to Steam.

// SteamIDs are 64-bit. Steam sometimes sends only the account number, which is their low half.
const BASE = 76561197960265728n
export const toSteamId = accountId => (BASE + BigInt(accountId)).toString()
export const toAccountId = steamId => Number(BigInt(steamId) - BASE)
// Groups are on the friends list too, with ids that start differently.
export const isPerson = steamId => String(steamId).startsWith('7656119')

export const me = sgi.account.steamId
export const now = () => Math.floor(Date.now() / 1000)
export const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`

export async function steam(method, message = {}) {
  const reply = await sgi.steam.call(`${method}#1`, message)
  if (reply.eResult !== 1) {
    throw Object.assign(new Error(`Steam said no (${reply.eResult}).`), { eResult: reply.eResult })
  }
  return reply.message
}

export async function webApi(path, query) {
  const url = `https://api.steampowered.com/${path}/?${new URLSearchParams(query)}`
  const response = await sgi.steam.fetch(url)
  if (!response.ok) throw new Error(`Steam answered ${response.status}`)
  return (await response.json()).response ?? {}
}

/** Remembers answers for a while, and shares one that's still on its way. Failures aren't kept. */
export function remember(minutes, load) {
  const saved = new Map()
  const get = key => {
    const known = saved.get(key)
    if (known && known.until > Date.now()) return known.answer
    const answer = load(key)
    saved.set(key, { answer, until: Date.now() + minutes * 60 * 1000 })
    answer.catch(() => saved.delete(key))
    return answer
  }
  get.forget = key => saved.delete(key)
  return get
}

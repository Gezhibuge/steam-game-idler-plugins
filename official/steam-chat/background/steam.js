// The small things every other file here needs for talking to Steam.

import { later, t } from '../translate.js'

// SteamIDs are 64-bit. Steam sometimes sends only the account number, which is their low half.
const BASE = 76561197960265728n
export const toSteamId = accountId => (BASE + BigInt(accountId)).toString()
export const toAccountId = steamId => Number(BigInt(steamId) - BASE)
// Groups are on the friends list too, with ids that start differently.
export const isPerson = steamId => String(steamId).startsWith('7656119')

export const me = sgi.account.steamId
export const now = () => Math.floor(Date.now() / 1000)

export async function steam(method, message = {}, options) {
  const reply = await sgi.steam.call(`${method}#1`, message, options)
  const { eResult: code } = reply
  if (code !== 1) throw new Error(REASONS[code] ? t(REASONS[code]) : t('Steam said no ({code}).', { code }))
  return reply.message
}

const REASONS = {
  15: later('Steam doesn\u2019t allow that.'),
  16: later('Steam took too long to answer.'),
  25: later('You\u2019ve reached Steam\u2019s limit for this.'),
  84: later('Steam says you\u2019re doing that too often. Try again in a moment.'),
}

// Steam sends pictures' names as bytes.
export function hex(base64) {
  if (!base64) return ''
  const text = [...atob(base64)].map(c => c.charCodeAt(0).toString(16).padStart(2, '0')).join('')
  return /^0*$/.test(text) ? '' : text
}

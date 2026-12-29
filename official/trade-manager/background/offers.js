// Reading, answering and sending trade offers.

import { later, t } from '../translate.js'
import { describe, forgetItems, readItem } from './items.js'
import { toAccountId, toSteamId, webApi } from './steam.js'

export const ACTIVE = 2 // Steam's trade_offer_state for one waiting for an answer.
export const NEEDS_CONFIRMING = 9 // Sent, but not confirmed in the mobile app yet.

export async function getOffers() {
  const found = await webApi('IEconService/GetTradeOffers/v1', {
    get_received_offers: 1,
    get_sent_offers: 1,
    active_only: 1,
    get_descriptions: 1,
    language: 'english',
  })
  const aboutOf = describe(found.descriptions ?? [])
  const read = raw => ({ raw, offer: readOffer(raw, aboutOf) })
  return {
    received: (found.trade_offers_received ?? []).filter(raw => raw.trade_offer_state === ACTIVE).map(read),
    sent: (found.trade_offers_sent ?? [])
      .filter(raw => [ACTIVE, NEEDS_CONFIRMING].includes(raw.trade_offer_state))
      .map(read),
  }
}

function readOffer(raw, aboutOf) {
  const items = list =>
    (list ?? []).map(asset => ({
      ...readItem(asset, aboutOf(asset)),
      // Already traded away or sold, so the offer can't go through.
      missing: asset.missing === true,
    }))
  return {
    id: String(raw.tradeofferid),
    steamId: toSteamId(raw.accountid_other),
    note: raw.message ?? '',
    createdAt: raw.time_created,
    state: raw.trade_offer_state,
    give: items(raw.items_to_give),
    get: items(raw.items_to_receive),
  }
}

// Steam often explains a refusal with only a number at the end.
const REASONS = {
  11: later('This offer has already been answered or cancelled.'),
  15: later('Steam won\u2019t allow this trade. Their inventory may be private or full, one of you may not be able to trade right now, or their trade link may have changed.'),
  16: later('Steam took too long to answer. Look in Sent before trying again, since the offer may have gone through.'),
  20: later('Steam\u2019s trading is down right now. Try again later.'),
  25: later('You\u2019ve sent this person too many offers. Cancel one first.'),
  26: later('One of these items is no longer there.'),
}
function explain(error) {
  // It can hold line breaks as HTML.
  const text = error.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
  const reason = REASONS[text.match(/\((\d+)\)\.?$/)?.[1]]
  return reason ? t(reason) : text
}

async function post(url, referer, fields) {
  const response = await sgi.steam.fetch(url, {
    method: 'POST',
    headers: { referer },
    body: new URLSearchParams({ sessionid: '{sessionid}', serverid: 1, captcha: '', ...fields }),
  })
  const result = (await response.json().catch(() => null)) ?? {}
  if (!response.ok || result.strError) {
    throw new Error(result.strError ? explain(result.strError) : t('Steam answered {code}', { code: response.status }))
  }
  forgetItems()
  return { ...result, needsConfirming: Boolean(result.needs_mobile_confirmation || result.needs_email_confirmation) }
}

/** `action` is accept, decline or cancel. */
export const answer = (offer, action) => {
  const page = `https://steamcommunity.com/tradeoffer/${offer.id}`
  return post(`${page}/${action}`, `${page}/`, { tradeofferid: offer.id, partner: offer.steamId })
}

/**
 * Sends a new offer, or one in place of `counterTo`. `token` comes from a trade link, and is only needed
 * for someone who isn't a friend.
 */
export function send({ steamId, token, give, get, note, counterTo }) {
  const assets = items =>
    items.map(item => ({
      appid: Number(item.appId),
      contextid: item.contextId,
      amount: item.amount,
      assetid: item.assetId,
    }))
  const side = items => ({ assets: assets(items), currency: [], ready: false })
  const partner = `partner=${toAccountId(steamId)}${token ? `&token=${token}` : ''}`
  const referer = counterTo
    ? `https://steamcommunity.com/tradeoffer/${counterTo}/`
    : `https://steamcommunity.com/tradeoffer/new/?${partner}`
  return post('https://steamcommunity.com/tradeoffer/new/send', referer, {
    partner: steamId,
    tradeoffermessage: note,
    json_tradeoffer: JSON.stringify({ newversion: true, version: 2, me: side(give), them: side(get) }),
    trade_offer_create_params: JSON.stringify(token ? { trade_offer_access_token: token } : {}),
    ...(counterTo && { tradeofferid_countered: counterTo }),
  })
}

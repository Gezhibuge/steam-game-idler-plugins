// The offers answered or cancelled here.

import { later, t } from '../translate.js'
import { drawOffer } from './card.js'
import { ago, empty, setCurrency, show } from './dom.js'

const OUTCOMES = {
  accepted: later('Accepted'),
  auto: later('Accepted automatically'),
  confirm: later('Accepted, confirm it in the Steam app'),
  declined: later('Declined'),
  countered: later('Countered'),
  cancelled: later('Cancelled'),
}

await sgi.ready

async function draw() {
  const { history, currency } = await sgi.background.call('history')
  setCurrency(currency)
  show(
    ...history.map(offer => drawOffer({ ...offer, rating: null }, { status: t(OUTCOMES[offer.outcome]), when: ago(offer.at) })),
    history.length === 0 && empty('exchange', t('Offers you answer or cancel here show up in this list.')),
  )
}

sgi.on('offers', draw)
sgi.on('language-changed', draw)
await draw()

// The offers answered or cancelled here.

import { drawOffer } from './card.js'
import { ago, empty, setCurrency, show } from './dom.js'

const OUTCOMES = {
  accepted: 'Accepted',
  auto: 'Accepted automatically',
  confirm: 'Accepted, confirm it in the Steam app',
  declined: 'Declined',
  countered: 'Countered',
  cancelled: 'Cancelled',
}

await sgi.ready

async function draw() {
  const { history, currency } = await sgi.background.call('history')
  setCurrency(currency)
  show(
    ...history.map(offer => drawOffer({ ...offer, rating: null }, { status: OUTCOMES[offer.outcome], when: ago(offer.at) })),
    history.length === 0 && empty('arrows-exchange', 'Offers you answer or cancel here show up in this list.'),
  )
}

sgi.on('offers', draw)
await draw()

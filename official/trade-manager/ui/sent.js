// Your own offers, until they're answered.

import { act, drawOffer } from './card.js'
import { button, empty, make, setCurrency, show } from './dom.js'

const NEEDS_CONFIRMING = 9 // Steam's trade_offer_state.

await sgi.ready

function draw({ sent, problem, currency }) {
  setCurrency(currency)
  show(
    problem && make('p.sgi-notice.danger', {}, problem),
    ...sent.map(offer =>
      drawOffer(
        // The warnings are about accepting one.
        { ...offer, rating: null, warnings: [] },
        {
          status: offer.state === NEEDS_CONFIRMING ? 'Confirm it in the Steam app' : 'Waiting for an answer',
          right: [button('Cancel offer', event => act(event, () => sgi.background.call('cancel', offer.id)), { kind: 'danger' })],
        },
      ),
    ),
    sent.length === 0 && !problem && empty('arrows-exchange', 'None of your offers are waiting for an answer.'),
  )
}

sgi.on('offers', draw)
draw(await sgi.background.call('offers'))

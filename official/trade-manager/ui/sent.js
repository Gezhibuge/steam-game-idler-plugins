// Your own offers, until they're answered.

import { t } from '../translate.js'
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
          status: offer.state === NEEDS_CONFIRMING ? t('Confirm it in the Steam app') : t('Waiting for an answer'),
          right: [button(t('Cancel offer'), event => act(event, () => sgi.background.call('cancel', offer.id)), { kind: 'danger' })],
        },
      ),
    ),
    sent.length === 0 && !problem && empty('exchange', t('None of your offers are waiting for an answer.')),
  )
}

const refresh = async () => draw(await sgi.background.call('offers'))
sgi.on('offers', draw)
sgi.on('language-changed', refresh)
await refresh()

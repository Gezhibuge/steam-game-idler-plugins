// The offers waiting for an answer.

import { act, drawOffer } from './card.js'
import { askAgain, button, copy, empty, make, page, plural, say, setCurrency, show } from './dom.js'
import { openEditor } from './editor.js'
import { icon } from './icons.js'
import { offerTrade } from './start.js'

await sgi.ready
// While an offer is being put together, new ones mustn't draw over it.
let isEditing = false
const backToOffers = () => {
  isEditing = false
  return refresh()
}

function automatic({ gifts, swaps, friendsOnly }) {
  const what = [gifts && 'gifts', swaps && 'fair card swaps'].filter(Boolean).join(' and ')
  return what
    ? make('span.auto.on', {}, icon('gift'), `Accepting ${what} ${friendsOnly ? 'from friends ' : ''}automatically`)
    : make('span.auto', {}, icon('gift'), 'You can have gifts and fair swaps accepted for you in Settings')
}

function draw(offer) {
  const accept = button(
    'Accept',
    async event => {
      // Giving something away takes a second press.
      if (offer.give.length > 0 && !askAgain(accept, `Give ${plural(offer.give.length, 'item')}?`)) return
      const outcome = await act(event, () => sgi.background.call('accept', offer.id))
      if (outcome === 'confirm') say('Accepted. Now confirm it in the Steam app.')
      else if (outcome) say('Accepted')
    },
    { kind: 'primary' },
  )
  const decline = button('Decline', event => act(event, () => sgi.background.call('decline', offer.id)), { kind: 'danger' })
  const counter = button('Counter', () => {
    isEditing = true
    openEditor({
      person: offer.person,
      counterTo: offer.id,
      give: offer.give,
      get: offer.get,
      back: 'Back to offers',
      onBack: backToOffers,
      onSent: backToOffers,
    })
  })
  const reminder = offer.give.length > 0 && make('span.quiet.reminder', {}, icon('device-mobile'), 'Confirm in the Steam app after accepting')
  return drawOffer(offer, { left: [decline, counter], right: [reminder, accept] })
}

function drawAll({ received, problem, currency, automatic: settings }) {
  setCurrency(currency)
  if (isEditing) return
  const top = page.scrollTop
  show(
    make(
      'div.bar',
      {},
      automatic(settings),
      button(
        'Copy trade link',
        async event => {
          const element = event.currentTarget
          element.disabled = true
          try {
            copy(await sgi.background.call('trade-link'))
            say('Trade link copied')
          } catch (error) {
            say(error.message)
          }
          element.disabled = false
        },
        { symbol: 'link' },
      ),
      button(
        'Check now',
        event => {
          event.currentTarget.disabled = true
          // Draws this again when it's done, with the button back on.
          void sgi.background.call('refresh')
        },
        { symbol: 'refresh' },
      ),
      button(
        'Offer a trade',
        () => {
          isEditing = true
          void offerTrade(backToOffers)
        },
        { kind: 'primary', symbol: 'arrows-exchange' },
      ),
    ),
    problem && make('p.sgi-notice.danger', {}, problem),
    ...received.map(draw),
    received.length === 0 && !problem && empty('arrows-exchange', 'No offers waiting.'),
  )
  page.scrollTop = top
}

const refresh = async () => drawAll(await sgi.background.call('offers'))
sgi.on('offers', drawAll)
await refresh()

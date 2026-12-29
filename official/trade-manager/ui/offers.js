// The offers waiting for an answer.

import { t } from '../translate.js'
import { act, drawOffer } from './card.js'
import { askAgain, button, copy, empty, givesWhat, make, page, say, setCurrency, show } from './dom.js'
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
  if (!gifts && !swaps) {
    return make('span.auto', {}, icon('gift'), t('You can have gifts and fair swaps accepted for you in Settings'))
  }
  // Whole sentences, since other languages put these words elsewhere.
  const text =
    gifts && swaps
      ? friendsOnly
        ? t('Accepting gifts and fair card swaps from friends automatically')
        : t('Accepting gifts and fair card swaps automatically')
      : gifts
        ? friendsOnly
          ? t('Accepting gifts from friends automatically')
          : t('Accepting gifts automatically')
        : friendsOnly
          ? t('Accepting fair card swaps from friends automatically')
          : t('Accepting fair card swaps automatically')
  return make('span.auto.on', {}, icon('gift'), text)
}

function draw(offer) {
  const accept = button(
    t('Accept'),
    async event => {
      // Giving something away takes a second press.
      if (offer.give.length > 0 && !askAgain(accept, givesWhat(offer.give.length))) return
      const outcome = await act(event, () => sgi.background.call('accept', offer.id))
      if (outcome === 'confirm') say(t('Accepted. Now confirm it in the Steam app.'))
      else if (outcome) say(t('Accepted'))
    },
    { kind: 'primary' },
  )
  const decline = button(t('Decline'), event => act(event, () => sgi.background.call('decline', offer.id)), { kind: 'danger' })
  const counter = button(t('Counter'), () => {
    isEditing = true
    openEditor({
      person: offer.person,
      counterTo: offer.id,
      give: offer.give,
      get: offer.get,
      back: t('Back to offers'),
      onBack: backToOffers,
      onSent: backToOffers,
    })
  })
  const reminder = offer.give.length > 0 && make('span.quiet.reminder', {}, icon('phone'), t('Confirm in the Steam app after accepting'))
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
        t('Copy trade link'),
        async event => {
          const element = event.currentTarget
          element.disabled = true
          try {
            copy(await sgi.background.call('trade-link'))
            say(t('Trade link copied'))
          } catch (error) {
            say(error.message)
          }
          element.disabled = false
        },
        { symbol: 'link' },
      ),
      button(
        t('Check now'),
        event => {
          event.currentTarget.disabled = true
          // Draws this again when it's done, with the button back on.
          void sgi.background.call('refresh')
        },
        { symbol: 'refresh' },
      ),
      button(
        t('Offer a trade'),
        () => {
          isEditing = true
          void offerTrade(backToOffers)
        },
        { kind: 'primary', symbol: 'exchange' },
      ),
    ),
    problem && make('p.sgi-notice.danger', {}, problem),
    ...received.map(draw),
    received.length === 0 && !problem && empty('exchange', t('No offers waiting.')),
  )
  page.scrollTop = top
}

const refresh = async () => drawAll(await sgi.background.call('offers'))
sgi.on('offers', drawAll)
sgi.on('language-changed', refresh)
await refresh()

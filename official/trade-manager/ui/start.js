// Starting an offer: first who it's for, then what's in it.

import { t } from '../translate.js'
import { button, empty, face, make, say, show, spinner } from './dom.js'
import { openEditor } from './editor.js'

/** `onClose` runs when the offer is sent or given up on. */
export async function offerTrade(onClose) {
  const chooseAgain = () => offerTrade(onClose)

  const open = async (name, data) => {
    show(spinner())
    try {
      const person = await sgi.background.call(name, data)
      openEditor({ person, back: t('Choose someone else'), onBack: chooseAgain, onSent: onClose })
    } catch (error) {
      say(error.message)
      await chooseAgain()
    }
  }

  show(spinner())
  let friends = []
  let problem = null
  try {
    friends = await sgi.background.call('friends')
  } catch (error) {
    problem = error.message
  }
  friends.sort((a, b) => b.isOnline - a.isOnline || a.name.localeCompare(b.name, sgi.language))

  const list = make('div.people')
  const label = t('Find a friend, or paste a trade link')
  const field = make('input.sgi-input', { type: 'search', placeholder: label, 'aria-label': label })
  const draw = () => {
    const text = field.value.trim()
    const isLink = /partner=\d/.test(text)
    const found = isLink ? [] : friends.filter(friend => friend.name.toLowerCase().includes(text.toLowerCase()))
    const nobody = problem ?? (text ? t('Nobody by that name.') : t('Your friends show up here.'))
    list.replaceChildren(
      ...found.map(friend =>
        make(
          'button.person',
          { onclick: () => open('person', friend.steamId) },
          face(friend),
          make('span.text', {}, make('b', {}, friend.name), make('span.quiet', {}, friend.isOnline ? t('Online') : t('Offline'))),
        ),
      ),
      ...(isLink ? [button(t('Open this trade link'), () => open('link', text), { kind: 'primary' })] : []),
      ...(!isLink && found.length === 0 ? [empty('exchange', nobody)] : []),
    )
  }
  field.oninput = draw
  field.onkeydown = event => event.key === 'Enter' && list.querySelector('button')?.click()
  draw()
  show(
    make('header.who', {}, make('h2.sgi-title.grow', {}, t('Who do you want to trade with?')), button(t('Back to offers'), onClose)),
    field,
    list,
  )
  field.focus()
}

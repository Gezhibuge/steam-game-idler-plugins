// The menu for a friend or group, and the small windows it opens.

import { t } from '../translate.js'
import { $, attempt, face, make, nameOf, say, statusOf } from './dom.js'
import { icon } from './icons.js'

const background = sgi.background
const close = () => $('menu').hidePopover()

/** `items` are [icon, label, action, danger], or null for a line. */
export function openMenu(x, y, items) {
  const menu = $('menu')
  menu.replaceChildren(
    ...items.map(item => {
      if (!item) return make('hr')
      const [name, label, action, danger] = item
      const onclick = () => {
        close()
        void attempt(action)
      }
      return make(`button${danger ? '.danger' : ''}`, { role: 'menuitem', onclick }, icon(name), label)
    }),
  )
  menu.showPopover()
  const { width, height } = menu.getBoundingClientRect()
  menu.style.left = `${Math.min(x, innerWidth - width - 8)}px`
  menu.style.top = `${Math.max(8, Math.min(y, innerHeight - height - 8))}px`
  menu.querySelector('button').focus()
}

$('menu').onkeydown = event => {
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
  if (!step) return
  event.preventDefault()
  const items = [...$('menu').querySelectorAll('button')]
  items.at((items.indexOf(document.activeElement) + step) % items.length).focus()
}

const toWindow = (chat, title) => [
  'external',
  t('Open in a window'),
  () => sgi.windows.open({ id: chat, title, page: 'chat', data: { chat }, width: 420, height: 600 }),
]
const shared = item => [
  item.favorite
    ? ['star-empty', t('Remove from favorites'), () => background.call('favorite', { id: item.id, on: false })]
    : ['star', t('Add to favorites'), () => background.call('favorite', { id: item.id, on: true })],
  item.muted
    ? ['bell', t('Unmute'), () => background.call('mute', { id: item.id, on: false })]
    : ['bell-off', t('Mute'), () => background.call('mute', { id: item.id, on: true })],
]

export const openTrade = friend => {
  const accountId = BigInt(friend.steamId) - 76561197960265728n
  return sgi.openLink(`https://steamcommunity.com/tradeoffer/new/?partner=${accountId}`)
}

export const friendMenu = friend => [
  ['user', t('View profile'), () => sgi.openLink(`https://steamcommunity.com/profiles/${friend.steamId}`)],
  ['exchange', t('Send a trade'), () => openTrade(friend)],
  !sgi.window && toWindow(friend.id, nameOf(friend)),
  null,
  ...shared(friend),
  ['tag', t('Set a nickname'), () => askNickname(friend)],
  null,
  [
    'user-minus',
    t('Remove friend'),
    () =>
      confirm(t('Remove {name}?', { name: nameOf(friend) }), t('You\u2019ll no longer be friends on Steam.'), t('Remove'), () =>
        background.call('remove', friend.steamId),
      ),
    true,
  ],
  [
    'ban',
    t('Block'),
    () =>
      confirm(t('Block {name}?', { name: nameOf(friend) }), t('They\u2019ll be removed from your friends and can\u2019t message you.'), t('Block'), () =>
        background.call('block', friend.steamId),
      ),
    true,
  ],
].filter(item => item !== false)

export const groupMenu = (group, chat = group.mainRoom) =>
  [
    !sgi.window && toWindow(chat, group.name),
    ...shared(group),
    null,
    [
      'sign-out',
      t('Leave group'),
      () =>
        confirm(t('Leave {name}?', { name: group.name }), t('You\u2019ll need an invite to come back.'), t('Leave'), () =>
          background.call('leave', group.id),
        ),
      true,
    ],
  ].filter(item => item !== false)

function openDialog(...children) {
  const dialog = $('dialog')
  dialog.replaceChildren(...children)
  dialog.showModal()
  return dialog
}
const cancel = () =>
  make('button.sgi-button', { onclick: () => $('dialog').close() }, t('Cancel'))

function confirm(title, text, action, run) {
  openDialog(
    make('h2.sgi-title', {}, title),
    make('p', {}, text),
    make(
      'div.sgi-actions',
      {},
      cancel(),
      make(
        'button.sgi-button.danger',
        {
          onclick: () => {
            $('dialog').close()
            void attempt(run)
          },
        },
        action,
      ),
    ),
  )
}

function askNickname(friend) {
  const field = make('input.sgi-input', { value: friend.nickname, placeholder: friend.name, maxLength: 60, 'aria-label': t('Nickname') })
  const form = make(
    'form',
    {
      onsubmit: event => {
        event.preventDefault()
        $('dialog').close()
        void attempt(() => background.call('nickname', { steamId: friend.steamId, nickname: field.value.trim() }))
      },
    },
    make('h2.sgi-title', {}, t('Set a nickname')),
    make('p', {}, t('Only you see it. Leave it empty to use their own name.')),
    field,
    make('div.sgi-actions', {}, cancel(), make('button.sgi-button.primary', { type: 'submit' }, t('Save'))),
  )
  openDialog(form)
  field.select()
}

export function askFriend() {
  const label = t('Profile link or friend code')
  const field = make('input.sgi-input', { placeholder: label, 'aria-label': label })
  const result = make('div.found')
  const find = make('button.sgi-button.primary', { type: 'submit' }, t('Find'))

  const show = person => {
    const add = make(
      'button.sgi-button.primary.small',
      {
        onclick: async () => {
          add.disabled = true
          const outcome = await attempt(() => background.call('add', person.steamId))
          add.disabled = false
          if (!outcome) return
          $('dialog').close()
          say(outcome === 'added' ? t('You and {name} are now friends', { name: person.name }) : t('Friend request sent'))
        },
      },
      t('Add'),
    )
    result.replaceChildren(
      face(person),
      make('div.text', {}, make('b', {}, person.name), make('span', {}, statusOf(person))),
      add,
    )
  }

  openDialog(
    make(
      'form',
      {
        onsubmit: async event => {
          event.preventDefault()
          if (!field.value.trim()) return
          find.disabled = true
          try {
            show(await background.call('find', field.value))
          } catch (error) {
            result.replaceChildren(make('p.problem', {}, error.message))
          }
          find.disabled = false
        },
      },
      make('h2.sgi-title', {}, t('Add a friend')),
      make('p', {}, t('Paste a link to their Steam profile, or their friend code.')),
      make('div.finder', {}, field, find),
      result,
      make('div.sgi-actions', {}, cancel()),
    ),
  )
}

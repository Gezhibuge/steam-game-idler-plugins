// The window for picking an emoticon or sticker.

import { t } from '../translate.js'
import { $, make } from './dom.js'

const RECENT = 12

let owned = { emoticons: [], stickers: [] }
let tab = 'emoticons'
let choose = () => {}
let onlyEmoticons = false

export const emoticonUrl = (name, large) =>
  `https://community.steamstatic.com/economy/emoticon${large ? 'large' : ''}/${encodeURIComponent(name)}`
export const stickerUrl = name =>
  `https://community.steamstatic.com/economy/sticker/${encodeURIComponent(name)}`

function draw() {
  const wanted = $('picker-search').value.trim().toLowerCase()
  const all = owned[tab].filter(({ name }) => name.toLowerCase().includes(wanted))
  const recent = wanted ? [] : all.filter(({ used }) => used > 0).sort((a, b) => b.used - a.used).slice(0, RECENT)
  const cell = ({ name }) =>
    make(
      'button',
      {
        title: name,
        'aria-label': name,
        onclick: () => {
          const item = owned[tab].find(item => item.name === name)
          item.used = Date.now() / 1000
          $('picker').hidePopover()
          choose(tab === 'stickers' ? { sticker: name } : { emoticon: name })
        },
      },
      make('img', { alt: '', loading: 'lazy', src: tab === 'stickers' ? stickerUrl(name) : emoticonUrl(name, true) }),
    )
  const grid = items => make(`div.grid.${tab}`, {}, ...items.map(cell))

  for (const button of $('picker-tabs').children) {
    button.textContent = button.dataset.tab === 'stickers' ? t('Stickers') : t('Emoticons')
    button.setAttribute('aria-selected', String(button.dataset.tab === tab))
  }
  $('picker-tabs').hidden = onlyEmoticons
  const search = tab === 'stickers' ? t('Search stickers') : t('Search emoticons')
  Object.assign($('picker-search'), { placeholder: search, ariaLabel: search })
  $('picker-items').replaceChildren(
    ...(recent.length > 0 ? [make('div.heading', {}, t('Recently used')), grid(recent), make('div.heading', {}, t('All'))] : []),
    all.length > 0
      ? grid(all)
      : make('p.none', {}, 
          wanted
            ? t('Nothing by that name.')
            : tab === 'stickers'
              ? t('You don\u2019t have any stickers yet. The Steam Points Shop sells them.')
              : t('You don\u2019t have any emoticons yet. The Steam Points Shop sells them.'),
        ),
  )
}

/** Opens above `anchor`. `onChoose` gets { emoticon } or { sticker }. */
export function openPicker(anchor, onChoose, { emoticonsOnly = false } = {}) {
  choose = onChoose
  onlyEmoticons = emoticonsOnly
  if (emoticonsOnly) tab = 'emoticons'
  $('picker-search').value = ''
  draw()
  const picker = $('picker')
  picker.showPopover()
  const at = anchor.getBoundingClientRect()
  const { width, height } = picker.getBoundingClientRect()
  const above = at.top - height - 8
  picker.style.left = `${Math.max(8, Math.min(at.right - width, innerWidth - width - 8))}px`
  picker.style.top = `${above >= 8 ? above : Math.max(8, Math.min(at.bottom + 8, innerHeight - height - 8))}px`
  $('picker-search').focus()
}

export async function startPicker() {
  for (const button of $('picker-tabs').children) {
    button.onclick = () => {
      tab = button.dataset.tab
      draw()
    }
  }
  $('picker-search').oninput = draw
  sgi.on('emoticons', items => {
    owned = items
    if ($('picker').matches(':popover-open')) draw()
  })
  owned = await sgi.background.call('emoticons')
}

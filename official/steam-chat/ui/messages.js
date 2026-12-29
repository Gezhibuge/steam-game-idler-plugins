// The messages of the open chat.

import { t } from '../translate.js'
import { $, attempt, dayOf, face, iconButton, make, say, timeOf } from './dom.js'
import { emoticonUrl, openPicker, stickerUrl } from './picker.js'
import { parts, plain } from '../shared/text.js'

// Messages this close together, from the same person, share one picture and name.
const TOGETHER = 5 * 60
// Pictures are shown no bigger than this. Pressing one opens it at full size.
const WIDEST = 420
const TALLEST = 300

const list = $('messages')
let chat = null
let shown = [] // Oldest first.
let hasOlder = false
let isLoading = false

const isAtEnd = () => list.scrollHeight - list.scrollTop - list.clientHeight < 80
const toEnd = () => (list.scrollTop = list.scrollHeight)

function drawPart(part) {
  if (part.type === 'text') return document.createTextNode(part.text)
  if (part.type === 'link') {
    // Only secure addresses open. The rest stay readable.
    if (!part.url.startsWith('https:')) return document.createTextNode(part.text)
    return make('a', { href: part.url, title: part.url }, part.text)
  }
  if (part.type === 'emoticon' || part.type === 'sticker') {
    const name = part.type === 'sticker' ? part.name : `:${part.name}:`
    const picture = make(`img.${part.type}`, { alt: name, title: name })
    picture.onerror = () => picture.replaceWith(name)
    picture.src = part.type === 'sticker' ? stickerUrl(part.name) : emoticonUrl(part.name)
    return picture
  }
  if (part.type === 'picture') {
    const picture = make('img', { alt: t('Picture'), src: part.url })
    const button = make('button.picture', { title: t('Open in your browser'), onclick: () => sgi.openLink(part.url) }, picture)
    if (part.width && part.height) {
      // Its size is known before it loads, so it doesn't push the newest message out of view.
      const scale = Math.min(1, WIDEST / part.width, TALLEST / part.height)
      button.style.width = `${Math.round(part.width * scale)}px`
      picture.style.aspectRatio = `${part.width} / ${part.height}`
    } else {
      const follow = isAtEnd()
      picture.onload = () => follow && toEnd()
    }
    return button
  }
  if (part.type === 'spoiler') {
    const spoiler = make('button.spoiler', { title: t('Show'), onclick: () => spoiler.classList.add('open') }, part.text)
    return spoiler
  }
  return make(`span.${part.type}`, {}, part.text)
}

const react = (message, name, add, type) =>
  attempt(() =>
    sgi.background.call('react', { chat, id: message.id, at: message.at, ordinal: message.ordinal, name, add, type }),
  )

const reactions = message =>
  message.reactions.length > 0 &&
  make(
    'div.reactions',
    {},
    ...message.reactions.map(({ type, name, count, mine }) =>
      make(
        'button',
        { title: name, 'aria-pressed': String(mine), onclick: () => react(message, name, !mine, type) },
        make('img', { alt: name, src: type === 2 ? stickerUrl(name) : emoticonUrl(name) }),
        String(count),
      ),
    ),
  )

// The old way of copying, since it needs no permission: it's what pressing Ctrl+C does.
function copy(message) {
  const picture = parts(message.text).find(part => part.type === 'picture')
  const box = make('textarea', { value: picture?.url ?? plain(message.text, Infinity) })
  document.body.append(box)
  box.select()
  document.execCommand('copy')
  box.remove()
  say(t('Copied'))
}

function draw(message, previous) {
  const isNewDay = !previous || dayOf(previous.at) !== dayOf(message.at)
  const isFirst =
    isNewDay || previous.from.steamId !== message.from.steamId || message.at - previous.at > TOGETHER
  const reactButton = iconButton('emoji-plus', t('React'), () =>
    openPicker(reactButton, ({ emoticon }) => react(message, emoticon, true), { emoticonsOnly: true }),
  )
  const body = make('div.body', {}, ...parts(message.text).map(drawPart))
  const bubble = make(
    `article.message${isFirst ? '.first' : ''}`,
    {},
    isFirst ? face(message.from, { dot: false }) : make('time', {}, timeOf(message.at)),
    make(
      'div.content',
      {},
      isFirst &&
        make(
          'header',
          {},
          make('b', {}, message.mine ? t('You') : message.from.name),
          make('time', {}, timeOf(message.at)),
          message.auto && make('span.sgi-badge', {}, t('Auto-reply')),
        ),
      body,
      reactions(message),
    ),
    make('div.tools', {}, reactButton, iconButton('copy', t('Copy'), () => copy(message))),
  )
  // Keeps the day with its message, so both are replaced together.
  const element = make('div.item', {}, isNewDay && make('div.day', {}, make('span', {}, dayOf(message.at))), bubble)
  message.element = element
  return element
}

const redraw = index => shown[index].element.replaceWith(draw(shown[index], shown[index - 1]))

function drawAll() {
  const start = hasOlder ? [] : [make('div.start', {}, t('This is the start of your messages.'))]
  list.replaceChildren(...(shown.length === 0 ? [make('div.start', {}, t('No messages yet. Say hello!'))] : start), ...shown.map((message, i) => draw(message, shown[i - 1])))
}

/** Empties the list while another chat loads. */
export function clearMessages(newChat) {
  chat = newChat
  shown = []
  hasOlder = false
  list.replaceChildren(make('span.sgi-spinner', { role: 'status', 'aria-label': t('Loading') }))
}

export function showMessages(messages, more) {
  // Anything that arrived while these loaded is kept.
  const known = new Set(messages.map(message => message.id))
  shown = [...messages, ...shown.filter(message => !known.has(message.id))]
  hasOlder = more
  drawAll()
  toEnd()
}

/** In another language. Stays where it was scrolled to. */
export function redrawMessages() {
  // Nothing is shown yet while they load.
  if (list.querySelector('.sgi-spinner, .problem')) return
  const { scrollTop } = list
  drawAll()
  list.scrollTop = scrollTop
}

export function showProblem(text) {
  list.replaceChildren(make('div.problem', {}, text))
}

export function addMessage(message) {
  if (shown.some(({ id, from }) => id === message.id && from.steamId === message.from.steamId)) return
  const follow = isAtEnd() || message.mine
  if (shown.length === 0) list.replaceChildren()
  list.append(draw(message, shown.at(-1)))
  shown.push(message)
  if (follow) toEnd()
}

export function changeReaction({ id, type = 1, name, add, mine }) {
  const index = shown.findIndex(message => message.id === id)
  if (index < 0) return
  const message = shown[index]
  const reaction = message.reactions.find(item => item.type === type && item.name === name)
  // Your own can be heard twice: from the button here and from Steam.
  if (mine && (reaction?.mine ?? false) === add) return
  if (add && reaction) reaction.count++
  else if (add) message.reactions.push({ type, name, count: 1, mine })
  else if (reaction) reaction.count--
  if (mine && reaction) reaction.mine = add
  message.reactions = message.reactions.filter(item => item.count > 0)
  const follow = isAtEnd()
  redraw(index)
  if (follow) toEnd()
}

async function loadOlder() {
  if (!hasOlder || isLoading || shown.length === 0) return
  isLoading = true
  const from = chat
  const { at, ordinal } = shown[0]
  const result = await attempt(() => sgi.background.call('older', { chat, before: { at, ordinal } }))
  isLoading = false
  if (!result || chat !== from) return
  const known = new Set(shown.map(message => message.id))
  const older = result.messages.filter(message => !known.has(message.id))
  // Nothing new means Steam has no more, whatever it says.
  hasOlder = result.more && older.length > 0
  const height = list.scrollHeight - list.scrollTop
  shown = [...older, ...shown]
  drawAll()
  // Stays on the message being read.
  list.scrollTop = list.scrollHeight - height
}

list.onscroll = () => list.scrollTop < 200 && void loadOlder()
// A window made taller or a longer box to type in mustn't hide the newest message.
let wasAtEnd = true
list.addEventListener('scroll', () => (wasAtEnd = isAtEnd()))
new ResizeObserver(() => wasAtEnd && toEnd()).observe(list)

// The page itself: which chat is open, its header, and the box you type in. In a window of its own it
// shows only one chat.
//
//   list.js       the left side          messages.js   the messages
//   picker.js     emoticons, stickers    upload.js     sending pictures
//   menu.js       menus and dialogs      dom.js        helpers

import { t } from '../translate.js'
import { $, attempt, badgeOf, face, iconButton, isOnline, make, nameOf, say, statusOf } from './dom.js'
import { icon } from './icons.js'
import { setTyping, showList, startList } from './list.js'
import { friendMenu, groupMenu, openMenu, openTrade } from './menu.js'
import { addMessage, changeReaction, clearMessages, redrawMessages, showMessages, showProblem } from './messages.js'
import { openPicker, startPicker } from './picker.js'
import { checkPicture, sendPicture } from './upload.js'

const TYPING_LASTS = 12 * 1000
const TALLEST = 140 // Of the box you type in, in pixels.
const TELL_TYPING_EVERY = 8 * 1000

await sgi.ready

// What index.html leaves empty.
function drawLabels() {
  const setLabel = (id, label) => Object.assign($(id), { ariaLabel: label, title: label })
  setLabel('add', t('Add a friend'))
  setLabel('attach', t('Send a picture'))
  setLabel('emoticons', t('Emoticons and stickers'))
  $('send').ariaLabel = t('Send')
  $('search').placeholder = t('Search')
  $('search').ariaLabel = t('Search friends and groups')
  $('empty').textContent = t('Pick a friend or group to start chatting.')
}
drawLabels()
const inWindow = Boolean(sgi.window)
document.body.classList.toggle('alone', inWindow)

let overview = await sgi.background.call('overview')
let current = null
let picture = null // The picture waiting to be sent.
let membersTotal = 0
const drafts = new Map()
const typingUntil = new Map()

const isGroup = chat => chat?.includes('/')
const friendOf = chat => overview.friends.find(friend => friend.id === chat)
const groupOf = chat => overview.groups.find(group => group.rooms.some(room => room.id === chat))

function drawHeader() {
  const friend = friendOf(current)
  const group = groupOf(current)
  const item = friend ?? group
  if (!item) return
  const active = group?.active ?? 0
  const members =
    membersTotal > 0 ? t('{count} of {total} in chat', { count: active, total: membersTotal }) : t('{count} in chat', { count: active })
  const more = iconButton('dots', t('More'), () => {
    const at = more.getBoundingClientRect()
    openMenu(at.right, at.bottom + 6, friend ? friendMenu(friend) : groupMenu(group, current))
  })
  const rooms =
    group?.rooms.length > 1 &&
    make(
      'select.sgi-select',
      { 'aria-label': t('Room'), onchange: event => open(event.target.value) },
      ...group.rooms.map(room =>
        make('option', { value: room.id, selected: room.id === current }, `${room.name}${room.unread ? ' \u2022' : ''}`),
      ),
    )
  const parts = [
    friend ? face(friend) : badgeOf(group),
    make(
      'div.text',
      {},
      make('b', {}, nameOf(item)),
      make(`span${friend?.playing ? '.playing' : ''}`, {}, friend ? statusOf(friend) : members),
    ),
    rooms,
    friend && iconButton('exchange', t('Send a trade'), () => attempt(() => openTrade(friend))),
    !inWindow &&
      iconButton('external', t('Open in a window'), () =>
        attempt(() =>
          sgi.windows.open({ id: current, title: nameOf(item), page: 'chat', data: { chat: current }, width: 420, height: 600 }),
        ),
      ),
    more,
  ]
  $('who').replaceChildren(...parts.filter(Boolean))
}

function draw() {
  if (current && !friendOf(current) && !groupOf(current)) close()
  showList(overview, current)
  drawHeader()
}

function drawTyping() {
  const friend = friendOf(current)
  const isTyping = friend && (typingUntil.get(current) ?? 0) > Date.now()
  $('typing').textContent = isTyping ? t('{name} is typing...', { name: nameOf(friend) }) : ''
}

function stopTyping(chat) {
  typingUntil.delete(chat)
  setTyping(chat, false)
  drawTyping()
}

async function showMembers(chat) {
  $('members').hidden = true
  membersTotal = 0
  if (!isGroup(chat)) return
  const members = await attempt(() => sgi.background.call('members', chat))
  if (!members || current !== chat) return
  membersTotal = members.total
  drawHeader()
  const byName = (a, b) => nameOf(a).localeCompare(nameOf(b), sgi.language)
  const part = (title, people) =>
    people.length === 0
      ? []
      : [
          make('div.heading', {}, `${title} (${people.length})`),
          ...people.sort(byName).map(person =>
            make(
              'div.member',
              {},
              face(person),
              make(
                'span.text',
                {},
                make('b', {}, nameOf(person)),
                make(`span.detail${person.playing ? '.playing' : ''}`, {}, statusOf(person)),
              ),
            ),
          ),
        ]
  $('members').replaceChildren(
    ...part(t('Online'), members.shown.filter(isOnline)),
    ...part(t('Offline'), members.shown.filter(person => !isOnline(person))),
  )
  $('members').hidden = inWindow
}

async function open(chat) {
  const item = friendOf(chat) ?? groupOf(chat)
  if (!item || chat === current) return
  if (current) drafts.set(current, $('text').value)
  current = chat
  $('empty').hidden = true
  $('chat').hidden = false
  setPicture(null)
  $('text').value = drafts.get(chat) ?? ''
  $('text').placeholder = t('Message {name}', { name: nameOf(item) })
  grow()
  clearMessages(chat)
  draw()
  drawTyping()
  $('text').focus()
  void showMembers(chat)
  try {
    const { messages, more } = await sgi.background.call('open', { chat, remember: !inWindow })
    // Another chat may have been opened while this one loaded.
    if (current !== chat) return
    showMessages(messages, more)
    await lookingAt()
  } catch (error) {
    if (current === chat) showProblem(error.message)
  }
}

function close() {
  current = null
  $('empty').hidden = false
  $('chat').hidden = true
  $('members').hidden = true
}

// Marks the open chat as read, but only while someone is really looking at it.
async function lookingAt({ isHere = document.hasFocus() } = {}) {
  if (current && document.visibilityState === 'visible' && isHere) {
    await sgi.background.call('looking', current)
  }
}

// ---- Typing and sending ----

/** The box grows with what's in it. */
function grow() {
  $('text').style.height = 'auto'
  const wanted = $('text').scrollHeight
  $('text').style.height = `${Math.min(wanted, TALLEST)}px`
  $('text').style.overflowY = wanted > TALLEST ? 'auto' : 'hidden'
}

function setPicture(file) {
  if (picture) URL.revokeObjectURL(picture.url)
  picture = null
  $('picture').hidden = true
  if (!file) return
  try {
    checkPicture(file)
  } catch (error) {
    say(error.message)
    return
  }
  picture = { file, url: URL.createObjectURL(file) }
  const remove = make('button.sgi-button.icon.small', { 'aria-label': t('Remove'), title: t('Remove'), onclick: () => setPicture(null) }, icon('x'))
  $('picture').replaceChildren(make('img', { alt: t('The picture to send'), src: picture.url }), remove)
  $('picture').hidden = false
  $('text').focus()
}

let isSending = false
async function send() {
  const text = $('text').value.trim()
  const chat = current
  if (!chat || isSending || (!text && !picture)) return
  isSending = true
  $('send').disabled = true
  try {
    if (picture) {
      $('picture').classList.add('sending')
      await sendPicture(chat, picture.file)
      if (current === chat) setPicture(null)
    }
    if (text) {
      // Emptied at once, so what's typed next isn't lost when this finishes.
      if (current === chat) $('text').value = ''
      grow()
      await sgi.background.call('send', { chat, text }).catch(error => {
        if (current === chat && !$('text').value) $('text').value = text
        throw error
      })
    }
  } catch (error) {
    say(t('Not sent. {reason}', { reason: error.message }))
  }
  $('picture').classList.remove('sending')
  $('send').disabled = false
  isSending = false
  grow()
}

let toldTyping = 0
$('text').oninput = () => {
  grow()
  if (!friendOf(current) || !$('text').value.trim() || Date.now() - toldTyping < TELL_TYPING_EVERY) return
  toldTyping = Date.now()
  void sgi.background.call('typing', current).catch(() => {})
}
$('text').onkeydown = event => {
  // While picking a word in a language that needs it, Enter chooses the word.
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return
  event.preventDefault()
  void send()
}
$('compose').onsubmit = event => {
  event.preventDefault()
  void send()
}

$('send').append(icon('send'))
$('attach').append(icon('image'))
$('attach').onclick = () => $('file').click()
$('file').onchange = () => {
  setPicture($('file').files[0])
  $('file').value = ''
}
addEventListener('paste', event => {
  const files = [...(event.clipboardData?.files ?? [])]
  const file = current && files.find(file => file.type.startsWith('image/'))
  if (!file) return
  event.preventDefault()
  setPicture(file)
})

$('emoticons').append(icon('emoji'))
$('emoticons').onclick = () =>
  openPicker($('emoticons'), ({ emoticon, sticker }) => {
    if (sticker) {
      void attempt(() => sgi.background.call('send', { chat: current, text: `/sticker ${sticker}` }))
      return
    }
    const box = $('text')
    const before = box.value.slice(0, box.selectionStart)
    box.setRangeText(`${before && !/\s$/.test(before) ? ' ' : ''}:${emoticon}: `, box.selectionStart, box.selectionEnd, 'end')
    box.focus()
    grow()
  })

// ---- Hearing from background.js ----

sgi.on('overview', changed => {
  overview = changed
  draw()
})
sgi.on('language-changed', () => {
  drawLabels()
  draw()
  drawTyping()
  if (!current) return
  $('text').placeholder = t('Message {name}', { name: nameOf(friendOf(current) ?? groupOf(current)) })
  redrawMessages()
  void showMembers(current)
})
sgi.on('message', ({ chat, message }) => {
  if (!message.mine) stopTyping(chat)
  if (chat !== current) return
  addMessage(message)
  void lookingAt()
})
sgi.on('reaction', ({ chat, ...reaction }) => chat === current && changeReaction(reaction))
sgi.on('typing', ({ chat }) => {
  typingUntil.set(chat, Date.now() + TYPING_LASTS)
  setTyping(chat, true)
  drawTyping()
  setTimeout(() => (typingUntil.get(chat) ?? 0) <= Date.now() && stopTyping(chat), TYPING_LASTS + 100)
})

startList(open)
draw()
const first = sgi.window?.data?.chat ?? overview.lastChat
if (first) void open(first)
void attempt(startPicker)
setInterval(() => lookingAt(), 10 * 1000)
addEventListener('focus', () => lookingAt())
// The keyboard can be in SGI's own sidebar while the chat is being read. A moving pointer says so too.
let movedAt = 0
addEventListener('pointermove', () => {
  if (Date.now() - movedAt < 2000) return
  movedAt = Date.now()
  void lookingAt({ isHere: true })
})

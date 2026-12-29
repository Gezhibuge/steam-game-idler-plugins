// The left side: favorites, requests, chats and friends.

import { t } from '../translate.js'
import { $, attempt, badgeOf, face, isOnline, make, nameOf, shortDay, statusOf } from './dom.js'
import { icon } from './icons.js'
import { askFriend, friendMenu, groupMenu, openMenu } from './menu.js'

// Friends you haven't talked to for longer are listed as online or offline instead.
const RECENT = 30 * 24 * 60 * 60

const folded = new Set(['offline'])
const typing = new Set()

let data = { friends: [], groups: [], requests: [] }
let current = null
let openChat = () => {}

export const isTyping = chat => typing.has(chat)
export function setTyping(chat, on) {
  if (on === typing.has(chat)) return
  if (on) typing.add(chat)
  else typing.delete(chat)
  draw()
}

const atPointer = items => event => {
  event.preventDefault()
  openMenu(event.clientX, event.clientY, items)
}

function row(chat, picture, name, detail, { className = '', time, unread, muted, menu }) {
  const count = unread === true ? make('span.unread', { title: t('New messages') }) : unread > 0 && make('span.count', {}, unread)
  return make(
    'button.row',
    { onclick: () => openChat(chat), oncontextmenu: atPointer(menu), 'aria-current': String(chat === current) },
    picture,
    make(
      'span.text',
      {},
      make('span.line', {}, make('b', {}, name), muted && icon('bell-off'), time && make('time', {}, time)),
      make('span.line', {}, make(`span.detail${className}`, {}, detail), count),
    ),
  )
}

function friendRow(friend, asChat) {
  const isTypingNow = typing.has(friend.id)
  const status = friend.playing ? '.playing' : ''
  return row(
    friend.id,
    face(friend),
    nameOf(friend),
    isTypingNow ? t('is typing...') : asChat && friend.preview ? friend.preview : statusOf(friend),
    {
      className: isTypingNow ? '.typing' : asChat && friend.preview ? '' : status,
      time: asChat && friend.lastMessage ? shortDay(friend.lastMessage) : null,
      unread: friend.unread,
      muted: friend.muted,
      menu: friendMenu(friend),
    },
  )
}

const newestRoom = group => group.rooms.reduce((a, b) => (b.lastMessage > a.lastMessage ? b : a))

function groupRow(group) {
  const open = group.rooms.find(room => room.id === current)
  const room = open ?? group.rooms.find(room => room.unread) ?? newestRoom(group)
  return row(room.id, badgeOf(group), group.name, room.preview || t('No messages yet'), {
    time: room.lastMessage ? shortDay(room.lastMessage) : null,
    unread: group.rooms.some(room => room.unread),
    muted: group.muted,
    menu: groupMenu(group, room.id),
  })
}

// `id` is what a section that can be folded is remembered by.
function section(title, rows, { id, count } = {}) {
  if (rows.length === 0) return []
  const isFolded = count !== undefined && folded.has(id)
  const heading =
    count === undefined
      ? make('div.heading', {}, title)
      : make(
          'button.heading',
          {
            'aria-expanded': String(!isFolded),
            onclick: () => {
              if (isFolded) folded.delete(id)
              else folded.add(id)
              draw()
            },
          },
          make('span', {}, title),
          String(count),
          icon(isFolded ? 'chevron-right' : 'chevron-down'),
        )
  return isFolded ? [heading] : [heading, ...rows.map(make => make())]
}

const requestRow = person => () => {
  const answer = name => async event => {
    for (const button of event.currentTarget.parentElement.querySelectorAll('button')) button.disabled = true
    await attempt(() => sgi.background.call(name, person.steamId))
    draw()
  }
  return make(
    'div.row.request',
    {},
    face(person, { dot: false }),
    make('span.text', {}, make('b', {}, person.name), make('span.detail', {}, t('Wants to be friends'))),
    make('button.sgi-button.icon.small', { 'aria-label': t('Decline'), title: t('Decline'), onclick: answer('remove') }, icon('x')),
    make('button.sgi-button.icon.small.primary', { 'aria-label': t('Accept'), title: t('Accept'), onclick: answer('add') }, icon('check')),
  )
}

function draw() {
  const byName = (a, b) => nameOf(a).localeCompare(nameOf(b), sgi.language)
  const wanted = $('search').value.trim().toLowerCase()
  if (wanted) {
    const friends = data.friends
      .filter(friend => `${friend.nickname} ${friend.name}`.toLowerCase().includes(wanted))
      .sort((a, b) => isOnline(b) - isOnline(a) || byName(a, b))
    const groups = data.groups.filter(group => group.name.toLowerCase().includes(wanted))
    const rows = [...friends.map(friend => friendRow(friend)), ...groups.map(groupRow)]
    $('list').replaceChildren(...(rows.length > 0 ? rows : [make('p.none', {}, t('Nobody by that name.'))]))
    return
  }

  const favorites = [...data.friends, ...data.groups].filter(item => item.favorite)
  const strip = favorites.map(item => {
    const chat = item.rooms ? newestRoom(item).id : item.id
    const menu = item.rooms ? groupMenu(item) : friendMenu(item)
    const name = nameOf(item)
    return make(
      'button.favorite',
      { title: name, onclick: () => openChat(chat), oncontextmenu: atPointer(menu) },
      item.rooms ? badgeOf(item) : face(item),
      make('span', {}, name),
    )
  })

  const since = Date.now() / 1000 - RECENT
  const isRecent = friend => friend.lastMessage > since || friend.unread > 0
  const chats = [
    ...data.friends.filter(isRecent).map(friend => ({ at: friend.lastMessage, make: () => friendRow(friend, true) })),
    ...data.groups.map(group => ({ at: newestRoom(group).lastMessage, make: () => groupRow(group) })),
  ].sort((a, b) => b.at - a.at)
  const rest = data.friends.filter(friend => !isRecent(friend)).sort((a, b) => Boolean(b.playing) - Boolean(a.playing) || byName(a, b))
  const online = rest.filter(isOnline)
  const offline = rest.filter(friend => !isOnline(friend)).sort((a, b) => b.lastOnline - a.lastOnline || byName(a, b))
  const rows = list => list.map(friend => () => friendRow(friend))

  $('list').replaceChildren(
    ...(strip.length > 0 ? [make('div.favorites', {}, ...strip)] : []),
    ...section(t('Friend requests'), data.requests.map(requestRow)),
    ...section(t('Chats'), chats.map(chat => chat.make)),
    ...section(t('Online'), rows(online), { id: 'online', count: online.length }),
    ...section(t('Offline'), rows(offline), { id: 'offline', count: offline.length }),
    ...(data.friends.length + data.groups.length === 0 ? [make('p.none', {}, t('Add a friend to start chatting.'))] : []),
  )
}

export function showList(overview, chat) {
  data = overview
  current = chat
  draw()
}

export function startList(open) {
  openChat = open
  $('search').oninput = draw
  $('search').onkeydown = event => {
    if (event.key === 'Enter') $('list').querySelector('.row')?.click()
    if (event.key === 'Escape') {
      event.target.value = ''
      draw()
    }
  }
  $('add').append(icon('user-plus'))
  $('add').onclick = askFriend
}

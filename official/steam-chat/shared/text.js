// Reads the markup Steam puts in messages, such as [emoticon]steamhappy[/emoticon]. Used by both halves
// of the plugin: the pages draw the parts, and the background script turns them into plain text.
//
// Messages are written by other people. Nothing here makes HTML: it only says what each part is.

import { later, t } from '../translate.js'

const PICTURES = 'https://images.steamusercontent.com/'
const TAG = /\\([\\[\]])|\[(\/?)([a-z0-9_]+)((?:[= ](?:"[^"]*"|[^\]"])*)?)\]|\u02d0(\w+)\u02d0/gi
const LINK = /https?:\/\/[^\s<>"'\[\]]*[^\s<>"'\[\].,:;!?)]/gi

// Things Steam sends as a message that aren't text.
const NOTES = {
  tradeoffer: later('Sent a trade offer'),
  invite: later('Sent a group chat invite'),
  gameinvite: later('Sent a game invite'),
  lobbyinvite: later('Sent a game invite'),
  broadcastinvite: later('Sent an invite to watch a broadcast'),
  broadcastviewrequest: later('Asked to watch your broadcast'),
  playtestinvite: later('Sent a playtest invite'),
}

function attributes(text) {
  const found = {}
  // [url=address] has one value without a name.
  if (text.startsWith('=')) found.value = text.slice(1).replace(/^"|"$/g, '')
  for (const [, name, quoted, plain] of text.matchAll(/\s(\w+)=(?:"([^"]*)"|([^\s"]*))/g)) {
    found[name.toLowerCase()] = quoted ?? plain
  }
  return found
}

const isPicture = url => url.startsWith(PICTURES)

/**
 * A list of { type, ... }: text, emoticon, sticker, picture, link, mention, code, spoiler or note.
 */
export function parts(message) {
  const found = []
  // The tag being read, for the ones where what's between [tag] and [/tag] matters.
  let open = null

  const addText = text => {
    if (!text) return
    if (open) {
      open.text += text
      return
    }
    let end = 0
    for (const { 0: url, index } of text.matchAll(LINK)) {
      if (index > end) found.push({ type: 'text', text: text.slice(end, index) })
      found.push(isPicture(url) ? { type: 'picture', url } : { type: 'link', url, text: url })
      end = index + url.length
    }
    if (end < text.length) found.push({ type: 'text', text: text.slice(end) })
  }

  const close = () => {
    const { tag, about, text } = open
    open = null
    const url = about.value || about.url || about.src || text
    if (tag === 'emoticon') found.push({ type: 'emoticon', name: text })
    else if (tag === 'sticker') found.push({ type: 'sticker', name: about.type ?? '' })
    else if (tag === 'mention') found.push({ type: 'mention', text })
    else if (tag === 'code' || tag === 'pre') found.push({ type: 'code', text })
    else if (tag === 'spoiler') found.push({ type: 'spoiler', text })
    else if (NOTES[tag]) found.push({ type: 'note', text: t(NOTES[tag]) })
    // Only Steam's own pictures. Loading any address a friend sends would show them yours.
    else if (isPicture(url)) {
      found.push({ type: 'picture', url, width: Number(about.width), height: Number(about.height) })
    } else if (/^https?:\/\//i.test(url)) found.push({ type: 'link', url, text: text || url })
    else if (text) found.push({ type: 'text', text })
  }

  const READ_WHOLE = ['emoticon', 'sticker', 'mention', 'code', 'pre', 'spoiler', 'img', 'url', 'og']
  let end = 0
  for (const match of message.matchAll(TAG)) {
    const [all, escaped, slash, name, about, emoticon] = match
    addText(message.slice(end, match.index))
    end = match.index + all.length
    if (escaped) {
      addText(escaped)
    } else if (emoticon) {
      if (open) open.text += `:${emoticon}:`
      else found.push({ type: 'emoticon', name: emoticon })
    } else {
      const tag = name.toLowerCase()
      if (slash && open?.tag === tag) close()
      else if (!slash && !open && (READ_WHOLE.includes(tag) || NOTES[tag])) {
        open = { tag, about: attributes(about), text: '' }
      }
      // Any other tag is left out and what's inside it is read as usual.
    }
  }
  addText(message.slice(end))
  if (open) close()
  if (found.length === 0) found.push({ type: 'note', text: t('Sent something this plugin can\u2019t show') })
  return found
}

/** One line of plain text, for a notification or a list. */
export const plain = (message, most = 200) =>
  parts(message)
    .map(part => {
      if (part.type === 'emoticon') return `:${part.name}:`
      if (part.type === 'sticker') return t('Sent a sticker')
      if (part.type === 'picture') return t('Sent a picture')
      if (part.type === 'spoiler') return t('Spoiler')
      return part.text
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, most)

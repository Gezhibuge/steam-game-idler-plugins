// What everything the bot writes looks like: Discord's panels, which are a box of blocks.

import { many, t } from '../translate.js'

// The stripe down the side. Only for good or bad news.
export const COLORS = { good: 0x2fa36b, bad: 0xd64545 }

// Names come from Steam, and a game called *Star* shouldn't turn italic.
export const plain = text => String(text).replace(/[\\*_~`|[\]]/g, '\\$&')

// The first few lines, and how many didn't fit.
export const list = (lines, most) =>
  lines.length > most
    ? `${lines.slice(0, most).join('\n')}\n${many('and {count} more', 'and {count} more', lines.length - most)}`
    : lines.join('\n')

export const howLong = seconds => {
  const minutes = Math.max(0, Math.floor(seconds / 60))
  return minutes < 60
    ? t('{minutes}m', { minutes })
    : t('{hours}h {minutes}m', { hours: Math.floor(minutes / 60), minutes: minutes % 60 })
}

// Discord's IDs for the commands, once they're in the server.
let commandIds = {}
export const setCommandIds = commands => {
  commandIds = Object.fromEntries(commands.map(({ name, id }) => [name, id]))
}
/** A command that can be clicked to use it, such as `command('stop')`. */
export const command = name => (commandIds[name] ? `</${name}:${commandIds[name]}>` : `/${name}`)

// Discord refuses the whole message if one of these is too long, which a translation can be.
const cut = (text, most) => (text && text.length > most ? `${text.slice(0, most - 1)}\u2026` : text)

export const words = content => ({ type: 10, content: content.slice(0, 2000) })
export const line = { type: 14, divider: true, spacing: 2 }

/** `style` is 1 for the main thing to do, 2 for the rest, 3 for green and 4 for red. */
export const button = (label, id, { style = 2, disabled = false } = {}) => ({ type: 2, style, label: cut(label, 80), custom_id: id, disabled })
export const linkButton = (label, url) => ({ type: 2, style: 5, label: cut(label, 80), url })
export const row = (...components) => ({ type: 1, components })

/** `choices` are { label, value, description, default }. */
export const select = (id, choices, { placeholder, min = 1, max = 1 } = {}) => ({
  type: 3,
  custom_id: id,
  options: choices.map(({ label, description, ...choice }) => ({
    ...choice,
    label: cut(label, 100),
    ...(description && { description: cut(description, 100) }),
  })),
  placeholder,
  min_values: min,
  max_values: max,
})
/** Text channels and announcement channels. */
export const channelSelect = (id, chosen) => ({
  type: 8,
  custom_id: id,
  channel_types: [0, 5],
  placeholder: t('Pick a channel'),
  ...(chosen && { default_values: [{ id: chosen, type: 'channel' }] }),
})

export const thumbnail = url => ({ type: 11, media: { url } })
export const picture = appId => thumbnail(`https://cdn.cloudflare.steamstatic.com/steam/apps/${appId}/header.jpg`)
/** Text with a button or a picture on its right. */
export const beside = (content, accessory) => ({ type: 9, components: [words(content)], accessory })

// { text, title, color, appId } for something short, or { color, blocks } with blocks of its own.
const box = ({ text, title, color, appId, blocks }) => {
  const content = title ? `# ${title}\n${text}` : text
  return {
    type: 17,
    accent_color: color,
    components: blocks ?? [appId ? beside(content, picture(appId)) : words(content)],
  }
}

// On a line of its own under the panel's first text.
const withPing = (container, user) => {
  const [first, ...rest] = container.components
  const add = text => words(`${text.content}\n<@${user}>`)
  const pinging = first.type === 9 ? { ...first, components: first.components.map(add) } : add(first)
  return { ...container, components: [pinging, ...rest] }
}

/**
 * The message for one panel, or for a list of them. `ping` is the user to ping in the first one, and nothing else in it
 * can ping anyone: a game's name could try to.
 */
export function message(panels, { ping } = {}) {
  const [first, ...rest] = [panels].flat().map(panel => (panel.type ? panel : box(panel)))
  return {
    flags: 1 << 15, // Says it's panels instead of an ordinary message.
    components: [ping ? withPing(first, ping) : first, ...rest],
    allowed_mentions: ping ? { users: [ping] } : { parse: [] },
  }
}

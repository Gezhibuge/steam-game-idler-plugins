// What was added to `sgi` after plugins came out in SGI 6.7.0, by the version that brought it. A plugin
// using any of it needs that version as its `minAppVersion`, and hears so in its pull request.
//
// The docs have the same list for people: https://steamgameidler.com/docs/plugins/api-versions.
export const ADDED = {
  '6.7.1': {
    permissions: ['discord-status'],
    calls: ['discord.setStatus', 'discord.clearStatus'],
    events: ['discord-connected', 'discord-disconnected'],
  },
}

// Written as `sgi.thing.call`. With a question mark (`sgi.thing?.call`) it isn't found, which is how a
// plugin that also works without it stays available on older versions.
const usesCall = (text, call) =>
  new RegExp(`\\bsgi\\s*\\.\\s*${call.replaceAll('.', '\\s*\\.\\s*')}\\b`).test(text)
const usesEvent = (text, event) =>
  new RegExp(`\\bsgi\\s*\\.\\s*on\\(\\s*(['"\`])${event}\\1`).test(text)

// Everything the plugin uses that isn't in 6.7.0: [{ what, version }].
export function addedLater(manifest, files) {
  const code = Object.entries(files)
    .filter(([name]) => /\.(m?js|html)$/.test(name))
    .map(([, contents]) => contents.toString('utf8'))
  const used = (list, uses) => (list ?? []).filter(item => code.some(text => uses(text, item)))
  const added = Object.entries(ADDED).flatMap(([version, { permissions, calls, events }]) =>
    [
      ...(permissions ?? [])
        .filter(permission => manifest.permissions?.includes(permission))
        .map(permission => `the "${permission}" permission`),
      ...used(calls, usesCall).map(call => `sgi.${call}`),
      ...used(events, usesEvent).map(event => `the "${event}" event`),
    ].map(what => ({ what, version })),
  )
  // Before that, SGI refused to open a plugin that left it out.
  if (manifest.permissions?.includes('discord-status') && !manifest.discordAppId)
    added.push({ what: 'a Discord status without a "discordAppId"', version: '6.7.2' })
  return added
}

// The names of every call and event in sgi.d.ts, so a test can tell when one isn't listed anywhere.
export function namesIn(types) {
  const text = types.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*/g, '')
  const start = text.indexOf('{', text.indexOf('interface Sgi {'))
  const [calls, events] = [new Set(), new Set()]
  // The groups it's inside, such as ['steam']. A brace in a call's own options or answer isn't one.
  const groups = []
  let [parens, braces] = [0, 0]
  let isMember = true
  for (let i = start + 1; i < text.length; i++) {
    const rest = text.slice(i)
    if (parens === 0 && braces === 0 && isMember) {
      const group = /^(\w+)\??:\s*\{/.exec(rest)
      const call = /^(\w+)(?:<[^(]*>)?\(/.exec(rest)
      const value = /^(\w+)\??:/.exec(rest)
      if (group) {
        groups.push(group[1])
        i += group[0].length - 1
        continue
      }
      if (call ?? value) {
        calls.add([...groups, (call ?? value)[1]].join('.'))
        isMember = false
        i += (call ?? value)[1].length - 1
        continue
      }
    }
    const letter = text[i]
    if (letter === '(' || letter === '<') parens++
    // Not the end of an arrow.
    else if (letter === ')' || (letter === '>' && text[i - 1] !== '=')) parens--
    else if (letter === '{') braces++
    else if (letter === '}') {
      if (braces > 0) braces--
      else if (groups.length > 0) {
        groups.pop()
        isMember = true
      } else break
    } else if (parens === 0 && braces === 0 && (letter === '\n' || letter === ';')) isMember = true
  }
  for (const [, list] of text.matchAll(/\bevent:\s*((?:\|?\s*'[\w-]+'\s*)+)/g))
    for (const [, event] of list.matchAll(/'([\w-]+)'/g)) events.add(event)
  return { calls: [...calls].sort(), events: [...events].sort() }
}

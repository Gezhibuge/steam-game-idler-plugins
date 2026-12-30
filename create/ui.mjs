// What the questions look like. Written here rather than taken from a package, so people run nobody's
// code but ours.
import readline from 'node:readline'
import { pathToFileURL } from 'node:url'

const { stdin, stdout } = process
const hasColors = stdout.isTTY && stdout.hasColors()
// The old Windows console can't draw most of these.
const { env, platform } = process
const isModern =
  platform !== 'win32' || Boolean(env.WT_SESSION || env.TERM_PROGRAM || env.TERM || env.ConEmuTask)
const pick = (modern, old) => (isModern ? modern : old)
const ICONS = {
  top: pick('┌', '+'),
  bar: pick('│', '|'),
  end: pick('└', '+'),
  asking: pick('◆', '*'),
  done: pick('◇', 'o'),
  problem: pick('▲', '!'),
  on: pick('●', '>'),
  off: pick('○', ' '),
}
const FRAMES = pick(['◒', '◐', '◓', '◑'], ['|', '/', '-', '\\'])

const style = (start, end) => text => (hasColors ? `\x1b[${start}m${text}\x1b[${end}m` : text)
export const bold = style(1, 22)
export const dim = style(2, 22)
export const cyan = style(36, 39)
const green = style(32, 39)
const yellow = style(33, 39)
const red = style(31, 39)

/** SGI's rainbow, from left to right. */
function rainbow(text) {
  if (!hasColors || stdout.getColorDepth() < 24) return bold(text)
  const channel = (hue, n) => {
    const k = (n + hue / 30) % 12
    return Math.round(255 * (0.7 - 0.28 * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
  }
  const letters = [...text].map((letter, i) => {
    const hue = 190 + (i / text.length) * 190
    return `\x1b[38;2;${channel(hue, 0)};${channel(hue, 8)};${channel(hue, 4)}m${letter}`
  })
  return bold(`${letters.join('')}\x1b[39m`)
}

/** A folder's full path. Ctrl+click opens it, in terminals that can. */
export const folderLink = folder =>
  hasColors ? `\x1b]8;;${pathToFileURL(folder)}\x1b\\${cyan(folder)}\x1b]8;;\x1b\\` : folder

const print = (...lines) => stdout.write(`${lines.join('\n')}\n`)
const bar = () => dim(ICONS.bar)
/** Takes back the last lines, to draw them again. */
const erase = count => stdout.write(`\x1b[${count}A\x1b[0J`)

export const intro = title => print('', `${dim(ICONS.top)}  ${rainbow(title)}`, bar())
export const outro = text => print(`${dim(ICONS.end)}  ${text}`, '')
export const note = lines => print(...lines.map(line => `${bar()}  ${line}`.trimEnd()), bar())
const answered = (question, answer) =>
  print(`${green(ICONS.done)}  ${question}`, `${bar()}  ${dim(answer)}`, bar())

function cancel() {
  stdout.write('\x1b[?25h')
  print('', `${dim(ICONS.end)}  ${red('Cancelled')}`, '')
  process.exit(1)
}

/** Asks for a line of text until `check` has nothing to say about it. `filledIn` can be changed first. */
export async function askText(
  question,
  { hint = '', check = () => null, empty = '', filledIn = '' } = {},
) {
  let problem = null
  for (;;) {
    const above = [
      problem ? `${yellow(ICONS.problem)}  ${question}` : `${cyan(ICONS.asking)}  ${question}`,
      ...(hint || problem ? [`${bar()}  ${problem ? yellow(problem) : dim(hint)}`] : []),
    ]
    print(...above)
    const prompt = `${cyan(ICONS.bar)}  `
    const lines = readline.createInterface({ input: stdin, output: stdout })
    const answer = await new Promise(resolve => {
      lines.on('SIGINT', cancel).on('close', cancel)
      lines.question(prompt, resolve)
      lines.write(filledIn)
    })
    // Only ours: readline has one of its own that stops it from reacting to the next question's keys.
    lines.off('close', cancel)
    lines.close()
    erase(above.length + Math.ceil((answer.length + 4) / (stdout.columns || 80)))
    problem = check(answer.trim())
    if (problem) continue
    answered(question, answer.trim() || empty)
    return answer.trim()
  }
}

/** Lets them choose with the arrow keys. `options` are [{ value, label, hint }]. */
export async function askChoice(question, options) {
  let current = 0
  const width = Math.max(...options.map(({ label }) => label.length))
  const draw = () =>
    print(
      `${cyan(ICONS.asking)}  ${question}`,
      ...options.map(({ label, hint }, i) => {
        const name = hint ? label.padEnd(width) : label
        const text = i === current ? `${green(ICONS.on)} ${name}` : `${dim(ICONS.off)} ${dim(name)}`
        return `${cyan(ICONS.bar)}  ${text}${hint ? `  ${dim(hint)}` : ''}`
      }),
      dim(`${ICONS.end}  ${pick('↑/↓', 'up/down')} to choose, Enter to continue`),
    )
  stdout.write('\x1b[?25l')
  draw()
  readline.emitKeypressEvents(stdin)
  stdin.setRawMode?.(true)
  stdin.resume()
  await new Promise(resolve => {
    const onKey = (text, key) => {
      if (key.ctrl && (key.name === 'c' || key.name === 'd')) cancel()
      if (key.name === 'return' || key.name === 'enter') {
        stdin.off('keypress', onKey)
        return resolve()
      }
      const step = { up: -1, k: -1, down: 1, j: 1 }[key.name] ?? 0
      const typed = Number(text) - 1
      const next = options[typed] ? typed : (current + step + options.length) % options.length
      if (next === current) return
      current = next
      erase(options.length + 2)
      draw()
    }
    stdin.on('keypress', onKey)
  })
  stdin.setRawMode?.(false)
  stdin.pause()
  erase(options.length + 2)
  stdout.write('\x1b[?25h')
  answered(question, options[current].label)
  return options[current].value
}

/** Shows that something is going on until `work` is done. `doneText` can depend on what it gave back. */
export async function during(text, doneText, work) {
  if (!stdout.isTTY) {
    print(`${ICONS.done}  ${text}...`)
    return work()
  }
  let frame = 0
  const draw = () => stdout.write(`\r${cyan(FRAMES[frame++ % FRAMES.length])}  ${text}...`)
  stdout.write('\x1b[?25l')
  draw()
  const timer = setInterval(draw, 100)
  const finish = line => {
    clearInterval(timer)
    stdout.write(`\r\x1b[2K${line}\x1b[?25h`)
  }
  try {
    const result = await work()
    const done = typeof doneText === 'function' ? doneText(result) : doneText
    finish(`${green(ICONS.done)}  ${done}\n${bar()}\n`)
    return result
  } catch (error) {
    finish('')
    throw error
  }
}

export const showProblem = text => console.error(`${red(ICONS.problem)}  ${text}`)

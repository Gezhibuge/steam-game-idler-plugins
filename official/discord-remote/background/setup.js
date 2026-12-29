// The /setup panels: which channel, what to hear about, and what to ping for. The first time it's three steps, and after
// that a page with everything on it. Only its owner sees them.

import { exampleOf, NOTICES } from './notices.js'
import { many, t } from '../translate.js'
import { button, channelSelect, COLORS, command, line, plain, row, select, words } from './panels.js'

const STEPS = ['channel', 'kinds', 'pings']
const IDS = Object.keys(NOTICES)
// Most languages count to 24.
const clock = hour =>
  sgi.language.startsWith('en') ? `${hour % 12 || 12}:00 ${hour < 12 ? 'AM' : 'PM'}` : `${hour}:00`

/** Answers what someone does on them: `open()` for /setup itself, `press(id, values, names)` for the rest. */
export function createSetup(notices) {
  const { settings } = notices
  const names = ids => (ids.length > 0 ? ids.map(id => t(NOTICES[id].name)).join(', ') : t('Nothing'))
  const pinged = () => settings.ping.filter(id => settings.on.includes(id))

  // The first time there's a way back and forward, and after that only back to the page with everything.
  const moves = (step, ...others) => {
    if (settings.isDone) return row(button(t('Back'), 'setup:home'), ...others)
    const at = STEPS.indexOf(step)
    const canGoOn = settings.channel !== null && !settings.problem
    return row(
      ...(at > 0 ? [button(t('Back'), `setup:${STEPS[at - 1]}`)] : []),
      ...others,
      at < STEPS.length - 1
        ? button(t('Next'), `setup:${STEPS[at + 1]}`, { style: 1, disabled: !canGoOn })
        : button(t('Finish'), 'setup:finish', { style: 3, disabled: !canGoOn }),
    )
  }
  const title = (step, text) => (settings.isDone ? `# ${text}` : `-# ${t('Step {step} of {total}', { step: STEPS.indexOf(step) + 1, total: STEPS.length })}\n# ${text}`)

  const pages = {
    channel: () => [
      {
        color: settings.problem ? COLORS.bad : undefined,
        blocks: [
          words(`${title('channel', t('Pick a channel'))}\n${t('This is where your notifications go. One that only you can see is best.')}${settings.problem ? `\n\n**${plain(settings.problem)}**` : ''}`),
          row(channelSelect('setup:pick', settings.channel?.id)),
          moves('channel'),
        ],
      },
    ],

    kinds: () => [
      {
        blocks: [
          words(`${title('kinds', t('Choose your notifications'))}\n${t('Open the list and tick everything you want to hear about.')}\n\n**${t('On:')}** ${names(settings.on)}`),
          row(
            select('setup:on', IDS.map(id => ({ label: t(NOTICES[id].name), value: id, description: t(NOTICES[id].about), default: settings.on.includes(id) })), {
              placeholder: t('Nothing'),
              min: 0,
              max: IDS.length,
            }),
          ),
          moves('kinds', button(t('See examples'), 'setup:examples')),
        ],
      },
    ],

    // Each is a panel of its own, so it looks exactly like the real thing.
    examples: (shown = IDS[0]) => [
      {
        blocks: [
          words(`# ${t('Examples')}`),
          row(select('setup:example', IDS.map(id => ({ label: t(NOTICES[id].name), value: id, description: t(NOTICES[id].about), default: id === shown })))),
          row(button(t('Back'), 'setup:kinds')),
        ],
      },
      exampleOf(shown),
    ],

    pings: () => {
      const { on } = settings
      return [
        {
          blocks: [
            words(`${title('pings', t('Choose your pings'))}\n${t('Tick what I should ping you for. The rest arrives quietly, and I never ping anyone else.')}\n\n**${t('Pinging for:')}** ${names(pinged())}`),
            // Discord doesn't take a list with nothing to pick from.
            ...(on.length > 0
              ? [
                  row(
                    select('setup:ping', on.map(id => ({ label: t(NOTICES[id].name), value: id, default: settings.ping.includes(id) })), {
                      placeholder: t('Never'),
                      min: 0,
                      max: on.length,
                    }),
                  ),
                  row(
                    button(t('Ping for everything'), 'setup:ping-all', { disabled: pinged().length === on.length }),
                    button(t('Never ping'), 'setup:ping-none', { disabled: pinged().length === 0 }),
                  ),
                ]
              : []),
            ...(on.includes('daily')
              ? [
                  line,
                  words(`### ${t('Daily summary')}\n${t('The time it arrives, by the clock of the computer SGI runs on.')}`),
                  row(select('setup:hour', Array.from({ length: 24 }, (_, hour) => ({ label: clock(hour), value: String(hour), default: hour === settings.hour })))),
                ]
              : []),
            line,
            moves('pings'),
          ],
        },
      ]
    },

    home: note => [
      {
        color: settings.problem ? COLORS.bad : settings.isPaused ? undefined : COLORS.good,
        blocks: [
          words(
            [
              `# ${t('Notifications')}`,
              settings.problem ? `**${plain(settings.problem)}**` : (note ?? (settings.isPaused ? t('Paused. Nothing is sent until you turn them back on.') : t('You\u2019re all set. I\u2019ll write to you while SGI is running.'))),
            ].join('\n'),
          ),
          line,
          words(
            [
              `**${t('Channel:')}** ${settings.channel ? `<#${settings.channel.id}>` : t('None')}`,
              `**${t('On ({count} of {total}):', { count: settings.on.length, total: IDS.length })}** ${names(settings.on)}`,
              `**${t('Pinging for:')}** ${names(pinged())}`,
              ...(settings.on.includes('daily') ? [`**${t('Daily summary:')}** ${clock(settings.hour)}`] : []),
            ].join('\n'),
          ),
          line,
          row(button(t('Channel'), 'setup:channel'), button(t('Notifications'), 'setup:kinds'), button(t('Pings and timing'), 'setup:pings')),
          row(
            button(t('Send a test'), 'setup:test'),
            settings.isPaused ? button(t('Turn back on'), 'setup:resume', { style: 3 }) : button(t('Pause all'), 'setup:pause'),
          ),
        ],
      },
    ],
  }

  const actions = {
    async pick([id], channels) {
      const channel = { id, name: channels?.[id]?.name ?? 'channel' }
      await notices.save({ channel, problem: await notices.problemWith(channel) })
      return pages.channel()
    },
    async on(values) {
      const on = IDS.filter(id => values.includes(id))
      // A summary that was off has nothing to sum up yet.
      if (on.includes('daily') && !settings.on.includes('daily')) await notices.startDay()
      await notices.save({ on })
      return pages.kinds()
    },
    example: ([id]) => pages.examples(NOTICES[id] ? id : undefined),
    async ping(values) {
      // What's off keeps its own choice, for when it's turned on.
      await notices.save({ ping: IDS.filter(id => (settings.on.includes(id) ? values.includes(id) : settings.ping.includes(id))) })
      return pages.pings()
    },
    'ping-all': () => actions.ping(settings.on),
    'ping-none': () => actions.ping([]),
    async hour([value]) {
      const hour = Number(value)
      if (Number.isInteger(hour) && hour >= 0 && hour < 24) {
        await notices.save({ hour })
        // Or a time that has just gone by would send one right away.
        await notices.startDay()
      }
      return pages.pings()
    },
    async finish() {
      if (!settings.channel) return pages.channel()
      await notices.save({ isDone: true, isPaused: false })
      await notices.startDay()
      const problem = await notices.test({
        color: COLORS.good,
        blocks: [
          words(
            [
              `### ${t('Online and monitoring')}`,
              `${t("This is where I'll tell you what SGI is doing.")} ${many('{count} notification turned on.', '{count} notifications turned on.', settings.on.length)}`,
              `\n-# ${t('Change them any time with {command}', { command: command('setup') })}`,
            ].join('\n'),
          ),
        ],
      })
      await notices.save({ problem })
      return pages.home()
    },
    async test() {
      const problem = await notices.test({ blocks: [words(`### ${t('It works')}\n${t('This is a test. Your notifications arrive here.')}`)] }, pinged().length > 0)
      await notices.save({ problem })
      return pages.home(t('Sent one to {channel}.', { channel: `<#${settings.channel?.id}>` }))
    },
    async pause() {
      await notices.save({ isPaused: true })
      return pages.home()
    },
    async resume() {
      await notices.save({ isPaused: false })
      return pages.home()
    },
  }

  return {
    open: () => (settings.isDone ? pages.home() : pages.channel()),
    async press(id, values = [], channels) {
      const [, what] = id.split(':')
      if (Object.hasOwn(actions, what)) return actions[what](values, channels)
      // Everything but the first page needs a channel, or the steps would lead nowhere.
      if (Object.hasOwn(pages, what)) return settings.channel ? pages[what]() : pages.channel()
      return null
    },
  }
}

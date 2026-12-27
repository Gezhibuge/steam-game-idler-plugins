// Choosing what's in an offer. Used for a new one and for countering one.

import { drawItem, warning } from './card.js'
import { about, askAgain, button, face, make, pictureOf, plural, say, setCurrency, show, warningText } from './dom.js'
import { icon } from './icons.js'

const KINDS = [
  { id: 'cards', name: 'Trading cards', appId: '753', has: item => item.card },
  { id: 'steam', name: 'Other Steam items', appId: '753', has: item => !item.card },
  { id: '730', name: 'Counter-Strike 2', appId: '730', has: () => true },
  { id: '440', name: 'Team Fortress 2', appId: '440', has: () => true },
  { id: '570', name: 'Dota 2', appId: '570', has: () => true },
]
const SHOWN = 120 // Items drawn at once. More come with a button.

/** Identical items share a place. */
function stack(items) {
  const stacks = new Map()
  for (const item of items) {
    const key = `${item.appId}/${item.marketName || item.assetId}/${item.name}`
    if (!stacks.has(key)) stacks.set(key, { key, item, items: [] })
    stacks.get(key).items.push(item)
  }
  return [...stacks.values()]
}

/**
 * `give` and `get` are what's chosen to begin with. `onSent` runs once it's sent, and `onBack` when
 * the button called `back` is pressed.
 */
export function openEditor({ person, counterTo, give = [], get = [], back, onBack, onSent }) {
  // By asset id, so the same one can't be in it twice.
  const start = items => new Map(items.filter(item => !item.missing).map(item => [item.assetId, item]))
  const sides = {
    give: { title: 'Your items', steamId: null, chosen: start(give) },
    get: { title: `${person.name}\u2019s items`, steamId: person.steamId, chosen: start(get) },
  }

  // ---- One side's items ----

  function drawSide(side) {
    const grid = make('div.grid')
    const search = make('input.sgi-input', { type: 'search', placeholder: 'Search', 'aria-label': `Search ${side.title}` })
    const kinds = make(
      'select.sgi-select',
      { 'aria-label': 'Kind of items' },
      ...KINDS.map(kind => make('option', { value: kind.id }, kind.name)),
    )
    let shown = SHOWN
    let loads = 0
    let items = null // Until they've loaded.

    const drawGrid = () => {
      if (!items) return
      const wanted = search.value.trim().toLowerCase()
      const { has } = KINDS.find(kind => kind.id === kinds.value)
      const stacks = stack(items.filter(has))
        .filter(({ item }) => `${item.name} ${item.type}`.toLowerCase().includes(wanted))
        .sort((a, b) => a.item.type.localeCompare(b.item.type) || a.item.name.localeCompare(b.item.name))
      const cells = stacks.slice(0, shown).map(({ item, items }) => {
        const chosen = items.filter(each => side.chosen.has(each.assetId)).length
        return make(
          'button.cell',
          {
            title: `${item.name}\n${item.type}`,
            'aria-label': `${item.name}, ${item.type}`,
            'aria-pressed': String(chosen > 0),
            // Each press adds one more, and after the last one it starts over.
            onclick: () => {
              const next = items.find(each => !side.chosen.has(each.assetId))
              if (next) side.chosen.set(next.assetId, next)
              else for (const each of items) side.chosen.delete(each.assetId)
              changed()
            },
          },
          pictureOf(item, 96),
          chosen > 0 && make('span.chosen', {}, items.length > 1 ? String(chosen) : icon('check')),
          items.length > 1 && make('span.amount', {}, `x${items.length}`),
        )
      })
      grid.replaceChildren(
        ...cells,
        ...(stacks.length === 0 ? [make('p.quiet', {}, wanted ? 'Nothing by that name.' : 'Nothing here to trade.')] : []),
        ...(stacks.length > shown
          ? [button(`Show ${Math.min(SHOWN, stacks.length - shown)} more`, () => {
              shown += SHOWN
              drawGrid()
            })]
          : []),
      )
    }

    const load = async () => {
      const mine = ++loads
      shown = SHOWN
      items = null
      grid.replaceChildren(make('span.sgi-spinner', { role: 'status', 'aria-label': 'Loading' }))
      const { appId } = KINDS.find(kind => kind.id === kinds.value)
      try {
        const found = await sgi.background.call('items', { steamId: side.steamId, appId })
        // Another kind may have been picked while this one loaded.
        if (mine !== loads) return
        // Something that's an amount rather than a thing, such as gems, can't be picked one by one.
        items = found.filter(item => item.amount === 1)
        drawGrid()
      } catch (error) {
        if (mine === loads) grid.replaceChildren(make('p.quiet', {}, error.message))
      }
    }

    side.draw = drawGrid
    kinds.onchange = load
    search.oninput = () => {
      shown = SHOWN
      drawGrid()
    }
    // Starts where the chosen items are.
    const first = [...side.chosen.values()][0]
    if (first) kinds.value = KINDS.find(kind => kind.appId === first.appId && kind.has(first))?.id ?? 'cards'
    void load()
    return make('section.sgi-card.inventory', {}, make('header', {}, make('b', {}, side.title), search, kinds), grid)
  }

  // ---- What's chosen ----

  const summary = make('footer.sgi-card.summary')
  const warnings = make('div.warnings')
  const failure = make('div.warnings', { role: 'alert' })
  const note = make('input.sgi-input', { placeholder: 'Add a message', maxLength: 128, 'aria-label': 'Message' })
  const send = button(counterTo ? 'Send counter offer' : 'Send offer', () => void submit(), { kind: 'primary' })
  let changes = 0

  const listOf = (side, items) =>
    make(
      'div.picked',
      {},
      make('span.quiet', {}, side === sides.give ? 'You give' : 'You get'),
      items.length === 0
        ? make('span.quiet', {}, 'Nothing yet')
        : make(
            'div.items',
            {},
            ...items.map(item =>
              make(
                'button',
                {
                  title: 'Press to take it out',
                  onclick: () => {
                    side.chosen.delete(item.assetId)
                    changed()
                  },
                },
                drawItem(item),
              ),
            ),
          ),
    )

  function drawSummary(giving, getting) {
    summary.replaceChildren(listOf(sides.give, giving), icon('arrows-exchange'), listOf(sides.get, getting))
  }

  const chosenIn = side => [...side.chosen.values()]

  function changed() {
    for (const side of Object.values(sides)) side.draw?.()
    void review()
  }

  /** Draws what's chosen at once, then again with prices and advice. */
  async function review() {
    const mine = ++changes
    const [giving, getting] = [chosenIn(sides.give), chosenIn(sides.get)]
    warnings.replaceChildren()
    failure.replaceChildren()
    send.disabled = giving.length + getting.length === 0
    send.className = 'sgi-button primary'
    send.replaceChildren(counterTo ? 'Send counter offer' : 'Send offer')
    drawSummary(giving, getting)
    if (send.disabled) return
    try {
      const advice = await sgi.background.call('judge', { steamId: person.steamId, give: giving, get: getting })
      if (mine !== changes) return
      setCurrency(advice.currency)
      drawSummary(advice.give, advice.get)
      const holds = person.holdDays > 0 ? [`Steam would hold the items for ${person.holdDays} days.`] : []
      const notes = [...advice.warnings.map(warningText), ...holds]
      if (notes.length > 0) warnings.replaceChildren(warning(notes))
    } catch (error) {
      console.warn(error.message)
    }
  }

  async function submit() {
    const [giving, getting] = [chosenIn(sides.give), chosenIn(sides.get)]
    if (giving.length > 0 && !askAgain(send, `Give ${plural(giving.length, 'item')}?`)) return
    send.disabled = true
    failure.replaceChildren()
    try {
      const outcome = await sgi.background.call('send', {
        steamId: person.steamId,
        token: person.token ?? null,
        give: giving,
        get: getting,
        note: note.value.trim(),
        counterTo,
      })
      say(outcome === 'confirm' ? 'Now confirm it in the Steam app to send it.' : 'Offer sent')
      onSent()
    } catch (error) {
      // Stays until something changes: it's too much to read in passing.
      failure.replaceChildren(make('p.sgi-notice.danger', {}, `Not sent. ${error.message}`))
      send.disabled = false
    }
  }

  const swaps = button(
    'Find card swaps',
    async () => {
      swaps.disabled = true
      try {
        const found = await sgi.background.call('swaps', person.steamId)
        if (found.give.length === 0) say('No spare cards you could swap so that you both gain.')
        else {
          for (const item of found.give) sides.give.chosen.set(item.assetId, item)
          for (const item of found.get) sides.get.chosen.set(item.assetId, item)
          changed()
          say(`Found ${plural(found.give.length, 'fair swap')}`)
        }
      } catch (error) {
        say(error.message)
      }
      swaps.disabled = false
    },
    { symbol: 'arrows-shuffle' },
  )

  show(
    make(
      'header.who',
      {},
      face(person),
      make('div.text', {}, make('b', {}, person.name), make('span.quiet', {}, about(person))),
      swaps,
      button(back, onBack),
    ),
    make('div.inventories', {}, drawSide(sides.give), drawSide(sides.get)),
    summary,
    warnings,
    failure,
    make('div.send', {}, note, send),
  )
  void review()
}

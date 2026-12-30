import { QueryClient } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { App } from '../../App'
import { memoryBackend } from '../../data/memoryBackend'
import { dayId } from '../../domain/dayId'
import type { CalendarEntry, Layer, Outfit } from '../../domain/types'
import { makeItem } from '../../test/makeItem'

const layer = (itemId: string, z = 0): Layer => ({ itemId, x: 500, y: 600, width: 400, rotation: 0, z, open: 0 })
const tee = makeItem({ id: 'tee', name: 'Tee' }), jeans = makeItem({ id: 'jeans', name: 'Jeans', type: 'bottom', color: 'blue' })
const make = (id: string, patch: Partial<Outfit> = {}): Outfit => ({
  id, owner: 'oompa', name: id, note: null, seasons: ['summer'], favorite: false, layers: [layer('jeans', 0), layer('tee', 1)], createdAt: '2026-12-01T00:00:00Z', deletedAt: null, ...patch,
})
const picnic = make('Picnic'), match = make('Match day', { owner: 'loompa' })
const on = (date: string, outfitId: string | null, patch: Partial<CalendarEntry> = {}): CalendarEntry => ({ id: `${date} ${outfitId}`, owner: 'oompa', date, outfitId, itemIds: ['jeans', 'tee'], ...patch })

function open(at = '#/calendar', { items = [tee, jeans], outfits = [picnic, match], calendar = [] as CalendarEntry[], change = (b: ReturnType<typeof memoryBackend>) => b } = {}) {
  localStorage.setItem('defaultProfile', 'oompa')
  if (location.hash !== at) location.hash = at
  const backend = change(memoryBackend({ items, outfits, calendar, persistent: true }))
  const view = render(<App backend={backend} processing={false} queries={new QueryClient({ defaultOptions: { queries: { retry: false } } })} />)
  return { backend, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }), days: async () => (await backend.listCalendar()).map((e) => [e.owner, e.date, e.outfitId]), ...view }
}
const later = () => {
  let go = () => {}
  const wait = new Promise<void>((done) => (go = done))
  return { wait, go }
}
const settle = () => act(async () => void await vi.advanceTimersByTimeAsync(50))
const lost = () => { throw new TypeError('Load failed') }
const day = (name: RegExp) => screen.findByRole('button', { name })
/** The button, once it can be tapped: it is off until the calendar has loaded, and a tap before that does nothing. */
const ready = async (name: string) => {
  await waitFor(() => expect(screen.getByRole('button', { name })).toBeEnabled())
  return screen.getByRole('button', { name })
}
beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 28, 9), shouldAdvanceTime: true })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

test('opens on this month, marks today, and goes over New Year and back', async () => {
  const { user } = open()
  expect(await screen.findByRole('heading', { name: 'December 2026' })).toBeInTheDocument()
  expect(await day(/^Monday 28 December/)).toHaveAttribute('aria-current', 'date')
  expect(screen.queryByRole('button', { name: 'Back to today' })).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Next month' }))
  expect(await screen.findByRole('heading', { name: 'January 2027' })).toBeInTheDocument()
  expect(document.querySelector('[aria-current=date]')).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Back to today' }))
  expect(await screen.findByRole('heading', { name: 'December 2026' })).toBeInTheDocument()
})
test('tapping an empty day goes straight to choosing, and one more tap puts the outfit there', async () => {
  const { user, backend } = open()
  await user.click(await day(/^Thursday 31 December: nothing yet/))
  const sheet = await screen.findByRole('dialog', { name: 'Thursday 31 December' })
  await user.click(within(sheet).getByRole('button', { name: 'Picnic' }))
  expect(await day(/^Thursday 31 December: Picnic/)).toBeInTheDocument()
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(await screen.findByText("Added to Oompa's calendar for Thursday 31 December")).toBeInTheDocument()
  expect(await backend.listCalendar()).toEqual([{ id: expect.any(String), owner: 'oompa', date: '2026-12-31', outfitId: 'Picnic', itemIds: ['jeans', 'tee'] }])
  await user.click(screen.getByRole('button', { name: 'Undo' }))
  expect(await day(/^Thursday 31 December: nothing yet/)).toBeInTheDocument()
  expect(await backend.listCalendar()).toEqual([])
})
test('a day holds several outfits, and one can be taken off and put back', async () => {
  const { user, days } = open('#/calendar', { calendar: [on('2026-12-30', 'Picnic')] })
  await user.click(await day(/^Wednesday 30 December: Picnic/))
  const sheet = () => screen.findByRole('dialog', { name: 'Wednesday 30 December' })
  expect(within(await sheet()).getByText('Planned for Oompa')).toBeInTheDocument()
  await user.click(within(await sheet()).getByRole('button', { name: 'Add another outfit' }))
  await user.click(screen.getByRole('button', { name: "Both people's outfits" }))
  expect(screen.queryByRole('button', { name: 'Picnic' })).toBeNull() // it is there already
  await user.click(screen.getByRole('button', { name: 'Match day' }))
  await user.click(await day(/^Wednesday 30 December: Picnic, Match day/))
  await user.click(await screen.findByRole('button', { name: 'Remove Picnic' }))
  await waitFor(async () => expect(await days()).toEqual([['oompa', '2026-12-30', 'Match day']]))
  await user.click(await screen.findByRole('button', { name: 'Undo' }))
  await waitFor(async () => expect(await days()).toHaveLength(2))
})
test('taking off the last outfit leaves the day open, without jumping to choosing', async () => {
  const { user } = open('#/calendar', { calendar: [on('2026-12-30', 'Picnic')] })
  await user.click(await day(/^Wednesday 30 December/))
  await user.click(await screen.findByRole('button', { name: 'Remove Picnic' }))
  expect(await screen.findByText('Nothing on this day')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Add an outfit' })).toBeInTheDocument()
})
test('the past is worn, today and later is planned', async () => {
  const { user } = open('#/calendar', { calendar: [on('2026-12-27', 'Picnic'), on('2026-12-28', 'Picnic')] })
  await user.click(await day(/^Sunday 27 December/))
  expect(await screen.findByText('Worn by Oompa')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Close' }))
  await user.click(await day(/^Monday 28 December/))
  expect(await screen.findByText('Planned for Oompa')).toBeInTheDocument()
})
test('each person has their own calendar, and both can be opened', async () => {
  const { user } = open('#/calendar', { calendar: [on('2026-12-27', 'Picnic', { owner: 'loompa' })] })
  expect(await day(/^Sunday 27 December: nothing yet/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Loompa' }))
  expect(await day(/^Sunday 27 December: Picnic/)).toBeInTheDocument()
})
test('a past day shows what was worn, also when the outfit changed or is gone', async () => {
  const hat = makeItem({ id: 'hat', name: 'Hat', type: 'hat' })
  const { user } = open('#/calendar', { items: [tee, jeans, hat], outfits: [make('Picnic', { layers: [layer('hat')] })],
    calendar: [on('2026-12-21', 'Picnic'), on('2026-12-22', null, { itemIds: ['gone', 'tee'] }), on('2026-12-23', null, { itemIds: ['gone'] })] })
  const shown = () => [...screen.getByRole('dialog').querySelectorAll('[data-item]')].map((e) => e.getAttribute('data-item')).sort()
  await user.click(await day(/^Monday 21 December: Picnic/))
  expect(await screen.findByText('Tee, Jeans')).toBeInTheDocument()
  expect(shown()).toEqual(['jeans', 'tee'])
  await user.click(screen.getByRole('button', { name: 'Close' }))
  await user.click(await day(/^Tuesday 22 December: Deleted outfit/))
  await screen.findByRole('dialog')
  expect(shown()).toEqual(['tee'])
  await user.click(screen.getByRole('button', { name: 'Close' }))
  await user.click(await day(/^Wednesday 23 December/))
  expect(await screen.findByText('These clothes are gone.')).toBeInTheDocument()
})
test('a change that fails says so and shows nothing that was not saved', async () => {
  const { user } = open('#/calendar', { change: (b) => ({ ...b, addEntry: async () => { throw new Error('down') } }) })
  await user.click(await day(/^Thursday 31 December/))
  await user.click(await screen.findByRole('button', { name: 'Picnic' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Picnic was not added for Thursday 31 December.')
  expect(await day(/^Thursday 31 December: nothing yet/)).toBeInTheDocument()
})

test('from an outfit, one tap puts it on today, and a second takes it off again', async () => {
  const { user, days } = open('#/outfits/Match%20day')
  await user.click(await ready('Wear today'))
  expect(await screen.findByText("Added to Oompa's calendar for today")).toBeInTheDocument()
  expect(await days()).toEqual([['oompa', '2026-12-28', 'Match day']]) // on the calendar of whoever uses the app, not of the outfit's owner
  await user.click(await screen.findByRole('button', { name: 'Wearing today' }))
  expect(await screen.findByRole('button', { name: 'Wear today' })).toBeInTheDocument()
  expect(await days()).toEqual([])
})
test('two quick taps put it there once', async () => {
  const { days } = open('#/outfits/Picnic')
  const button = await screen.findByRole('button', { name: 'Wear today' })
  await waitFor(() => expect(button).toBeEnabled())
  act(() => { button.click(); button.click() })
  await screen.findByRole('button', { name: 'Wearing today' })
  expect(await days()).toHaveLength(1)
})
test('an app that was open overnight puts it on the new day', async () => {
  const { user, days } = open('#/outfits/Picnic', { calendar: [on('2026-12-28', 'Picnic')] })
  await screen.findByRole('button', { name: 'Wearing today' })
  vi.setSystemTime(new Date(2026, 11, 29, 7))
  act(() => void document.dispatchEvent(new Event('visibilitychange')))
  await user.click(await ready('Wear today'))
  await waitFor(async () => expect((await days()).map((d) => d[1])).toEqual(['2026-12-28', '2026-12-29']))
})
test('planning an outfit opens the calendar to tap a day, in any month', async () => {
  const { user, days } = open('#/outfits/Picnic', { calendar: [on('2027-01-02', 'Picnic')] })
  await user.click(await screen.findByRole('button', { name: 'Plan for a day' }))
  expect(await screen.findByText(/Tap a day for/)).toHaveTextContent('Tap a day for Picnic')
  await user.click(screen.getByRole('button', { name: 'Next month' }))
  expect(await day(/^Saturday 2 January/)).toBeDisabled() // it is there already
  await user.click(await day(/^Friday 1 January/))
  expect(await day(/^Friday 1 January: Picnic/)).toBeInTheDocument()
  expect(screen.queryByText(/Tap a day for/)).toBeNull()
  expect(await days()).toContainEqual(['oompa', '2027-01-01', 'Picnic'])
  expect(screen.getByRole('heading', { name: 'January 2027' })).toBeInTheDocument()
})
test('a deleted outfit cannot be put on a day', async () => {
  const { user } = open('#/outfits/Gone', { outfits: [make('Gone', { deletedAt: '2026-12-20T00:00:00Z' }), picnic] })
  await screen.findByRole('dialog')
  expect(screen.queryByRole('button', { name: 'Wear today' })).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Close' }))
  location.hash = '#/calendar'
  await user.click(await day(/^Thursday 31 December/))
  expect((await screen.findAllByTestId('pick')).map((b) => b.getAttribute('aria-label'))).toEqual(['Picnic'])
})
test('without a connection the calendar from last time can be browsed, but not changed', async () => {
  const first = open('#/calendar', { calendar: [on('2026-12-30', 'Picnic')] })
  await day(/^Wednesday 30 December: Picnic/)
  first.unmount()
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  const down = async () => { throw new TypeError('Failed to fetch') }
  const { user } = open('#/calendar', { change: (b) => ({ ...b, listItems: down, listOutfits: down, listCalendar: down }) })
  expect(await day(/^Thursday 31 December/)).toBeDisabled()
  await user.click(await day(/^Wednesday 30 December: Picnic/))
  expect(await screen.findByRole('button', { name: 'Remove Picnic' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Add another outfit' })).toBeDisabled()
})

test('stats count what was worn before today, by either person, with never worn apart', async () => {
  const hat = makeItem({ id: 'hat', name: 'Hat', type: 'hat', color: 'red' }), old = makeItem({ id: 'old', name: 'Old', deletedAt: '2026-12-20T00:00:00Z' })
  open('#/calendar/stats', { items: [tee, jeans, hat, old], calendar: [
    on('2026-12-20', null, { itemIds: ['tee', 'old'] }), on('2026-12-21', 'Match day', { owner: 'loompa' }), on('2026-12-28', 'Picnic')] })
  const worn = await screen.findByRole('region', { name: 'Most worn' })
  expect(within(worn).getAllByTestId('item').map((e) => e.textContent)).toEqual(['TeeWorn twice', 'JeansWorn once'])
  expect(within(screen.getByRole('region', { name: 'Never worn' })).getAllByTestId('item').map((e) => e.getAttribute('aria-label'))).toEqual(['Hat'])
  expect(within(screen.getByRole('region', { name: 'Most-worn colors' })).getAllByRole('listitem').map((e) => e.textContent)).toEqual(['White2', 'Blue1'])
})
test('an item says how often and when it was last worn', async () => {
  const { user } = open('#/', { calendar: [on('2025-12-12', null, { itemIds: ['tee'] }), on('2026-12-12', null, { itemIds: ['tee'] })] })
  await user.click(await screen.findByRole('button', { name: 'Tee' }))
  expect((await screen.findByText('Last worn')).nextSibling).toHaveTextContent(/^12 December$/)
  expect(screen.getByText('Twice')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Close' }))
  await user.click(await screen.findByRole('button', { name: 'Jeans' }))
  expect(await screen.findByText('Not yet')).toBeInTheDocument()
})

test('a trip: choose outfits, get every piece once, and tick it off, also after closing the app', async () => {
  const shorts = makeItem({ id: 'shorts', name: 'Shorts', type: 'bottom' })
  const setup = { items: [tee, jeans, shorts], outfits: [picnic, make('Beach', { layers: [layer('tee'), layer('shorts', 1)] })] }
  const first = open('#/calendar/packing', setup)
  await first.user.click(await screen.findByRole('button', { name: 'Choose outfits' }))
  await first.user.click(await screen.findByRole('button', { name: 'Picnic' }))
  await first.user.click(screen.getByRole('button', { name: 'Beach' }))
  expect(screen.getByRole('button', { name: 'Beach' })).toHaveAttribute('aria-pressed', 'true')
  await first.user.click(screen.getByRole('button', { name: 'Done, 2 outfits' }))
  expect(screen.getAllByRole('checkbox')).toHaveLength(3)
  expect(screen.getByText('For 2 outfits')).toBeInTheDocument()
  await first.user.click(screen.getByRole('checkbox', { name: 'Tee' }))
  expect(screen.getByText('1 of 3 packed')).toBeInTheDocument()
  first.unmount()

  const { user } = open('#/calendar/packing', setup)
  expect(await screen.findByRole('checkbox', { name: 'Tee' })).toBeChecked()
  await user.click(screen.getByRole('checkbox', { name: 'Jeans' }))
  await user.click(screen.getByRole('checkbox', { name: 'Shorts' }))
  expect(screen.getByText('All packed')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Start a new list' }))
  expect(await screen.findByRole('button', { name: 'Choose outfits' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Undo' }))
  expect(screen.getByText('All packed')).toBeInTheDocument()
})
test('each person packs their own list, and deleted things are not on it', async () => {
  localStorage.setItem('packing-oompa', JSON.stringify({ outfitIds: ['Picnic', 'Gone', 'nowhere'], packed: ['jeans', 'tee'] }))
  localStorage.setItem('packing-loompa', '{"outfitIds":7}')
  const { user } = open('#/calendar/packing', { items: [tee, { ...jeans, deletedAt: '2026-12-20T00:00:00Z' }, makeItem({ id: 'hat', name: 'Hat', type: 'hat' })], outfits: [picnic, make('Gone', { layers: [layer('hat')], deletedAt: '2026-12-20T00:00:00Z' })] })
  expect(await screen.findByText('All packed')).toBeInTheDocument()
  expect(screen.getAllByRole('checkbox')).toHaveLength(1)
  await user.click(screen.getByRole('button', { name: 'Loompa' }))
  expect(await screen.findByRole('button', { name: 'Choose outfits' })).toBeInTheDocument()
})

test('someone without outfits of their own can pick from the other person\'s at once', async () => {
  const { user, days } = open('#/calendar', { outfits: [match] })
  await user.click(await day(/^Thursday 31 December/))
  await user.click(await screen.findByRole('button', { name: 'Match day' }))
  await waitFor(async () => expect(await days()).toEqual([['oompa', '2026-12-31', 'Match day']]))
  await user.click(await day(/^Thursday 31 December: Match day/))
  await user.click(await screen.findByRole('button', { name: 'Add another outfit' }))
  expect(screen.getByText('All your outfits are here already.')).toBeInTheDocument()
})
test('what the other person wears today does not count as mine', async () => {
  open('#/outfits/Picnic', { calendar: [on('2026-12-28', 'Picnic', { owner: 'loompa' })] })
  await waitFor(() => expect(screen.getByRole('button', { name: 'Wear today' })).toBeEnabled())
})
test('an outfit that was deleted meanwhile no longer waits for a day', async () => {
  history.replaceState({ usr: { plan: 'Gone' }, key: 'k' }, '', '#/calendar')
  open('#/calendar', { outfits: [picnic, make('Gone', { deletedAt: '2026-12-20T00:00:00Z' })] })
  await day(/^Thursday 31 December/)
  expect(screen.queryByText(/Tap a day for/)).toBeNull()
})
test('the message with Undo goes away by itself', async () => {
  const { user } = open('#/outfits/Picnic')
  await user.click(await ready('Wear today'))
  await screen.findByRole('button', { name: 'Undo' })
  act(() => void vi.advanceTimersByTime(11_000))
  expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
})

test('on a slow connection a day shows its outfit at once, so nobody adds it twice', async () => {
  const slow = later()
  const { user, days } = open('#/calendar', { change: (b) => ({ ...b, addEntry: async (e) => { await slow.wait; await b.addEntry(e) } }) })
  await user.click(await day(/^Thursday 31 December/))
  await user.click(await screen.findByRole('button', { name: 'Picnic' }))
  await user.click(await day(/^Thursday 31 December: Picnic/))
  expect(await screen.findByText('Planned for Oompa')).toBeInTheDocument()
  expect(await days()).toEqual([])
  slow.go()
  await settle()
  expect(await days()).toHaveLength(1)
})
test('when only the answer is lost, the day is there and nothing is said to have failed', async () => {
  const { user, days } = open('#/outfits/Picnic', { change: (b) => ({ ...b, addEntry: async (e) => { await b.addEntry(e); lost() } }) })
  await user.click(await ready('Wear today'))
  expect(await screen.findByRole('button', { name: 'Undo' })).toBeInTheDocument()
  expect(screen.queryByRole('alert')).toBeNull()
  expect(await days()).toHaveLength(1)
})
test('trying again after a failure puts it there, and the message goes', async () => {
  let down = true
  const { user, days } = open('#/outfits/Picnic', { change: (b) => ({ ...b, addEntry: async (e) => { if (down) lost(); await b.addEntry(e) } }) })
  await user.click(await screen.findByRole('button', { name: 'Plan for a day' }))
  await user.click(await day(/^Thursday 31 December/))
  await screen.findByRole('alert')
  act(() => void vi.advanceTimersByTime(60_000)) // what failed does not go away unseen
  down = false
  await user.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await day(/^Thursday 31 December: Picnic/)).toBeInTheDocument()
  await settle()
  expect(screen.queryByRole('alert')).toBeNull()
  expect(await days()).toEqual([['oompa', '2026-12-31', 'Picnic']])
})
test('both phones wearing the same outfit on one day count as one', async () => {
  const mine = open('#/outfits/Picnic')
  await mine.user.click(await ready('Wear today'))
  await screen.findByRole('button', { name: 'Undo' })
  const [entry] = await mine.backend.listCalendar()
  mine.unmount()
  localStorage.clear()
  const other = open('#/outfits/Picnic')
  await waitFor(() => expect(screen.getByRole('button', { name: 'Wear today' })).toBeEnabled())
  await other.backend.addEntry(entry) // it arrives after this phone last looked
  await other.user.click(screen.getByRole('button', { name: 'Wear today' }))
  await screen.findByRole('button', { name: 'Undo' })
  expect(await other.days()).toHaveLength(1)
})
test('undoing while something else is being saved still works', async () => {
  const slow = later()
  let n = 0
  const { user, days } = open('#/calendar?month=2026-12&day=2026-12-21', { calendar: [on('2026-12-21', 'Picnic'), on('2026-12-21', 'Match day')],
    change: (b) => ({ ...b, removeEntry: async (id) => { if (n++) await slow.wait; await b.removeEntry(id) } }) })
  await user.click(await screen.findByRole('button', { name: 'Remove Picnic' }))
  await screen.findByRole('button', { name: 'Undo' })
  await user.click(screen.getByRole('button', { name: 'Remove Match day' }))
  await user.click(screen.getByRole('button', { name: 'Undo' }))
  slow.go()
  await settle()
  expect((await days()).map((d) => d[2])).toEqual(['Picnic'])
})
test('an undo that fails can be tried again, or a past day would be lost for good', async () => {
  let down = true
  const { user, backend } = open('#/calendar?month=2026-12&day=2026-12-21', { calendar: [on('2026-12-21', null, { itemIds: ['tee'] })],
    change: (b) => ({ ...b, addEntry: async (e) => { if (down) lost(); await b.addEntry(e) } }) })
  await user.click(await screen.findByRole('button', { name: 'Remove Deleted outfit' }))
  await user.click(await screen.findByRole('button', { name: 'Undo' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('It was not put back on Monday 21 December.')
  down = false
  await user.click(screen.getByRole('button', { name: 'Try again' }))
  await waitFor(async () => expect(await backend.listCalendar()).toMatchObject([{ date: '2026-12-21', itemIds: ['tee'] }]))
})
test('a change that is put back leaves the past as it was worn', async () => {
  const { user, backend } = open('#/calendar?month=2026-12&day=2026-12-21', { calendar: [on('2026-12-21', 'Picnic', { itemIds: ['tee'] })] })
  await user.click(await screen.findByRole('button', { name: 'Remove Picnic' }))
  await user.click(await screen.findByRole('button', { name: 'Undo' }))
  await waitFor(async () => expect(await backend.listCalendar()).toMatchObject([{ outfitId: 'Picnic', itemIds: ['tee'] }]))
})
test('a day gets what the outfit surely holds, not an accessory that was never saved', async () => {
  const hat = makeItem({ id: 'hat', name: 'Hat', type: 'hat' }), slow = later()
  const { user, backend } = open('#/outfits/Picnic', { items: [tee, jeans, hat], change: (b) => ({ ...b, saveOutfit: async () => { await slow.wait; return lost() } }) })
  await user.click((await screen.findAllByRole('button', { name: /Hat/ }))[0])
  await user.click(await ready('Wear today'))
  await screen.findByText('Wearing today')
  slow.go()
  await waitFor(async () => expect(await backend.listCalendar()).toMatchObject([{ itemIds: ['jeans', 'tee'] }]))
})
test('a day gets the outfit as the other phone just changed it, and refuses one it deleted', async () => {
  const { user, backend } = open('#/outfits/Picnic')
  await waitFor(() => expect(screen.getByRole('button', { name: 'Wear today' })).toBeEnabled())
  await backend.saveOutfit({ ...picnic, layers: [layer('tee')] })
  await user.click(screen.getByRole('button', { name: 'Wear today' }))
  await user.click(await screen.findByRole('button', { name: 'Undo' }))
  await waitFor(async () => expect(await backend.listCalendar()).toEqual([]))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Wear today' })).toBeEnabled())
  await user.click(screen.getByRole('button', { name: 'Wear today' }))
  await waitFor(async () => expect(await backend.listCalendar()).toMatchObject([{ itemIds: ['tee'] }]))
  await user.click(screen.getByRole('button', { name: 'Plan for a day' }))
  await screen.findByText(/Tap a day for/)
  await settle()
  await backend.updateOutfit('Picnic', { deletedAt: '2026-12-28T08:00:00Z' })
  await user.click(await day(/^Thursday 31 December/))
  expect(await screen.findByRole('alert')).toHaveTextContent('It was deleted on the other phone.')
  expect(await backend.listCalendar()).toHaveLength(1)
})
test('going back from an outfit finds the same day of the same person', async () => {
  const { user } = open('#/calendar', { calendar: [on('2026-12-30', 'Picnic', { owner: 'loompa' })] })
  await user.click(await screen.findByRole('button', { name: 'Loompa' }))
  await user.click(await day(/^Wednesday 30 December: Picnic/))
  await user.click(await screen.findByRole('link', { name: 'Picnic' }))
  await screen.findByRole('button', { name: 'Wear today' })
  act(() => history.back())
  expect(await screen.findByText('Planned for Loompa')).toBeInTheDocument()
})
test('the calendar follows when the other person takes the phone, and the choice stays from tab to tab', async () => {
  const { user } = open('#/calendar')
  const pressed = async () => (await screen.findByRole('group', { name: 'Whose' })).querySelector('[aria-pressed=true]')?.textContent
  await user.click(await screen.findByRole('button', { name: 'Loompa' }))
  await user.click(screen.getByRole('link', { name: 'Stats' }))
  expect(await pressed()).toBe('Loompa')
  await user.click(screen.getByRole('button', { name: 'Oompa' }))
  await user.click(screen.getByRole('button', { name: 'Switch to Loompa' }))
  await waitFor(async () => expect(await pressed()).toBe('Loompa'))
})
test('planning goes on after choosing the other person\'s calendar', async () => {
  const { user, days } = open('#/outfits/Picnic')
  await user.click(await screen.findByRole('button', { name: 'Plan for a day' }))
  await user.click(await screen.findByRole('button', { name: 'Loompa' }))
  expect(await screen.findByText(/Tap a day for/)).toBeInTheDocument()
  await user.click(await day(/^Thursday 31 December/))
  await waitFor(async () => expect(await days()).toEqual([['loompa', '2026-12-31', 'Picnic']]))
})
test('says so when the outfits cannot be loaded', async () => {
  open('#/calendar', { change: (b) => ({ ...b, listOutfits: async () => lost() }) })
  expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load the calendar.")
})
test('a saved day is on the phone too, even when the list does not load again', async () => {
  let n = 0
  const { user } = open('#/outfits/Picnic', { change: (b) => ({ ...b, listCalendar: async () => (n++ ? lost() : b.listCalendar()) }) })
  await user.click(await ready('Wear today'))
  await screen.findByRole('button', { name: 'Undo' })
  expect(JSON.parse(localStorage.getItem('saved-calendar')!).rows).toHaveLength(1)
})

test('choosing outfits to pack keeps the page as it is from the first tap on', async () => {
  const { user } = open('#/calendar/packing')
  await user.click(await screen.findByRole('button', { name: 'Choose outfits' }))
  await user.click(screen.getByRole('button', { name: "Both people's outfits" }))
  await user.click(screen.getByRole('button', { name: 'Match day' }))
  expect(screen.getByRole('button', { name: 'Match day' })).toHaveAttribute('aria-pressed', 'true')
  await user.click(screen.getByRole('button', { name: 'Match day' }))
  expect(screen.getByRole('button', { name: 'Match day' })).toHaveAttribute('aria-pressed', 'false')
})
test('a cleared packing list comes back with Undo after looking elsewhere, but never replaces a newer one', async () => {
  localStorage.setItem('packing-oompa', JSON.stringify({ outfitIds: ['Picnic'], packed: ['tee'] }))
  const { user } = open('#/calendar/packing')
  await user.click(await screen.findByRole('button', { name: 'Start a new list' }))
  await user.click(screen.getByRole('button', { name: 'Loompa' }))
  await user.click(screen.getByRole('button', { name: 'Oompa' }))
  await user.click(screen.getByRole('button', { name: 'Undo' }))
  expect(screen.getByText('1 of 2 packed')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Start a new list' }))
  await user.click(screen.getByRole('button', { name: 'Choose outfits' }))
  await user.click(screen.getByRole('button', { name: 'Picnic' }))
  expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
})

test('taking an outfit off and putting it straight back ends with it there', async () => {
  const slow = later()
  const { user, days } = open('#/calendar?month=2026-12&day=2026-12-30', { calendar: [on('2026-12-30', 'Match day')], change: (b) => ({ ...b, removeEntry: async (id) => { await slow.wait; await b.removeEntry(id) } }) })
  const pick = async () => {
    await user.click(await screen.findByRole('button', { name: /^Add an/ }))
    await user.click(screen.getByRole('button', { name: 'Picnic' }))
    await user.click(await day(/^Wednesday 30 December/))
  }
  await pick()
  await settle()
  await user.click(await screen.findByRole('button', { name: 'Remove Picnic' }))
  await pick()
  slow.go()
  await settle()
  expect((await days()).map((d) => d[2])).toEqual(['Match day', 'Picnic'])
  expect(screen.getByRole('button', { name: 'Remove Picnic' })).toBeInTheDocument()
})
test('a past day waits for an accessory that is still being saved', async () => {
  const hat = makeItem({ id: 'hat', name: 'Hat', type: 'hat' }), slow = later()
  const { user, backend } = open('#/outfits/Picnic', { items: [tee, jeans, hat], change: (b) => ({ ...b, saveOutfit: async (o) => { await slow.wait; return b.saveOutfit(o) } }) })
  await user.click((await screen.findAllByRole('button', { name: /Hat/ }))[0])
  await user.click(screen.getByRole('button', { name: 'Plan for a day' }))
  await user.click(await day(/^Sunday 27 December/))
  await settle()
  slow.go()
  await waitFor(async () => expect((await backend.listCalendar())[0]?.itemIds).toContain('hat'))
})
test('doing it again by hand after a failure takes the message away', async () => {
  let down = true
  const { user } = open('#/outfits/Picnic', { change: (b) => ({ ...b, addEntry: async (e) => { if (down) lost(); await b.addEntry(e) } }) })
  await user.click(await ready('Wear today'))
  await screen.findByRole('alert')
  down = false
  await user.click(screen.getByRole('button', { name: 'Wear today' }))
  await screen.findByRole('button', { name: 'Undo' })
  expect(screen.queryByRole('alert')).toBeNull()
})
test('a list that loads while a day is being saved does not hide it', async () => {
  const slow = later()
  open('#/calendar?month=2026-12&day=2026-12-31', { change: (b) => ({ ...b, addEntry: async (e) => { await slow.wait; await b.addEntry(e) } }) })
  await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(await screen.findByRole('button', { name: 'Picnic' }))
  act(() => void dispatchEvent(new Event('online'))) // everything loads again
  await settle()
  expect(await day(/^Thursday 31 December: Picnic/)).toBeInTheDocument()
  slow.go()
})

const pass = (ms: number) => act(async () => void await vi.advanceTimersByTimeAsync(ms))
test('what was said to have failed never happens after all', async () => {
  let n = 0
  const { user, days } = open('#/outfits/Picnic', { change: (b) => ({ ...b, listOutfits: async () => { if (n++) await new Promise((r) => setTimeout(r, 25_000)); return b.listOutfits() } }) })
  await user.click(await ready('Wear today'))
  await pass(21_000)
  expect(screen.getByRole('alert')).toHaveTextContent('Picnic was not added for Monday 28 December.')
  await pass(10_000)
  expect(await days()).toEqual([])
})
test('a save that lands very late does not bring back what was undone', async () => {
  let n = 0
  const slow = later()
  const { user, days } = open('#/outfits/Picnic', { change: (b) => ({ ...b, addEntry: async (e) => { if (!n++) await slow.wait; await b.addEntry(e) } }) })
  await user.click(await ready('Wear today'))
  await pass(21_000)
  await user.click(screen.getByRole('button', { name: 'Try again' }))
  await pass(100)
  await user.click(screen.getByRole('button', { name: 'Undo' }))
  await pass(100)
  slow.go()
  await pass(100)
  expect(await days()).toEqual([])
  expect(await ready('Wear today')).toBeInTheDocument()
})
test('a save that lands late, with nothing done since, shows up and takes the message away', async () => {
  const slow = later()
  const { user, days } = open('#/outfits/Picnic', { change: (b) => ({ ...b, addEntry: async (e) => { await slow.wait; await b.addEntry(e) } }) })
  await user.click(await ready('Wear today'))
  await pass(21_000)
  expect(screen.getByRole('alert')).toBeInTheDocument()
  slow.go()
  await pass(100)
  expect(await ready('Wearing today')).toBeInTheDocument()
  expect(screen.queryByRole('alert')).toBeNull()
  expect(await days()).toHaveLength(1)
})
test('the demo leaves the real closet\'s saved calendar alone', async () => {
  localStorage.setItem('saved-calendar', JSON.stringify({ version: 1, rows: [] }))
  const { user } = open('#/outfits/Picnic', { change: (b) => ({ ...b, persistent: false }) })
  await user.click(await ready('Wear today'))
  await screen.findByRole('button', { name: 'Undo' })
  expect(JSON.parse(localStorage.getItem('saved-calendar')!).rows).toEqual([])
})
test('the address always says whose day is open, so a reload finds the same person', async () => {
  const { user } = open('#/outfits', { calendar: [on('2026-12-30', 'Picnic', { owner: 'loompa' })] })
  await user.click(await screen.findByRole('button', { name: 'Switch to Loompa' }))
  await user.click(screen.getByRole('link', { name: 'Calendar' }))
  await user.click(await day(/^Wednesday 30 December: Picnic/))
  expect(location.hash).toContain('owner=loompa')
})
test('a slow save says so, and logging out warns that it would be lost', async () => {
  const slow = later()
  const { user } = open('#/calendar', { change: (b) => ({ ...b, addEntry: async (e) => { await slow.wait; await b.addEntry(e) } }) })
  await user.click(await day(/^Wednesday 30 December/))
  await user.click(await screen.findByRole('button', { name: 'Picnic' }))
  await pass(5000)
  expect(screen.getByText('Saving…')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Log out' }))
  expect(await screen.findByText(/The calendar is still being saved/)).toBeInTheDocument()
  expect(screen.queryByText(/unfinished outfit/)).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Stay' }))
  slow.go()
  await pass(100)
  expect(screen.queryByText('Saving…')).toBeNull()
})
test('a saved day stays in sight while the next one is being saved', async () => {
  const slowAdd = later(), slowList = later()
  let adds = 0, hold = false
  const { user } = open('#/calendar', { change: (b) => ({ ...b,
    addEntry: async (e) => { await (adds++ ? slowAdd.wait : new Promise((r) => setTimeout(r, 500))); await b.addEntry(e) },
    listCalendar: async () => { const rows = await b.listCalendar(); if (hold) await slowList.wait; return rows } }) })
  for (const name of [/^Wednesday 30 December/, /^Thursday 31 December/]) {
    await user.click(await day(name))
    await user.click(await screen.findByRole('button', { name: 'Picnic' }))
  }
  hold = true
  act(() => void dispatchEvent(new Event('online')))
  await pass(1000)
  hold = false
  slowList.go()
  await pass(100)
  expect(await day(/^Wednesday 30 December: Picnic/)).toBeInTheDocument()
  slowAdd.go()
})
test('many failures are one message, and one tap tries them all again', async () => {
  let down = true
  const { user, days } = open('#/calendar', { change: (b) => ({ ...b, addEntry: async (e) => { if (down) lost(); await b.addEntry(e) } }) })
  for (const name of [/^Tuesday 29 December/, /^Wednesday 30 December/, /^Thursday 31 December/]) {
    await user.click(await day(name))
    await user.click(await screen.findByRole('button', { name: 'Picnic' }))
  }
  await pass(100)
  expect(screen.getByRole('alert')).toHaveTextContent('3 changes to the calendar were not saved.')
  down = false
  await user.click(screen.getByRole('button', { name: 'Try again' }))
  await pass(100)
  expect(await days()).toHaveLength(3)
  expect(screen.queryByRole('alert')).toBeNull()
})
test('a failure that someone closed does not come back with the next one', async () => {
  const { user } = open('#/calendar', { change: (b) => ({ ...b, addEntry: async () => lost() }) })
  await user.click(await day(/^Wednesday 30 December/))
  await user.click(await screen.findByRole('button', { name: 'Picnic' }))
  await user.click(await screen.findByRole('button', { name: 'Close message' }))
  await user.click(await day(/^Thursday 31 December/))
  await user.click(await screen.findByRole('button', { name: 'Picnic' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Picnic was not added for Thursday 31 December.')
})
test('two outfits on one day keep their places when the list loads again', async () => {
  const { user } = open('#/calendar')
  for (const name of ['Picnic', 'Match day']) {
    await user.click(await day(/^Thursday 31 December/))
    if (name === 'Match day') await user.click(await screen.findByRole('button', { name: 'Add another outfit' }))
    await user.click(await screen.findByRole('button', { name: "Both people's outfits" }))
    await user.click(screen.getByRole('button', { name }))
  }
  await pass(100)
  const ids = [dayId('oompa', '2026-12-31', 'Picnic'), dayId('oompa', '2026-12-31', 'Match day')]
  const inOrder = ids[0] < ids[1] ? 'Picnic, Match day' : 'Match day, Picnic'
  expect((await day(/^Thursday 31 December/)).getAttribute('aria-label')).toBe(`Thursday 31 December: ${inOrder}`)
})

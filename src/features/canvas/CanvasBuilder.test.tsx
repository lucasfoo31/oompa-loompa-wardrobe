import { QueryClient } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { App } from '../../App'
import { memoryBackend } from '../../data/memoryBackend'
import type { Item, Layer, Outfit } from '../../domain/types'
import { makeItem } from '../../test/makeItem'

vi.hoisted(() => Object.defineProperty(navigator, 'maxTouchPoints', { value: 5, configurable: true })) // a phone, so two fingers count

const zip = { top: { x: 0.5, y: 0.1 }, bottom: { x: 0.5, y: 0.9 } }
const tee = makeItem({ id: 'tee', name: 'Tee' }), jeans = makeItem({ id: 'jeans', name: 'Jeans', type: 'bottom', color: 'blue' })
const coat = makeItem({ id: 'coat', name: 'Coat', type: 'jacket', color: 'black', owner: 'loompa', zip })
const shades = makeItem({ id: 'shades', name: 'Shades', type: 'sunglasses', color: 'black', width: 900, height: 300 })
const layer = (itemId: string, patch: Partial<Layer> = {}): Layer => ({ itemId, x: 500, y: 600, width: 400, rotation: 0, z: 0, open: 0, ...patch })
const saved = (layers: Layer[], patch: Partial<Outfit> = {}): Outfit => ({
  id: 'o', owner: 'loompa', name: 'Sunday', note: null, seasons: ['spring'], favorite: false, createdAt: '2026-12-01T00:00:00Z', deletedAt: null, layers, ...patch,
})

function open(at = '#/canvas', { items = [tee, jeans, coat, shades] as Item[], outfits = [] as Outfit[], backend = memoryBackend({ items, outfits, persistent: true }) } = {}) {
  localStorage.setItem('defaultProfile', 'oompa')
  location.hash = at
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const view = render(<App backend={backend} processing={false} queries={queries} />)
  return { backend, user: userEvent.setup(), refetch: () => act(() => queries.invalidateQueries()), ...view }
}
beforeEach(() => {
  // The canvas is 500 by 625 on the screen, so one pixel is two units. jsdom has no layout, drawing or pointer capture.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 500, 625))
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(400)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  Object.assign(Element.prototype, { setPointerCapture() {}, releasePointerCapture() {}, hasPointerCapture: () => false })
})
afterEach(() => vi.restoreAllMocks())

const canvas = () => screen.getByRole('group', { name: 'Outfit' })
const drawn = () => [...document.querySelectorAll<HTMLElement>('.canvas [data-part="front"]')]
const pieces = () => drawn().map((el) => el.dataset.item)
const style = (id: string) => drawn().find((el) => el.dataset.item === id)!.style
const x = (id: string) => parseFloat(style(id).left) * 10
const y = (id: string) => parseFloat(style(id).top) * 12.5
const width = (id: string) => parseFloat(style(id).width) * 10
const choose = (name: string) => fireEvent.click(within(canvas()).getByRole('button', { name }))
const point = (pointerId: number, clientX: number, clientY: number) => ({ pointerId, clientX, clientY, buttons: 1, isPrimary: pointerId === 1, pointerType: 'touch' })
function drag(el: Element, from: [number, number], ...to: [number, number][]) {
  fireEvent.pointerDown(el, point(1, ...from))
  for (const p of to) fireEvent.pointerMove(el, point(1, ...p))
  fireEvent.pointerUp(el, { ...point(1, ...to.at(-1)!), buttons: 0 })
}
const press = (user: ReturnType<typeof userEvent.setup>, name: string) => user.click(screen.getByRole('button', { name }))
const add = async (user: ReturnType<typeof userEvent.setup>, name: string) => user.click(await screen.findByRole('button', { name: `Add ${name}` }))

test('tapping clothes puts them on the canvas, and tapping them again does not add them twice', async () => {
  const { user } = open()
  await add(user, 'Tee')
  await add(user, 'Jeans')
  expect(pieces()).toEqual(['jeans', 'tee'])
  await user.click(screen.getByRole('button', { name: 'Choose Tee on the canvas' }))
  expect(pieces()).toHaveLength(2)
  expect(screen.getByRole('button', { name: 'Bigger' })).toBeInTheDocument()
})
test('dragging a piece moves it by as much as the finger, and one undo puts it back', async () => {
  const { user } = open('#/canvas/o', { outfits: [saved([layer('tee')])] })
  await waitFor(() => expect(pieces()).toEqual(['tee']))
  drag(canvas(), [250, 300], [260, 300], [300, 300], [350, 250])
  expect([x('tee'), y('tee')]).toEqual([700, 500])
  drag(canvas(), [350, 250], [-900, 250])
  expect(x('tee')).toBe(0)
  await press(user, 'Undo')
  expect([x('tee'), y('tee')]).toEqual([700, 500])
  await press(user, 'Undo')
  expect([x('tee'), y('tee')]).toEqual([500, 600])
  expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled()
})
test('two fingers resize and turn a piece without it jumping, and lifting one finger does not move it', async () => {
  open('#/canvas/o', { outfits: [saved([layer('tee')])] })
  await waitFor(() => expect(pieces()).toEqual(['tee']))
  const el = canvas()
  fireEvent.pointerDown(el, point(1, 200, 300))
  fireEvent.pointerDown(el, point(2, 300, 300))
  fireEvent.pointerMove(el, point(2, 350, 300))
  fireEvent.pointerMove(el, point(1, 150, 300))
  expect(width('tee')).toBeCloseTo(800)
  expect(x('tee')).toBeCloseTo(500)
  fireEvent.pointerUp(el, { ...point(2, 350, 300), buttons: 0 })
  fireEvent.pointerMove(el, point(1, 20, 20))
  fireEvent.pointerUp(el, { ...point(1, 20, 20), buttons: 0 })
  expect(x('tee')).toBeCloseTo(500)
  expect(width('tee')).toBeCloseTo(800)
})
test('every gesture has a button: size, turn, order, place and remove', async () => {
  const { user } = open('#/canvas/o', { outfits: [saved([layer('tee'), layer('jeans', { z: 1 })])] })
  await waitFor(() => expect(pieces()).toEqual(['tee', 'jeans']))
  choose('Tee')
  await press(user, 'Bigger')
  expect(width('tee')).toBeGreaterThan(400)
  await press(user, 'Smaller')
  expect(width('tee')).toBeCloseTo(400)
  await press(user, 'Turn right')
  expect(style('tee').transform).toContain('rotate(15deg)')
  await press(user, 'Turn left')
  await press(user, 'Turn left')
  expect(style('tee').transform).toContain('rotate(-15deg)')
  expect(screen.getByRole('button', { name: 'Send behind' })).toBeDisabled()
  await press(user, 'Bring in front')
  expect(pieces()).toEqual(['jeans', 'tee'])
  expect(screen.getByRole('button', { name: 'Bring in front' })).toBeDisabled()
  await press(user, 'Send behind')
  expect(pieces()).toEqual(['tee', 'jeans'])
  await press(user, 'Move right')
  await press(user, 'Move down')
  expect(x('tee')).toBeGreaterThan(500)
  expect(y('tee')).toBeGreaterThan(600)
  await press(user, 'Remove')
  expect(pieces()).toEqual(['jeans'])
  await press(user, 'Undo')
  expect(pieces()).toEqual(['tee', 'jeans'])
})
test('pulling the zip opens the jacket and never moves it, and is one undo', async () => {
  const { user } = open('#/canvas/o', { outfits: [saved([layer('coat')])] })
  const pull = await screen.findByRole('slider', { name: 'Zip' })
  drag(pull, [250, 150], [250, 200], [310, 310])
  expect(Number(pull.getAttribute('aria-valuenow'))).toBeGreaterThan(30)
  expect([x('coat'), y('coat')]).toEqual([500, 600])
  await press(user, 'Undo')
  expect(pull).toHaveAttribute('aria-valuenow', '0')
  drag(canvas(), [250, 300], [270, 300])
  expect(x('coat')).toBe(540)
  expect(pull).toHaveAttribute('aria-valuenow', '0')
})
test('the clothes under the canvas can be filtered by closet, type and color', async () => {
  const { user } = open()
  const offered = () => screen.queryAllByRole('button', { name: /^Add / }).map((b) => b.getAttribute('aria-label')!.slice(4)).sort()
  await waitFor(() => expect(offered()).toEqual(['Jeans', 'Shades', 'Tee']))
  await press(user, 'Both closets')
  expect(offered()).toEqual(['Coat', 'Jeans', 'Shades', 'Tee'])
  await user.selectOptions(screen.getByLabelText('Color'), 'black')
  expect(offered()).toEqual(['Coat', 'Shades'])
  await press(user, 'Accessories')
  expect(offered()).toEqual(['Shades'])
})
test('deleted clothes are not offered, but an outfit still shows them', async () => {
  const deletedAt = '2026-12-20T00:00:00Z'
  open('#/canvas/o', { items: [{ ...tee, deletedAt }, jeans], outfits: [saved([layer('tee')])] })
  await waitFor(() => expect(pieces()).toEqual(['tee']))
  expect(screen.getByRole('button', { name: 'Add Jeans' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /tee on the canvas|Add Tee/i })).toBeNull()
})
test('unsaved work is still there after the app was closed', async () => {
  const first = open()
  await add(first.user, 'Tee')
  first.unmount()
  const { user } = open('#/canvas', { backend: first.backend })
  await waitFor(() => expect(pieces()).toEqual(['tee']))
  await press(user, 'Start over')
  expect(pieces()).toEqual([])
  await press(user, 'Undo')
  expect(pieces()).toEqual(['tee'])
})
test('saving needs a season, and then the outfit belongs to whoever is using the app', async () => {
  const { user, backend } = open()
  await add(user, 'Tee')
  await press(user, 'Save')
  const sheet = within(await screen.findByRole('dialog'))
  await user.type(sheet.getByLabelText('Name (optional)'), ' Picnic ')
  await user.click(sheet.getByRole('button', { name: 'Save outfit' }))
  expect(await sheet.findByRole('alert')).toHaveTextContent('Pick at least one season.')
  await user.click(sheet.getByRole('button', { name: 'Summer' }))
  await user.click(sheet.getByRole('button', { name: 'Spring' }))
  expect(sheet.queryByRole('alert')).toBeNull()
  await user.click(sheet.getByRole('button', { name: 'Favorite' }))
  await user.click(sheet.getByRole('button', { name: 'Save outfit' }))
  await waitFor(async () => expect(await backend.listOutfits()).toMatchObject([
    { owner: 'oompa', name: 'Picnic', note: null, seasons: ['summer', 'spring'], favorite: true, layers: [{ itemId: 'tee' }] },
  ]))
  await waitFor(() => expect(localStorage.getItem('draft-new')).toBeNull())
})
test('a failed save says so and keeps everything on screen', async () => {
  const backend = memoryBackend({ items: [tee], persistent: true })
  const save = backend.saveOutfit
  backend.saveOutfit = async () => { throw new TypeError('Failed to fetch') }
  const { user } = open('#/canvas', { backend })
  await add(user, 'Tee')
  await press(user, 'Save')
  const sheet = within(await screen.findByRole('dialog'))
  await user.type(sheet.getByLabelText('Note (optional)'), 'With socks')
  await user.click(sheet.getByRole('button', { name: 'Winter' }))
  await user.click(sheet.getByRole('button', { name: 'Save outfit' }))
  expect(await sheet.findByRole('alert')).toHaveTextContent("That didn't save. Try again.")
  expect(sheet.getByLabelText('Note (optional)')).toHaveValue('With socks')
  expect(pieces()).toEqual(['tee'])
  backend.saveOutfit = save
  await user.click(sheet.getByRole('button', { name: 'Save outfit' }))
  await waitFor(async () => expect(await backend.listOutfits()).toMatchObject([{ note: 'With socks', seasons: ['winter'] }]))
})
test('an outfit changed or removed on the other phone while it is open keeps this work and saves it', async () => {
  const { user, backend, refetch } = open('#/canvas/o', { outfits: [saved([layer('tee')])] })
  await add(user, 'Jeans')
  await backend.updateOutfit('o', { deletedAt: '2026-12-26T00:00:00Z' })
  await refetch()
  expect(pieces().sort()).toEqual(['jeans', 'tee'])
  backend.listOutfits = async () => []
  await refetch()
  expect(pieces().sort()).toEqual(['jeans', 'tee'])
  await press(user, 'Save')
  await user.click(await screen.findByRole('button', { name: 'Save outfit' }))
  await waitFor(() => expect(localStorage.getItem('draft-o')).toBeNull())
})
test('editing keeps the owner, and saving brings back an outfit deleted on the other phone', async () => {
  const { user, backend } = open('#/canvas/o', { outfits: [saved([layer('tee')])] })
  await add(user, 'Jeans')
  await backend.updateOutfit('o', { deletedAt: '2026-12-26T00:00:00Z' })
  await press(user, 'Save')
  await user.click(await screen.findByRole('button', { name: 'Save outfit' }))
  await waitFor(async () => expect(await backend.listOutfits()).toMatchObject([{ id: 'o', owner: 'loompa', name: 'Sunday', deletedAt: null, layers: [{}, {}] }]))
})
test('an outfit that is gone says so instead of crashing', async () => {
  open('#/canvas/missing')
  expect(await screen.findByText('This outfit is gone.')).toBeInTheDocument()
})
test('without a connection clothes can be arranged but not saved', async () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  const { user } = open()
  await add(user, 'Tee')
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  expect(screen.getByText("You're offline. You can browse, but not save.")).toBeInTheDocument()
})
test('the filters are still set after changing a piece', async () => {
  const { user } = open()
  await add(user, 'Tee')
  await press(user, 'Both closets')
  choose('Tee')
  expect(screen.queryByRole('button', { name: 'Both closets' })).toBeNull()
  await press(user, 'Done')
  expect(screen.getByRole('button', { name: 'Both closets' })).toHaveAttribute('aria-pressed', 'true')
})

/** A connection that answers only when told to. */
function slowSave(backend: ReturnType<typeof memoryBackend>) {
  const save = backend.saveOutfit
  let answer = () => {}
  backend.saveOutfit = async (o) => { await new Promise<void>((go) => (answer = go)); return save(o) }
  return () => act(async () => { answer(); await new Promise((r) => setTimeout(r, 20)) })
}
test('a piece added while a slow save runs is not lost, and the screen stays', async () => {
  const { user, backend } = open()
  const answer = slowSave(backend)
  await add(user, 'Tee')
  await press(user, 'Save')
  await user.click(await screen.findByRole('button', { name: 'Summer' }))
  await user.click(screen.getByRole('button', { name: 'Save outfit' }))
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }))
  expect(screen.getByText('Saving…')).toBeInTheDocument()
  await add(user, 'Jeans')
  await answer()
  expect(await screen.findByText('Saved, but without your last changes. Save again to keep them.')).toBeInTheDocument()
  expect(location.hash).toBe('#/canvas')
  expect(pieces()).toEqual(['jeans', 'tee'])
  expect(localStorage.getItem('draft-new')).toContain('jeans')
  await press(user, 'Save')
  await user.click(screen.getByRole('button', { name: 'Save outfit' }))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled())
  await answer()
  await waitFor(() => expect(location.hash).toMatch('#/outfits/'))
  expect(await backend.listOutfits()).toMatchObject([{ layers: [{ itemId: 'jeans' }, { itemId: 'tee' }] }])
  expect(localStorage.getItem('draft-new')).toBeNull()
})
test('a save that ends after leaving the canvas does not pull the person back', async () => {
  const { user, backend } = open()
  const answer = slowSave(backend)
  await add(user, 'Tee')
  await press(user, 'Save')
  await user.click(await screen.findByRole('button', { name: 'Summer' }))
  await user.click(screen.getByRole('button', { name: 'Save outfit' }))
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }))
  await user.click(screen.getByRole('link', { name: 'Close' }))
  await answer()
  expect(location.hash).toBe('#/create')
  expect(localStorage.getItem('draft-new')).toBeNull()
  expect(await backend.listOutfits()).toHaveLength(1)
})
test('a save that fails after the sheet was closed still says so', async () => {
  const { user, backend } = open()
  let fail = () => {}
  backend.saveOutfit = () => new Promise((_, no) => (fail = () => no(new TypeError('Failed to fetch'))))
  await add(user, 'Tee')
  await press(user, 'Save')
  await user.click(await screen.findByRole('button', { name: 'Summer' }))
  await user.click(screen.getByRole('button', { name: 'Save outfit' }))
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }))
  await waitFor(() => { fail(); expect(screen.getByRole('alert')).toHaveTextContent("That didn't save. Try again.") })
})

const theirs = { name: 'Their name', layers: [layer('tee'), layer('coat', { z: 1 })] }
test('while nothing was changed here, the newer outfit of the other phone is taken over', async () => {
  const { user, backend, refetch } = open('#/canvas/o', { outfits: [saved([layer('tee')])] })
  await waitFor(() => expect(pieces()).toEqual(['tee']))
  await backend.saveOutfit({ ...saved([]), ...theirs })
  await refetch()
  await waitFor(() => expect(pieces()).toEqual(['tee', 'coat']))
  await add(user, 'Jeans')
  await press(user, 'Save')
  expect(screen.getByLabelText('Name (optional)')).toHaveValue('Their name')
  await user.click(screen.getByRole('button', { name: 'Save outfit' }))
  await waitFor(async () => expect((await backend.listOutfits())[0]).toMatchObject({ name: 'Their name', layers: [{}, {}, {}] }))
})
async function bothChanged() {
  const view = open('#/canvas/o', { outfits: [saved([layer('tee')])] })
  await add(view.user, 'Jeans')
  await view.backend.saveOutfit({ ...saved([]), ...theirs }) // this phone does not know yet
  await press(view.user, 'Save')
  await view.user.click(await screen.findByRole('button', { name: 'Save outfit' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('This outfit was changed on the other phone.')
  expect((await view.backend.listOutfits())[0]).toMatchObject(theirs)
  return view
}
test('when both phones changed an outfit, mine can be kept', async () => {
  const { user, backend } = await bothChanged()
  await press(user, 'Keep mine')
  await waitFor(async () => expect((await backend.listOutfits())[0]).toMatchObject({ name: 'Sunday', layers: [{ itemId: 'jeans' }, { itemId: 'tee' }] }))
  await waitFor(() => expect(localStorage.getItem('draft-o')).toBeNull())
})
test('when both phones changed an outfit, theirs can be used, and that can be undone', async () => {
  const { user, backend } = await bothChanged()
  await press(user, 'Use theirs')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(pieces()).toEqual(['tee', 'coat'])
  expect((await backend.listOutfits())[0]).toMatchObject(theirs)
  await press(user, 'Undo')
  expect(pieces()).toEqual(['jeans', 'tee'])
})
test('a change made on the other phone while the app was closed is noticed too', async () => {
  const first = open('#/canvas/o', { outfits: [saved([layer('tee')])] })
  await add(first.user, 'Jeans')
  first.unmount()
  await first.backend.saveOutfit({ ...saved([]), ...theirs })
  const { user } = open('#/canvas/o', { backend: first.backend })
  await waitFor(() => expect(pieces()).toEqual(['jeans', 'tee']))
  await press(user, 'Save')
  await user.click(await screen.findByRole('button', { name: 'Save outfit' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('This outfit was changed on the other phone.')
})

test('turning two fingers turns the piece, by the turn without the first small twist', async () => {
  open('#/canvas/o', { outfits: [saved([layer('tee')])] })
  await waitFor(() => expect(pieces()).toEqual(['tee']))
  const el = canvas()
  const around = (degrees: number, r = 50) => [250 + r * Math.cos((degrees * Math.PI) / 180), 300 + r * Math.sin((degrees * Math.PI) / 180)] as const
  fireEvent.pointerDown(el, point(1, ...around(180)))
  fireEvent.pointerDown(el, point(2, ...around(0)))
  for (const turn of [10, 25, 38]) {
    fireEvent.pointerMove(el, point(2, ...around(turn)))
    fireEvent.pointerMove(el, point(1, ...around(180 + turn)))
  }
  const [, degrees] = style('tee').transform.match(/rotate\((.*)deg\)/)!
  expect(Number(degrees)).toBeCloseTo(30, 0)
  expect(width('tee')).toBeCloseTo(400, 0)
})
test('a resize stays when only the second finger moved and is lifted first', async () => {
  const { user } = open('#/canvas/o', { outfits: [saved([layer('tee')])] })
  await waitFor(() => expect(pieces()).toEqual(['tee']))
  const el = canvas()
  fireEvent.pointerDown(el, point(1, 200, 300))
  fireEvent.pointerMove(el, point(1, 210, 300)) // the first finger had started to drag
  fireEvent.pointerDown(el, point(2, 310, 300))
  fireEvent.pointerMove(el, point(2, 410, 300))
  const [size, place] = [width('tee'), x('tee')]
  expect(size).toBeCloseTo(800)
  fireEvent.pointerUp(el, { ...point(2, 410, 300), buttons: 0 })
  fireEvent.pointerMove(el, point(1, 211, 300))
  fireEvent.pointerMove(el, point(1, 60, 60)) // the finger that stays down does nothing
  fireEvent.pointerUp(el, { ...point(1, 60, 60), buttons: 0 })
  expect([width('tee'), x('tee')]).toEqual([size, place])
  drag(el, [250, 300], [300, 300]) // and the next drag works again
  expect(x('tee')).toBeCloseTo(place + 100)
  await press(user, 'Undo')
  expect([width('tee'), x('tee')]).toEqual([size, place])
})
test('dragging a piece keeps the clothes in reach, and only a tap opens the buttons', async () => {
  open('#/canvas/o', { outfits: [saved([layer('tee')])] })
  await waitFor(() => expect(pieces()).toEqual(['tee']))
  drag(canvas(), [250, 300], [300, 300])
  expect(screen.getByRole('button', { name: 'Add Jeans' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Bigger' })).toBeNull()
  drag(canvas(), [300, 300], [300, 300])
  expect(screen.getByRole('button', { name: 'Bigger' })).toBeInTheDocument()
})
test('after Done the piece has the focus, and after Remove the clothes do', async () => {
  const { user } = open('#/canvas/o', { outfits: [saved([layer('tee')])] })
  await waitFor(() => expect(pieces()).toEqual(['tee']))
  choose('Tee')
  await press(user, 'Done')
  expect(within(canvas()).getByRole('button', { name: 'Tee' })).toHaveFocus()
  choose('Tee')
  await press(user, 'Remove')
  expect(screen.getByRole('button', { name: 'Add Tee' })).toHaveFocus()
})

/** Answers like the real database: numbers are rounded, layers carry their outfit's id, and the clothes list is slower. */
function likeTheDatabase(items: Item[], outfits: Outfit[]) {
  const backend = memoryBackend({ items, outfits, persistent: true })
  const { listItems, listOutfits, saveOutfit } = backend
  let slow = 0
  backend.saveOutfit = (o) => {
    slow = 80
    return saveOutfit({ ...o, layers: o.layers.map((l) => ({ ...l, x: Math.fround(l.x), y: Math.fround(l.y), width: Math.fround(l.width), rotation: Math.fround(l.rotation), outfitId: o.id })) })
  }
  backend.listOutfits = async () => (await listOutfits()).map((o) => ({ ...o, note: o.note?.trim() ?? null }))
  backend.listItems = async () => { await new Promise((r) => setTimeout(r, slow)); return listItems() }
  return backend
}
test('the own save coming back from the database is not taken for a change', async () => {
  const { user } = open('#/canvas/o', { backend: likeTheDatabase([tee, jeans], [saved([layer('tee', { width: 333.333333333 })])]) })
  await waitFor(() => expect(pieces()).toEqual(['tee']))
  choose('Tee')
  await press(user, 'Bigger')
  await press(user, 'Turn right')
  await press(user, 'Done')
  await press(user, 'Save')
  await user.type(screen.getByLabelText('Name (optional)'), ' best ')
  await user.click(screen.getByRole('button', { name: 'Save outfit' }))
  for (let i = 0; i < 15; i++) {
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByText(/without your last changes/)).toBeNull()
  }
  expect(location.hash).toBe('#/outfits/o')
})
test('after "Use theirs", Undo brings mine back even when the lists were refreshed since', async () => {
  const { user, backend, refetch } = await bothChanged()
  await press(user, 'Use theirs')
  await refetch()
  await backend.saveOutfit({ ...saved([]), ...theirs, name: 'Newer still' })
  await refetch()
  await waitFor(() => expect(pieces()).toEqual(['tee', 'coat']))
  await press(user, 'Undo')
  expect(pieces()).toEqual(['jeans', 'tee'])
})
test('a newer outfit with a piece this phone has not heard of yet is taken over, and shows it when it arrives', async () => {
  const { backend, refetch } = open('#/canvas/o', { outfits: [saved([layer('tee')])] })
  await waitFor(() => expect(pieces()).toEqual(['tee']))
  const all = await backend.listItems()
  backend.listItems = async () => all.filter((i) => i.id !== 'coat')
  await refetch()
  await backend.saveOutfit({ ...saved([]), layers: [layer('tee'), layer('coat', { z: 1 })] })
  await refetch()
  backend.listItems = async () => all
  await refetch()
  await waitFor(() => expect(pieces()).toEqual(['tee', 'coat']))
})
test('a new outfit that was saved once asks too when the other phone changed it since', async () => {
  const { user, backend } = open()
  const answer = slowSave(backend)
  await add(user, 'Tee')
  await press(user, 'Save')
  await user.click(await screen.findByRole('button', { name: 'Summer' }))
  await user.click(screen.getByRole('button', { name: 'Save outfit' }))
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }))
  await add(user, 'Jeans')
  await answer()
  await screen.findByText(/without your last changes/)
  const [first] = await backend.listOutfits()
  const other = backend.saveOutfit({ ...first, name: 'Theirs' })
  await answer()
  await other
  await press(user, 'Save')
  await user.click(screen.getByRole('button', { name: 'Save outfit' }))
  expect(await screen.findByText('This outfit was changed on the other phone.')).toBeInTheDocument()
  await press(user, 'Use theirs')
  expect(pieces()).toEqual(['tee'])
})
test('the question says when the other phone deleted the outfit', async () => {
  const { user, backend } = open('#/canvas/o', { outfits: [saved([layer('tee')])] })
  await add(user, 'Jeans')
  await backend.saveOutfit({ ...saved([]), ...theirs })
  await backend.updateOutfit('o', { deletedAt: '2026-12-26T00:00:00Z' })
  await press(user, 'Save')
  await user.click(await screen.findByRole('button', { name: 'Save outfit' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('This outfit was changed and deleted on the other phone. Keeping yours brings it back.')
})
test('something changed in the sheet while it saves is pointed out afterwards', async () => {
  const { user, backend } = open()
  const answer = slowSave(backend)
  await add(user, 'Tee')
  await press(user, 'Save')
  await user.click(await screen.findByRole('button', { name: 'Summer' }))
  await user.click(screen.getByRole('button', { name: 'Save outfit' }))
  await user.type(screen.getByLabelText('Name (optional)'), 'Late')
  await answer()
  expect(await within(screen.getByRole('dialog')).findByText('Saved, but without your last changes. Save again to keep them.')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Save outfit' }))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled())
  await answer()
  await waitFor(() => expect(location.hash).toMatch('#/outfits/'))
  expect(await backend.listOutfits()).toMatchObject([{ name: 'Late' }])
})

test('Tidy up lays the pieces out again, keeps the zip as it is, and can be undone', async () => {
  const mess = [layer('tee', { x: 200, y: 900, rotation: 40 }), layer('jeans', { x: 800, y: 200, z: 1 }), layer('coat', { z: 2, open: 0.8 })]
  const { user } = open('#/canvas/o', { outfits: [saved(mess)] })
  await waitFor(() => expect(pieces()).toHaveLength(3))
  await press(user, 'Tidy up')
  expect(x('tee')).toBe(x('jeans'))
  expect(y('tee')).toBeLessThan(y('jeans'))
  expect(style('tee').transform).toContain('rotate(0deg)')
  expect(screen.getByRole('slider', { name: 'Zip' })).toHaveAttribute('aria-valuenow', '80')
  expect(screen.getByRole('button', { name: 'Tidy up' })).toBeDisabled()
  await press(user, 'Undo')
  expect([x('tee'), y('tee'), x('jeans')]).toEqual([200, 900, 800])
  expect(screen.getByRole('button', { name: 'Tidy up' })).toBeEnabled()
})
test('opening an outfit never rearranges it, and an empty canvas has nothing to tidy', async () => {
  const { unmount } = open('#/canvas/o', { outfits: [saved([layer('tee', { x: 222 })])] })
  await waitFor(() => expect(x('tee')).toBe(222))
  unmount()
  open()
  expect(await screen.findByRole('button', { name: 'Tidy up' })).toBeDisabled()
})

test('starting over on a new canvas that was saved once begins another outfit', async () => {
  const { user, backend } = open()
  const save = backend.saveOutfit
  let answer = () => {}
  backend.saveOutfit = async (o) => { await new Promise<void>((go) => (answer = go)); return save(o) }
  await add(user, 'Tee')
  await press(user, 'Save')
  await user.click(await screen.findByRole('button', { name: 'Autumn' }))
  await press(user, 'Save outfit')
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }))
  await add(user, 'Jeans')
  await waitFor(async () => { answer(); expect(await backend.listOutfits()).toHaveLength(1) })
  await screen.findByText(/^Saved, but without your last changes/)
  backend.saveOutfit = save
  await press(user, 'Start over')
  expect(pieces()).toEqual([])
  await add(user, 'Shades')
  await press(user, 'Save')
  await user.click(await screen.findByRole('button', { name: 'Winter' }))
  await press(user, 'Save outfit')
  await waitFor(async () => expect(await backend.listOutfits()).toHaveLength(2))
  expect((await backend.listOutfits()).map((o) => o.layers.map((l) => l.itemId).join()).sort()).toEqual(['shades', 'tee'])
})

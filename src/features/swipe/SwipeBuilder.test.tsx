import { QueryClient } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { App } from '../../App'
import { memoryBackend } from '../../data/memoryBackend'
import { placeCombo } from '../../domain/placement'
import type { Item } from '../../domain/types'
import { makeItem } from '../../test/makeItem'
import { LONG, SHORT } from '../../test/sleeves'
import { NO_PICKS } from './combo'

const tee = makeItem({ id: 'tee', name: 'Tee', createdAt: '2026-12-05T00:00:00Z' }), polo = makeItem({ id: 'polo', name: 'Polo', createdAt: '2026-12-04T00:00:00Z' })
const dress = makeItem({ id: 'dress', name: 'Red dress', type: 'dress' }), jeans = makeItem({ id: 'jeans', name: 'Jeans', type: 'bottom' })
const coat = makeItem({ id: 'coat', name: 'Coat', type: 'jacket', owner: 'loompa' })
const closet = [tee, polo, dress, jeans, coat]

function open({ items = closet as Item[], backend = memoryBackend({ items, persistent: true }), staleTime = 0 } = {}) {
  localStorage.setItem('defaultProfile', 'oompa')
  location.hash = '#/create'
  const view = render(<App backend={backend} processing={false} queries={new QueryClient({ defaultOptions: { queries: { retry: false, staleTime } } })} />)
  return { backend, user: userEvent.setup(), ...view }
}
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  // jsdom has no layout: each piece in a row is 200 pixels further on.
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(400)
  vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockImplementation(function (this: Element) { return 400 + 200 * (this.children.length - 1) })
  Element.prototype.scrollTo = function (this: Element, to: ScrollToOptions) { this.scrollLeft = to.left! } as never
})
afterEach(() => vi.restoreAllMocks())

const empty = { id: 'x', name: '', note: '', seasons: [], favorite: false, layers: [] as object[] }
const unfinished = JSON.stringify({ start: empty, draft: { ...empty, layers: [{ itemId: 'coat', x: 500, y: 500, width: 300, rotation: 0, z: 0, open: 0 }] } })
const row = (name: string) => screen.findByRole('group', { name })
const strip = async (name: string) => (await row(name)).querySelector('.looks')!
async function swipe(name: string, to: number) {
  const el = await strip(name)
  fireEvent.pointerDown(el)
  el.scrollLeft = to * 200
  fireEvent.scroll(el)
}
const look = () => [...document.querySelectorAll<HTMLElement>('.look [data-part="front"]')].map((el) => el.dataset.item).sort()
const chosen = async (name: string) => within(await row(name)).getByRole('button', { pressed: true }).getAttribute('aria-label')

test('there are five rows, each starting with nothing chosen', async () => {
  open()
  await row('Shoes')
  expect([...document.querySelectorAll('.look-row')].map((el) => el.getAttribute('aria-label'))).toEqual(['Top or dress', 'Bottoms', 'Shoes', 'Jumper or open shirt', 'Jacket'])
  expect(screen.getByText('Your outfit appears here')).toBeInTheDocument()
  for (const name of ['Top or dress', 'Bottoms']) expect(await chosen(name)).toBe('None')
  expect(look()).toEqual([])
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
})
test('swiping a row changes the outfit that is shown above it', async () => {
  open()
  await swipe('Top or dress', 1)
  expect(await chosen('Top or dress')).toBe('Tee')
  expect(screen.queryByText('Your outfit appears here')).toBeNull()
  await swipe('Bottoms', 1)
  expect(look()).toEqual(['jeans', 'tee'])
  await swipe('Top or dress', 2)
  expect(look()).toEqual(['jeans', 'polo'])
  await swipe('Top or dress', 0)
  expect(look()).toEqual(['jeans'])
})
test('tapping a piece at the side brings it to the middle, without passing through others', async () => {
  const { user } = open()
  await user.click(within(await row('Top or dress')).getByRole('button', { name: 'Polo' }))
  expect((await strip('Top or dress')).scrollLeft).toBe(400)
  const el = await strip('Top or dress')
  el.scrollLeft = 200
  fireEvent.scroll(el) // still on its way
  expect(look()).toEqual(['polo'])
})
test('a dress turns the bottoms off, and a top brings the same bottoms back', async () => {
  open()
  await swipe('Bottoms', 1)
  await swipe('Top or dress', 3)
  expect(look()).toEqual(['dress'])
  expect(await row('Bottoms')).toHaveTextContent('Not with a dress')
  await swipe('Top or dress', 1)
  expect(look()).toEqual(['jeans', 'tee'])
})
test('shows my clothes, theirs or both, and keeps what was chosen', async () => {
  const { user } = open()
  await swipe('Top or dress', 1)
  expect(await row('Jacket')).toHaveTextContent('No jackets yet')
  await user.click(screen.getByRole('button', { name: 'Theirs' }))
  await swipe('Jacket', 1)
  expect(look()).toEqual(['coat', 'tee'])
  expect(await chosen('Top or dress')).toBe('Tee')
  await user.click(screen.getByRole('button', { name: 'Both' }))
  expect(look()).toEqual(['coat', 'tee'])
})
test('an empty row says so', async () => {
  open()
  expect(await row('Shoes')).toHaveTextContent('No shoes yet')
  expect(await row('Jumper or open shirt')).toHaveTextContent('No jumpers yet')
})
test('Fine-tune opens the canvas with the same clothes in the same places, and saving there ends both', async () => {
  const { user, backend } = open()
  await swipe('Top or dress', 1)
  await swipe('Bottoms', 1)
  const { draft: { id } } = JSON.parse(localStorage.getItem('draft-swipe')!)
  await user.click(screen.getByRole('button', { name: 'Fine-tune' }))
  await screen.findByRole('heading', { name: 'New outfit' })
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await user.click(await screen.findByRole('button', { name: 'Autumn' }))
  await user.click(screen.getByRole('button', { name: 'Save outfit' }))
  await waitFor(async () => expect((await backend.listOutfits())[0]?.layers).toEqual(placeCombo({ top: tee, bottom: jeans })))
  expect((await backend.listOutfits())[0].id).not.toBe(id) // or saving the rows later would replace this outfit
  await waitFor(() => expect(Object.keys(localStorage).filter((k) => k.startsWith('draft-'))).toEqual([]))
})
test('an unfinished canvas is offered again, and is never replaced without asking', async () => {
  localStorage.setItem('draft-new', unfinished)
  const { user } = open()
  expect(await screen.findByRole('link', { name: 'Continue your unfinished outfit' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Start from a blank canvas' }))
  const ask = within(await screen.findByRole('dialog'))
  await user.click(ask.getByRole('button', { name: 'Close' }))
  expect(localStorage.getItem('draft-new')).not.toBeNull()
  await user.click(screen.getByRole('button', { name: 'Start from a blank canvas' }))
  await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Start a new one' }))
  await screen.findByRole('heading', { name: 'New outfit' })
  expect(document.querySelectorAll('.canvas [data-item]')).toHaveLength(0)
})
test('saves straight from the rows with the same save sheet', async () => {
  const { user, backend } = open()
  await swipe('Top or dress', 3)
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await user.click(await screen.findByRole('button', { name: 'Save outfit' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Pick at least one season.')
  await user.click(screen.getByRole('button', { name: 'Summer' }))
  await user.click(screen.getByRole('button', { name: 'Save outfit' }))
  await waitFor(async () => expect(await backend.listOutfits()).toMatchObject([{ owner: 'oompa', seasons: ['summer'], layers: [{ itemId: 'dress' }] }]))
  await waitFor(() => expect(localStorage.getItem('draft-swipe')).toBeNull())
})
test('what was chosen is still there after the app was closed, and starting over can be undone', async () => {
  const first = open()
  await swipe('Top or dress', 2)
  first.unmount()
  const { user } = open({ backend: first.backend })
  await waitFor(() => expect(look()).toEqual(['polo']))
  expect((await strip('Top or dress')).scrollLeft).toBe(400)
  await user.click(screen.getByRole('button', { name: 'Start over' }))
  expect(look()).toEqual([])
  expect((await strip('Top or dress')).scrollLeft).toBe(0)
  await user.click(screen.getByRole('button', { name: 'Undo' }))
  expect(look()).toEqual(['polo'])
  expect((await strip('Top or dress')).scrollLeft).toBe(400)
})
test('turning the phone never changes what was chosen', async () => {
  open()
  await swipe('Top or dress', 2)
  const el = await strip('Top or dress')
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(800)
  vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockImplementation(function (this: Element) { return 800 + 400 * (this.children.length - 1) })
  fireEvent.scroll(el) // the browser moves the row by itself; 400 pixels is the first piece now
  expect(look()).toEqual(['polo'])
  expect(el.scrollLeft).toBe(800)
})
test('rows changed after fine-tuning are still there when the older outfit is saved', async () => {
  const { user, backend } = open()
  await swipe('Top or dress', 1)
  await user.click(screen.getByRole('button', { name: 'Fine-tune' }))
  await user.click(await screen.findByRole('button', { name: 'Add Jeans' })) // unfinished work on the canvas
  await user.click(screen.getByRole('link', { name: 'Close' }))
  await swipe('Top or dress', 2)
  await user.click(screen.getByRole('link', { name: 'Continue your unfinished outfit' }))
  await user.click(await screen.findByRole('button', { name: 'Save' }))
  await user.click(await screen.findByRole('button', { name: 'Autumn' }))
  await user.click(screen.getByRole('button', { name: 'Save outfit' }))
  await waitFor(async () => expect(await backend.listOutfits()).toHaveLength(1))
  await waitFor(() => expect(localStorage.getItem('draft-new')).toBeNull())
  expect(localStorage.getItem('draft-swipe')).toContain('polo')
})
test('a row changed while a slow save runs is kept', async () => {
  const { user, backend } = open()
  const save = backend.saveOutfit
  let answer = () => {}
  backend.saveOutfit = async (o) => { await new Promise<void>((go) => (answer = go)); return save(o) }
  await swipe('Top or dress', 1)
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await user.click(await screen.findByRole('button', { name: 'Autumn' }))
  await user.click(screen.getByRole('button', { name: 'Save outfit' }))
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }))
  await swipe('Top or dress', 2)
  await waitFor(async () => { answer(); expect(await backend.listOutfits()).toHaveLength(1) })
  expect(await screen.findByText(/^Saved, but without your last changes/)).toBeInTheDocument()
  expect(location.hash).toBe('#/create')
  expect(look()).toEqual(['polo'])
  expect(localStorage.getItem('draft-swipe')).toContain('polo')
})
test('moving through a row with the keyboard only looks, and Enter chooses', async () => {
  const { user } = open()
  await swipe('Top or dress', 1)
  const el = await strip('Top or dress')
  const polo = within(await row('Top or dress')).getByRole('button', { name: 'Polo' })
  act(() => polo.focus())
  el.scrollLeft = 600 // the browser scrolls to what has the focus, or even further
  fireEvent.scroll(el)
  expect(look()).toEqual(['tee'])
  act(() => screen.getByRole('button', { name: 'Fine-tune' }).focus())
  expect(el.scrollLeft).toBe(200) // the middle one is the chosen one again
  act(() => polo.focus())
  await user.keyboard('{Enter}')
  expect(look()).toEqual(['polo'])
  expect(el.scrollLeft).toBe(400)
})
test('two choices in one row with the keyboard are two undo steps', async () => {
  const { user } = open()
  const top = within(await row('Top or dress'))
  act(() => top.getByRole('button', { name: 'Tee' }).focus())
  await user.keyboard('{Enter}')
  act(() => top.getByRole('button', { name: 'Polo' }).focus())
  await user.keyboard('{Enter}')
  await user.click(screen.getByRole('button', { name: 'Undo' }))
  expect(look()).toEqual(['tee'])
})
test('a borrowed piece stays in its row until the closet is switched, so nothing moves under the finger', async () => {
  const theirTee = makeItem({ id: 'his', name: 'His tee', owner: 'loompa', createdAt: '2026-12-09T00:00:00Z' })
  const { user } = open({ items: [...closet, theirTee] })
  const offered = async () => within(await row('Top or dress')).getAllByRole('button').map((b) => b.getAttribute('aria-label'))
  await user.click(await screen.findByRole('button', { name: 'Theirs' }))
  await swipe('Top or dress', 1)
  await user.click(screen.getByRole('button', { name: 'Mine' }))
  const before = await offered()
  expect(before).toContain('His tee')
  await swipe('Top or dress', 2)
  expect(look()).toEqual(['tee'])
  expect(await offered()).toEqual(before)
  await user.click(screen.getByRole('button', { name: 'Both' }))
  await user.click(screen.getByRole('button', { name: 'Mine' }))
  expect(await offered()).toEqual(['None', 'Tee', 'Polo', 'Red dress'])
})
test('with reduced motion a tapped piece is there at once', async () => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce') }))
  const how = vi.spyOn(Element.prototype, 'scrollTo')
  const { user } = open()
  await user.click(within(await row('Top or dress')).getByRole('button', { name: 'Polo' }))
  expect(how).toHaveBeenCalledWith(expect.objectContaining({ behavior: 'instant' }))
  vi.unstubAllGlobals()
})
test('photos in a row load only when they are close to being seen', async () => {
  const roots: unknown[] = []
  vi.stubGlobal('IntersectionObserver', class {
    constructor(_: unknown, options: { root?: Element }) { roots.push(options.root) }
    observe() {}
    disconnect() {}
  })
  open()
  const tops = await row('Top or dress')
  expect(tops.querySelectorAll('img, .loading')).toHaveLength(0)
  expect(roots).toContain(await strip('Top or dress'))
  vi.unstubAllGlobals()
})
test('rows that were saved once ask too when the other phone changed the outfit since', async () => {
  const { user, backend } = open({ staleTime: 30_000 }) // as in the real app
  const save = backend.saveOutfit
  let answer = () => {}
  backend.saveOutfit = async (o) => { await new Promise<void>((go) => (answer = go)); return save(o) }
  await swipe('Top or dress', 1)
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await user.click(await screen.findByRole('button', { name: 'Autumn' }))
  await user.click(screen.getByRole('button', { name: 'Save outfit' }))
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }))
  await swipe('Top or dress', 2)
  await waitFor(async () => { answer(); expect(await backend.listOutfits()).toHaveLength(1) })
  await screen.findByText(/^Saved, but without your last changes/)
  await save({ ...(await backend.listOutfits())[0], name: 'Theirs' })
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await user.click(screen.getByRole('button', { name: 'Save outfit' }))
  await user.click(await screen.findByRole('button', { name: 'Use theirs' }))
  expect(await screen.findByRole('dialog', { name: 'Theirs' })).toBeInTheDocument()
  expect(localStorage.getItem('draft-swipe')).toBeNull() // or the next outfit swiped would replace theirs
})
/** Saves the first top while another one is swiped, so the rows hold changes to an outfit that exists. */
async function savedWithoutTheRest() {
  const opened = open()
  const { user, backend } = opened
  const save = backend.saveOutfit
  let answer = () => {}
  backend.saveOutfit = async (o) => { await new Promise<void>((go) => (answer = go)); return save(o) }
  await swipe('Top or dress', 1)
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await user.click(await screen.findByRole('button', { name: 'Autumn' }))
  await user.click(screen.getByRole('button', { name: 'Save outfit' }))
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }))
  await swipe('Top or dress', 2)
  await waitFor(async () => { answer(); expect(await backend.listOutfits()).toHaveLength(1) })
  await screen.findByText(/^Saved, but without your last changes/)
  backend.saveOutfit = save
  return opened
}
test('starting over after a save begins another outfit, and never replaces the saved one', async () => {
  const { user, backend } = await savedWithoutTheRest()
  await user.click(screen.getByRole('button', { name: 'Start over' }))
  expect(look()).toEqual([])
  expect(screen.queryByText(/^Saved, but without/)).toBeNull()
  await swipe('Bottoms', 1)
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await user.click(await screen.findByRole('button', { name: 'Winter' }))
  await user.click(screen.getByRole('button', { name: 'Save outfit' }))
  await waitFor(async () => expect((await backend.listOutfits()).map((o) => o.layers.map((l) => l.itemId).join())).toEqual(expect.arrayContaining(['tee', 'jeans'])))
  expect(await backend.listOutfits()).toHaveLength(2)
})
test('undoing Start over goes on with the saved outfit, not with a second one', async () => {
  const { user, backend } = await savedWithoutTheRest()
  await user.click(screen.getByRole('button', { name: 'Start over' }))
  await user.click(screen.getByRole('button', { name: 'Undo' }))
  expect(look()).toEqual(['polo'])
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await user.click(await screen.findByRole('button', { name: 'Save outfit' }))
  await waitFor(async () => expect(await backend.listOutfits()).toMatchObject([{ layers: [{ itemId: 'polo' }] }]))
})

const watch = makeItem({ id: 'watch', name: 'Watch', type: 'watch' }), theirBag = makeItem({ id: 'bag', name: 'Bag', type: 'bag', owner: 'loompa' })
const accessory = async (name: string) => within(await screen.findByRole('region', { name: 'Accessories' })).getByRole('button', { name })
test('an accessory is put on and taken off with a tap, is one undo step, and is saved with the outfit', async () => {
  const { user, backend } = open({ items: [...closet, watch] })
  await swipe('Top or dress', 1)
  await user.click(await accessory('Watch'))
  expect(look()).toEqual(['tee', 'watch'])
  expect(await accessory('Watch')).toHaveAttribute('aria-pressed', 'true')
  await user.click(await accessory('Watch'))
  expect(look()).toEqual(['tee'])
  await user.click(screen.getByRole('button', { name: 'Undo' }))
  expect(look()).toEqual(['tee', 'watch'])
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await user.click(await screen.findByRole('button', { name: 'Summer' }))
  await user.click(screen.getByRole('button', { name: 'Save outfit' }))
  await waitFor(async () => expect((await backend.listOutfits())[0]?.layers).toEqual(placeCombo({ top: tee }, [watch])))
})
test('accessories follow Mine and Theirs, and one that is worn stays in the row', async () => {
  const { user } = open({ items: [...closet, watch, theirBag] })
  await screen.findByRole('region', { name: 'Accessories' })
  const offered = () => within(screen.getByRole('region', { name: 'Accessories' })).getAllByRole('button').map((b) => b.getAttribute('aria-label'))
  expect(offered()).toEqual(['Watch'])
  await user.click(await accessory('Watch'))
  await user.click(screen.getByRole('button', { name: 'Theirs' }))
  expect(offered().sort()).toEqual(['Bag', 'Watch'])
  await user.click(screen.getByRole('button', { name: 'Both' }))
  expect(offered().sort()).toEqual(['Bag', 'Watch'])
})
test('Start over takes accessories off too, and an unfinished outfit from before there were any still opens', async () => {
  localStorage.setItem('draft-swipe', JSON.stringify({ start: { ...empty, picks: NO_PICKS }, draft: { ...empty, picks: { ...NO_PICKS, top: 'polo' } } }))
  const { user } = open({ items: [...closet, watch] })
  await waitFor(() => expect(look()).toEqual(['polo']))
  await user.click(await accessory('Watch'))
  await user.click(screen.getByRole('button', { name: 'Start over' }))
  expect(look()).toEqual([])
  await user.click(screen.getByRole('button', { name: 'Undo' }))
  expect(look()).toEqual(['polo', 'watch'])
})

async function makeWith(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(await screen.findByRole('link', { name: 'Closet' }))
  await user.click(await screen.findByRole('button', { name }))
  await user.click(await screen.findByRole('button', { name: 'Make an outfit with this' }))
}
test('"Make an outfit with this" opens Create with the piece chosen, whatever kind it is', async () => {
  const { user } = open({ items: [...closet, watch] })
  await makeWith(user, 'Jeans')
  await screen.findByRole('heading', { name: 'Create an outfit' })
  await waitFor(() => expect(look()).toEqual(['jeans']))
  expect(await chosen('Bottoms')).toBe('Jeans')
  expect(localStorage.getItem('draft-swipe')).toContain('jeans')
  await user.click(screen.getByRole('button', { name: 'Start over' }))
  expect(look()).toEqual([])
  await makeWith(user, 'Watch')
  await waitFor(() => expect(look()).toEqual(['watch']))
})
test('"Make an outfit with this" asks first when an outfit is unfinished there', async () => {
  const { user } = open()
  await swipe('Top or dress', 2)
  await makeWith(user, 'Jeans')
  const ask = within(await screen.findByRole('dialog', { name: 'You have an unfinished outfit' }))
  expect(localStorage.getItem('draft-swipe')).toContain('polo')
  await user.click(ask.getByRole('button', { name: 'Continue it' }))
  await waitFor(() => expect(look()).toEqual(['polo']))
  await makeWith(user, 'Jeans')
  await user.click(await screen.findByRole('button', { name: 'Start a new one' }))
  await waitFor(() => expect(look()).toEqual(['jeans']))
  expect(localStorage.getItem('draft-swipe')).not.toContain('polo')
})
test('a piece brought to Create is not put back after it was taken off and the page is opened again', async () => {
  const { user } = open()
  await makeWith(user, 'Jeans')
  await waitFor(() => expect(look()).toEqual(['jeans']))
  await user.click(screen.getByRole('button', { name: 'Start over' }))
  await user.click(screen.getByRole('link', { name: 'Outfits' }))
  act(() => history.back())
  await screen.findByRole('heading', { name: 'Create an outfit' })
  expect(look()).toEqual([])
})

const neck = { x: 0.5, y: 0.02, width: 0.3, depth: 0.03, hood: 0 }
const short = makeItem({ id: 'short', name: 'Short', width: 740, height: 810, fit: { v: 3, tilt: 0, neck, chest: 0.56, hem: { x: 0.5, y: 0.97, width: 0.57 }, sleeves: SHORT }, createdAt: '2026-12-09T00:00:00Z' })
const thermal = makeItem({ id: 'thermal', name: 'Thermal', width: 807, height: 850, fit: { v: 3, tilt: 0, neck, chest: 0.8, hem: { x: 0.5, y: 0.97, width: 0.59 }, sleeves: LONG }, createdAt: '2026-12-08T00:00:00Z' })
test('a thermal goes under the chosen T-shirt, and the row says when it does not count', async () => {
  const { user } = open({ items: [short, thermal, dress, jeans] })
  const under = 'Under the T-shirt'
  expect(within(await row(under)).getByText('Choose a T-shirt first')).toBeInTheDocument()
  await swipe('Top or dress', 1)
  await waitFor(() => expect(look()).toEqual(['short']))
  expect(within(await row(under)).queryByText('Choose a T-shirt first')).toBeNull()
  await user.click(within(await row(under)).getByRole('button', { name: 'Thermal' }))
  await waitFor(() => expect([...new Set(look())]).toEqual(['short', 'thermal']))
  const order = [...document.querySelectorAll<HTMLElement>('.look [data-part="front"]')].map((el) => el.dataset.item)
  expect(order.at(-1)).toBe('short')
})
test('without long-sleeved tops there is no row for them', async () => {
  open()
  await row('Top or dress')
  expect(screen.queryByRole('group', { name: 'Under the T-shirt' })).toBeNull()
})
test('the row for the thermal comes right after the T-shirt, where it can be seen without scrolling', async () => {
  open({ items: [short, thermal, dress, jeans] })
  await row('Under the T-shirt')
  expect([...document.querySelectorAll('.look-row h2')].map((h) => h.textContent).slice(0, 3)).toEqual(['Top or dress', 'Under the T-shirt', 'Bottoms'])
})

import { QueryClient } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { App } from '../../App'
import { memoryBackend } from '../../data/memoryBackend'
import type { Item } from '../../domain/types'
import { garment, straight } from '../../test/garment'
import { makeItem } from '../../test/makeItem'
import { standInPictures } from '../../test/pictures'

const zip = { top: { x: 0.5, y: 0.2 }, bottom: { x: 0.5, y: 0.8 } }
const lessMotion = (matches: boolean) => vi.stubGlobal('matchMedia', () => ({ matches }))
beforeEach(() => {
  standInPictures(garment(straight))
  lessMotion(true)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
let photo = 0
const fleece = (patch: Partial<Item> = {}) => makeItem({ id: 'fleece', type: 'jumper', name: 'Fleece', imagePath: `fleece-${photo++}`, width: 500, height: 500, ...patch })
async function open(item: Item) {
  localStorage.setItem('defaultProfile', 'oompa')
  location.hash = '#/'
  const backend = memoryBackend({ items: [item] })
  const queries = new QueryClient()
  render(<App backend={backend} processing={false} queries={queries} />)
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: item.name! }))
  const page = within(await screen.findByRole('dialog'))
  const saved = async () => (await backend.listItems())[0].zip
  const reload = () => act(() => queries.invalidateQueries())
  return { backend, user, page, saved, reload }
}
const slider = (name: string) => screen.getByRole('slider', { name })
/** The stand-in photo is 200 wide and 400 tall on screen. */
function drag(name: string, dx: number, dy: number) {
  fireEvent.pointerDown(slider(name), { pointerId: 1, clientX: 100, clientY: 100 })
  fireEvent.pointerMove(slider(name), { pointerId: 1, clientX: 100 + dx, clientY: 100 + dy })
  fireEvent.pointerUp(slider(name), { pointerId: 1 })
}

test('trousers offer no zip, and a shirt offers buttons', async () => {
  const { page } = await open(makeItem({ name: 'Jeans', type: 'bottom' }))
  expect(page.queryByRole('button', { name: /zip|buttons/i })).toBeNull()
  expect(page.queryByRole('slider')).toBeNull()
})
test('a shirt is asked about its buttons, not about a zip', async () => {
  const { page, user } = await open(makeItem({ name: 'Shirt', type: 'top' }))
  await user.click(page.getByRole('button', { name: 'Opens with buttons' }))
  expect(await screen.findByRole('button', { name: 'It has no buttons' })).toBeInTheDocument()
  expect(screen.queryByText(/zip/i)).toBeNull()
})
/** Everything the page says, also to someone who only hears it. */
const words = () => [document.body.textContent, ...[...document.querySelectorAll('[aria-label], [alt]')].flatMap((e) => [e.getAttribute('aria-label'), e.getAttribute('alt')])].join(' ')
test('a shirt with buttons never speaks of a zip', async () => {
  const { page, user } = await open(makeItem({ name: 'Shirt', type: 'top', imagePath: `shirt-${photo++}`, width: 500, height: 500, zip }))
  expect(page.getByText('Drag the button')).toBeInTheDocument()
  expect(words()).not.toMatch(/zip/i)
  await user.click(page.getByRole('button', { name: 'Move the buttons' }))
  expect(await screen.findByRole('slider', { name: 'Top of the buttons' })).toBeInTheDocument()
  expect(words()).not.toMatch(/zip/i)
})
test('the first look at the buttons does not speak of a zip either', async () => {
  const { page, user } = await open(makeItem({ name: 'Shirt', type: 'top', imagePath: `shirt-${photo++}`, width: 500, height: 500 }))
  await user.click(page.getByRole('button', { name: 'Opens with buttons' }))
  expect(await screen.findByRole('img', { name: 'Your item with working buttons' })).toBeInTheDocument()
  expect(words()).not.toMatch(/zip/i)
})
test('the zip works on the item page, starts closed, saves nothing, and is explained only once', async () => {
  const { page, saved, user } = await open(fleece({ zip }))
  expect(slider('Zip')).toHaveAttribute('aria-valuetext', 'Closed')
  expect(page.getByText('Drag the zip')).toBeInTheDocument()
  drag('Zip', 0, 120)
  expect(slider('Zip')).toHaveAttribute('aria-valuetext', '45% open')
  expect(page.queryByText('Drag the zip')).toBeNull()
  expect(await saved()).toEqual(zip)
  await user.click(page.getByRole('button', { name: 'Close' }))
  await user.click(await screen.findByRole('button', { name: 'Fleece' }))
  expect(slider('Zip')).toHaveAttribute('aria-valuetext', 'Closed')
  expect(screen.queryByText('Drag the zip')).toBeNull()
})
test('"Has a zip" shows the guess on a working zip, and one tap saves it', async () => {
  const { user, page, saved } = await open(fleece())
  await user.click(page.getByRole('button', { name: 'Has a zip' }))
  expect(screen.getByRole('dialog', { name: 'Does the zip look right?' })).toBeInTheDocument()
  drag(await screen.findByRole('slider', { name: 'Zip' }).then(() => 'Zip'), 0, 40)
  await user.click(screen.getByRole('button', { name: 'Yes, save' }))
  await waitFor(async () => expect(await saved()).toEqual({
    top: { x: expect.closeTo(0.5), y: expect.closeTo(0.165, 1) }, bottom: { x: expect.closeTo(0.5), y: expect.closeTo(0.84, 1) },
  }))
  expect(await screen.findByRole('button', { name: 'Move the zip' })).toBeInTheDocument()
})
test('the zip opens and closes once by itself, unless less motion is asked for or someone takes hold of it', async () => {
  lessMotion(false)
  const frames: FrameRequestCallback[] = []
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f))
  vi.stubGlobal('cancelAnimationFrame', () => void (frames.length = 0))
  const frame = (time: number) => act(() => frames.splice(0).forEach((f) => f(time)))
  const { user, page } = await open(fleece())
  await user.click(page.getByRole('button', { name: 'Has a zip' }))
  await screen.findByRole('slider', { name: 'Zip' })
  const now = () => Number(slider('Zip').getAttribute('aria-valuenow'))
  const seen: number[] = []
  for (let t = 0; frames.length && t < 10_000; t += 100) {
    frame(t)
    seen.push(now())
  }
  expect(seen[0]).toBe(0)
  expect(Math.max(...seen)).toBeGreaterThan(60)
  expect(seen.at(-1)).toBe(0)
  expect(frames).toHaveLength(0)
})
/** Runs animation frames by hand. */
function byHand() {
  lessMotion(false)
  const frames = new Map<number, FrameRequestCallback>()
  let id = 0
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => (frames.set(++id, f), id))
  vi.stubGlobal('cancelAnimationFrame', (n: number) => void frames.delete(n))
  const run = (...times: number[]) => times.forEach((t) => act(() => {
    const now = [...frames.values()]
    frames.clear()
    now.forEach((f) => f(t))
  }))
  return { frames, run }
}
test('taking hold of the zip stops it moving by itself, even before it is pulled', async () => {
  const { frames, run } = byHand()
  const { user, page } = await open(fleece())
  await user.click(page.getByRole('button', { name: 'Has a zip' }))
  await screen.findByRole('slider', { name: 'Zip' })
  run(0, 100, 1500)
  expect(frames.size).toBe(1)
  const before = slider('Zip').getAttribute('aria-valuenow')
  expect(Number(before)).toBeGreaterThan(10)
  fireEvent.pointerDown(slider('Zip'), { pointerId: 1, clientX: 100, clientY: 100 })
  expect(frames.size).toBe(0)
  expect(slider('Zip')).toHaveAttribute('aria-valuenow', before)
})
test('closing the sheet stops the zip moving by itself', async () => {
  const { frames, run } = byHand()
  const { user, page } = await open(fleece())
  await user.click(page.getByRole('button', { name: 'Has a zip' }))
  await screen.findByRole('slider', { name: 'Zip' })
  run(0, 100, 1500)
  expect(frames.size).toBe(1)
  await user.click(screen.getByRole('button', { name: 'Close' }))
  expect(frames.size).toBe(0)
})
test('with less motion the zip is simply shown partly open', async () => {
  const { user, page } = await open(fleece())
  await user.click(page.getByRole('button', { name: 'Has a zip' }))
  expect(await screen.findByRole('slider', { name: 'Zip' })).toHaveAttribute('aria-valuetext', '60% open')
})
test('"Move it" slides the whole zip or changes its length, and "Put it back" undoes that', async () => {
  const { user, page, saved } = await open(fleece())
  await user.click(page.getByRole('button', { name: 'Has a zip' }))
  await user.click(await screen.findByRole('button', { name: 'Move it' }))
  expect(screen.getByRole('button', { name: 'Put it back' })).toBeDisabled()
  drag('Slide the zip', 10, 80)
  drag('Bottom of the zip', 0, -120)
  await user.click(screen.getByRole('button', { name: 'Put it back' }))
  drag('Slide the zip', -10, 0)
  drag('Bottom of the zip', 0, -120)
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(async () => {
    const z = (await saved())!
    expect(z.top.x).toBeCloseTo(0.45)
    expect(z.bottom.x).toBeCloseTo(0.45)
    expect(z.top.y).toBeCloseTo(0.165, 1)
    expect(z.bottom.y).toBeCloseTo(0.54, 1)
  })
})
test('every handle works with the arrow keys', async () => {
  const { user, page, saved } = await open(fleece({ zip }))
  await user.click(page.getByRole('button', { name: 'Move the zip' }))
  ;(await screen.findByRole('slider', { name: 'Slide the zip' })).focus()
  await user.keyboard('{ArrowRight}{ArrowRight}{ArrowLeft}')
  slider('Bottom of the zip').focus()
  await user.keyboard('{Shift>}{ArrowUp}{ArrowUp}{/Shift}')
  slider('Top of the zip').focus()
  await user.keyboard('{ArrowDown}')
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(async () => expect(await saved()).toEqual({
    top: { x: expect.closeTo(0.51), y: expect.closeTo(0.21) }, bottom: { x: expect.closeTo(0.51), y: expect.closeTo(0.7) },
  }))
})
test('a diagonal saved before still opens, and moving it brings it back onto the jacket', async () => {
  const { user, page, saved } = await open(fleece({ zip: { top: { x: 0.5, y: 0.16 }, bottom: { x: 0.02, y: 0.7 } } }))
  drag('Zip', 0, 100)
  await user.click(page.getByRole('button', { name: 'Move the zip' }))
  await screen.findByRole('slider', { name: 'Slide the zip' })
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(async () => {
    const z = (await saved())!
    expect(Math.abs(z.top.x - z.bottom.x)).toBeLessThan(0.07)
    expect(Math.abs(z.top.x - 0.5)).toBeLessThan(0.18)
  })
})
test('an item can go back to having no zip, even after its type was changed', async () => {
  const { user, page, saved } = await open(fleece({ zip, type: 'bottom' }))
  await user.click(page.getByRole('button', { name: 'Move the zip' }))
  await user.click(await screen.findByRole('button', { name: 'It has no zip' }))
  await waitFor(async () => expect(await saved()).toBeNull())
  await waitFor(() => expect(screen.queryByRole('button', { name: /zip/i })).toBeNull())
})
test('saying it has no zip before one was saved just goes back', async () => {
  const { user, page, saved, backend } = await open(fleece())
  const save = vi.spyOn(backend, 'updateItem')
  await user.click(page.getByRole('button', { name: 'Has a zip' }))
  await user.click(await screen.findByRole('button', { name: 'It has no zip' }))
  expect(await screen.findByRole('button', { name: 'Has a zip' })).toBeInTheDocument()
  expect(await saved()).toBeNull()
  expect(save).not.toHaveBeenCalled()
})
test('a zip for a photo that was swapped meanwhile is refused, and says why', async () => {
  const { user, page, backend, saved } = await open(fleece())
  await user.click(page.getByRole('button', { name: 'Has a zip' }))
  const yes = await screen.findByRole('button', { name: 'Yes, save' })
  await waitFor(() => expect(yes).toBeEnabled())
  await backend.updateItem('fleece', { imagePath: 'other' })
  await user.click(yes)
  expect(await screen.findByRole('alert')).toHaveTextContent('This photo was changed on the other phone. Close this and open it again.')
  expect(await saved()).toBeNull()
})
test('when the photo is swapped while the sheet is open, it says so at once and saves nothing', async () => {
  for (const start of ['Has a zip', 'Move the zip']) {
    const { user, page, backend, saved, reload } = await open(fleece({ zip: start === 'Has a zip' ? null : zip }))
    await user.click(page.getByRole('button', { name: start }))
    await screen.findByRole('button', { name: /save/i })
    const save = vi.spyOn(backend, 'updateItem')
    await backend.updateItem('fleece', { imagePath: `swapped-${photo++}`, zip: null })
    save.mockClear()
    await reload()
    expect(await screen.findByRole('alert')).toHaveTextContent('This photo was changed on the other phone. Close this and open it again.')
    expect(screen.queryByRole('button', { name: /save|no zip/i })).toBeNull()
    expect(screen.queryByRole('slider')).toBeNull()
    expect(save).not.toHaveBeenCalled()
    expect(await saved()).toBeNull()
    cleanup()
  }
})
test('a photo that cannot load says so, and can be tried again', async () => {
  const item = fleece({ zip: null })
  const { user, page, backend } = await open(item)
  const read = backend.readFile
  backend.readFile = async () => { throw new Error('offline') }
  await backend.updateItem('fleece', { imagePath: `unread-${photo++}` })
  await user.click(page.getByRole('button', { name: 'Close' }))
  cleanup()
  render(<App backend={backend} processing={false} queries={new QueryClient()} />)
  await user.click(await screen.findByRole('button', { name: 'Fleece' }))
  await user.click(await screen.findByRole('button', { name: 'Has a zip' }))
  expect(await screen.findByRole('alert')).toHaveTextContent("This photo couldn't load. Check your connection and try again.")
  backend.readFile = read
  await user.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByRole('button', { name: 'Yes, save' })).toBeInTheDocument()
  expect(screen.queryByRole('alert')).toBeNull()
})
test('only after saying the zip is slanted can it lean far, and saying it is not puts it straight', async () => {
  const { user, page, saved } = await open(fleece({ zip }))
  await user.click(page.getByRole('button', { name: 'Move the zip' }))
  const slanted = await screen.findByRole('checkbox', { name: 'The zip is slanted' })
  const lean = () => parseInt(slider('Bottom of the zip').style.left) - parseInt(slider('Top of the zip').style.left)
  expect(slanted).not.toBeChecked()
  drag('Bottom of the zip', 150, 0)
  expect(lean()).toBeLessThan(8)
  await user.click(slanted)
  drag('Bottom of the zip', 150, 0)
  drag('Top of the zip', -150, 0)
  expect(lean()).toBeGreaterThan(20)
  await user.click(slanted)
  expect(lean()).toBeLessThan(8)
  await user.click(slanted)
  drag('Bottom of the zip', 150, 0)
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(async () => expect((await saved())!.bottom.x - (await saved())!.top.x).toBeGreaterThan(0.12))
  await user.click(await screen.findByRole('button', { name: 'Move the zip' }))
  expect(await screen.findByRole('checkbox', { name: 'The zip is slanted' })).toBeChecked()
})
test('opening "Move the zip" leaves a saved zip exactly where it was', async () => {
  const { user, page, saved } = await open(fleece({ zip: { top: { x: 0.55, y: 0.17 }, bottom: { x: 0.55, y: 0.83 } } }))
  await user.click(page.getByRole('button', { name: 'Move the zip' }))
  expect(parseFloat((await screen.findByRole('slider', { name: 'Top of the zip' })).style.left)).toBeCloseTo(55)
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(async () => expect(await saved()).toEqual({ top: { x: 0.55, y: 0.17 }, bottom: { x: 0.55, y: 0.83 } }))
})
test('a second finger does not make a handle jump', async () => {
  const { user, page } = await open(fleece({ zip }))
  await user.click(page.getByRole('button', { name: 'Move the zip' }))
  const bottom = await screen.findByRole('slider', { name: 'Bottom of the zip' }), top = slider('Top of the zip')
  const places = () => [top, bottom].map((h) => h.style.top)
  const before = places()
  fireEvent.pointerDown(bottom, { pointerId: 1, clientX: 100, clientY: 300 })
  fireEvent.pointerDown(top, { pointerId: 2, clientX: 100, clientY: 100 })
  fireEvent.pointerMove(top, { pointerId: 2, clientX: 100, clientY: 140 })
  expect(places()).toEqual(before)
  fireEvent.pointerUp(top, { pointerId: 2 })
  fireEvent.pointerMove(bottom, { pointerId: 1, clientX: 100, clientY: 260 })
  expect(bottom.style.top).toBe('70%')
})

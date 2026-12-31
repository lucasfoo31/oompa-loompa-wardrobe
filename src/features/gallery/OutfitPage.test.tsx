import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useEffect } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { App } from '../../App'
import { BackendProvider } from '../../data/hooks'
import { memoryBackend } from '../../data/memoryBackend'
import { layOut } from '../../domain/placement'
import type { Layer, Outfit } from '../../domain/types'
import { makeItem } from '../../test/makeItem'
import { ProfileProvider } from '../profile/ProfileContext'
import { DayChanges } from '../calendar/DayChanges'
import { SayProvider } from '../../ui/Say'
import { type BodyView, Gallery, GalleryFilters } from './Gallery'

const tee = makeItem({ id: 'tee', name: 'Tee' }), jeans = makeItem({ id: 'jeans', name: 'Jeans', type: 'bottom', width: 600 })
const watch = makeItem({ id: 'watch', name: 'Watch', type: 'watch', width: 200 }), hat = makeItem({ id: 'hat', name: 'Hat', type: 'hat', owner: 'loompa' })
const closet = [tee, jeans, watch, hat]
const make = (id: string, day: number, patch: Partial<Outfit> = {}): Outfit => ({
  id, owner: 'oompa', name: id, note: null, seasons: ['summer'], favorite: false, layers: layOut([tee, jeans]), createdAt: `2026-12-0${day}T00:00:00Z`, deletedAt: null, ...patch,
})
const three = [make('One', 9), make('Two', 8, { seasons: ['winter'] }), make('Three', 7), make('His', 6, { owner: 'loompa' })]

function open(at = '#/outfits/One', { items = closet, outfits = three } = {}) {
  localStorage.setItem('defaultProfile', 'oompa')
  location.hash = at
  const backend = memoryBackend({ items, outfits, persistent: true })
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const { unmount } = render(<App backend={backend} processing={false} queries={queries} />)
  const worn = async (id = 'One') => (await backend.listOutfits()).find((o) => o.id === id)!.layers.map((l) => l.itemId).sort()
  return { backend, worn, unmount, refetch: () => act(() => queries.invalidateQueries()), user: userEvent.setup() }
}
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  Object.assign(Element.prototype, { setPointerCapture() {}, releasePointerCapture() {}, hasPointerCapture: () => false })
})
afterEach(() => {
  vi.restoreAllMocks()
  dispatchEvent(new Event('online')) // one test must not leave the next one offline
})
const page = async (name: string) => within(await screen.findByRole('dialog', { name }))
const accessory = async (name: string) => within(await screen.findByRole('region', { name: 'Accessories' })).getByRole('button', { name })
const drawn = () => [...document.querySelectorAll<HTMLElement>('.outfit-view [data-part="front"]')].map((el) => el.dataset.item).sort()

test('Previous and Next go through the outfits as they are filtered in the gallery', async () => {
  const { user } = open('#/outfits')
  await user.click(await screen.findByRole('link', { name: 'One' }))
  expect((await page('One')).getByText('1 of 3')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled()
  await user.click(screen.getByRole('button', { name: 'Next' }))
  await page('Two')
  await user.click(screen.getByRole('button', { name: 'Next' }))
  expect((await page('Three')).getByRole('button', { name: 'Next' })).toBeDisabled()
  await user.click(screen.getByRole('button', { name: 'Previous' }))
  await user.click((await page('Two')).getByRole('button', { name: 'Close' }))
  await user.click(screen.getByRole('button', { name: 'Summer' }))
  await user.click(screen.getByRole('link', { name: 'One' }))
  await user.click((await page('One')).getByRole('button', { name: 'Next' }))
  await page('Three')
})
test('taking the heart off while looking at favorites does not lose the place', async () => {
  const hearts = three.map((o) => ({ ...o, favorite: true }))
  const { user } = open('#/outfits', { outfits: hearts })
  await user.click(await screen.findByRole('button', { name: 'Favorites' }))
  await user.click(screen.getByRole('link', { name: 'Two' }))
  await user.click((await page('Two')).getByRole('button', { name: 'Favorite' }))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Favorite' })).toHaveAttribute('aria-pressed', 'false'))
  expect(screen.getByText('2 of 3')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Next' }))
  await page('Three')
})
test('swiping the picture sideways goes on, and a small or upward movement does not', async () => {
  open()
  await page('One')
  function swipe(dx: number, dy = 0) {
    const el = document.querySelector('.outfit-view')!
    const at = (x: number, y: number) => ({ pointerId: 1, clientX: x, clientY: y, buttons: 1, isPrimary: true, pointerType: 'touch' })
    fireEvent.pointerDown(el, at(200, 300))
    for (const part of [0.25, 0.5, 0.75, 1]) fireEvent.pointerMove(el, at(200 + dx * part, 300 + dy * part))
    fireEvent.pointerUp(el, { ...at(200 + dx, 300 + dy), buttons: 0 })
  }
  swipe(-30)
  swipe(-80, -300)
  swipe(150) // there is nothing before the first one
  await page('One')
  swipe(-150)
  await page('Two')
  swipe(150)
  await page('One')
})
test('tapping an accessory puts it on at once and saves it, tapping again takes it off, and Undo goes back', async () => {
  const { user, worn } = open()
  const one = await page('One')
  const before = drawn()
  expect(before).toEqual(['jeans', 'tee'])
  await user.click(await accessory('Watch'))
  expect(drawn()).toEqual(['jeans', 'tee', 'watch'])
  await waitFor(async () => expect(await worn()).toEqual(['jeans', 'tee', 'watch']))
  await waitFor(() => expect(one.getByText('3 pieces')).toBeInTheDocument())
  await user.click(await accessory('Hat')) // from the other closet
  await waitFor(async () => expect(await worn()).toHaveLength(4))
  await user.click(await accessory('Watch'))
  await waitFor(async () => expect(await worn()).toEqual(['hat', 'jeans', 'tee']))
  for (const expected of [['hat', 'jeans', 'tee', 'watch'], ['jeans', 'tee', 'watch'], ['jeans', 'tee']]) {
    await waitFor(() => expect(one.getByRole('button', { name: 'Undo' })).toBeEnabled())
    await user.click(one.getByRole('button', { name: 'Undo' }))
    await waitFor(async () => expect(await worn()).toEqual(expected))
  }
  expect(one.queryByRole('button', { name: 'Undo' })).toBeNull()
})
test('the pieces are listed like the closet: clothes from the top down, then accessories', async () => {
  open('#/outfits/One', { items: [hat, watch, jeans, tee], outfits: [make('One', 9, { layers: layOut([hat, watch, jeans, tee]) })] })
  const one = await page('One')
  expect([...one.getByRole('heading', { name: '4 pieces' }).parentElement!.querySelectorAll('strong')].map((el) => el.textContent)).toEqual(['Tee', 'Jeans', 'Hat', 'Watch'])
})
test('several quick taps all count', async () => {
  const { user, worn, backend } = open()
  const save = backend.saveOutfit
  backend.saveOutfit = async (o) => { await new Promise((go) => setTimeout(go, 20)); return save(o) }
  const one = await page('One')
  await user.click(await accessory('Watch'))
  await user.click(await accessory('Hat'))
  await waitFor(async () => expect(await worn()).toEqual(['hat', 'jeans', 'tee', 'watch']))
  await waitFor(() => expect(one.getByText('4 pieces')).toBeInTheDocument())
  expect(screen.queryByRole('alert')).toBeNull()
})
test('an accessory never moves pieces that were placed by hand', async () => {
  const byHand: Layer[] = [{ itemId: 'tee', x: 321, y: 300, width: 400, rotation: 12, z: 0, open: 0 }, { itemId: 'jeans', x: 600, y: 800, width: 300, rotation: 0, z: 1, open: 0 }]
  const { user, backend, worn } = open('#/outfits/One', { outfits: [make('One', 9, { layers: byHand })] })
  await user.click(await accessory('Watch'))
  await waitFor(async () => expect(await worn()).toHaveLength(3))
  expect((await backend.listOutfits())[0].layers).toEqual(expect.arrayContaining(byHand))
})
/** Holds every save until it is told to go on or to fail. */
function slowly(backend: ReturnType<typeof open>['backend']) {
  const save = backend.saveOutfit
  const waiting: { ok: () => void; fail: () => void }[] = []
  backend.saveOutfit = (o) => new Promise((done, no) => waiting.push({ ok: () => void save(o).then(done, no), fail: () => no(new TypeError('Failed to fetch')) }))
  const turn = async (how: 'ok' | 'fail') => {
    await waitFor(() => expect(waiting.length).toBeGreaterThan(0))
    await act(async () => waiting.shift()![how]())
  }
  return { ok: () => turn('ok'), fail: () => turn('fail'), normal: () => (backend.saveOutfit = save) }
}
const failed = "Your change to One didn't save. Try again."
const press = (name: string) => userEvent.setup().click(screen.getByRole('button', { name }))

test('when saving an accessory fails the picture goes back and says so, and the message goes once a later save works', async () => {
  const { user, backend, worn } = open()
  const save = slowly(backend)
  await page('One')
  await user.click(await accessory('Watch'))
  expect(drawn()).toEqual(['jeans', 'tee', 'watch'])
  await save.fail()
  expect(await screen.findByRole('alert')).toHaveTextContent(failed)
  expect(drawn()).toEqual(['jeans', 'tee'])
  expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
  await user.click(await accessory('Watch'))
  await save.ok()
  await waitFor(async () => expect(await worn()).toEqual(['jeans', 'tee', 'watch']))
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
})
test('a save that fails after going on to the next outfit says so there, until that page closes', async () => {
  const { user, backend } = open()
  const save = slowly(backend)
  await page('One')
  await user.click(await accessory('Watch'))
  await press('Next')
  await page('Two')
  await save.fail()
  expect(await screen.findByRole('alert')).toHaveTextContent(failed)
  await press('Next')
  await page('Three')
  expect(screen.queryByRole('alert')).toBeNull()
  await press('Previous')
  await press('Previous')
  await page('One')
  expect(drawn()).toEqual(['jeans', 'tee'])
})
test('a tap still on its way is seen after going on and coming back, and the next one adds to it', async () => {
  const { user, backend, worn } = open()
  const save = slowly(backend)
  await page('One')
  await user.click(await accessory('Watch'))
  await press('Next')
  await page('Two')
  await press('Previous')
  await page('One')
  expect(drawn()).toEqual(['jeans', 'tee', 'watch'])
  await user.click(await accessory('Hat'))
  await save.ok()
  await save.ok()
  await waitFor(async () => expect(await worn()).toEqual(['hat', 'jeans', 'tee', 'watch']))
  expect(screen.queryByRole('alert')).toBeNull()
})
test('lists that load while a tap is on its way do not take it off the picture', async () => {
  const { user, backend, refetch } = open()
  const save = slowly(backend)
  await page('One')
  await user.click(await accessory('Watch'))
  await refetch()
  await act(() => new Promise((done) => setTimeout(done, 30))) // let the loaded lists be drawn first
  expect(drawn()).toEqual(['jeans', 'tee', 'watch'])
  await save.fail()
  await waitFor(() => expect(drawn()).toEqual(['jeans', 'tee']))
})
test('a tap still on its way is on the canvas too, and saving there keeps it without a question', async () => {
  const { user, backend, worn } = open()
  const save = slowly(backend)
  await page('One')
  await user.click(await accessory('Watch'))
  await user.click(screen.getByRole('link', { name: 'Edit' }))
  await user.click(await screen.findByRole('button', { name: 'Both closets' }))
  await user.click(await screen.findByRole('button', { name: 'Add Hat' }))
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await user.click(await screen.findByRole('button', { name: 'Save outfit' }))
  await save.ok()
  await save.ok()
  await waitFor(async () => expect(await worn()).toEqual(['hat', 'jeans', 'tee', 'watch']))
  expect(screen.queryByText('Which one do you want?')).toBeNull()
})
test.each(['the save', 'the check before it'])('when a tap fails in %s after Edit was opened, the canvas says so and saves what it shows', async (where) => {
  const { user, backend, worn } = open()
  const save = slowly(backend), list = backend.listOutfits
  await page('One')
  const checks: (() => void)[] = []
  if (where !== 'the save') backend.listOutfits = () => new Promise((_, no) => checks.push(() => no(new TypeError('Failed to fetch'))))
  await user.click(await accessory('Watch'))
  await user.click(screen.getByRole('link', { name: 'Edit' }))
  await user.click(await screen.findByRole('button', { name: 'Both closets' }))
  await user.click(await screen.findByRole('button', { name: 'Add Hat' }))
  if (where === 'the save') await save.fail()
  else await act(async () => checks.forEach((stop) => stop()))
  expect(await screen.findByText(failed)).toBeInTheDocument()
  backend.listOutfits = list
  save.normal()
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await user.click(await screen.findByRole('button', { name: 'Save outfit' }))
  await waitFor(async () => expect(await worn()).toEqual(['hat', 'jeans', 'tee', 'watch']))
  expect(screen.queryByText('Which one do you want?')).toBeNull()
  await waitFor(() => expect(screen.queryByText(failed)).toBeNull())
})
test('one of several taps that fails is made good by the next, and a failed last one leaves Undo for the earlier', async () => {
  const { user, backend, worn } = open()
  const save = slowly(backend)
  await page('One')
  await user.click(await accessory('Watch'))
  await user.click(await accessory('Hat'))
  await save.fail()
  await save.ok()
  await waitFor(async () => expect(await worn()).toEqual(['hat', 'jeans', 'tee', 'watch']))
  expect(screen.queryByRole('alert')).toBeNull()
  await user.click(await accessory('Hat'))
  await save.fail()
  await screen.findByRole('alert')
  await waitFor(() => expect(drawn()).toEqual(['hat', 'jeans', 'tee', 'watch']))
  await press('Undo') // fails too, and can be tried again
  await save.fail()
  await waitFor(() => expect(drawn()).toEqual(['hat', 'jeans', 'tee', 'watch']))
  await press('Undo')
  await save.ok()
  await waitFor(async () => expect(await worn()).toEqual(['jeans', 'tee', 'watch']))
})
test('an accessory is not saved over a change by the other phone', async () => {
  const { user, backend, worn } = open()
  await page('One')
  await backend.saveOutfit({ ...three[0], name: 'One', layers: layOut([tee]) })
  await user.click(await accessory('Watch'))
  expect(await screen.findByRole('alert')).toHaveTextContent('One was changed on the other phone, so your change was not saved. Try again.')
  expect(await worn()).toEqual(['tee'])
  await waitFor(() => expect(drawn()).toEqual(['tee']))
})
test('an accessory never brings back an outfit that was deleted on the other phone', async () => {
  const { user, backend, worn } = open()
  await page('One')
  await backend.updateOutfit('One', { deletedAt: '2026-12-27T00:00:00Z' })
  await user.click(await accessory('Watch'))
  expect(await screen.findByRole('alert')).toHaveTextContent('One was deleted on the other phone, so your change was not saved.')
  expect((await backend.listOutfits()).find((o) => o.id === 'One')!.deletedAt).not.toBeNull()
  expect(await worn()).toEqual(['jeans', 'tee'])
})
test('accessories can only be looked at offline, with unsaved changes on the canvas, and the last piece stays', async () => {
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  const first = open()
  expect(await accessory('Watch')).toBeDisabled()
  online.mockReturnValue(true)
  first.unmount()
  localStorage.setItem('draft-One', JSON.stringify({ draft: { id: 'One' }, start: { id: 'One' } }))
  const second = open()
  expect(await accessory('Watch')).toBeDisabled()
  second.unmount()
  localStorage.removeItem('draft-One')
  open('#/outfits/One', { outfits: [make('One', 9, { layers: layOut([watch]) })] })
  await waitFor(async () => expect(await accessory('Watch')).toBeDisabled()) // the list kept on the phone shows first
})

function openWith(bodyView?: BodyView) {
  localStorage.setItem('defaultProfile', 'oompa')
  return render(
    <BackendProvider value={memoryBackend({ items: closet, outfits: three })}>
      <QueryClientProvider client={new QueryClient()}>
        <ProfileProvider><MemoryRouter initialEntries={['/outfits/One']}><SayProvider><DayChanges><GalleryFilters><Routes>
          <Route path="/outfits/:id?" element={<Gallery bodyView={bodyView} />} />
        </Routes></GalleryFilters></DayChanges></SayProvider></MemoryRouter></ProfileProvider>
      </QueryClientProvider>
    </BackendProvider>,
  )
}
test('the body view stays the same one while going through outfits, and gets the newest layers', async () => {
  let mounts = 0
  function Figure({ outfit }: { outfit: Outfit }) {
    useEffect(() => void mounts++, [])
    return <p>Wears {outfit.layers.length}</p>
  }
  localStorage.setItem('outfit-view', 'body')
  openWith((outfit) => <Figure outfit={outfit} />)
  await page('One')
  await press('Next')
  await page('Two')
  await press('Previous')
  await page('One')
  await userEvent.setup().click(await accessory('Watch'))
  expect(screen.getByText('Wears 3')).toBeInTheDocument()
  expect(mounts).toBe(1)
})
test('the model rests while an item page lies over the outfit, because a phone has room for only one', async () => {
  localStorage.setItem('outfit-view', 'body')
  openWith(() => <p>The model</p>)
  await page('One')
  const user = userEvent.setup()
  await user.click(document.querySelector('.rows .row')!)
  await user.click(screen.getByRole('button', { name: 'See this piece' }))
  expect(screen.queryByText('The model')).toBeNull()
  await user.keyboard('{Escape}')
  expect(screen.getByText('The model')).toBeInTheDocument()
})
test('Next keeps the focus and says where it went, and at the end the page takes the focus', async () => {
  const { user } = open()
  await page('One')
  const next = screen.getByRole('button', { name: 'Next' })
  await user.click(next)
  await page('Two')
  expect(next).toHaveFocus()
  expect(screen.getByRole('status')).toHaveTextContent('Two, 2 of 3')
  await user.keyboard('{Enter}')
  expect(await screen.findByRole('dialog', { name: 'Three' })).toHaveFocus()
  expect(screen.getByRole('status')).toHaveTextContent('Three, 3 of 3')
  await user.click(screen.getByRole('button', { name: 'Previous' }))
  await page('Two')
  expect(screen.getByRole('button', { name: 'Previous' })).toHaveFocus()
})
test('when Undo is used up the page takes the focus', async () => {
  const { user, worn } = open()
  await page('One')
  await user.click(await accessory('Watch'))
  await user.click(await accessory('Hat'))
  const undo = screen.getByRole('button', { name: 'Undo' })
  await user.click(undo)
  expect(undo).toHaveFocus()
  await user.click(undo)
  await waitFor(() => expect(screen.getByRole('dialog', { name: 'One' })).toHaveFocus())
  await waitFor(async () => expect(await worn()).toEqual(['jeans', 'tee']))
})
test('accessories that cannot be tapped now say why', async () => {
  const why = async () => within(await screen.findByRole('region', { name: 'Accessories' })).queryByText(/\.$/)?.textContent
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  const first = open()
  await waitFor(async () => expect(await why()).toBe("You're offline, so these can't be changed now."))
  first.unmount()
  online.mockReturnValue(true)
  localStorage.setItem('draft-One', JSON.stringify({ draft: { id: 'One' }, start: { id: 'One' } }))
  const second = open()
  await waitFor(async () => expect(await why()).toBe('Save or undo your changes on the canvas first.'))
  second.unmount()
  localStorage.clear()
  const third = open('#/outfits/One', { outfits: [make('One', 9, { layers: layOut([watch]) })] })
  await waitFor(async () => expect(await why()).toBe('An outfit needs at least one piece.'))
  third.unmount()
  localStorage.clear()
  open()
  await waitFor(async () => expect(await why()).toBeUndefined())
})
test('without a body view there are no tabs, and Simple shows', async () => {
  localStorage.setItem('outfit-view', 'body')
  openWith()
  await page('One')
  expect(screen.queryByRole('button', { name: 'Body' })).toBeNull()
  expect(drawn()).toEqual(['jeans', 'tee'])
})
test('Try on is never what an outfit opens with, so nobody lands on a photo of someone by surprise', async () => {
  const body: BodyView = (outfit) => <p>Body of {outfit.name}</p>
  const first = openWith(body), user = userEvent.setup()
  await page('One')
  await user.click(screen.getByRole('button', { name: 'Body' }))
  await user.click(screen.getByRole('button', { name: 'Try on' }))
  expect(await screen.findByRole('group', { name: 'Who tries it on' })).toBeInTheDocument()
  first.unmount()
  openWith(body)
  expect(await screen.findByText('Body of One')).toBeInTheDocument()
})
test('with a body view, Simple is first, and the phone remembers the last choice', async () => {
  const body: BodyView = (outfit, items) => <p>Body of {outfit.name}, {items.length} items</p>
  const first = openWith(body)
  const user = userEvent.setup()
  await page('One')
  expect(within(screen.getByRole('group', { name: 'View' })).getAllByRole('button').map((b) => b.textContent)).toEqual(['Simple', 'Body', 'Try on'])
  expect(drawn()).toEqual(['jeans', 'tee'])
  await user.click(screen.getByRole('button', { name: 'Body' }))
  expect(screen.getByText('Body of One, 4 items')).toBeInTheDocument()
  expect(drawn()).toEqual([])
  await user.click(screen.getByRole('button', { name: 'Next' }))
  expect(await screen.findByText('Body of Two, 4 items')).toBeInTheDocument()
  first.unmount()
  openWith(body)
  expect(await screen.findByText('Body of One, 4 items')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Simple' }))
  expect(drawn()).toEqual(['jeans', 'tee'])
})

const front = { top: { x: 0.5, y: 0.1 }, bottom: { x: 0.5, y: 0.95 } }
const shirt = makeItem({ id: 'shirt', name: 'Shirt', zip: front })
/** An outfit with a shirt that is fully open over a tee. */
function openShirt(extra = [watch]) {
  const page = open('#/outfits/One', { items: [tee, jeans, shirt, ...extra], outfits: [make('One', 9, { layers: layOut([tee, shirt, jeans]) })] })
  const saved = async () => (await page.backend.listOutfits())[0].layers.find((l) => l.itemId === 'shirt')!.open
  return { ...page, saved }
}
const buttons = () => screen.findByRole('slider', { name: 'Shirt, buttons' })
const slideTo = (slider: HTMLElement, value: number) => fireEvent.input(slider, { target: { value: String(value) } })
test('Undo works after sliding back to where the slider was, when Safari says nothing about letting go', async () => {
  const { user, saved } = openShirt(), slider = await buttons()
  slideTo(slider, 60)
  fireEvent.touchEnd(slider)
  act(() => void slider.dispatchEvent(new Event('change', { bubbles: true })))
  await waitFor(async () => expect(await saved()).toBe(0.6))
  slideTo(slider, 30)
  slideTo(slider, 60)
  fireEvent.touchEnd(slider) // no change event: it is where it was
  await user.click(screen.getByRole('button', { name: 'Undo' }))
  await waitFor(async () => expect(await saved()).toBe(1))
  expect(await buttons()).toHaveValue('100')
  expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull() // one slide is one step
})
test('letting go of the slider never shows the old position for a moment', async () => {
  const { saved } = openShirt(), slider = await buttons()
  slideTo(slider, 20)
  const seen: string[] = [], how = document.querySelector('.front .how')!
  const watcher = new MutationObserver(() => seen.push(how.textContent!))
  watcher.observe(how, { childList: true, characterData: true, subtree: true })
  const world = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  world.IS_REACT_ACT_ENVIRONMENT = false // as on a phone: every step is drawn when it happens
  try {
    slider.dispatchEvent(new Event('change', { bubbles: true }))
    await new Promise((r) => setTimeout(r, 100))
  } finally {
    world.IS_REACT_ACT_ENVIRONMENT = true
    watcher.disconnect()
  }
  expect(await saved()).toBe(0.2)
  expect(seen).toEqual([])
  expect(slider).toHaveValue('20')
})
test('a slide that is cut off by losing the connection shows what is saved, and says why the sliders are off', async () => {
  const { saved } = openShirt([]), slider = await buttons()
  slideTo(slider, 10)
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  act(() => void dispatchEvent(new Event('offline')))
  expect(slider).toBeDisabled()
  expect(slider).toHaveValue('100')
  expect(within(screen.getByRole('region', { name: 'Zips and buttons' })).getByText("You're offline, so these can't be changed now.")).toBeInTheDocument()
  expect(await saved()).toBe(1)
})

const chinos = makeItem({ id: 'chinos', name: 'Chinos', type: 'bottom', width: 620 })
test('tapping a piece in the list offers others of its kind, one tap swaps it, and Undo brings the old one back', async () => {
  const { user, worn } = open('#/outfits/One', { items: [...closet, chinos] })
  const one = await page('One')
  await user.click(one.getByRole('button', { name: 'Jeans' }))
  const swap = await page('Swap Jeans')
  expect(swap.getAllByTestId('item').map((el) => el.getAttribute('aria-label'))).toEqual(['Chinos'])
  await user.click(swap.getByRole('button', { name: 'Chinos' }))
  expect(screen.queryByRole('dialog', { name: 'Swap Jeans' })).toBeNull()
  expect(drawn()).toEqual(['chinos', 'tee'])
  await waitFor(async () => expect(await worn()).toEqual(['chinos', 'tee']))
  await user.click(one.getByRole('button', { name: 'Undo' }))
  await waitFor(async () => expect(await worn()).toEqual(['jeans', 'tee']))
})
test('tapping a piece in the picture offers the same once the tap is over, and a swipe does not', async () => {
  const { user } = open('#/outfits/One', { items: [...closet, chinos] })
  await page('One')
  const picture = document.querySelector<HTMLElement>('.outfit-view')!, box = picture.querySelector('.outfit')!
  vi.spyOn(box, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 400, height: 500 } as DOMRect)
  const legs = layOut([tee, jeans]).find((l) => l.itemId === 'jeans')!, at = { clientX: legs.x * 0.4, clientY: (legs.y + 150) * 0.4 }
  const touch = (to = at) => {
    fireEvent.pointerDown(picture, { pointerId: 1, buttons: 1, ...at })
    if (to !== at) fireEvent.pointerMove(picture, { pointerId: 1, buttons: 1, ...to })
    fireEvent.pointerUp(picture, { pointerId: 1, ...to })
    // The click comes last, and lands on whatever is there by then. It must not find a page that opened a moment before.
    expect(screen.queryByRole('dialog', { name: 'Swap Jeans' })).toBeNull()
    fireEvent.click(picture, { detail: 1, ...to })
  }
  touch({ ...at, clientX: at.clientX + 30 })
  expect(screen.queryByRole('dialog', { name: 'Swap Jeans' })).toBeNull()
  touch()
  const swap = await page('Swap Jeans')
  await user.click(swap.getByRole('button', { name: 'See this piece' }))
  expect(await screen.findByRole('dialog', { name: 'Jeans' })).toBeInTheDocument()
})
test('a piece without others of its kind says so', async () => {
  const { user } = open()
  await user.click((await page('One')).getByRole('button', { name: 'Jeans' }))
  expect((await page('Swap Jeans')).getByText('You have no other bottoms yet.')).toBeInTheDocument()
})
test('nothing can be swapped offline, and it says why', async () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  const { user } = open('#/outfits/One', { items: [...closet, chinos] })
  await user.click((await page('One')).getByRole('button', { name: 'Jeans' }))
  const swap = await page('Swap Jeans')
  expect(swap.getByText("You're offline, so these can't be changed now.")).toBeInTheDocument()
  expect(swap.queryByTestId('item')).toBeNull()
})

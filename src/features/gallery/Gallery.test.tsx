import { QueryClient } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { App } from '../../App'
import { memoryBackend } from '../../data/memoryBackend'
import type { Item, Layer, Outfit } from '../../domain/types'
import { makeItem } from '../../test/makeItem'

const layer = (itemId: string, z = 0): Layer => ({ itemId, x: 500, y: 600, width: 400, rotation: 0, z, open: 0 })
const tee = makeItem({ id: 'tee', name: 'Tee', brand: 'Zara' }), jeans = makeItem({ id: 'jeans', name: 'Jeans', type: 'bottom' })
const make = (id: string, patch: Partial<Outfit> = {}): Outfit => ({
  id, owner: 'oompa', name: id, note: null, seasons: ['summer'], favorite: false, layers: [layer('tee'), layer('jeans', 1)], createdAt: '2026-12-01T00:00:00Z', deletedAt: null, ...patch,
})
const sunday = make('Sunday', { seasons: ['spring', 'autumn'], note: 'With socks' })
const picnic = make('Picnic', { favorite: true }), his = make('Match day', { owner: 'loompa', favorite: true })

function open(at = '#/outfits', { items = [tee, jeans] as Item[], outfits = [sunday, picnic, his] } = {}) {
  localStorage.setItem('defaultProfile', 'oompa')
  location.hash = at
  const backend = memoryBackend({ items, outfits, persistent: true })
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const view = render(<App backend={backend} processing={false} queries={queries} />)
  const find = async (id: string) => (await backend.listOutfits()).find((o) => o.id === id)!
  return { backend, find, user: userEvent.setup(), refetch: () => act(() => queries.invalidateQueries()), ...view }
}
beforeEach(() => void vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null))
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
const names = () => screen.queryAllByTestId('outfit').map((el) => el.getAttribute('aria-label')).sort()
const shows = (...expected: string[]) => waitFor(() => expect(names()).toEqual(expected.sort()))
const press = (user: ReturnType<typeof userEvent.setup>, name: string) => user.click(screen.getByRole('button', { name }))
const page = async (name: string) => within(await screen.findByRole('dialog', { name }))

test('lists my outfits like a shop, and filters by season, owner and favorites together', async () => {
  const { user } = open()
  await shows('Sunday', 'Picnic')
  expect(screen.getByText('2 outfits')).toBeInTheDocument()
  await press(user, 'Spring')
  await shows('Sunday')
  await press(user, 'Autumn')
  await shows('Sunday')
  await press(user, 'All')
  await press(user, "Both people's outfits")
  await shows('Sunday', 'Picnic', 'Match day')
  await press(user, 'Favorites')
  await shows('Picnic', 'Match day')
  await press(user, 'Loompa')
  await shows('Match day')
  await press(user, 'Winter')
  expect(await screen.findByText('Nothing matches these filters.')).toBeInTheDocument()
})
test('an empty gallery leads to making an outfit', async () => {
  const { user } = open('#/outfits', { outfits: [] })
  expect(await screen.findByText('No outfits yet.')).toBeInTheDocument()
  await user.click(screen.getByRole('link', { name: 'Create an outfit' }))
  expect(await screen.findByRole('heading', { name: 'Create an outfit' })).toBeInTheDocument()
})
test('an outfit opens as a page with its seasons, note and items, and each item opens its own page', async () => {
  const { user } = open()
  await user.click(await screen.findByRole('link', { name: 'Sunday' }))
  const outfit = await page('Sunday')
  for (const text of ['Spring, autumn', 'With socks', 'Oompa', '2 pieces']) expect(outfit.getByText(text)).toBeInTheDocument()
  await user.click(outfit.getByRole('button', { name: /Tee/ }))
  await user.click((await page('Swap Tee')).getByRole('button', { name: 'See this piece' }))
  const item = await page('Tee')
  expect(item.getByText('Zara')).toBeInTheDocument()
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('dialog', { name: 'Tee' })).toBeNull()
  expect(screen.getByRole('dialog', { name: 'Sunday' })).toBeInTheDocument()
})
test('the heart saves at once', async () => {
  const { user, find } = open('#/outfits/Sunday')
  await user.click((await page('Sunday')).getByRole('button', { name: 'Favorite' }))
  await waitFor(async () => expect((await find('Sunday')).favorite).toBe(true))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Favorite' })).toHaveAttribute('aria-pressed', 'true'))
})
test('the heart on a tile saves without opening the outfit', async () => {
  const { user, backend, find } = open()
  await user.click(await screen.findByRole('button', { name: 'Favorite Sunday' }))
  await waitFor(async () => expect((await find('Sunday')).favorite).toBe(true))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Favorite Sunday' })).toHaveAttribute('aria-pressed', 'true'))
  expect(screen.queryByRole('dialog')).toBeNull()
  backend.updateOutfit = async () => { throw new TypeError('Failed to fetch') }
  await press(user, 'Favorite Sunday')
  expect(await screen.findByRole('alert')).toHaveTextContent("That didn't save. Try again.")
})
test('Duplicate makes a copy for whoever is using the app and leaves the first alone', async () => {
  const { user, backend, find } = open('#/outfits/Match day')
  await user.click((await page('Match day')).getByRole('button', { name: 'Duplicate' }))
  const copy = await page('Match day (copy)')
  expect(copy.getByText('Oompa')).toBeInTheDocument()
  expect(await find('Match day')).toEqual(his)
  const [saved] = (await backend.listOutfits()).filter((o) => o.name === 'Match day (copy)')
  expect(saved).toMatchObject({ owner: 'oompa', favorite: false, seasons: ['summer'], layers: his.layers })
})
test('Delete moves an outfit to Recently deleted, and it can be restored', async () => {
  const { user, find } = open('#/outfits/Sunday')
  await user.click((await page('Sunday')).getByRole('button', { name: 'Delete' }))
  await user.click((await page('Delete Sunday?')).getByRole('button', { name: 'Delete outfit' }))
  await shows('Picnic')
  await user.click(screen.getByRole('link', { name: 'Recently deleted' }))
  expect(await screen.findByText('Outfit, 30 days left')).toBeInTheDocument()
  await press(user, 'Restore Sunday')
  await waitFor(async () => expect((await find('Sunday')).deletedAt).toBeNull())
  expect(await screen.findByText('Nothing here.')).toBeInTheDocument()
})
test('Edit opens the canvas, and closing it without saving offers to go on', async () => {
  const { user, find } = open('#/outfits/Sunday', { items: [tee, jeans, makeItem({ id: 'hat', name: 'Hat', type: 'hat' })] })
  await user.click((await page('Sunday')).getByRole('link', { name: 'Edit' }))
  await screen.findByRole('heading', { name: 'Edit outfit' })
  await user.click(await screen.findByRole('button', { name: 'Add Hat' }))
  await user.click(screen.getByRole('link', { name: 'Close' }))
  const outfit = await page('Sunday')
  expect(outfit.getByText('You have changes you have not saved.')).toBeInTheDocument()
  await user.click(outfit.getByRole('link', { name: 'Continue editing' }))
  expect(await screen.findByRole('button', { name: 'Choose Hat on the canvas' })).toBeInTheDocument()
  expect((await find('Sunday')).layers).toHaveLength(2)
})
test('an item that was deleted still shows in the outfit, and one that is gone for good does not', async () => {
  open('#/outfits/Sunday', { items: [{ ...tee, deletedAt: '2026-12-20T00:00:00Z' }] })
  const outfit = await page('Sunday')
  expect(outfit.getByText('1 piece')).toBeInTheDocument()
  expect(outfit.getByRole('button', { name: /Tee.*Recently deleted/ })).toBeInTheDocument()
})
test('without a connection outfits can be browsed but not changed', async () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  open('#/outfits/Sunday')
  const outfit = await page('Sunday')
  for (const name of ['Favorite', 'Duplicate', 'Delete']) expect(outfit.getByRole('button', { name })).toBeDisabled()
})
test('a change that fails says so', async () => {
  const { user, backend } = open('#/outfits/Sunday')
  backend.updateOutfit = async () => { throw new TypeError('Failed to fetch') }
  await user.click((await page('Sunday')).getByRole('button', { name: 'Favorite' }))
  expect(await screen.findByRole('alert')).toHaveTextContent("That didn't save. Try again.")
})
test('only outfits near the screen are drawn', async () => {
  const watched = new Map<Element, (near: boolean) => void>()
  vi.stubGlobal('IntersectionObserver', class {
    constructor(private tell: (entries: { isIntersecting: boolean }[]) => void) {}
    observe(el: Element) { watched.set(el, (near) => this.tell([{ isIntersecting: near }])) }
    disconnect() {}
  })
  open()
  await shows('Sunday', 'Picnic')
  const drawn = () => document.querySelectorAll('[data-testid="outfit"] .outfit').length
  expect(drawn()).toBe(0)
  const [first] = [...watched.values()]
  act(() => first(true))
  expect(drawn()).toBe(1)
  act(() => first(false))
  expect(drawn()).toBe(0)
})
test('the address of an outfit that is gone says so', async () => {
  const { user } = open('#/outfits/missing')
  expect(await screen.findByText('This outfit is gone.')).toBeInTheDocument()
  await user.click(screen.getByRole('link', { name: 'See your outfits' }))
  await shows('Sunday', 'Picnic')
})
test('the filters are still set after editing an outfit', async () => {
  const { user } = open()
  await shows('Sunday', 'Picnic')
  await press(user, 'Spring')
  await user.click(screen.getByRole('link', { name: 'Sunday' }))
  await user.click((await page('Sunday')).getByRole('link', { name: 'Edit' }))
  await user.click(await screen.findByRole('link', { name: 'Close' }))
  await user.click((await page('Sunday')).getByRole('button', { name: 'Close' }))
  await shows('Sunday')
  expect(screen.getByRole('button', { name: 'Spring' })).toHaveAttribute('aria-pressed', 'true')
  await press(user, 'Switch to Loompa')
  await press(user, 'All')
  await shows('Match day')
})
test('Recently deleted draws only what is near the screen too', async () => {
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} })
  const deletedAt = new Date().toISOString()
  open('#/trash', { items: [{ ...tee, deletedAt }, jeans], outfits: [{ ...sunday, deletedAt }] })
  expect(await screen.findByRole('button', { name: 'Restore Sunday' })).toBeInTheDocument()
  expect(document.querySelectorAll('.rows .outfit, .rows img, .rows .loading')).toHaveLength(0)
})

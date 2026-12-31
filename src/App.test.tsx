import { QueryClient } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { App } from './App'
import { memoryBackend } from './data/memoryBackend'
import type { Item, Outfit, ProfileId } from './domain/types'
import { makeItem } from './test/makeItem'

const closet = [
  makeItem({ id: 'tee', type: 'top', color: 'white' }),
  makeItem({ id: 'jeans', type: 'bottom', color: 'blue', name: 'Baggy jeans' }),
  makeItem({ id: 'shades', type: 'sunglasses', color: 'black' }),
  makeItem({ id: 'dress', type: 'dress', color: 'pink', owner: 'loompa' }),
]
function open(items: Item[] = closet, { profile = 'oompa' as ProfileId | null, outfits = [] as Outfit[], loggedIn = true } = {}) {
  if (profile) localStorage.setItem('defaultProfile', profile)
  const backend = memoryBackend({ items, outfits, loggedIn })
  location.hash = '#/'
  const queries = new QueryClient()
  const view = render(<App backend={backend} processing={false} queries={queries} />)
  return { backend, user: userEvent.setup(), refetch: () => act(() => queries.invalidateQueries()), ...view }
}
const items = () => screen.queryAllByTestId('item').map((el) => el.getAttribute('aria-label'))
const showsItems = (...names: string[]) => waitFor(() => expect(items().sort()).toEqual(names.sort()))
const online = (value: boolean) => vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(value)
afterEach(() => vi.restoreAllMocks())

test('asks for the login first, and says so when it is wrong', async () => {
  const { user } = open(closet, { loggedIn: false })
  await user.type(await screen.findByLabelText('Email'), 'us@example.com')
  await user.type(screen.getByLabelText('Password'), 'wrong')
  await user.click(screen.getByRole('button', { name: 'Log in' }))
  expect(await screen.findByRole('alert')).toHaveTextContent("That email and password don't match.")
  await user.clear(screen.getByLabelText('Password'))
  await user.type(screen.getByLabelText('Password'), 'right')
  await user.click(screen.getByRole('button', { name: 'Log in' }))
  await showsItems('White top', 'Baggy jeans', 'Black sunglasses')
})
test('the first launch asks who uses this phone, and remembers', async () => {
  const { user } = open(closet, { profile: null })
  await screen.findByText('Who uses this phone?')
  await user.click(screen.getByRole('button', { name: 'Loompa' }))
  await showsItems('Pink dress')
  expect(localStorage.getItem('defaultProfile')).toBe('loompa')
  expect(document.documentElement.dataset.profile).toBe('loompa')
})
test('switching profile changes the closet and color but not the default for this phone', async () => {
  const { user, unmount, backend } = open()
  await showsItems('White top', 'Baggy jeans', 'Black sunglasses')
  await user.click(screen.getByRole('button', { name: 'Switch to Loompa' }))
  await showsItems('Pink dress')
  expect(document.documentElement.dataset.profile).toBe('loompa')
  expect(localStorage.getItem('defaultProfile')).toBe('oompa')
  unmount()
  render(<App backend={backend} processing={false} />)
  await showsItems('White top', 'Baggy jeans', 'Black sunglasses')
})
test('filters by accessories, by color and by both closets', async () => {
  const { user } = open()
  await showsItems('White top', 'Baggy jeans', 'Black sunglasses')
  await user.click(screen.getByRole('button', { name: 'Accessories' }))
  await showsItems('Black sunglasses')
  await user.click(screen.getByRole('button', { name: 'All types' }))
  await user.click(screen.getByRole('button', { name: 'Both closets' }))
  await user.selectOptions(screen.getByLabelText('Color'), 'pink')
  await showsItems('Pink dress')
  await user.selectOptions(screen.getByLabelText('Color'), 'red')
  expect(await screen.findByText('Nothing matches these filters.')).toBeInTheDocument()
})
test('lists clothes like a shop: name and brand under each photo, and how many there are', async () => {
  open([makeItem({ id: 'a', name: 'Baggy jeans', brand: 'Bershka', type: 'bottom', color: 'blue' }), makeItem({ id: 'b', type: 'top', color: 'white' })])
  const [tee, jeans] = await screen.findAllByTestId('item') // tops come before bottoms
  expect(jeans).toHaveTextContent('Baggy jeans')
  expect(jeans).toHaveTextContent('Bershka')
  expect(tee).toHaveTextContent('White top')
  expect(screen.getByText('2 items')).toBeInTheDocument()
})
test('all types are shown in sections with a count, sorted by color, and one type on its own', async () => {
  const { user } = open([
    makeItem({ id: 'jeans', type: 'bottom', name: 'Jeans' }), makeItem({ id: 'red', color: 'red', name: 'Red tee', createdAt: '2026-12-09T00:00:00Z' }),
    makeItem({ id: 'white', color: 'white', name: 'White tee' }), makeItem({ id: 'cap', type: 'hat', name: 'Cap' }), makeItem({ id: 'shades', type: 'sunglasses', name: 'Shades' }),
  ])
  const tops = within(await screen.findByRole('region', { name: 'Tops 2' }))
  expect(tops.getAllByTestId('item').map((el) => el.getAttribute('aria-label'))).toEqual(['White tee', 'Red tee'])
  const headings = () => screen.queryAllByRole('region').map((el) => el.textContent!.match(/^[A-Z][a-z]+/)![0])
  expect(headings()).toEqual(['Tops', 'Bottoms', 'Sunglasses', 'Hats'])
  await user.click(screen.getByRole('button', { name: 'Accessories' }))
  expect(headings()).toEqual(['Sunglasses', 'Hats'])
  await user.click(within(screen.getByRole('group', { name: 'Type' })).getByRole('button', { name: 'Tops' }))
  expect(headings()).toEqual([])
  await showsItems('White tee', 'Red tee')
})
test('closet photos load only when they are close to being seen', async () => {
  const tell: ((entries: { isIntersecting: boolean }[]) => void)[] = []
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback: (entries: { isIntersecting: boolean }[]) => void) { tell.push(callback) }
    observe() {}
    disconnect() {}
  })
  open()
  await showsItems('White top', 'Baggy jeans', 'Black sunglasses')
  const photos = () => document.querySelectorAll('[data-testid="item"] :is(img, .loading)')
  expect(photos()).toHaveLength(0)
  act(() => tell[0]([{ isIntersecting: true }]))
  expect(photos()).toHaveLength(1)
  vi.unstubAllGlobals()
})
test('an item opens as a product page, with the form only when asked for', async () => {
  const back = { imagePath: 'back-img', thumbPath: 'back-thumb', originalPath: null, adjust: null, zip: null, width: 1, height: 1 } as unknown as Item['backPhoto']
  const { user } = open([makeItem({ id: 'a', name: 'Baggy jeans', brand: 'Bershka', note: 'Size 32', type: 'bottom', color: 'blue', backPhoto: back })])
  await user.click(await screen.findByRole('button', { name: 'Baggy jeans' }))
  const page = within(await screen.findByRole('dialog', { name: 'Baggy jeans' }))
  for (const text of ['Bershka', 'Blue', 'Bottoms', 'Oompa', 'Size 32']) expect(page.getByText(text)).toBeInTheDocument()
  expect(page.getByRole('group', { name: 'Photos' }).children).toHaveLength(2)
  expect(page.queryByLabelText('Brand (optional)')).toBeNull()
  await user.click(page.getByRole('button', { name: 'Edit details' }))
  expect(page.getByLabelText('Brand (optional)')).toHaveValue('Bershka')
  await user.click(page.getByRole('button', { name: 'Cancel' }))
  expect(page.queryByLabelText('Brand (optional)')).toBeNull()
})
test('explains itself when a closet is empty', async () => {
  open([])
  expect(await screen.findByText('This closet is empty.')).toBeInTheDocument()
})
test('the check tray says why each item is there, and labeling one moves it to the closet', async () => {
  const waiting = (id: string, checkReason: Item['checkReason']) => makeItem({ id, status: 'check', checkReason, type: null, color: null })
  const { user } = open([waiting('a', 'waiting_label'), waiting('b', 'no_transparency'), waiting('c', 'empty_cutout'),
    makeItem({ id: 'd', status: 'check', checkReason: 'unsure', type: 'jacket', color: 'grey' })])
  await user.click(await screen.findByRole('link', { name: 'Check these: 4 items' }))
  for (const reason of ['Choose type and color', 'Background not removed', 'Nothing found in the photo', 'Not sure about this one'])
    expect(await screen.findByText(reason)).toBeInTheDocument()
  await user.click(screen.getByText('Not sure about this one'))
  const sheet = await screen.findByRole('dialog')
  expect(within(sheet).getByLabelText('Type')).toHaveValue('jacket')
  await user.click(within(sheet).getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(screen.queryByText('Not sure about this one')).toBeNull())
})
test('a label arriving while an item is open keeps the sheet and what was typed', async () => {
  const { user, backend, refetch } = open([makeItem({ id: 'a', status: 'check', checkReason: 'waiting_label', type: null, color: null })])
  await user.click(await screen.findByRole('link', { name: 'Check these: 1 item' }))
  await user.click(await screen.findByText('Choose type and color'))
  await user.type(await screen.findByLabelText('Brand (optional)'), 'Zara')
  await backend.updateItem('a', { type: 'hat', color: 'green', status: 'ready', checkReason: null })
  await refetch()
  const sheet = within(screen.getByRole('dialog'))
  await waitFor(() => expect(sheet.getByLabelText('Type')).toHaveValue('hat'))
  expect(sheet.getByLabelText('Brand (optional)')).toHaveValue('Zara')
  await user.click(sheet.getByRole('button', { name: 'Save' }))
  await waitFor(async () => expect((await backend.listItems())[0]).toMatchObject({ type: 'hat', color: 'green', brand: 'Zara' }))
})
test('a photo that failed can be tried again or deleted, but not saved', async () => {
  const { user, backend } = open([makeItem({ id: 'a', status: 'check', checkReason: 'failed', attempts: 3, type: null, color: null, imagePath: null, thumbPath: null, originalPath: null })])
  await user.click(await screen.findByRole('link', { name: 'Check these: 1 item' }))
  await user.click(await screen.findByText("This photo couldn't be opened"))
  const sheet = within(await screen.findByRole('dialog'))
  await user.selectOptions(sheet.getByLabelText('Type'), 'hat')
  await user.selectOptions(sheet.getByLabelText('Color'), 'green')
  expect(sheet.getByRole('button', { name: 'Save' })).toBeDisabled()
  expect(sheet.getByRole('button', { name: 'Delete' })).toBeEnabled()
  await user.click(sheet.getByRole('button', { name: 'Try again' }))
  await waitFor(async () => expect((await backend.listItems())[0]).toMatchObject({ status: 'incoming', checkReason: null, attempts: 0 }))
})
test('an item needs a type and color before it can be saved', async () => {
  const { user } = open([makeItem({ id: 'a', status: 'check', checkReason: 'waiting_label', type: null, color: null })])
  await user.click(await screen.findByRole('link', { name: 'Check these: 1 item' }))
  await user.click(await screen.findByText('Choose type and color'))
  const save = await screen.findByRole('button', { name: 'Save' })
  expect(save).toBeDisabled()
  await user.selectOptions(within(screen.getByRole('dialog')).getByLabelText('Type'), 'hat')
  await user.selectOptions(within(screen.getByRole('dialog')).getByLabelText('Color'), 'green')
  expect(save).toBeEnabled()
})
test("edits an item's details, including whose it is", async () => {
  const { user, backend } = open()
  await user.click(await screen.findByRole('button', { name: 'Baggy jeans' }))
  await user.click(await screen.findByRole('button', { name: 'Edit details' }))
  const sheet = within(await screen.findByRole('dialog'))
  await user.selectOptions(sheet.getByLabelText('Owner'), 'loompa')
  await user.type(sheet.getByLabelText('Brand (optional)'), 'Zara')
  await user.click(sheet.getByRole('button', { name: 'Save' }))
  await showsItems('White top', 'Black sunglasses')
  expect((await backend.listItems()).find((i) => i.id === 'jeans')).toMatchObject({ owner: 'loompa', brand: 'Zara', name: 'Baggy jeans' })
})
test('saving is off without a connection', async () => {
  online(false)
  const { user } = open()
  expect(await screen.findByText("You're offline. You can browse, but not save.")).toBeInTheDocument()
  await user.click(await screen.findByRole('button', { name: 'Baggy jeans' }))
  await user.click(await screen.findByRole('button', { name: 'Edit details' }))
  expect(await screen.findByRole('button', { name: 'Save' })).toBeDisabled()
})
test('a failed save says so and keeps what was typed', async () => {
  const { user, backend } = open()
  backend.updateItem = async () => { throw new Error('down') }
  await user.click(await screen.findByRole('button', { name: 'Baggy jeans' }))
  await user.click(await screen.findByRole('button', { name: 'Edit details' }))
  await user.type(await screen.findByLabelText('Note (optional)'), 'hem')
  await user.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByRole('alert')).toHaveTextContent("That didn't save. Try again.")
  expect(screen.getByLabelText('Note (optional)')).toHaveValue('hem')
})
test('deleting names the outfits it affects, and the item can be restored', async () => {
  const outfit: Outfit = {
    id: 'o', owner: 'oompa', name: 'Sunday', note: null, seasons: ['spring'], favorite: false, createdAt: '', deletedAt: null,
    layers: [{ itemId: 'jeans', x: 0, y: 0, width: 1, rotation: 0, z: 0, open: 0 }],
  }
  const { user } = open(closet, { outfits: [outfit] })
  await user.click(await screen.findByRole('button', { name: 'Baggy jeans' }))
  await user.click(await screen.findByRole('button', { name: 'Delete' }))
  expect(await screen.findByText(/Sunday/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Delete item' }))
  await showsItems('White top', 'Black sunglasses')
  await user.click(screen.getByRole('link', { name: 'Recently deleted' }))
  expect(await screen.findByText('30 days left')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Restore Baggy jeans' }))
  expect(await screen.findByText('Nothing here.')).toBeInTheDocument()
})
test('a shop photo is only used after confirming it is the same item, and can be undone', async () => {
  const shop = makeItem({ id: 'shop', type: 'bottom', color: 'blue', name: 'Shop picture', imagePath: 'shop-img', createdAt: new Date().toISOString() })
  const { user, backend } = open([...closet, shop])
  await user.click(await screen.findByRole('button', { name: 'Baggy jeans' }))
  await user.click(await screen.findByRole('button', { name: 'Replace photo' }))
  await user.click(await screen.findByRole('button', { name: 'Use Shop picture' }))
  expect(await screen.findByText('Is this exactly the same item?')).toBeInTheDocument()
  expect((await backend.listItems()).find((i) => i.id === 'jeans')?.imagePath).not.toBe('shop-img')
  await user.click(screen.getByRole('button', { name: "Yes, it's the same" }))
  await waitFor(async () => expect((await backend.listItems()).find((i) => i.id === 'jeans')?.imagePath).toBe('shop-img'))
  await user.click(await screen.findByRole('button', { name: 'Switch back to my photo' }))
  await waitFor(async () => expect((await backend.listItems()).find((i) => i.id === 'jeans')?.imagePath).not.toBe('shop-img'))
})
test('changing a back photo says the old one goes, and that the separate item goes too', async () => {
  const back = { imagePath: 'b', thumbPath: 'b', originalPath: 'b', adjust: null, fit: null, clean: false, zip: null, width: 1, height: 1, crop: { x: 0, y: 0, w: 1, h: 1 } }
  const fresh = makeItem({ id: 'fresh', name: 'New back', createdAt: new Date().toISOString() })
  const { user } = open([makeItem({ id: 'tee', backPhoto: back }), fresh])
  await user.click(await screen.findByRole('button', { name: 'White top' }))
  await user.click(await screen.findByRole('button', { name: 'Change back photo' }))
  await user.click(await screen.findByRole('button', { name: 'Use New back' }))
  expect(screen.getByRole('dialog')).toHaveTextContent('It replaces the back photo you have now.')
  expect(screen.getByRole('dialog')).toHaveTextContent('"New back" stops being a separate item.')
})
test('the add button explains both ways: a shop picture made of an own photo, and a shop picture as it is', async () => {
  const { user } = open([])
  await user.click(await screen.findByRole('button', { name: 'Add clothes' }))
  const sheet = within(await screen.findByRole('dialog', { name: 'Add clothes' }))
  for (const text of [/Gemini irons your photo/, /The green goes away by itself/, /Add to Closet/, /straight above/]) expect(sheet.getAllByText(text).length).toBeGreaterThan(0)
  expect(sheet.getByRole('button', { name: 'Choose photos' })).toBeEnabled()
  expect(sheet.getByRole('button', { name: 'Add finished pictures' })).toBeEnabled()
})
test('the bar at the bottom leads to each page and marks the current one', async () => {
  const { user } = open()
  const bar = within(await screen.findByRole('navigation'))
  const current = () => bar.getAllByRole('link').filter((l) => l.getAttribute('aria-current') === 'page').map((l) => l.textContent)
  expect(bar.getAllByRole('link').map((l) => l.textContent)).toEqual(['Closet', 'Create', 'Outfits', 'Calendar'])
  expect(current()).toEqual(['Closet'])
  await user.click(bar.getByRole('link', { name: 'Create' }))
  expect(current()).toEqual(['Create'])
  await user.click(bar.getByRole('link', { name: 'Outfits' }))
  expect(await screen.findByText('No outfits yet.')).toBeInTheDocument()
  expect(current()).toEqual(['Outfits'])
  await user.click(bar.getByRole('link', { name: 'Closet' }))
  await showsItems('White top', 'Baggy jeans', 'Black sunglasses')
})

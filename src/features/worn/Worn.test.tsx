import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, test, vi } from 'vitest'
import type { Figure } from '../../body/order'
import { BODY, type Shapes } from '../../body/shape'
import type { Problem } from '../../body/WornView'
import type { Backend } from '../../data/backend'
import { BackendProvider } from '../../data/hooks'
import { memoryBackend } from '../../data/memoryBackend'
import type { Item, Layer, Outfit } from '../../domain/types'
import { makeItem } from '../../test/makeItem'
import { ItemSheet } from '../closet/ItemSheet'
import { WornItemView, WornOutfit } from './Worn'

// The model itself needs a real screen. Here it only says what it was asked to show.
const model = vi.hoisted(() => ({ last: null as null | { figures: Figure[]; shapes: Shapes; onProblem: (p: Problem) => void }, starts: 0, broken: false }))
vi.mock('../../body/WornView', async () => {
  const { useEffect } = await import('react')
  return { default: (props: { figures: Figure[]; shapes: Shapes; label: string; onProblem: (p: Problem) => void }) => {
    if (model.broken) throw new Error('could not load')
    model.last = props
    useEffect(() => void model.starts++, [])
    return <div role="img" aria-label={props.label} />
  } }
})
vi.mock('./basics', async (real) => ({
  ...await real<typeof import('./basics')>(),
  basic: async (name: string, owner: 'oompa' | 'loompa') => ({ item: makeItem({ id: `basic-${name}`, owner, imagePath: `basic/${name}` }), image: new Blob(['x']), clean: true }),
}))
beforeEach(() => { model.last = null; model.starts = 0; model.broken = false; vi.restoreAllMocks() })

const file = new Blob(['photo'])
const files = (...items: Item[]) => new Map(items.flatMap((i) => [[i.imagePath!, file], ...(i.backPhoto ? [[i.backPhoto.imagePath, file] as [string, Blob]] : [])] as [string, Blob][]))
function show(page: React.ReactNode, backend: Backend) {
  return render(<BackendProvider value={backend}><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter>{page}</MemoryRouter></QueryClientProvider></BackendProvider>)
}
const worn = () => model.last!.figures[0].clothes.map((c) => c.item.id)
const tee = makeItem({ id: 'tee', name: 'White tee', owner: 'loompa', imagePath: 'tee' })
const tell = (p: Problem) => act(() => model.last!.onProblem(p))
const openItem = async (item: Item, backend = memoryBackend({ items: [item], files: files(item) })) => {
  const user = userEvent.setup(), page = show(<ItemSheet item={item} onClose={() => {}} />, backend)
  await user.click(screen.getByRole('button', { name: 'Worn' }))
  return { user, page }
}

test('an item opens on its photo, and Worn shows it on its owner with plain clothes beside it', async () => {
  const { user } = await openItem(tee)
  expect(await screen.findByRole('img', { name: 'White tee on Loompa' })).toBeInTheDocument()
  expect(worn()).toEqual(['tee', 'basic-trousers'])
  await user.click(screen.getByRole('button', { name: 'Photo' }))
  expect(screen.queryByRole('img', { name: 'White tee on Loompa' })).toBeNull()
  expect(screen.getByRole('group', { name: 'Photos' })).toBeInTheDocument()
})
test.each<[string, Partial<Item>, string[]]>([
  ['a dress stands alone', { type: 'dress' }, ['a']],
  ['trousers get a tee', { type: 'bottom' }, ['a', 'basic-tee']],
  ['a jacket gets both', { type: 'jacket' }, ['a', 'basic-tee', 'basic-trousers']],
  ['a jumper gets trousers', { type: 'jumper' }, ['a', 'basic-trousers']],
  ['a jumper with a zip gets a tee as well', { type: 'jumper', zip: { top: { x: 0.5, y: 0 }, bottom: { x: 0.5, y: 1 } } }, ['a', 'basic-tee', 'basic-trousers']],
])('%s', async (_, patch, ids) => {
  await openItem(makeItem({ id: 'a', imagePath: `p-${patch.type}`, ...patch }))
  await waitFor(() => expect(model.last).not.toBeNull())
  expect(worn()).toEqual(ids)
})
test('the other person can try it on, in their own body, without starting the drawing again', async () => {
  const own = { ...BODY.oompa, height: 1.5 }
  const { user } = await openItem(tee, memoryBackend({ items: [tee], files: files(tee), profiles: [{ id: 'oompa', shape: own }] }))
  await screen.findByRole('img', { name: 'White tee on Loompa' })
  await user.click(screen.getByRole('button', { name: 'On Oompa' }))
  await waitFor(() => expect(model.last!.figures[0].profile).toBe('oompa'))
  expect(model.last!.figures[0].clothes[1].item.owner).toBe('oompa')
  expect(model.last!.shapes).toEqual({ oompa: own })
  expect(model.starts).toBe(1)
})
test('shoes and bags have no Worn view', () => {
  show(<ItemSheet item={makeItem({ type: 'bag' })} onClose={() => {}} />, memoryBackend())
  expect(screen.queryByRole('button', { name: 'Worn' })).toBeNull()
})
test('an item the model cannot wear shows its photo and says so, never an empty model', async () => {
  await openItem(tee)
  await waitFor(() => expect(model.last).not.toBeNull())
  tell({ kind: 'cannot-dress', itemIds: ['tee'] })
  expect(await screen.findByText(/can't be shown on the model/)).toBeInTheDocument()
  expect(screen.queryByRole('img', { name: 'White tee on Loompa' })).toBeNull()
})
test('the other person can still try on what one cannot wear, and an answer that comes late counts only for whom it was asked', async () => {
  const { user } = await openItem(tee)
  await waitFor(() => expect(model.last).not.toBeNull())
  const late = model.last!.onProblem
  act(() => late({ kind: 'cannot-dress', itemIds: ['tee'] }))
  await screen.findByText(/can't be shown on the model/)
  await user.click(screen.getByRole('button', { name: 'On Oompa' }))
  expect(await screen.findByRole('img', { name: 'White tee on Oompa' })).toBeInTheDocument()
  act(() => late({ kind: 'cannot-dress', itemIds: ['tee'] }))
  expect(screen.getByRole('img', { name: 'White tee on Oompa' })).toBeInTheDocument()
})
test('on a phone without 3D it shows the photo, for whoever is chosen next as well', async () => {
  const { user } = await openItem(tee)
  await waitFor(() => expect(model.last).not.toBeNull())
  tell({ kind: 'not-supported' }) // it says so only once
  expect(await screen.findByText(/can't be shown on the model/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'On Oompa' }))
  await act(() => new Promise((done) => setTimeout(done, 20)))
  expect(screen.getByText(/can't be shown on the model/)).toBeInTheDocument()
  expect(screen.queryByRole('status')).toBeNull()
})
test('a photo that cannot be loaded says so, and is there after another try', async () => {
  const item = makeItem({ ...tee, imagePath: 'late-photo' }), backend = memoryBackend({ items: [item], files: files(item) }), read = backend.readFile
  backend.readFile = async () => { throw new Error('offline') }
  const { user } = await openItem(item, backend)
  expect(await screen.findByText(/could not be loaded/)).toBeInTheDocument()
  expect(screen.queryByText(/lies flat/)).toBeNull()
  backend.readFile = read
  await user.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByRole('img', { name: 'White tee on Loompa' })).toBeInTheDocument()
})
test('it tries again by itself when the connection comes back', async () => {
  const item = makeItem({ ...tee, imagePath: 'later-photo' }), backend = memoryBackend({ items: [item], files: files(item) }), read = backend.readFile
  const line = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  backend.readFile = async () => { throw new Error('offline') }
  await openItem(item, backend)
  await screen.findByText(/could not be loaded/)
  backend.readFile = read
  line.mockReturnValue(true)
  act(() => void dispatchEvent(new Event('online')))
  expect(await screen.findByRole('img', { name: 'White tee on Loompa' })).toBeInTheDocument()
})
test('3D code that did not load shows the photo and can be tried again', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  model.broken = true
  const { user } = await openItem(tee)
  expect(await screen.findByText(/could not be loaded/)).toBeInTheDocument()
  model.broken = false
  await user.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByRole('img', { name: 'White tee on Loompa' })).toBeInTheDocument()
})
test('it is dressed again when the photo or the fit changes while the page is open', async () => {
  const other = makeItem({ ...tee, imagePath: 'tee-2' }), backend = memoryBackend({ items: [tee], files: files(tee, other), persistent: true }), queries = new QueryClient()
  const page = (item: Item) => <BackendProvider value={backend}><QueryClientProvider client={queries}><WornItemView item={item} /></QueryClientProvider></BackendProvider>
  const { rerender } = render(page(tee)), first = () => model.last!.figures[0].clothes[0].item
  await waitFor(() => expect(model.last).not.toBeNull())
  rerender(page(other))
  await waitFor(() => expect(first().imagePath).toBe('tee-2'))
  rerender(page({ ...other, cut: 'tight' }))
  await waitFor(() => expect(first().cut).toBe('tight'))
})
test('a trouble with only the plain clothes, or one that may pass, leaves the model there', async () => {
  await openItem(tee)
  await waitFor(() => expect(model.last).not.toBeNull())
  tell({ kind: 'cannot-dress', itemIds: ['basic-trousers'] })
  tell({ kind: 'failed' })
  await new Promise((done) => setTimeout(done, 20))
  expect(screen.getByRole('img', { name: 'White tee on Loompa' })).toBeInTheDocument()
})
test('a perfect picture is worn as it is, unless its back photo is an ordinary one', async () => {
  const back = { imagePath: 'back', thumbPath: 'back', originalPath: 'back', width: 1, height: 1, crop: { x: 0, y: 0, w: 1, h: 1 }, zip: null, adjust: null, fit: null, clean: false }
  const { page } = await openItem(makeItem({ ...tee, imagePath: 'clean-1', clean: true }))
  await waitFor(() => expect(model.last?.figures[0].clothes[0].clean).toBe(true))
  page.unmount()
  const both = makeItem({ ...tee, imagePath: 'clean-2', clean: true, backPhoto: back })
  await openItem(both, memoryBackend({ items: [both], files: files(both) }))
  await waitFor(() => expect(model.last?.figures[0].clothes[0].back).toBeDefined())
  expect(model.last!.figures[0].clothes[0].clean).toBe(false)
})
test('the demo closet never names its figures, so nothing of it is kept on the phone', async () => {
  await openItem(tee)
  await waitFor(() => expect(model.last).not.toBeNull())
  expect(model.last!.figures[0].clothes[0].item.imagePath).toBeNull()
})

const layer = (itemId: string, z: number, open = 0): Layer => ({ itemId, x: 0, y: 0, width: 1, rotation: 0, z, open })
const outfit = (id: string, layers: Layer[]): Outfit => ({ id, owner: 'loompa', name: id, note: null, seasons: ['summer'], favorite: false, layers, createdAt: '', deletedAt: null })
const jeans = makeItem({ id: 'jeans', type: 'bottom', owner: 'loompa', imagePath: 'jeans' }), fleece = makeItem({ id: 'fleece', type: 'jumper', owner: 'loompa', imagePath: 'fleece' }), bag = makeItem({ id: 'bag', name: 'Brown bag', type: 'bag', imagePath: 'bag', thumbPath: 'bag' })

test('an outfit is worn whole, with its zips as open as they are, and the bag shown beside it', async () => {
  const items = [tee, jeans, fleece, bag]
  show(<WornOutfit outfit={outfit('Monday', [layer('jeans', 0), layer('tee', 1), layer('fleece', 2, 0.6), layer('bag', 3), layer('gone', 4)])} items={items} flat={<p>flat</p>} />, memoryBackend({ items, files: files(...items) }))
  expect(await screen.findByRole('img', { name: 'Monday on Loompa' })).toBeInTheDocument()
  expect(model.last!.figures[0].clothes.map((c) => [c.item.id, c.open])).toEqual([['jeans', 0], ['tee', 0], ['fleece', 0.6]])
  expect(screen.getByText('Not shown on the model')).toBeInTheDocument()
  expect(await screen.findByRole('img', { name: 'Brown bag' })).toBeInTheDocument()
})
test('one piece whose photo is missing does not take the outfit down', async () => {
  const lost = makeItem({ id: 'lost', name: 'Lost jumper', type: 'jumper', imagePath: 'lost-photo', thumbPath: 'bag' }), items = [tee, lost, bag], backend = memoryBackend({ items, files: files(tee, bag) })
  const read = backend.readFile
  backend.readFile = async (path) => { if (path === 'lost-photo') throw new Error('offline'); return read(path) }
  show(<WornOutfit outfit={outfit('Tuesday', [layer('tee', 0), layer('lost', 1)])} items={items} flat={<p>flat</p>} />, backend)
  await screen.findByRole('img', { name: 'Tuesday on Loompa' })
  expect(worn()).toEqual(['tee'])
  expect(await screen.findByRole('img', { name: 'Lost jumper' })).toBeInTheDocument()
  expect(screen.getByText('One photo could not be loaded.')).toBeInTheDocument()
  backend.readFile = async (path) => (path === 'lost-photo' ? file : read(path))
  await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }))
  await waitFor(() => expect(worn()).toEqual(['tee', 'lost']))
  expect(screen.queryByText('Not shown on the model')).toBeNull()
})
test('a piece the model cannot wear is shown as a picture, and without any piece left the flat picture is back', async () => {
  const items = [tee, jeans]
  show(<WornOutfit outfit={outfit('Friday', [layer('jeans', 0), layer('tee', 1)])} items={items} flat={<p>flat</p>} />, memoryBackend({ items, files: files(...items) }))
  await screen.findByRole('img', { name: 'Friday on Loompa' })
  tell({ kind: 'cannot-dress', itemIds: ['tee'] })
  expect(await screen.findByRole('img', { name: 'White tee' })).toBeInTheDocument()
  expect(screen.getByRole('img', { name: 'Friday on Loompa' })).toBeInTheDocument()
  tell({ kind: 'cannot-dress', itemIds: ['tee', 'jeans'] })
  expect(await screen.findByText('flat')).toBeInTheDocument()
  expect(screen.queryByRole('img', { name: 'Friday on Loompa' })).toBeNull()
})
test('while the photos of the next outfit load, the one before is not seen under its name', async () => {
  const slow = makeItem({ id: 'slow', type: 'top', owner: 'loompa', imagePath: 'slow-photo' }), items = [tee, slow], backend = memoryBackend({ items, files: files(...items) }), read = backend.readFile, queries = new QueryClient()
  let arrive = () => {}
  backend.readFile = async (path) => { if (path === 'slow-photo') await new Promise<void>((done) => (arrive = done)); return read(path) }
  const page = (o: Outfit) => <BackendProvider value={backend}><QueryClientProvider client={queries}><WornOutfit outfit={o} items={items} flat={null} /></QueryClientProvider></BackendProvider>
  const { rerender } = render(page(outfit('One', [layer('tee', 0)])))
  await screen.findByRole('img', { name: 'One on Loompa' })
  rerender(page(outfit('Two', [layer('slow', 0)])))
  expect(screen.queryByRole('img')).toBeNull()
  expect(screen.getByRole('status')).toHaveTextContent('Dressing the model')
  // Back to the first: its photos are there first, and the late one must not win.
  rerender(page(outfit('One', [layer('tee', 0)])))
  await screen.findByRole('img', { name: 'One on Loompa' })
  await act(async () => { arrive(); await new Promise((done) => setTimeout(done, 20)) })
  expect(worn()).toEqual(['tee'])
  expect(model.starts).toBe(1)
})
test('an outfit of only accessories keeps its flat picture', () => {
  show(<WornOutfit outfit={outfit('Bag', [layer('bag', 0)])} items={[bag]} flat={<p>flat</p>} />, memoryBackend())
  expect(screen.getByText('flat')).toBeInTheDocument()
  expect(screen.getByText(/Nothing in this outfit/)).toBeInTheDocument()
})
test('the next outfit starts with its own owner and keeps the same drawing', async () => {
  const items = [tee, jeans], backend = memoryBackend({ items, files: files(...items) }), user = userEvent.setup(), queries = new QueryClient()
  const page = (o: Outfit) => <BackendProvider value={backend}><QueryClientProvider client={queries}><WornOutfit outfit={o} items={items} flat={null} /></QueryClientProvider></BackendProvider>
  const { rerender } = render(page(outfit('One', [layer('tee', 0)])))
  await screen.findByRole('img', { name: 'One on Loompa' })
  await user.click(screen.getByRole('button', { name: 'On Oompa' }))
  await screen.findByRole('img', { name: 'One on Oompa' })
  rerender(page(outfit('Two', [layer('jeans', 0)])))
  await waitFor(() => expect(worn()).toEqual(['jeans']))
  expect(model.last!.figures[0].profile).toBe('loompa')
  expect(model.starts).toBe(1)
})

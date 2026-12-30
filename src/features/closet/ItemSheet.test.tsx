import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { expect, test, vi } from 'vitest'
import { BackendProvider } from '../../data/hooks'
import { memoryBackend } from '../../data/memoryBackend'
import type { Item, Photo } from '../../domain/types'
import { makeItem } from '../../test/makeItem'
import { ItemSheet } from './ItemSheet'

const other: Photo = { imagePath: 'other', thumbPath: 'other', originalPath: 'other', width: 1, height: 1, crop: { x: 0, y: 0, w: 1, h: 1 }, zip: null, adjust: null, fit: null, clean: false }
const open = (patch: Partial<Item>) => {
  const item = makeItem({ altPhoto: other, ...patch })
  const fresh = makeItem({ id: 'fresh', name: 'Shop picture', createdAt: new Date().toISOString() })
  render(<BackendProvider value={memoryBackend({ items: [item, fresh] })}><QueryClientProvider client={new QueryClient()}>
    <MemoryRouter><ItemSheet item={item} onClose={() => {}} /></MemoryRouter>
  </QueryClientProvider></BackendProvider>)
}

test.each<[string, Partial<Item>]>([
  ['Switch back to my photo', { photoIsShop: true }],
  ['Use the shop photo', { photoIsShop: false }],
  ['Use the other photo', { photoIsShop: false, altIsOwn: true }],
])('the button to change photos says "%s" when that is what it does', (name, patch) => {
  open(patch)
  expect(screen.getAllByRole('button').map((b) => b.textContent).filter((t) => /photo$/.test(t!) && /my|shop|other/.test(t!))).toEqual([name])
})
test('before a shop photo replaces one of two own photos, it says which one stays', async () => {
  const user = userEvent.setup()
  open({ altIsOwn: true })
  await user.click(screen.getByRole('button', { name: 'Replace photo' }))
  await user.click(await screen.findByRole('button', { name: 'Use Shop picture' }))
  expect(screen.getByRole('dialog')).toHaveTextContent('The photo you use now is kept, so you can switch back. Your other photo is removed.')
})

test('says whether something is worn tight or baggy, and keeps it off trousers', async () => {
  const user = userEvent.setup(), item = makeItem(), backend = memoryBackend({ items: [item] })
  render(<BackendProvider value={backend}><QueryClientProvider client={new QueryClient()}><MemoryRouter><ItemSheet item={item} onClose={() => {}} /></MemoryRouter></QueryClientProvider></BackendProvider>)
  await user.click(screen.getByRole('button', { name: 'Edit details' }))
  expect(screen.getByLabelText('Fit')).toHaveValue('')
  await user.selectOptions(screen.getByLabelText('Fit'), 'Tight')
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(async () => expect((await backend.listItems())[0].cut).toBe('tight'))
  await user.selectOptions(screen.getByLabelText('Type'), 'Bottoms')
  expect(screen.queryByLabelText('Fit')).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(async () => expect((await backend.listItems())[0]).toMatchObject({ type: 'bottom', cut: null }))
})

test('a picture can be treated as a shop picture or an own photo, and the button says which', async () => {
  const user = userEvent.setup(), item = makeItem({ clean: true }), backend = memoryBackend({ items: [item] })
  render(<BackendProvider value={backend}><QueryClientProvider client={new QueryClient()}><MemoryRouter><ItemSheet item={item} onClose={() => {}} /></MemoryRouter></QueryClientProvider></BackendProvider>)
  expect(screen.queryByRole('button', { name: 'Treat as a shop picture' })).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Treat as my own photo' }))
  await waitFor(async () => expect((await backend.listItems())[0].clean).toBe(false))
})
test('an own photo offers to be treated as a shop picture, unless a swap or a failed cut-out already settles it', () => {
  const names = (patch: Partial<Item>) => {
    open({ altPhoto: null, ...patch })
    const found = screen.queryAllByRole('button', { name: /^Treat as/ }).map((b) => b.textContent)
    cleanup()
    return found
  }
  expect(names({})).toEqual(['Treat as a shop picture'])
  expect(names({ photoIsShop: true })).toEqual([])
  expect(names({ status: 'check', checkReason: 'no_transparency' })).toEqual([])
  expect(names({ status: 'check', checkReason: 'empty_cutout' })).toEqual([])
  expect(names({ originalPath: null })).toEqual([])
})
test('treating it as a shop picture looks at the original again', async () => {
  const user = userEvent.setup(), item = makeItem({ originalPath: 'the-original' }), backend = memoryBackend({ items: [item] }), read = vi.spyOn(backend, 'readFile')
  render(<BackendProvider value={backend}><QueryClientProvider client={new QueryClient()}><MemoryRouter><ItemSheet item={item} onClose={() => {}} /></MemoryRouter></QueryClientProvider></BackendProvider>)
  await user.click(screen.getByRole('button', { name: 'Treat as a shop picture' }))
  await waitFor(() => expect(read).toHaveBeenCalledWith('the-original'))
})
test('says so when the photo was changed on the other phone', async () => {
  const user = userEvent.setup(), item = makeItem({ clean: true }), backend = memoryBackend({ items: [{ ...item, imagePath: 'newer' }] })
  render(<BackendProvider value={backend}><QueryClientProvider client={new QueryClient()}><MemoryRouter><ItemSheet item={item} onClose={() => {}} /></MemoryRouter></QueryClientProvider></BackendProvider>)
  await user.click(screen.getByRole('button', { name: 'Treat as my own photo' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('This photo was changed on the other phone.')
})
test('says so when the kind of picture could not be saved', async () => {
  const user = userEvent.setup(), item = makeItem({ clean: true }), backend = memoryBackend({ items: [item] })
  backend.updateItem = async () => { throw new Error('offline') }
  render(<BackendProvider value={backend}><QueryClientProvider client={new QueryClient()}><MemoryRouter><ItemSheet item={item} onClose={() => {}} /></MemoryRouter></QueryClientProvider></BackendProvider>)
  await user.click(screen.getByRole('button', { name: 'Treat as my own photo' }))
  expect(await screen.findByRole('alert')).toHaveTextContent("That didn't save. Try again.")
})

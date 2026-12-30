import { QueryClient } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { App } from './App'
import { BODY } from './body/shape'
import { type Backend, NoAccessError } from './data/backend'
import { memoryBackend } from './data/memoryBackend'
import type { Outfit } from './domain/types'
import { makeItem } from './test/makeItem'

const outfit: Outfit = {
  id: 'o', owner: 'oompa', name: 'Sunday', note: null, seasons: ['spring'], favorite: false, createdAt: '', deletedAt: null,
  layers: [{ itemId: 'tee', x: 0, y: 0, width: 1, rotation: 0, z: 0, open: 0 }],
}
const make = (persistent = true) => memoryBackend({ items: [makeItem({ id: 'tee' })], outfits: [outfit], persistent })
const offline = (backend: Backend): Backend => {
  const down = async () => { throw new TypeError('Failed to fetch') }
  return { ...backend, listItems: down, listOutfits: down }
}
const start = (backend: Backend) => render(
  <App backend={backend} processing={false} queries={new QueryClient({ defaultOptions: { queries: { retry: false } } })} />)
const tee = () => screen.findByRole('button', { name: 'White top' })

const body = vi.hoisted(() => ({ forgetFigures: vi.fn(async () => true), prepareBody: vi.fn(async () => {}) }))
vi.mock('./body/ready', () => body)

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.setItem('defaultProfile', 'oompa')
  location.hash = '#/'
})
afterEach(() => vi.unstubAllGlobals())

test('after a restart without a connection, the clothes and outfits are still there', async () => {
  const user = userEvent.setup()
  const first = start(make())
  await user.click(await tee())
  await screen.findByRole('dialog')
  await user.click(screen.getByRole('button', { name: 'Delete' })) // the dialog loads the outfits
  await screen.findByText(/Sunday/)
  first.unmount()

  start(offline(make()))
  await user.click(await tee())
  await user.click(await screen.findByRole('button', { name: 'Delete' }))
  expect(await screen.findByText(/Sunday/)).toBeInTheDocument()
})
test('the saved clothes show at once and are then brought up to date', async () => {
  start(make()).unmount()
  const first = start(make())
  await tee()
  first.unmount()
  let arrive = () => {}
  const backend = make()
  start({ ...backend, listItems: () => new Promise((done) => (arrive = () => done([makeItem({ id: 'new', color: 'red' })]))) })
  await tee()
  await waitFor(() => {
    act(() => arrive())
    expect(screen.getByRole('button', { name: 'Red top' })).toBeInTheDocument()
  })
  expect(screen.queryByRole('button', { name: 'White top' })).toBeNull()
})
test('when the connection comes back, the closet refreshes by itself', async () => {
  const first = start(make())
  await tee()
  first.unmount()
  const backend = offline(make())
  start(backend)
  await tee()
  backend.listItems = async () => [makeItem({ id: 'new', color: 'red' })]
  act(() => void dispatchEvent(new Event('online')))
  expect(await screen.findByRole('button', { name: 'Red top' })).toBeInTheDocument()
})
test('the demo closet and other temporary ones save nothing on the phone', async () => {
  start(make(false))
  await tee()
  expect(Object.keys(localStorage)).toEqual(['defaultProfile'])
})
test('logging out removes the saved clothes from the phone', async () => {
  const first = start(make())
  await tee()
  expect(Object.keys(localStorage).length).toBeGreaterThan(1)
  await userEvent.setup().click(screen.getByRole('button', { name: 'Log out' }))
  await screen.findByLabelText('Email')
  expect(Object.keys(localStorage)).toEqual(['defaultProfile'])
  first.unmount()
})
test('logging out also removes the people on the 3D model, after the closet has closed', async () => {
  start(make())
  await tee()
  let closed: boolean | null = null
  body.forgetFigures.mockImplementation(async () => { closed = screen.queryByRole('button', { name: 'White top' }) === null; return true })
  await userEvent.setup().click(screen.getByRole('button', { name: 'Log out' }))
  await waitFor(() => expect(body.forgetFigures).toHaveBeenCalledTimes(1))
  expect(closed).toBe(true)
  expect(screen.getByLabelText('Email')).toBeInTheDocument()
})
test('the demo closet leaves the saved people of the real app alone', async () => {
  start(make(false))
  await tee()
  await userEvent.setup().click(screen.getByRole('button', { name: 'Log out' }))
  await screen.findByLabelText('Email')
  await new Promise((done) => setTimeout(done, 30))
  expect(body.forgetFigures).not.toHaveBeenCalled()
  expect(body.prepareBody).not.toHaveBeenCalled()
})
test('the body of whoever is looking is made ready once the closet has been open for a moment', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  try {
    const own = { ...BODY.oompa, height: 1.5 }
    start({ ...make(), listProfiles: async () => [{ id: 'oompa' as const, shape: own }] })
    await tee()
    expect(body.prepareBody).not.toHaveBeenCalled()
    await act(() => vi.advanceTimersByTimeAsync(5000))
    expect(body.prepareBody).toHaveBeenLastCalledWith('oompa', own)
  } finally { vi.useRealTimers() }
})
test('a login that was refused shows the login page and removes the saved clothes', async () => {
  const first = start(make())
  await tee()
  first.unmount()
  start({ ...make(), isLoggedIn: async () => false })
  await screen.findByLabelText('Email')
  await waitFor(() => expect(Object.keys(localStorage)).toEqual(['defaultProfile']))
})
test('a login refused after the closet has opened does the same', async () => {
  let tell = (_: boolean) => {}
  start({ ...make(), watchLogin: (changed) => { tell = changed; return () => {} } })
  await tee()
  act(() => tell(false))
  await screen.findByLabelText('Email')
  await waitFor(() => expect(Object.keys(localStorage)).toEqual(['defaultProfile']))
})
test('once a paused login works again, the closet refreshes by itself', async () => {
  let tell = (_: boolean) => {}
  const backend: Backend = { ...make(), watchLogin: (changed) => { tell = changed; return () => {} } }
  start(backend)
  await tee()
  backend.listItems = async () => [makeItem({ id: 'new', color: 'red' })]
  act(() => tell(true))
  expect(await screen.findByRole('button', { name: 'Red top' })).toBeInTheDocument()
})

/** Stands in for the phone's photo storage. */
function photoStore() {
  const stores = new Map([['photos', new Map<string, Response>([['/photo/real', new Response('x')]])]])
  vi.stubGlobal('caches', {
    open: async (name: string) => {
      if (!stores.has(name)) stores.set(name, new Map())
      const store = stores.get(name)!
      return { match: async (key: string) => store.get(key)?.clone(), put: async (key: string, value: Response) => void store.set(key, value) }
    },
    delete: async (name: string) => stores.delete(name),
  })
  return () => [...(stores.get('photos')?.keys() ?? [])]
}
test('the demo leaves the real saved lists and photos alone, even when logging out of it', async () => {
  const kept = photoStore()
  const first = start(memoryBackend({ items: [makeItem({ id: 'tee', imagePath: 'real-image', thumbPath: 'real-thumb' })], persistent: true }))
  await tee()
  await waitFor(() => expect(kept().length).toBeGreaterThan(1))
  first.unmount()
  const photos = kept(), lists = JSON.stringify(localStorage)

  const demo = memoryBackend({ items: [makeItem({ id: 'demo', color: 'red', imagePath: 'demo-image', thumbPath: 'demo-thumb' })] })
  start(demo)
  await userEvent.setup().click(await screen.findByRole('button', { name: 'Log out' }))
  await screen.findByLabelText('Email')
  expect(kept()).toEqual(photos)
  expect(JSON.stringify(localStorage)).toBe(lists)
})
test('logging out of the real closet removes its photos from the phone', async () => {
  const kept = photoStore()
  start(make())
  await tee()
  await userEvent.setup().click(screen.getByRole('button', { name: 'Log out' }))
  await screen.findByLabelText('Email')
  await waitFor(() => expect(kept()).toEqual([]))
})
const strangers = (): Backend => {
  const no = async () => { throw new NoAccessError() }
  return { ...make(), listItems: no, listOutfits: no }
}
test('an account without access is told so, and what to do', async () => {
  start(strangers())
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('This account has no access. Log out, then log in with the login you share.'))
  expect(screen.queryByText('This closet is empty.')).toBeNull()
  expect(screen.getByRole('button', { name: 'Log out' })).toBeInTheDocument()
})
test('losing access keeps the saved list on the phone and still says so', async () => {
  const first = start(make())
  await tee()
  first.unmount()
  const lists = JSON.stringify(localStorage)
  start(strangers())
  await tee()
  expect(await screen.findByRole('alert')).toHaveTextContent('This account has no access.')
  expect(JSON.stringify(localStorage)).toBe(lists)
})
test('outfits seen in the gallery can be looked at after a restart without a connection', async () => {
  location.hash = '#/outfits'
  const first = start(make())
  await screen.findByRole('link', { name: 'Sunday' })
  first.unmount()
  start(offline(make()))
  expect(await screen.findByRole('link', { name: 'Sunday' })).toBeInTheDocument()
})
test('logging out with an unfinished outfit asks first, and then removes it from the phone', async () => {
  localStorage.setItem('draft-new', '{}')
  start(make())
  await tee()
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'Log out' }))
  expect(screen.getByRole('dialog')).toHaveTextContent('You have an unfinished outfit. Logging out deletes it.')
  await user.click(screen.getByRole('button', { name: 'Stay' }))
  expect(localStorage.getItem('draft-new')).toBe('{}')
  await user.click(screen.getByRole('button', { name: 'Log out' }))
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Log out' }))
  await screen.findByLabelText('Email')
  expect(Object.keys(localStorage)).toEqual(['defaultProfile'])
})
test('a login that ends by itself keeps unfinished outfits', async () => {
  localStorage.setItem('draft-new', '{}')
  let tell = (_: boolean) => {}
  const first = start({ ...make(), watchLogin: (changed) => { tell = changed; return () => {} } })
  await tee()
  act(() => tell(false))
  await screen.findByLabelText('Email')
  expect(localStorage.getItem('draft-new')).toBe('{}')
  first.unmount()
  start({ ...make(), isLoggedIn: async () => false })
  await screen.findByLabelText('Email')
  expect(Object.keys(localStorage).sort()).toEqual(['defaultProfile', 'draft-new'])
})

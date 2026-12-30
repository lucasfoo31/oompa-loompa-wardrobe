import { QueryClient } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { App } from '../../App'
import { memoryBackend } from '../../data/memoryBackend'
import type { Layer, Outfit, Profile } from '../../domain/types'
import { makeItem } from '../../test/makeItem'
import { standInPictures } from '../../test/pictures'

vi.mock('../../processing/browser', async (original) => ({
  ...(await original<object>()), readPixels: vi.fn(async () => ({ width: 2, height: 4, data: new Uint8ClampedArray(32) })), toWebp: vi.fn(async () => new Blob(['small'], { type: 'image/webp' })),
}))
const layer = (itemId: string, z = 0): Layer => ({ itemId, x: 500, y: 600, width: 400, rotation: 0, z, open: 0 })
const tee = makeItem({ id: 'tee', name: 'Tee' }), jeans = makeItem({ id: 'jeans', name: 'Jeans', type: 'bottom' })
const picnic: Outfit = {
  id: 'Picnic', owner: 'oompa', name: 'Picnic', note: null, seasons: ['summer'], favorite: false, layers: [layer('jeans'), layer('tee', 1)], createdAt: '2026-12-01T00:00:00Z', deletedAt: null,
}
const people = (photo: string | null): Profile[] => [{ id: 'oompa', shape: null, bodyPhotoPath: photo }, { id: 'loompa', shape: null }]
const share = vi.fn(async (_: ShareData) => {}), copied = vi.fn(async (_: string) => {})

async function open({ photo = 'people/oompa/me.webp' as string | null, outfit = picnic, change = (b: ReturnType<typeof memoryBackend>) => b } = {}) {
  localStorage.setItem('defaultProfile', 'oompa')
  location.hash = '#/outfits/Picnic'
  const files = new Map([['people/oompa/me.webp', new Blob(['me'])], ['tryons/Picnic/old.webp', new Blob(['old'])]])
  const backend = change(memoryBackend({ items: [tee, jeans], outfits: [outfit], profiles: people(photo), files }))
  const user = userEvent.setup()
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: copied } })
  render(<App backend={backend} processing={false} queries={new QueryClient({ defaultOptions: { queries: { retry: false } } })} />)
  await user.click(await screen.findByRole('button', { name: 'Try on' }))
  return { backend, files, user, picker: (n = 0) => document.querySelectorAll<HTMLInputElement>('.tryon input[type=file]')[n], mine: async () => (await backend.listProfiles()).find((p) => p.id === 'oompa')!.bodyPhotoPath, results: async () => (await backend.listOutfits())[0].tryOns }
}
const picture = () => new File(['big'], 'IMG_1.jpg', { type: 'image/jpeg' })
beforeEach(() => {
  standInPictures({ width: 4, height: 8, data: new Uint8ClampedArray(128) } as never)
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => done(new Blob(['both'], { type: 'image/jpeg' })))
  Object.assign(navigator, { share, canShare: () => true })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  share.mockReset()
  copied.mockClear()
})
const send = () => screen.findByRole('button', { name: 'Send to ChatGPT or Gemini' })

test('nothing leaves the phone until someone taps send, and then the picture and the words go together', async () => {
  const { user } = await open()
  const button = await send()
  await waitFor(() => expect(button).toBeEnabled())
  expect(share).not.toHaveBeenCalled()
  expect(copied).not.toHaveBeenCalled()
  await user.click(button)
  const { files, text } = share.mock.calls[0][0]
  expect(files).toHaveLength(1)
  expect(files![0]).toMatchObject({ name: 'try-on.jpg', type: 'image/jpeg' })
  expect(text).toMatch(/wearing those clothes/)
  expect(copied).toHaveBeenCalledWith(text)
})
test('closing the share menu is not a problem', async () => {
  share.mockRejectedValue(new DOMException('closed', 'AbortError'))
  const { user } = await open()
  await user.click(await send())
  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.queryByRole('link', { name: 'Save the picture' })).toBeNull()
})
test.each([['cannot share pictures', () => Object.assign(navigator, { canShare: () => false })], ['fails to share', () => share.mockRejectedValue(new Error('no'))]])(
  'a device that %s offers the picture and the words to take along', async (_, prepare) => {
    prepare()
    const { user } = await open()
    await user.click(await send())
    expect(await screen.findByRole('link', { name: 'Save the picture' })).toHaveAttribute('download', 'try-on.jpg')
    expect((screen.getByRole('textbox', { name: 'What to ask' }) as HTMLTextAreaElement).value).toMatch(/wearing those clothes/)
  })
test('without a photo of the person there is nothing to send, and adding one saves it small and in private storage', async () => {
  const { user, picker, mine, files } = await open({ photo: null })
  expect(await screen.findByRole('button', { name: 'Add a photo of Oompa' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Send/ })).toBeNull()
  await user.upload(picker(), picture())
  expect(await send()).toBeInTheDocument()
  const path = (await mine())!
  expect(path).toMatch(/^people\/oompa\/.+\.webp$/)
  expect(await files.get(path)!.text()).toBe('small') // made anew from its pixels, so the place it was taken is not in it
})
test('another photo replaces the first one, and its file goes', async () => {
  const { user, mine, files } = await open()
  await user.click(await screen.findByRole('button', { name: 'Change the photo of Oompa' }))
  await user.upload(document.querySelector<HTMLInputElement>('[role=dialog]:last-of-type .danger')!.parentElement!.querySelector<HTMLInputElement>('input[type=file]')!, picture())
  await waitFor(async () => expect(await mine()).not.toBe('people/oompa/me.webp'))
  await waitFor(() => expect(files.has('people/oompa/me.webp')).toBe(false))
})
test('a photo is deleted only after asking, and then really', async () => {
  const { user, mine, files } = await open()
  await user.click(await screen.findByRole('button', { name: 'Change the photo of Oompa' }))
  await user.click(screen.getByRole('button', { name: 'Delete this photo' }))
  expect(await mine()).toBe('people/oompa/me.webp')
  await user.click(screen.getByRole('button', { name: 'Delete for good' }))
  expect(await screen.findByRole('button', { name: 'Add a photo of Oompa' })).toBeInTheDocument()
  expect(await mine()).toBeNull()
  expect(files.has('people/oompa/me.webp')).toBe(false)
})
test('the picture someone got is added, shows on the outfit, and can be made again or deleted', async () => {
  const { user, picker, results, files } = await open()
  await send()
  await user.upload(picker(), picture())
  expect(await screen.findByRole('button', { name: 'Make a new one' })).toBeInTheDocument()
  const [{ profile, resultPath }] = (await results())!
  expect(profile).toBe('oompa')
  expect(resultPath).toMatch(/^tryons\/Picnic\/.+\.webp$/)
  await user.click(screen.getByRole('button', { name: 'Make a new one' }))
  await user.click(await screen.findByRole('button', { name: 'Back to the picture' }))
  await user.click(screen.getByRole('button', { name: 'Delete picture' }))
  await user.click(screen.getByRole('button', { name: 'Delete for good' }))
  expect(await send()).toBeInTheDocument()
  expect(await results()).toEqual([])
  expect(files.has(resultPath)).toBe(false)
})
test('each person has their own photo and picture', async () => {
  const { user } = await open({ outfit: { ...picnic, tryOns: [{ profile: 'loompa', resultPath: 'tryons/Picnic/old.webp' }] } })
  expect(await send()).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'On Loompa' }))
  expect(await screen.findByRole('img', { name: 'Picnic on Loompa' })).toBeInTheDocument()
})
test('a save that fails says so and keeps the old picture', async () => {
  const { user, picker, results } = await open({ change: (b) => ({ ...b, saveTryOn: async () => { throw new Error('down') } }) })
  await send()
  await user.upload(picker(), picture())
  expect(await screen.findByRole('alert')).toHaveTextContent("That picture didn't save. Try again.")
  expect(await results()).toBeUndefined()
})
test('when the pictures cannot be loaded it says so, and trying again works', async () => {
  let down = true
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const { user } = await open({ change: (b) => ({ ...b, readFile: async (path) => { if (down) throw new Error('offline'); return b.readFile(path) } }) })
  expect(await screen.findByText('The pictures could not be loaded. Check your connection.')).toBeInTheDocument()
  down = false
  await user.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await send()).toBeInTheDocument()
})
test('a deleted picture of a person leaves this phone too as soon as the app opens, also when the other phone deleted it, and clothes stay', async () => {
  const kept = new Map<string, Response>()
  const at = (path: string) => `/photo/${encodeURIComponent(path)}`
  for (const path of ['people/oompa/old.webp', 'people/oompa/me.webp', 'tryons/Gone/x.webp', 'items/tee/1.webp']) kept.set(at(path), new Response('x'))
  vi.stubGlobal('caches', { open: async () => ({
    match: async (key: string) => kept.get(key)?.clone(), put: async (key: string, r: Response) => void kept.set(key, r),
    keys: async () => [...kept.keys()].map((key) => ({ url: `http://localhost${key}` })), delete: async (url: string) => kept.delete(url.replace('http://localhost', '')),
  }) })
  localStorage.setItem('defaultProfile', 'oompa')
  location.hash = '#/'
  render(<App backend={memoryBackend({ items: [tee, jeans], outfits: [picnic], profiles: people('people/oompa/me.webp'), persistent: true })} processing={false} queries={new QueryClient()} />)
  await waitFor(() => expect([...kept.keys()]).not.toContain(at('people/oompa/old.webp')))
  await waitFor(() => expect([...kept.keys()]).not.toContain(at('tryons/Gone/x.webp')))
  expect([...kept.keys()]).toEqual(expect.arrayContaining([at('people/oompa/me.webp'), at('items/tee/1.webp')]))
})
test('a deleted outfit cannot be tried on', async () => {
  localStorage.setItem('defaultProfile', 'oompa')
  location.hash = '#/outfits/Picnic'
  render(<App backend={memoryBackend({ items: [tee, jeans], outfits: [{ ...picnic, deletedAt: '2026-12-20T00:00:00Z' }] })} processing={false} queries={new QueryClient()} />)
  await screen.findByRole('button', { name: 'Body' })
  expect(screen.queryByRole('button', { name: 'Try on' })).toBeNull()
})

const deleteMine = async (user: Awaited<ReturnType<typeof open>>['user']) => {
  await user.click(await screen.findByRole('button', { name: 'Change the photo of Oompa' }))
  await user.click(screen.getByRole('button', { name: 'Delete this photo' }))
  await user.click(screen.getByRole('button', { name: 'Delete for good' }))
}
test('deleting also removes a photo the other phone just put there, so none is left behind', async () => {
  const { user, backend, files } = await open()
  await send()
  files.set('people/oompa/theirs.webp', new Blob(['theirs']))
  await backend.saveBodyPhoto('oompa', 'people/oompa/theirs.webp')
  await deleteMine(user)
  await screen.findByRole('button', { name: 'Add a photo of Oompa' })
  expect([...files.keys()].filter((f) => f.startsWith('people/'))).toEqual([])
})
test('replacing removes the photo that is there now, not the one this phone last saw', async () => {
  const { user, backend, files, picker, mine } = await open({ photo: null })
  await screen.findByRole('button', { name: 'Add a photo of Oompa' })
  await backend.saveBodyPhoto('oompa', 'people/oompa/me.webp')
  await user.upload(picker(), picture())
  await send()
  expect([...files.keys()].filter((f) => f.startsWith('people/'))).toEqual([await mine()])
})
test('when only the answer is lost, the new photo is kept, because it is in use', async () => {
  const { user, files, picker, mine } = await open({ photo: null, change: (b) => ({ ...b, saveBodyPhoto: async (who, path) => { await b.saveBodyPhoto(who, path); throw new TypeError('Load failed') } }) })
  await user.upload((await screen.findByRole('button', { name: 'Add a photo of Oompa' })) && picker(), picture())
  expect(await send()).toBeInTheDocument()
  expect(files.has((await mine())!)).toBe(true)
})
test('a save that lands after the phone gave up never points to a file that is gone', async () => {
  let land = async () => {}
  const { user, files, picker, mine } = await open({ change: (b) => ({ ...b, saveBodyPhoto: async (who, path) => { land = () => b.saveBodyPhoto(who, path); throw new TypeError('Load failed') } }) })
  await user.click(await screen.findByRole('button', { name: 'Change the photo of Oompa' }))
  await user.upload(document.querySelector<HTMLInputElement>('.tryon [role=dialog] input[type=file]') ?? picker(), picture())
  expect((await screen.findAllByText("That photo didn't save. Try again.")).length).toBeGreaterThan(0)
  await land()
  expect(files.has((await mine())!)).toBe(true)
})
test('when a photo cannot be deleted, nothing has changed and it says so', async () => {
  const { user, files, mine } = await open({ change: (b) => ({ ...b, saveBodyPhoto: async () => { throw new Error('down') } }) })
  await deleteMine(user)
  expect(await screen.findByText("That didn't delete. Try again.")).toBeInTheDocument()
  expect(await mine()).toBe('people/oompa/me.webp')
  expect(files.has('people/oompa/me.webp')).toBe(true)
})
test('when only the answer to deleting is lost, the photo is gone and nothing is said to have failed', async () => {
  const { user, files } = await open({ change: (b) => ({ ...b, saveBodyPhoto: async (who, path) => { await b.saveBodyPhoto(who, path); throw new TypeError('Load failed') } }) })
  await deleteMine(user)
  expect(await screen.findByRole('button', { name: 'Add a photo of Oompa' })).toBeInTheDocument()
  await waitFor(() => expect(files.has('people/oompa/me.webp')).toBe(false))
})
test('after deleting, the page has the focus, so nobody is thrown back to the top', async () => {
  const { user } = await open()
  await deleteMine(user)
  await screen.findByRole('button', { name: 'Add a photo of Oompa' })
  expect(document.activeElement).toHaveClass('sheet')
})
test('going to a new picture and back keeps the focus on the page', async () => {
  const { user } = await open({ outfit: { ...picnic, tryOns: [{ profile: 'oompa', resultPath: 'tryons/Picnic/old.webp' }] } })
  await user.click(await screen.findByRole('button', { name: 'Make a new one' }))
  expect(document.activeElement).toHaveClass('sheet')
  await user.click(await screen.findByRole('button', { name: 'Back to the picture' }))
  expect(document.activeElement).toHaveClass('sheet')
})

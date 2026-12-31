import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test, vi } from 'vitest'
import { BackendProvider } from '../../data/hooks'
import { memoryBackend } from '../../data/memoryBackend'
import { ProfileProvider } from '../profile/ProfileContext'
import { AddSheet } from './AddSheet'

vi.mock('../../processing/browser', async (real) => ({ ...(await real<object>()), withoutPlace: async (f: File) => new File(['clean'], `${f.name}-clean.jpg`, { type: 'image/jpeg' }) }))
const pictures = [1, 2, 3, 4, 5].map((n) => new File(['x'.repeat(n)], `${n}.png`, { type: 'image/png', lastModified: n }))
let sent: string[]
let broken: Set<string>
function open() {
  localStorage.setItem('defaultProfile', 'loompa')
  const backend = memoryBackend()
  const addUpload = backend.addUpload
  backend.addUpload = async (owner, cutout, original) => {
    const { name } = cutout as File
    if (broken.has(name)) throw new Error('down')
    sent.push(name)
    await addUpload(owner, cutout, original)
  }
  const onAdded = vi.fn(), onClose = vi.fn()
  const { container } = render(
    <BackendProvider value={backend}><QueryClientProvider client={new QueryClient()}><ProfileProvider>
      <AddSheet onAdded={onAdded} onClose={onClose} />
    </ProfileProvider></QueryClientProvider></BackendProvider>)
  return { backend, onAdded, onClose, user: userEvent.setup(), picker: container.querySelector<HTMLInputElement>('input[data-for=closet]')!, forGemini: container.querySelector<HTMLInputElement>('input[data-for=gemini]')! }
}
beforeEach(() => {
  sent = []
  broken = new Set()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

test('adds every picture and says how many', async () => {
  const { user, picker, backend, onAdded } = open()
  await user.upload(picker, pictures)
  expect(await screen.findByRole('status')).toHaveTextContent('Added 5 pictures.')
  expect((await backend.listItems()).map((i) => i.owner)).toEqual(Array(5).fill('loompa'))
  expect(onAdded).toHaveBeenCalledTimes(1)
})
test('when the third of five fails, the rest are added and trying again adds only the third', async () => {
  const { user, picker, backend } = open()
  broken.add('3.png')
  await user.upload(picker, pictures)
  expect(await screen.findByRole('alert')).toHaveTextContent("Added 4 of 5. 1 picture didn't upload.")
  broken.clear()
  await user.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('Added 5 pictures.')).toBeInTheDocument()
  expect(sent.sort()).toEqual(['1.png', '2.png', '3.png', '4.png', '5.png'])
  expect(await backend.listItems()).toHaveLength(5)
  expect(screen.queryByRole('alert')).toBeNull()
})
test('choosing all five again after a failure does not add the first ones twice either', async () => {
  const { user, picker, backend } = open()
  broken.add('3.png')
  await user.upload(picker, pictures)
  await screen.findByRole('alert')
  broken.clear()
  // A phone hands over fresh copies with a new date when the same photos are picked again.
  await user.upload(picker, pictures.map((f) => new File([f], f.name, { type: f.type, lastModified: 99 })))
  expect(await screen.findByText('Added 5 pictures.')).toBeInTheDocument()
  expect(await backend.listItems()).toHaveLength(5)
})
test('a picture that failed is taken from the new copy when it is chosen again', async () => {
  const { user, picker, backend } = open()
  broken.add('3.png')
  await user.upload(picker, pictures)
  await screen.findByRole('alert')
  broken.clear()
  const copy = new File([pictures[2]], '3.png', { type: 'image/png', lastModified: 99 })
  const used: unknown[] = []
  const addUpload = backend.addUpload
  backend.addUpload = async (owner, cutout, original) => { used.push(cutout); await addUpload(owner, cutout, original) }
  await user.upload(picker, copy)
  await screen.findByText('Added 5 pictures.')
  expect(used).toHaveLength(1)
  expect(used[0]).toBe(copy)
})
test('when nothing uploads it says so, and new clothes are not announced', async () => {
  const { user, picker, onAdded } = open()
  pictures.forEach((f) => broken.add(f.name))
  await user.upload(picker, pictures)
  expect(await screen.findByRole('alert')).toHaveTextContent('Added 0 of 5.')
  expect(onAdded).not.toHaveBeenCalled()
})
test('the same picture can be chosen again', async () => {
  const { user, picker, backend } = open()
  await user.upload(picker, pictures[0])
  await screen.findByText('Added 1 picture.')
  expect(picker.value).toBe('')
  expect(picker.files).toHaveLength(0)
  await user.upload(picker, pictures[0])
  await waitFor(async () => expect(await backend.listItems()).toHaveLength(2))
})

const share = vi.fn(async (_what: ShareData) => {})
function phone() {
  share.mockClear()
  Object.assign(navigator, { canShare: () => true, share })
}
test('several photos can be made ready for Gemini, each with the words for its kind of clothes, and without its place', async () => {
  phone()
  const { user, forGemini, backend } = open()
  await user.upload(forGemini, pictures.slice(0, 2))
  const [first, second] = await screen.findAllByRole('listitem', { name: /^Photo/ })
  await user.selectOptions(within(first).getByLabelText('Type'), 'bottom')
  await user.selectOptions(within(first).getByLabelText('Color'), 'blue')
  await user.click(within(first).getByRole('button', { name: 'Send to Gemini' }))
  const what = share.mock.calls[0][0]
  expect(what.files!.map((f) => f.name)).toEqual(['1.png-clean.jpg'])
  expect(what.text).toMatch(/pair of trousers/)
  expect(what.text).toMatch(/true color is blue/)
  expect(await within(first).findByText('Sent')).toBeInTheDocument()
  expect(within(second).queryByText('Sent')).toBeNull()
  expect(sent).toEqual([]) // nothing goes to the closet yet
  expect(await backend.listItems()).toEqual([])
})
test('a photo can be sent without choosing anything, and sent again', async () => {
  phone()
  const { user, forGemini } = open()
  await user.upload(forGemini, pictures[0])
  await user.click(await screen.findByRole('button', { name: 'Send to Gemini' }))
  expect(share.mock.calls[0][0].text).toMatch(/online-store product picture/)
  await user.click(await screen.findByRole('button', { name: 'Send again' }))
  expect(share).toHaveBeenCalledTimes(2)
})
test('a photo can be taken off the list', async () => {
  const { user, forGemini } = open()
  await user.upload(forGemini, pictures.slice(0, 2))
  await user.click((await screen.findAllByRole('button', { name: 'Remove' }))[0])
  expect(screen.getAllByRole('listitem', { name: /^Photo/ })).toHaveLength(1)
})
test('warns that an AI can change logos and words', () => {
  open()
  expect(screen.getByText(/check logos and words/i)).toBeInTheDocument()
})

test('says that finished pictures need nothing more', async () => {
  open()
  expect(screen.getByText(/go straight into your closet/i)).toBeInTheDocument()
  expect(screen.queryByText(/then you choose each type and color/)).toBeNull()
})

import { render, screen, waitFor } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { App } from './App'
import { memoryBackend } from './data/memoryBackend'
import type { Label } from './domain/types'
import { makeItem } from './test/makeItem'
import { solid } from './test/pixels'

vi.mock('./processing/browser', async (real) => ({ ...(await real<object>()), readPixels: async () => solid(4, 4, [0, 0, 0, 255]) }))
const waiting = makeItem({ id: 'a', status: 'check', checkReason: 'waiting_label', type: null, color: null })
function open(recognize: () => Promise<Label | 'unavailable'>) {
  localStorage.setItem('defaultProfile', 'oompa')
  location.hash = '#/'
  const backend = { ...memoryBackend({ items: [waiting], files: new Map([[waiting.imagePath!, new Blob(['x'])]]) }), label: undefined }
  render(<App backend={backend} recognize={recognize} />)
}

test('while the phone looks at new clothes it asks nothing, and then they are in the closet', async () => {
  let answer!: (label: Label) => void
  open(() => new Promise((done) => (answer = done)))
  expect(await screen.findByText('Finishing 1 new photo…')).toBeInTheDocument()
  expect(screen.queryByText(/Check these/)).toBeNull()
  await waitFor(() => expect(answer).toBeTypeOf('function'))
  answer({ type: 'jacket', color: 'black', sure: true })
  expect(await screen.findByLabelText('Black jacket')).toBeInTheDocument()
  expect(screen.queryByText(/Finishing|Check these/)).toBeNull()
})
test('when the phone cannot do it, they can be labeled by hand like before', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  open(async () => 'unavailable')
  expect(await screen.findByRole('link', { name: 'Check these: 1 item' })).toBeInTheDocument()
})

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { BODY } from '../body/shape'
import type { Backend } from './backend'
import { BackendProvider, useShapes } from './hooks'
import { memoryBackend } from './memoryBackend'
import { forgetLists } from './offline'

const own = { ...BODY.loompa, height: 1.5 }
function Height() {
  const { shapes, waiting } = useShapes()
  return <p>{waiting ? 'waiting' : shapes.loompa?.height ?? 'average'}</p>
}
const start = (backend: Backend) => render(
  <BackendProvider value={backend}><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Height /></QueryClientProvider></BackendProvider>)
afterEach(() => { vi.restoreAllMocks(); forgetLists() })

test('waits for the bodies, then gives a person their own', async () => {
  start(memoryBackend({ profiles: [{ id: 'loompa', shape: own }] }))
  expect(screen.getByText('waiting')).toBeInTheDocument()
  expect(await screen.findByText('1.5')).toBeInTheDocument()
})
test('without a connection it uses the body from last time', async () => {
  const backend = memoryBackend({ persistent: true, profiles: [{ id: 'loompa', shape: own }] })
  const first = start(backend)
  await screen.findByText('1.5')
  first.unmount()
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  start({ ...backend, listProfiles: async () => { throw new Error('offline') } })
  expect(screen.getByText('1.5')).toBeInTheDocument()
})
test('bodies that cannot be loaded never hold up the model', async () => {
  start({ ...memoryBackend(), listProfiles: async () => { throw new Error('offline') } })
  expect(await screen.findByText('average')).toBeInTheDocument()
})

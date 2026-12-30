import { render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { BackendProvider } from '../../data/hooks'
import { memoryBackend } from '../../data/memoryBackend'
import type { Item } from '../../domain/types'
import { makeItem } from '../../test/makeItem'
import { ZippedImage } from './ZippedImage'

// jsdom cannot draw or load pictures, so both are stood in for here.
let waiting: (() => void)[] = []
class Picture {
  naturalWidth = 400
  naturalHeight = 300
  onload = () => {}
  set src(_url: string) { waiting.push(() => this.onload()) }
}
beforeEach(() => {
  waiting = []
  vi.stubGlobal('Image', Picture)
  vi.stubGlobal('Path2D', class { moveTo() {} lineTo() {} quadraticCurveTo() {} closePath() {} })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(new Proxy({}, { get: () => () => ({ addColorStop() {} }), set: () => true }) as never)
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(300)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
const zip = { top: { x: 0.5, y: 0 }, bottom: { x: 0.5, y: 1 } }
const backend = memoryBackend()
const picture = (item: Item) => <BackendProvider value={backend}><ZippedImage item={item} open={0.5} /></BackendProvider>
async function loadPicture() {
  await waitFor(() => expect(waiting.length).toBeGreaterThan(0))
  waiting.splice(0).forEach((done) => done())
}
const drawn = (el: HTMLElement) => [...el.querySelectorAll('canvas')].filter((c) => c.width === 400)

test('a changed photo shows the loading sign at once, never the old photo with the new zip', async () => {
  const { container, rerender } = render(picture(makeItem({ imagePath: 'one', zip })))
  expect(container.querySelector('.loading')).not.toBeNull()
  await loadPicture()
  await waitFor(() => expect(drawn(container)).toHaveLength(1))
  expect(container.querySelector('.loading')).toBeNull()

  rerender(picture(makeItem({ imagePath: 'two', zip: { ...zip, top: { x: 0.2, y: 0.1 } } })))
  expect(drawn(container)).toHaveLength(0)
  expect(container.querySelector('.loading')).not.toBeNull()
  await loadPicture()
  await waitFor(() => expect(drawn(container)).toHaveLength(1))
})
test('the canvas gives its memory back when the picture goes away', async () => {
  const { container, unmount } = render(picture(makeItem({ imagePath: 'three', zip })))
  await loadPicture()
  await waitFor(() => expect(drawn(container)).toHaveLength(1))
  const [canvas] = drawn(container)
  unmount()
  expect([canvas.width, canvas.height]).toEqual([0, 0])
})
test('moving the zip redraws from one small copy, and never copies a canvas onto itself', async () => {
  const drawn: { from: unknown; onto: HTMLCanvasElement }[] = []
  vi.mocked(HTMLCanvasElement.prototype.getContext).mockImplementation(function (this: HTMLCanvasElement) {
    return new Proxy({}, { get: (_, name) => (name === 'drawImage' ? (from: unknown) => drawn.push({ from, onto: this }) : () => ({ addColorStop() {} })), set: () => true }) as never
  })
  const at = (x: number) => makeItem({ imagePath: 'four', zip: { top: { x, y: 0 }, bottom: { x, y: 1 } } })
  const parts = (item: Item) => (
    <BackendProvider value={backend}><ZippedImage item={item} open={0.5} part="back" /><ZippedImage item={item} open={0.5} /></BackendProvider>
  )
  const { container, rerender } = render(parts(at(0.5)))
  await loadPicture()
  await waitFor(() => expect(container.querySelectorAll('canvas')).toHaveLength(2))
  const fromPhoto = () => drawn.filter(({ from }) => from instanceof Picture).length
  expect(fromPhoto()).toBe(2) // once for the front and once for the inside
  for (const x of [0.51, 0.52, 0.53]) rerender(parts(at(x)))
  expect(fromPhoto()).toBe(2)
  expect(drawn.length).toBeGreaterThan(100)
  expect(drawn.filter(({ from, onto }) => from === onto)).toEqual([])
})

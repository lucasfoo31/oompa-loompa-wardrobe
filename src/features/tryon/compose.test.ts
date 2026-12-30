import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { memoryBackend } from '../../data/memoryBackend'
import type { Layer } from '../../domain/types'
import { makeItem } from '../../test/makeItem'
import { tryOnPicture } from './compose'

const layer = (itemId: string, z: number, x = 500): Layer => ({ itemId, x, y: 600, width: 400, rotation: 0, z, open: 0 })
/** What was done on the big picture, in order. */
let steps: string[], sizes: { width: number; height: number }[]
beforeEach(() => {
  steps = []
  vi.stubGlobal('Image', class {
    naturalWidth = 300
    naturalHeight = 600
    onload = () => {}
    set src(_: string) { queueMicrotask(() => this.onload()) }
  })
  sizes = []
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    const big = this.height === 1250
    return new Proxy({}, { get: (_, name) => (...args: unknown[]) => { if (big) steps.push([String(name), ...args.filter((a) => typeof a === 'number')].join(' ')) }, set: () => true }) as never
  })
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, done) {
    sizes.push({ width: this.width, height: this.height })
    done(new Blob(['x'], { type: 'image/jpeg' }))
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
const items = [makeItem({ id: 'tee', imagePath: 'tee' }), makeItem({ id: 'jeans', imagePath: 'jeans', type: 'bottom' })]

test('the person is on the left at their own shape, the clothes on the right, and no piece can cover the person', async () => {
  await tryOnPicture(memoryBackend(), 'me', [layer('tee', 1), layer('jeans', 0, 20)], items)
  expect(sizes).toEqual([{ width: 625 + 1000, height: 1250 }])
  expect(steps.find((s) => s.startsWith('drawImage'))).toBe('drawImage 0 0 625 1250')
  const fence = steps.indexOf('rect 625 0 1000 1250')
  expect(steps[fence + 1]).toBe('clip')
  expect(steps.filter((s) => s.startsWith('translate')).filter((_, i) => i % 2 === 0)).toEqual(['translate 645 600', 'translate 1125 600']) // the lowest first
  expect(steps.indexOf('translate 645 600')).toBeGreaterThan(fence)
})
test('clothes that are gone are left out, and a picture that cannot be read is an error', async () => {
  await tryOnPicture(memoryBackend(), 'me', [layer('tee', 0), layer('gone', 1)], items)
  expect(steps.filter((s) => s === 'save')).toHaveLength(1)
  const backend = { ...memoryBackend(), readFile: async () => { throw new Error('offline') } }
  await expect(tryOnPicture(backend, 'me', [layer('tee', 0)], items)).rejects.toThrow('offline')
})

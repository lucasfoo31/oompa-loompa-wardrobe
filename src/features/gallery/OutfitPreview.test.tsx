import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { BackendProvider } from '../../data/hooks'
import { memoryBackend } from '../../data/memoryBackend'
import { layOut } from '../../domain/placement'
import type { Item, Layer } from '../../domain/types'
import { makeItem } from '../../test/makeItem'
import { LONG, SHORT } from '../../test/sleeves'
import { OutfitPreview } from './OutfitPreview'

// jsdom cannot draw. What a zip looks like is checked by eye; here only what is on the page matters.
beforeEach(() => void vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null))
afterEach(() => vi.restoreAllMocks())

const layer = (itemId: string, z: number, patch: Partial<Layer> = {}): Layer => ({ itemId, x: 500, y: 625, width: 500, rotation: 0, z, open: 0, ...patch })
const zip = { top: { x: 0.5, y: 0 }, bottom: { x: 0.5, y: 1 } }
function show(items: Item[], layers: Layer[], small = false) {
  render(
    <BackendProvider value={memoryBackend({ items })}>
      <QueryClientProvider client={new QueryClient()}><OutfitPreview layers={layers} items={items} label="Sunday" small={small} /></QueryClientProvider>
    </BackendProvider>,
  )
  return [...screen.getByRole('img', { name: 'Sunday' }).children] as HTMLElement[]
}

test('places each item by its middle, as parts of the canvas, so one preview fits every size', () => {
  const [tee] = show([makeItem({ id: 'tee', width: 800, height: 1000 })], [layer('tee', 0, { x: 250, y: 500, rotation: 15 })])
  expect(tee.style).toMatchObject({ left: '25%', top: '40%', width: '50%', transform: 'translate(-50%, -50%) rotate(15deg)' })
  expect(tee.style.aspectRatio).toBe('800 / 1000')
})
test('draws the rest of an outfit when an item is gone for good', () => {
  expect(show([makeItem({ id: 'tee' })], [layer('gone', 0), layer('tee', 1)])).toHaveLength(1)
})
test('an outfit with nothing left is an empty picture, not an error', () => {
  expect(show([], [layer('gone', 0)])).toHaveLength(0)
})
test('the inside of a jacket is drawn behind the top, and the jacket in front', () => {
  const items = [makeItem({ id: 'tee' }), makeItem({ id: 'coat', type: 'jacket', zip })]
  expect(show(items, [layer('coat', 2, { open: 0.5 }), layer('tee', 1)]).map((el) => `${el.dataset.item} ${el.dataset.part}`))
    .toEqual(['coat back', 'tee front', 'coat front'])
})
test('a shirt under an open jacket is cut to what shows, in front and inside, and the jacket is not', () => {
  const fit = { v: 1, tilt: 0, neck: { x: 0.5, y: 0.03, width: 0.25, depth: 0.02, hood: 0 }, chest: 0.6, hem: { x: 0.5, y: 0.97, width: 0.6 } }
  const items = [makeItem({ id: 'tee', width: 800, height: 800, fit }), makeItem({ id: 'coat', type: 'jacket', width: 800, height: 800, zip, fit })]
  const [back, tee, front] = show(items, [layer('tee', 0, { width: 440, y: 635 }), layer('coat', 1, { open: 1 })])
  expect(tee.style.clipPath).toMatch(/^polygon\(/)
  expect([back.style.clipPath, front.style.clipPath]).toEqual(['', ''])
})
test('an item with no zip ignores how open it is, and one without a photo does not crash', () => {
  const shown = show([makeItem({ id: 'tee', imagePath: null, thumbPath: null, width: null, height: null })], [layer('tee', 0, { open: 1 })])
  expect(shown).toHaveLength(1)
  expect(shown[0].querySelector('canvas')).toBeNull()
})

test('a thermal under a T-shirt is cut to what can be seen and lies in its shade, and the T-shirt is open at the neck', () => {
  const neck = { x: 0.5, y: 0.02, width: 0.3, depth: 0.03, hood: 0 }, fit = (chest: number, sleeves = SHORT) => ({ v: 3, tilt: 0, neck, chest, hem: { x: 0.5, y: 0.97, width: 0.58 }, sleeves })
  const items = [makeItem({ id: 'tee', width: 740, height: 810, fit: fit(0.56) }), makeItem({ id: 'thermal', width: 807, height: 850, fit: fit(0.8, LONG) })]
  const drawn = show(items, layOut(items)), [thermal, , , tee] = drawn
  expect(drawn.map((el) => el.dataset.item)).toEqual(['thermal', 'thermal', 'thermal', 'tee']) // two sleeves and a collar
  expect(thermal.style.clipPath).toMatch(/^polygon/)
  expect(thermal.style.filter).toMatch(/brightness/)
  expect(tee.style.maskImage).toMatch(/radial-gradient/)
  expect(tee.style.filter).toBe('')
  const same = items.map((i) => ({ ...i, color: 'black' as const })), light = (el: HTMLElement) => Number(el.style.filter.match(/brightness\((.+?)\)/)![1])
  cleanup()
  const [black] = show(same, layOut(same)) // black on black would be one piece
  expect(light(black)).toBeGreaterThan(1.2)
})

import { expect, test } from 'vitest'
import { EditSession } from './session'
import { solid } from '../test/pixels'

const start = () => new EditSession(solid(100, 100, [9, 9, 9, 255]), new Uint8ClampedArray(10_000).fill(255))
const at = (s: EditSession, x: number, y: number) => s.mask[y * 100 + x]

test('a fast drag leaves no gaps', () => {
  const s = start()
  s.begin()
  s.drag({ x: 10, y: 50 }, { x: 90, y: 50 }, 6, 'erase')
  for (let x = 10; x <= 90; x++) expect(at(s, x, 50)).toBe(0)
  expect(at(s, 50, 20)).toBe(255)
})
test('drag reports the area it changed, inside the picture', () => {
  const s = start()
  s.begin()
  expect(s.drag({ x: 2, y: 50 }, { x: 20, y: 50 }, 5, 'erase')).toEqual({ x: 0, y: 44, w: 27, h: 13 })
})
test('undo takes back a whole stroke at a time', () => {
  const s = start()
  s.begin()
  s.drag({ x: 20, y: 20 }, { x: 30, y: 20 }, 5, 'erase')
  s.drag({ x: 30, y: 20 }, { x: 40, y: 20 }, 5, 'erase')
  s.undo()
  expect(at(s, 25, 20)).toBe(255)
  expect(at(s, 35, 20)).toBe(255)
  expect(s.canUndo).toBe(false)
  s.undo()
})
test('keeps the last 20 steps', () => {
  const s = start()
  for (let i = 0; i < 25; i++) s.begin()
  let steps = 0
  while (s.canUndo) { s.undo(); steps++ }
  expect(steps).toBe(20)
})
test('using the whole photo can be undone', () => {
  const s = new EditSession(solid(100, 100, [9, 9, 9, 255]), new Uint8ClampedArray(10_000))
  s.useWholePhoto()
  expect(at(s, 0, 0)).toBe(255)
  s.undo()
  expect(at(s, 0, 0)).toBe(0)
})

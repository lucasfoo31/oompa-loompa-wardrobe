import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Zip } from '../../domain/types'
import { makeItem } from '../../test/makeItem'
import { ZipPull } from './ZipPull'

const zip: Zip = { top: { x: 0.5, y: 0.1 }, bottom: { x: 0.5, y: 0.9 } } // 320 px long on a photo 400 px tall
beforeEach(() => void vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(400))
afterEach(() => vi.restoreAllMocks())

let open = 0
const held = vi.fn()
function Try({ from = 0, rotation, zip: marked = zip }: { from?: number; rotation?: number; zip?: Zip | null }) {
  const [value, setValue] = useState(from)
  open = value
  return <ZipPull item={makeItem({ type: 'jacket', zip: marked })} open={value} onChange={setValue} onHold={held} rotation={rotation} />
}
const pull = () => screen.getByRole('slider', { name: 'Zip' })
function drag(...points: [number, number][]) {
  const [[x, y], ...rest] = points
  fireEvent.pointerDown(pull(), { pointerId: 1, clientX: x, clientY: y })
  for (const [clientX, clientY] of rest) fireEvent.pointerMove(pull(), { pointerId: 1, clientX, clientY })
  fireEvent.pointerUp(pull(), { pointerId: 1 })
}

test('pulling down opens the zip by as much as the finger moved, and up closes it', () => {
  render(<Try />)
  drag([100, 70], [100, 230])
  expect(open).toBeCloseTo(0.45)
  drag([100, 200], [100, 40])
  expect(open).toBeCloseTo(0)
  drag([100, 200], [100, -300])
  expect(open).toBe(0)
})
test('pulling past the end opens the hem, and letting go and taking hold again does not make it jump', () => {
  render(<Try />)
  drag([100, 50], [100, 700])
  expect(open).toBe(1)
  drag([100, 300], [100, 299])
  expect(open).toBeGreaterThan(0.99)
})
test('moving without holding the pull does nothing', () => {
  render(<Try from={0.4} />)
  fireEvent.pointerMove(pull(), { pointerId: 1, clientX: 0, clientY: 300 })
  expect(open).toBe(0.4)
})
test('on an item turned on its side, the pull follows the zip and not the screen', () => {
  render(<Try rotation={90} />)
  drag([200, 100], [40, 100])
  expect(open).toBeCloseTo(0.45)
})
test('arrow keys open and close it, and it says how open it is', async () => {
  render(<Try />)
  const user = userEvent.setup()
  expect(pull()).toHaveAttribute('aria-valuetext', 'Closed')
  pull().focus()
  await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}{ArrowUp}')
  expect(open).toBeCloseTo(0.1)
  expect(pull()).toHaveAttribute('aria-valuetext', '10% open')
  await user.keyboard('{End}')
  expect(pull()).toHaveAttribute('aria-valuetext', 'Fully open')
  await user.keyboard('{Home}')
  expect(open).toBe(0)
})
test('an item without a zip has no pull', () => {
  render(<Try zip={null} />)
  expect(screen.queryByRole('slider')).toBeNull()
})
test('taking hold says so at once, before anything moves', () => {
  held.mockClear()
  render(<Try from={0.4} />)
  fireEvent.pointerDown(pull(), { pointerId: 1, clientX: 100, clientY: 100 })
  expect(held).toHaveBeenCalledOnce()
  expect(open).toBe(0.4)
})
test('pulling the zip does not drag what it sits on', () => {
  const dragged = vi.fn()
  render(<div onPointerDown={dragged}><Try /></div>)
  drag([100, 70], [100, 230])
  expect(open).toBeCloseTo(0.45)
  expect(dragged).not.toHaveBeenCalled()
})
test('a second finger does not make the pull jump or let it go', () => {
  render(<Try />)
  fireEvent.pointerDown(pull(), { pointerId: 1, clientX: 100, clientY: 70 })
  fireEvent.pointerDown(pull(), { pointerId: 2, clientX: 100, clientY: 300 })
  fireEvent.pointerMove(pull(), { pointerId: 2, clientX: 100, clientY: 390 })
  expect(open).toBe(0)
  fireEvent.pointerUp(pull(), { pointerId: 2 })
  fireEvent.pointerMove(pull(), { pointerId: 1, clientX: 100, clientY: 230 })
  expect(open).toBeCloseTo(0.45)
})

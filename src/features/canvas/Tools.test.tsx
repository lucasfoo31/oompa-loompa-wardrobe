import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import type { Layer } from '../../domain/types'
import { makeItem } from '../../test/makeItem'
import { Tools } from './Tools'

const items = [makeItem({ id: 'tee', name: 'Tee' }), makeItem({ id: 'jeans', name: 'Jeans' })]
const layer = (itemId: string, z: number, x = 500): Layer => ({ itemId, x, y: 600, width: 300, rotation: 0, z, open: 0 })

test('while a piece is being dragged nothing is compared, and when it is let go the buttons are right', async () => {
  const cloth = vi.fn(() => true), onChange = vi.fn()
  const show = (x: number, moving: boolean) => {
    const mine = layer('tee', 0, x), visible = [mine, layer('jeans', 1)]
    return <Tools visible={visible} items={items} layer={mine} item={items[0]} cloth={cloth} moving={moving} onChange={onChange} onRemove={() => {}} onDone={() => {}} />
  }
  const front = () => screen.getByRole('button', { name: 'Bring in front' })
  const { rerender } = render(show(500, false))
  expect(front()).toBeEnabled()
  cloth.mockClear()
  for (const x of [400, 200, 50]) rerender(show(x, true))
  expect(cloth).not.toHaveBeenCalled()
  rerender(show(50, false))
  expect(front()).toBeDisabled()
  rerender(show(450, false))
  await userEvent.setup().click(front())
  expect(onChange.mock.calls[0][0]).toMatchObject([{ itemId: 'jeans', z: 0 }, { itemId: 'tee', z: 1, x: 450 }])
})

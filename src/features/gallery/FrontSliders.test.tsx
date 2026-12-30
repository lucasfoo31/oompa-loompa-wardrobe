import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { expect, test, vi } from 'vitest'
import type { Layer } from '../../domain/types'
import { makeItem } from '../../test/makeItem'
import { FrontSliders } from './FrontSliders'

const zip = { top: { x: 0.5, y: 0.1 }, bottom: { x: 0.5, y: 0.95 } }
const layer = (itemId: string, z: number, open = 0): Layer => ({ itemId, x: 500, y: 500, width: 400, rotation: 0, z, open })
const shirt = makeItem({ id: 'shirt', name: 'Red shirt', zip }), jacket = makeItem({ id: 'jacket', name: 'Bomber', type: 'jacket', zip }), vest = makeItem({ id: 'vest', name: 'Vest' })

test('every piece that opens has a slider, the outermost first, and it says how open it is', () => {
  render(<FrontSliders layers={[layer('vest', 0), layer('shirt', 1, 0.5), layer('jacket', 2, 1)]} items={[vest, shirt, jacket]} onSlide={() => {}} onSet={() => {}} />)
  expect(screen.getAllByRole('slider').map((s) => s.getAttribute('aria-label'))).toEqual(['Bomber, zip', 'Red shirt, buttons'])
  expect(screen.getAllByRole('slider').map((s) => s.getAttribute('aria-valuetext'))).toEqual(['Fully open', 'Half open, 50%'])
})
test('an outfit in which nothing opens shows nothing', () => {
  const { container } = render(<FrontSliders layers={[layer('vest', 0)]} items={[vest]} onSlide={() => {}} onSet={() => {}} />)
  expect(container).toBeEmptyDOMElement()
})
test('sliding shows it right away, and only letting go saves it', () => {
  const slide = vi.fn(), set = vi.fn()
  function Page() {
    const [open, setOpen] = useState(0)
    return <FrontSliders layers={[layer('shirt', 1, open)]} items={[shirt]} onSlide={(id, to) => { slide(id, to); setOpen(to) }} onSet={set} />
  }
  render(<Page />)
  const slider = screen.getByRole('slider')
  fireEvent.input(slider, { target: { value: '70' } })
  expect(slide).toHaveBeenLastCalledWith('shirt', 0.7)
  expect(set).not.toHaveBeenCalled()
  slider.dispatchEvent(new Event('change', { bubbles: true }))
  expect(set).toHaveBeenCalledExactlyOnceWith('shirt', 0.7)
})
test('sliders that cannot be used now are off', () => {
  render(<FrontSliders layers={[layer('shirt', 1)]} items={[shirt]} off onSlide={() => {}} onSet={() => {}} />)
  expect(screen.getByRole('slider')).toBeDisabled()
})

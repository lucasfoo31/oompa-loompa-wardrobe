import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { makeItem } from '../test/makeItem'
import type { Dressed } from './parts'
import { BODY } from './shape'

const stage = vi.hoisted(() => ({ show: vi.fn(async () => {}), resize: vi.fn(), draw: vi.fn(), dispose: vi.fn() }))
const made = vi.hoisted(() => ({ dress: vi.fn(), stop: vi.fn() }))
const started = vi.hoisted(() => ({ stage: vi.fn() }))
vi.mock('./scene', () => ({ Stage: class { constructor() { started.stage() } show = stage.show; resize = stage.resize; draw = stage.draw; dispose = stage.dispose } }))
vi.mock('./dresser', () => ({ Dresser: class { dress = made.dress; stop = made.stop } }))
import WornViewDefault, { WornView, canShowBody } from './WornView'

const outfit = [{ profile: 'loompa' as const, clothes: [{ item: makeItem({ name: 'White tee' }), image: new Blob(['x']) }] }]
const dressed = (skipped: string[] = []) => ({ mannequin: { parts: [], shoes: [] }, garments: [], place: { x: 0, z: 0, turn: 0 }, skipped }) as Dressed
let calm = false

beforeEach(() => {
  vi.clearAllMocks()
  calm = false
  vi.stubGlobal('Worker', class {})
  vi.stubGlobal('WebGL2RenderingContext', class {})
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  vi.stubGlobal('matchMedia', () => ({ matches: calm }))
  made.dress.mockResolvedValue([dressed()])
})
const lastTurn = () => stage.draw.mock.lastCall![0] as number

describe('the body view', () => {
  it('says it is busy, then shows the picture from the front', async () => {
    render(<WornView figures={outfit} label="White tee on Loompa" />)
    expect(screen.getByText('Dressing the model…')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText('Dressing the model…')).toBeNull())
    expect(screen.getByRole('img', { name: 'White tee on Loompa' })).toBeInTheDocument()
    expect(lastTurn()).toBe(0)
    expect(screen.getByRole('button', { name: 'Front' })).toHaveAttribute('aria-pressed', 'true')
  })
  it('turns to the back at once when motion is reduced', async () => {
    calm = true
    render(<WornView figures={outfit} label="Tee" />)
    await waitFor(() => expect(stage.show).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(Math.abs(lastTurn())).toBeCloseTo(Math.PI)
    expect(screen.getByRole('button', { name: 'Back' })).toHaveAttribute('aria-pressed', 'true')
  })
  it('turns with a sideways drag and leaves up and down swipes to the page', async () => {
    render(<WornView figures={outfit} label="Tee" />)
    await waitFor(() => expect(stage.show).toHaveBeenCalled())
    const picture = screen.getByRole('img', { name: 'Tee' })
    expect(picture.style.touchAction).toBe('pan-y')
    fireEvent.pointerDown(picture, { pointerId: 1, clientX: 100, button: 0 })
    fireEvent.pointerMove(picture, { pointerId: 1, clientX: 180 })
    fireEvent.pointerUp(picture, { pointerId: 1 })
    await waitFor(() => expect(lastTurn()).toBeGreaterThan(0.2))
    const turned = stage.draw.mock.calls.length
    await act(() => new Promise((r) => setTimeout(r, 80)))
    expect(stage.draw.mock.calls.length).toBeLessThanOrEqual(turned + 1) // nothing moves, nothing is drawn
  })
  it('does not dress the same outfit again when the page redraws', async () => {
    const { rerender } = render(<WornView figures={outfit} label="Tee" />)
    await waitFor(() => expect(stage.show).toHaveBeenCalled())
    rerender(<WornView figures={[{ ...outfit[0], clothes: [...outfit[0].clothes] }]} label="Tee" />)
    expect(made.dress).toHaveBeenCalledTimes(1)
  })
  it('names the clothes it could not dress', async () => {
    made.dress.mockResolvedValue([dressed(['item'])])
    const onProblem = vi.fn()
    render(<WornView figures={outfit} label="Tee" onProblem={onProblem} />)
    expect(await screen.findByText('White tee cannot be shown on the model.')).toBeInTheDocument()
    expect(onProblem).toHaveBeenCalledWith({ kind: 'cannot-dress', itemIds: ['item'] })
  })
  it('offers another try when dressing fails', async () => {
    made.dress.mockRejectedValueOnce(new Error('worker'))
    render(<WornView figures={outfit} label="Tee" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(stage.show).toHaveBeenCalled())
    expect(made.dress).toHaveBeenCalledTimes(2)
  })
  it('starts the drawing again on another try when it could not start', async () => {
    started.stage.mockImplementationOnce(() => { throw new Error('no drawing') })
    render(<WornView figures={outfit} label="Tee" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(stage.show).toHaveBeenCalled())
    expect(started.stage).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(document.querySelectorAll('canvas')).toHaveLength(1)
  })
  it('builds the drawing once more when the phone takes it away, then says it failed', async () => {
    const onProblem = vi.fn(), lose = () => fireEvent(document.querySelector('canvas')!, new Event('webglcontextlost', { cancelable: true }))
    render(<WornView figures={outfit} label="Tee" onProblem={onProblem} />)
    await waitFor(() => expect(stage.show).toHaveBeenCalledTimes(1))
    lose()
    await waitFor(() => expect(stage.show).toHaveBeenCalledTimes(2), { timeout: 4000 })
    expect(made.dress).toHaveBeenCalledTimes(1) // the clothes are already done
    expect(onProblem).not.toHaveBeenCalled()
    lose()
    expect(await screen.findByRole('button', { name: 'Try again' }, { timeout: 4000 })).toBeInTheDocument()
    expect(onProblem).toHaveBeenCalledWith({ kind: 'failed' })
  }, 12000)
  it('forgives an old loss once the picture has been fine for a while', async () => {
    const onProblem = vi.fn(), lose = () => fireEvent(document.querySelector('canvas')!, new Event('webglcontextlost', { cancelable: true })), pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
    vi.useFakeTimers()
    try {
      render(<WornView figures={outfit} label="Tee" onProblem={onProblem} />)
      await pass(100)
      for (let i = 2; i <= 4; i++) {
        lose()
        await pass(2500)
        expect(stage.show).toHaveBeenCalledTimes(i)
        await pass(60_000)
      }
      expect(onProblem).not.toHaveBeenCalled()
    } finally { vi.useRealTimers() }
  })
  it('waits for a drawing that comes back by itself', async () => {
    render(<WornView figures={outfit} label="Tee" />)
    await waitFor(() => expect(stage.show).toHaveBeenCalledTimes(1))
    const canvas = document.querySelector('canvas')!
    fireEvent(canvas, new Event('webglcontextlost', { cancelable: true }))
    fireEvent(canvas, new Event('webglcontextrestored'))
    await act(() => new Promise((r) => setTimeout(r, 2300)))
    expect(started.stage).toHaveBeenCalledTimes(1)
  }, 8000)
  it('passes the body shapes on', async () => {
    const shapes = { loompa: { ...BODY.loompa, height: 1.5 } }
    render(<WornView figures={outfit} label="Tee" shapes={shapes} />)
    await waitFor(() => expect(made.dress).toHaveBeenCalled())
    expect(made.dress.mock.calls[0][0][0].shape.height).toBe(1.5)
  })
  it('shows nothing and says so when the phone cannot draw in 3D', () => {
    vi.stubGlobal('WebGL2RenderingContext', undefined)
    const onProblem = vi.fn(), { container } = render(<WornView figures={outfit} label="Tee" onProblem={onProblem} />)
    expect(container).toBeEmptyDOMElement()
    expect(canShowBody()).toBe(false)
    expect(onProblem).toHaveBeenCalledWith({ kind: 'not-supported' })
  })
  it('lets go of everything when it leaves the page', async () => {
    const { unmount } = render(<WornView figures={outfit} label="Tee" />)
    await waitFor(() => expect(stage.show).toHaveBeenCalled())
    unmount()
    expect(stage.dispose).toHaveBeenCalled()
    expect(made.stop).toHaveBeenCalled()
  })
  it('can be loaded on demand', () => { expect(WornViewDefault).toBe(WornView) })
})

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Dresser } from './dresser'
import { orderOf } from './order'
import { forgetFigures, prepareBody } from './ready'

let workers: { terminate: ReturnType<typeof vi.fn>; postMessage: ReturnType<typeof vi.fn>; onmessage?: (e: unknown) => void }[]
const order = orderOf({ profile: 'oompa', clothes: [] })
beforeEach(() => {
  workers = []
  vi.useFakeTimers()
  vi.stubGlobal('Worker', class { terminate = vi.fn(); postMessage = vi.fn(); constructor() { workers.push(this as never) } })
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('sending work to the worker', () => {
  it('gives up after half a minute, and starts afresh next time', async () => {
    const d = new Dresser(), first = expect(d.dress([order])).rejects.toThrow('too long')
    await vi.advanceTimersByTimeAsync(31_000)
    await first
    expect(workers[0].terminate).toHaveBeenCalled()
    const next = d.dress([order])
    workers[1].onmessage!({ data: { id: 2, figures: [] } })
    expect(await next).toEqual([])
  })
  it('counts only the time the page is on screen', async () => {
    let seen: DocumentVisibilityState = 'visible'
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => seen)
    const turn = (to: DocumentVisibilityState) => { seen = to; document.dispatchEvent(new Event('visibilitychange')) }
    const d = new Dresser(), ended = vi.fn()
    d.dress([order]).catch(ended)
    await vi.advanceTimersByTimeAsync(20_000)
    turn('hidden')
    await vi.advanceTimersByTimeAsync(300_000)
    expect(ended).not.toHaveBeenCalled()
    turn('visible')
    await vi.advanceTimersByTimeAsync(9_000)
    expect(ended).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(2_000)
    expect(ended).toHaveBeenCalled()
    vi.restoreAllMocks()
  })
  it('stops work in progress when everything is to be forgotten', async () => {
    const d = new Dresser(), work = expect(d.dress([order])).rejects.toThrow('forgotten')
    expect(await forgetFigures()).toBe(true)
    await work
    expect(workers[0].terminate).toHaveBeenCalled()
  })
  it('makes only a bare body when asked to prepare, and lets the worker go', async () => {
    const ready = prepareBody('oompa', { ...order.shape, height: 1.5 }), sent = workers[0].postMessage.mock.calls[0][0]
    expect([sent.bareOnly, sent.orders[0].shape.height, sent.orders[0].clothes]).toEqual([true, 1.5, []])
    workers[0].onmessage!({ data: { id: 1, figures: [] } })
    await ready
    expect(workers[0].terminate).toHaveBeenCalled()
  })
})

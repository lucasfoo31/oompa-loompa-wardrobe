import { beforeEach, expect, test, vi } from 'vitest'
import { solid } from '../test/pixels'
import { type Helper, createRecognizer } from './recognizer'

const cloth = solid(8, 8, [200, 30, 30, 255]), label = { type: 'top' as const, color: 'red' as const, sure: true }
let helper: Helper, opened: number
const make = (idle = 1000) => createRecognizer(() => { opened++; return helper }, idle)
beforeEach(() => {
  vi.useRealTimers()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  opened = 0
  helper = { ask: vi.fn(async () => label), close: vi.fn() }
})

test('answers with what the helper sees, and starts it only once', async () => {
  const recognize = make()
  expect(opened).toBe(0)
  expect(await recognize(cloth)).toEqual(label)
  expect(await recognize(cloth)).toEqual(label)
  expect(opened).toBe(1)
})
test('a helper that fails is closed, and the clothes wait for the next time', async () => {
  helper.ask = vi.fn(async () => { throw new Error('no connection') })
  const recognize = make()
  expect(await recognize(cloth)).toBe('unavailable')
  expect(helper.close).toHaveBeenCalled()
  helper.ask = vi.fn(async () => label)
  expect(await recognize(cloth)).toEqual(label)
  expect(opened).toBe(2)
})
test('gives the memory back when there is nothing more to do', async () => {
  vi.useFakeTimers()
  await make(1000)(cloth)
  expect(helper.close).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1001)
  expect(helper.close).toHaveBeenCalledTimes(1)
})
test('a phone on which the app was cut off twice while recognizing stops trying, so the app still opens', async () => {
  for (let i = 0; i < 2; i++) {
    helper.ask = () => new Promise(() => {}) // the app is gone before there is an answer
    void make()(cloth)
    await Promise.resolve()
  }
  helper.ask = vi.fn(async () => label)
  expect(await make()(cloth)).toBe('unavailable')
  expect(helper.ask).not.toHaveBeenCalled()
})
test('one cut-off is forgotten as soon as it works', async () => {
  helper.ask = () => new Promise(() => {})
  void make()(cloth)
  helper.ask = vi.fn(async () => label)
  for (let i = 0; i < 3; i++) expect(await make()(cloth)).toEqual(label)
})
test('leaving the app on purpose does not count as being cut off', async () => {
  for (let i = 0; i < 3; i++) {
    helper.ask = () => new Promise(() => {})
    void make()(cloth)
    dispatchEvent(new Event('pagehide'))
  }
  helper.ask = vi.fn(async () => label)
  expect(await make()(cloth)).toEqual(label)
})

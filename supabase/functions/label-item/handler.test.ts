// @vitest-environment node
import { expect, test, vi } from 'vitest'
import { type LabelDeps, handleLabel } from './handler'

vi.spyOn(console, 'error').mockImplementation(() => {}) // failures are logged on purpose

const reply = (value: unknown) =>
  Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(value) }] } }] })
const make = (gemini: () => Response | Promise<Response>, member = true) => {
  const askGemini = vi.fn(async (_body: unknown) => gemini())
  return { deps: { isMember: async () => member, askGemini } satisfies LabelDeps, askGemini }
}
const call = (body: unknown = { imageBase64: 'QUJD' }) =>
  new Request('http://x/label-item', { method: 'POST', body: JSON.stringify(body) })

test('returns a valid label', async () => {
  const { deps } = make(() => reply({ type: 'jumper', color: 'grey', sure: true }))
  const res = await handleLabel(call(), deps)
  expect(res.status).toBe(200)
  expect(await res.json()).toEqual({ type: 'jumper', color: 'grey', sure: true })
})
test('an answer outside the lists is not trusted', async () => {
  const { deps } = make(() => reply({ type: 'cape', color: 'grey', sure: true }))
  expect((await handleLabel(call(), deps)).status).toBe(502)
})
test('passes on that the free limit is reached', async () => {
  const { deps } = make(() => new Response('', { status: 429 }))
  const res = await handleLabel(call(), deps)
  expect(res.status).toBe(429)
  expect(await res.json()).toEqual({ error: 'limit' })
})
test('a network failure or odd reply says unavailable', async () => {
  for (const gemini of [() => { throw new Error('down') }, () => new Response('oops'), () => Response.json({})]) {
    const { deps } = make(gemini)
    expect((await handleLabel(call(), deps)).status).toBe(502)
  }
})
test('someone who is not a member never reaches Gemini', async () => {
  const { deps, askGemini } = make(() => reply({}), false)
  expect((await handleLabel(call(), deps)).status).toBe(401)
  expect(askGemini).not.toHaveBeenCalled()
})
test('sends only the picture and the question', async () => {
  const { deps, askGemini } = make(() => reply({ type: 'top', color: 'white', sure: true }))
  await handleLabel(call({ imageBase64: 'QUJD', owner: 'loompa', name: 'Favourite tee' }), deps)
  const sent = JSON.stringify(askGemini.mock.calls[0][0])
  expect(sent).toContain('QUJD')
  expect(sent).not.toMatch(/loompa|Favourite/)
})
test('refuses missing or oversized pictures', async () => {
  const { deps } = make(() => reply({}))
  expect((await handleLabel(call({}), deps)).status).toBe(400)
  expect((await handleLabel(call({ imageBase64: 'a'.repeat(1_500_001) }), deps)).status).toBe(413)
})

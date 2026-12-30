// @vitest-environment node
import { readFileSync } from 'node:fs'
import { expect, test, vi } from 'vitest'
import { isMember } from './member'

vi.spyOn(console, 'error').mockImplementation(() => {}) // failures are logged on purpose

const setup = (user: Response | Error, profiles: Response | Error = Response.json([])) => {
  const fetch = vi.fn(async (url: string, _init: { headers: Record<string, string> }) => {
    const answer = url.includes('/auth/v1/user') ? user : profiles
    if (answer instanceof Error) throw answer
    return answer
  })
  return { fetch, deps: { url: 'https://x.supabase.co', fetch } }
}
const call = (authorization?: string, apikey = 'public-key') =>
  new Request('http://x/label-item', { method: 'POST', headers: { ...(authorization && { Authorization: authorization }), ...(apikey && { apikey }) } })
const someone = () => Response.json({ id: 'user' })

test('a member is let in, and is asked about with their own login', async () => {
  const { fetch, deps } = setup(someone(), Response.json([{ id: 'oompa' }]))
  expect(await isMember(call('Bearer their-login'), deps)).toBe(true)
  for (const [, { headers }] of fetch.mock.calls) expect(headers).toEqual({ apikey: 'public-key', Authorization: 'Bearer their-login' })
})
test('a logged-in account that is not a member is refused', async () => {
  expect(await isMember(call('Bearer their-login'), setup(someone(), Response.json([])).deps)).toBe(false)
})
test('no login, the public key alone, or an ended login is refused', async () => {
  const none = setup(someone(), Response.json([{ id: 'oompa' }]))
  expect(await isMember(call(), none.deps)).toBe(false)
  expect(await isMember(call('Bearer '), none.deps)).toBe(false)
  expect(await isMember(call('Bearer public-key'), none.deps)).toBe(false)
  expect(await isMember(call('Bearer their-login', ''), none.deps)).toBe(false) // the app always sends its public key
  expect(none.fetch).not.toHaveBeenCalled()
  const ended = setup(Response.json({ message: 'no' }, { status: 403 }), Response.json([{ id: 'oompa' }]))
  expect(await isMember(call('Bearer old'), ended.deps)).toBe(false)
})
test('when the check itself fails, nobody is let in', async () => {
  for (const profiles of [Response.json({ message: 'down' }, { status: 500 }), Response.json({ message: 'odd' }), new Response('<html>'), new Error('down')])
    expect(await isMember(call('Bearer their-login'), setup(someone(), profiles).deps)).toBe(false)
  expect(await isMember(call('Bearer their-login'), setup(new Error('down')).deps)).toBe(false)
})
test('the function does not need any Supabase key of its own', () => {
  const code = readFileSync('supabase/functions/label-item/index.ts', 'utf8')
  expect([...code.matchAll(/env\.get\('(\w+)'\)/g)].map((m) => m[1]).sort()).toEqual(['GEMINI_API_KEY', 'GEMINI_MODEL', 'SUPABASE_URL'])
})

// @vitest-environment node
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { FUNCTIONS, TABLES, checkSecurity, isSecret } from './security-check.mjs'

const json = (status, body) => Response.json(body, { status })
const denied = () => json(401, { code: '42501', message: 'permission denied' })
/** Answers like a well-protected project, except for the addresses given in `holes`. */
const project = (holes = {}) => {
  const calls = []
  const fetch = async (address, init = {}) => {
    const url = new URL(address)
    calls.push({ path: url.pathname, method: init.method ?? 'GET', headers: init.headers })
    const hole = Object.entries(holes).find(([path]) => url.pathname.startsWith(path))
    if (hole) return hole[1]()
    if (url.pathname === '/auth/v1/settings') return json(200, { disable_signup: true })
    if (url.pathname.startsWith('/rest/v1/')) return denied()
    if (url.pathname.startsWith('/storage/v1/object/public/')) return json(400, { statusCode: '404', error: 'Bucket not found', message: 'Bucket not found' })
    if (url.pathname.startsWith('/storage/v1/object/list/')) return json(200, [])
    if (url.pathname.startsWith('/functions/v1/')) return json(401, { error: 'no' })
    return json(404, {})
  }
  return { calls, fetch }
}
const run = async (holes, key = 'sb_publishable_x') => {
  const lines = []
  const { calls, fetch } = project(holes)
  const safe = await checkSecurity({ url: 'https://x.supabase.co/', key, fetch, say: (line) => lines.push(line) })
  return { safe, lines, calls, failed: lines.filter((l) => l.startsWith('FAIL')) }
}

test('a well-protected project passes, with one line per check', async () => {
  const { safe, lines, failed } = await run()
  expect(failed).toEqual([])
  expect(safe).toBe(true)
  expect(lines.length).toBeGreaterThanOrEqual(TABLES.length + FUNCTIONS.length + 4)
  for (const line of lines) expect(line).toMatch(/^(OK|FAIL) {1,3}\S/)
})
test('covers every table and function the database has', () => {
  const sql = readFileSync('supabase/migrations/0001_init.sql', 'utf8')
  const names = (pattern) => [...sql.matchAll(pattern)].map((m) => m[1]).sort()
  expect([...TABLES].sort()).toEqual(names(/^create table (\w+)/gm))
  expect(FUNCTIONS.map((f) => f.name).sort()).toEqual(names(/^create function (\w+)\(/gm))
})
test('only reads: nothing it sends could change the project', async () => {
  const { calls } = await run()
  for (const { path, method, headers } of calls) {
    if (method !== 'GET') expect(path).toMatch(/^\/(storage\/v1\/object\/list\/wardrobe|rest\/v1\/rpc\/photo_of|functions\/v1\/(ingest|label-item))$/)
    expect(headers.apikey).toBe('sb_publishable_x')
    expect(JSON.stringify(headers)).not.toMatch(/upload-token/i)
  }
})
test('automatic labels may be left out, but uploading may not', async () => {
  expect((await run({ '/functions/v1/label-item': () => json(404, {}) })).safe).toBe(true)
  expect((await run({ '/functions/v1/ingest': () => json(404, {}) })).safe).toBe(false)
})
test.each([
  ['a table that shows rows', '/rest/v1/items', () => json(200, [{ id: 1 }])],
  ['a table that answers, even with nothing in it', '/rest/v1/outfits', () => json(200, [])],
  ['a missing table', '/rest/v1/members', () => json(404, { code: 'PGRST205' })],
  ['a function anyone can call', '/rest/v1/rpc/claim_item', () => json(200, null)],
  ['a function that was stopped only because the check cannot write', '/rest/v1/rpc/use_photo', () => json(405, { code: '25006' })],
  ['public photos', '/storage/v1/object/public/', () => json(400, { error: 'not_found', message: 'Object not found' })],
  ['a photo list anyone can read', '/storage/v1/object/list/', () => json(200, [{ name: 'items' }])],
  ['open sign-ups', '/auth/v1/settings', () => json(200, { disable_signup: false })],
  ['settings that say nothing about sign-ups', '/auth/v1/settings', () => json(200, {})],
  ['an upload function that takes anything', '/functions/v1/ingest', () => json(400, {})],
  ['a label function that answers visitors', '/functions/v1/label-item', () => json(200, {})],
  ['a server error, which proves nothing', '/rest/v1/profiles', () => json(500, {})],
  ['an answer that is not data', '/rest/v1/fittings', () => new Response('<html>', { status: 401 })],
  ['no connection', '/storage/v1/object/list/', () => { throw new TypeError('fetch failed') }],
])('fails on %s', async (_name, path, answer) => {
  const { safe, failed } = await run({ [path]: answer })
  expect(safe).toBe(false)
  expect(failed.length).toBeGreaterThanOrEqual(1)
})
test('a wrong key fails instead of looking like a locked door', async () => {
  const wrong = () => json(401, { message: 'Invalid API key' })
  const { safe, failed, lines } = await run({ '/': wrong })
  expect(safe).toBe(false)
  expect(failed.length).toBeGreaterThan(TABLES.length)
  expect(lines.join('\n')).toMatch(/key/i)
})
test('refuses to run with a secret key, without sending or printing it', async () => {
  const legacy = `x.${Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64url')}.y`
  for (const key of ['sb_secret_abc', legacy]) {
    const { safe, calls, lines } = await run({}, key)
    expect(safe).toBe(false)
    expect(calls).toEqual([])
    expect(lines.join()).not.toContain(key)
  }
})
test('knows a secret key from a public one', () => {
  const jwt = (role) => `x.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.y`
  for (const key of ['sb_secret_abc', jwt('service_role')]) expect(isSecret(key)).toBe(true)
  for (const key of ['', 'sb_publishable_abc', jwt('anon')]) expect(isSecret(key)).toBe(false)
})

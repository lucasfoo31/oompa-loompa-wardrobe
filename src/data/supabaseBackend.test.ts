import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { supabaseBackend } from './supabaseBackend'

type Handler = (url: URL, init: RequestInit) => Response | Promise<Response>
/** Stands in for the network: nothing here ever leaves the test. */
const network = (handler: Handler) => vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) =>
  handler(new URL(String(input instanceof Request ? input.url : input)), init)))
const noConnection: Handler = () => { throw new TypeError('Failed to fetch') }
const connect = () => supabaseBackend('https://example.supabase.co', 'public-key')

const saveLogin = (secondsLeft: number) => localStorage.setItem('wardrobe-login', JSON.stringify({
  access_token: 'a.b.c', refresh_token: 'refresh', token_type: 'bearer', expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + secondsLeft, user: { id: 'user' },
}))
beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** Answers like the real server: sorted by id, never more than `most` rows at once. */
const server = (rows: { id: string }[], most: number): Handler => (url, init) => {
  const { searchParams: q } = url
  const after = q.get('id')?.replace(/^gt\./, '') ?? ''
  const sorted = q.get('order')?.startsWith('id') ? [...rows].sort((a, b) => (a.id < b.id ? -1 : 1)) : rows
  const left = sorted.filter((row) => row.id > after)
  const page = left.slice(0, Math.min(most, Number(q.get('limit') ?? most)))
  const total = new Headers(init.headers).get('prefer')?.includes('count=exact') ? left.length : '*'
  return Response.json(page, { headers: { 'content-range': `0-${page.length - 1}/${total}` } })
}
const id = (n: number) => String((n * 7919) % 100_000).padStart(5, '0') // looks shuffled, never repeats

test.each([[1000], [300]])('loads every item and outfit when the server gives at most %i at a time', async (most) => {
  const rows = Array.from({ length: 2345 }, (_, n) => ({ id: id(n), image_path: `p${n}`, layers: [{ item_id: 'x' }] }))
  saveLogin(3600)
  network(server(rows, most))
  const items = await connect().listItems()
  expect(new Set(items.map((i) => i.id)).size).toBe(2345)
  expect(items).toHaveLength(2345)
  expect(items[0]).toHaveProperty('imagePath')
  const outfits = await connect().listOutfits()
  expect(outfits).toHaveLength(2345)
  expect(outfits[2344].layers).toEqual([{ itemId: 'x' }])
})
test('exactly one full page, and an empty closet, both end', async () => {
  saveLogin(3600)
  network(server(Array.from({ length: 1000 }, (_, n) => ({ id: id(n) })), 1000))
  expect(await connect().listItems()).toHaveLength(1000)
  network((url, init) => server(url.pathname.endsWith('/profiles') ? [{ id: 'oompa' }] : [], 1000)(url, init))
  expect(await connect().listItems()).toEqual([])
  expect(await connect().listOutfits()).toEqual([])
})
test('reads the two people with their bodies, and tells an account without access apart', async () => {
  saveLogin(3600)
  const people = [{ id: 'loompa', shape: { height: 1.5 } }, { id: 'oompa', shape: null }]
  network((url, init) => server(url.pathname.endsWith('/profiles') ? people : [], 1000)(url, init))
  expect(await connect().listProfiles()).toEqual(people)
  network(server([], 1000))
  await expect(connect().listProfiles()).rejects.toThrow(expect.objectContaining({ name: 'NoAccessError' }))
})
test('an item added while the pages are loading never hides another one', async () => {
  const rows = Array.from({ length: 1500 }, (_, n) => ({ id: id(n) }))
  const before = rows.map((r) => r.id)
  saveLogin(3600)
  let calls = 0
  network((url, init) => {
    if (calls++ === 1) rows.push({ id: '00000a' })
    return server(rows, 1000)(url, init)
  })
  const got = (await connect().listItems()).map((i) => i.id)
  expect(before.filter((one) => !got.includes(one))).toEqual([])
  expect(new Set(got).size).toBe(got.length)
})
test('a page that fails gives an error, not half a closet', async () => {
  const rows = Array.from({ length: 1500 }, (_, n) => ({ id: id(n) }))
  saveLogin(3600)
  network((url, init) => (url.searchParams.has('id') ? Response.json({ message: 'down' }, { status: 400 }) : server(rows, 1000)(url, init)))
  await expect(connect().listItems()).rejects.toMatchObject({ message: 'down' })
})

test('without a connection, an expired login still counts as logged in', async () => {
  saveLogin(-7200)
  network(noConnection)
  const start = Date.now()
  expect(await connect().isLoggedIn()).toBe(true)
  expect(Date.now() - start).toBeLessThan(1000)
  expect(localStorage.getItem('wardrobe-login')).not.toBeNull()
})
test('a login the server refuses is a logout', async () => {
  saveLogin(-7200)
  network(() => Response.json({ code: 'refresh_token_not_found', message: 'Invalid Refresh Token' }, { status: 400 }))
  expect(await connect().isLoggedIn()).toBe(false)
  expect(localStorage.getItem('wardrobe-login')).toBeNull()
})
test.each([429, 540, 500])('a busy or sleeping server (%i) is not a logout', async (status) => {
  saveLogin(-7200)
  network(() => Response.json({ message: 'later' }, { status }))
  const backend = connect()
  const changed = vi.fn()
  backend.watchLogin!(changed)
  expect(await backend.isLoggedIn()).toBe(true)
  await new Promise((done) => setTimeout(done, 1000))
  expect(changed).not.toHaveBeenCalled()
  expect(localStorage.getItem('wardrobe-login')).not.toBeNull()
})
test('a wrong password is still told apart from a busy server', async () => {
  network(() => Response.json({ code: 'invalid_credentials', message: 'Invalid login credentials' }, { status: 400 }))
  await expect(connect().logIn('us@example.com', 'x')).rejects.toThrow(/credentials/)
  network(() => Response.json({ message: 'slow down' }, { status: 429 }))
  await expect(connect().logIn('us@example.com', 'x')).rejects.not.toThrow(/credentials/)
})
test('an account that is not a member gets a clear error instead of an empty closet', async () => {
  saveLogin(3600)
  network(server([], 1000)) // the rules hide every row, also the two profiles
  await expect(connect().listItems()).rejects.toMatchObject({ name: 'NoAccessError' })
  await expect(connect().listOutfits()).rejects.toMatchObject({ name: 'NoAccessError' })
})
test('a refusal that comes late is still reported', async () => {
  saveLogin(-7200)
  let refuse = () => {}
  network(() => new Promise((done) => (refuse = () => done(Response.json({ code: 'refresh_token_not_found', message: 'no' }, { status: 400 })))))
  const backend = connect()
  const changed = vi.fn()
  backend.watchLogin!(changed)
  expect(await backend.isLoggedIn()).toBe(true)
  refuse()
  await vi.waitFor(() => expect(changed).toHaveBeenCalledWith(false))
})
test('a refusal just before anyone listened is reported, but a missing connection is not', async () => {
  const listen = async (handler: Handler) => {
    saveLogin(-7200)
    network(handler)
    const backend = connect()
    await backend.isLoggedIn()
    const changed = vi.fn()
    backend.watchLogin!(changed)
    await new Promise((done) => setTimeout(done, 300))
    return changed
  }
  expect(await listen(() => Response.json({ code: 'refresh_token_not_found', message: 'no' }, { status: 400 }))).toHaveBeenCalledWith(false)
  expect(await listen(noConnection)).not.toHaveBeenCalled()
})
test('nobody is logged in on a new phone', async () => {
  network(noConnection)
  expect(await connect().isLoggedIn()).toBe(false)
})
test('logging out without a connection still removes the login from the phone', async () => {
  for (const secondsLeft of [3600, -7200]) {
    saveLogin(secondsLeft)
    network(noConnection)
    const backend = connect()
    const start = Date.now()
    await backend.logOut()
    expect(Date.now() - start).toBeLessThan(4000)
    expect(await backend.isLoggedIn()).toBe(false)
    expect(localStorage.getItem('wardrobe-login')).toBeNull()
  }
}, 12_000)

test('the calendar loads every page, in the words the app uses', async () => {
  saveLogin(3600)
  const rows = Array.from({ length: 1500 }, (_, n) => ({ id: id(n), owner: 'oompa', date: '2027-01-01', outfit_id: null, item_ids: ['a'] }))
  network(server(rows, 1000))
  const days = await connect().listCalendar()
  expect(days).toHaveLength(1500)
  expect(days[0]).toEqual({ id: expect.any(String), owner: 'oompa', date: '2027-01-01', outfitId: null, itemIds: ['a'] })
})
test('a day is sent so that sending it twice is harmless, and only that day is taken off', async () => {
  saveLogin(3600)
  const seen: { method?: string; url: URL; prefer: string | null; body: unknown }[] = []
  network((url, init) => {
    seen.push({ method: init.method, url, prefer: new Headers(init.headers).get('prefer'), body: init.body && JSON.parse(String(init.body)) })
    return init.method === 'DELETE' ? new Response(null, { status: 204 }) : Response.json({ id: 'e' })
  })
  await connect().addEntry({ id: 'e', owner: 'loompa', date: '2027-01-01', outfitId: 'o', itemIds: ['a', 'b'] })
  await connect().removeEntry('e')
  expect(seen[0]).toMatchObject({ method: 'POST', body: { id: 'e', owner: 'loompa', date: '2027-01-01', outfit_id: 'o', item_ids: ['a', 'b'] } })
  expect(seen[0].prefer).toContain('resolution=merge-duplicates')
  expect(seen[1].method).toBe('DELETE')
  expect(seen[1].url.searchParams.get('id')).toBe('eq.e')
})
test('try-ons come with their outfits, and body photos with the people', async () => {
  saveLogin(3600)
  network(server([{ id: 'o', layers: [], fittings: [{ profile: 'oompa', result_path: 'p' }, { profile: 'loompa', result_path: null }] } as never], 1000))
  const [outfit] = await connect().listOutfits()
  expect(outfit.tryOns).toEqual([{ profile: 'oompa', resultPath: 'p' }])
  expect(outfit).not.toHaveProperty('fittings')
  network(server([{ id: 'oompa', shape: null, body_photo_path: 'me' } as never], 1000))
  expect(await connect().listProfiles()).toEqual([{ id: 'oompa', shape: null, bodyPhotoPath: 'me' }])
})
test('saving and removing a try-on touch only that person and that outfit', async () => {
  saveLogin(3600)
  const seen: { method?: string; url: URL; body: unknown }[] = []
  network((url, init) => {
    seen.push({ method: init.method, url, body: init.body && JSON.parse(String(init.body)) })
    return init.method === 'DELETE' ? new Response(null, { status: 204 }) : Response.json({ id: 'oompa', profile: 'oompa' })
  })
  await connect().saveTryOn('o', 'oompa', 'p')
  await connect().saveTryOn('o', 'oompa', null)
  await connect().saveBodyPhoto('oompa', null)
  expect(seen[0]).toMatchObject({ method: 'POST', body: { outfit_id: 'o', profile: 'oompa', base: 'photo', layers: [], result_path: 'p' } })
  expect([seen[1].method, seen[1].url.searchParams.get('outfit_id'), seen[1].url.searchParams.get('profile')]).toEqual(['DELETE', 'eq.o', 'eq.oompa'])
  expect([seen[2].method, seen[2].url.searchParams.get('id'), seen[2].body]).toEqual(['PATCH', 'eq.oompa', { body_photo_path: null }])
})
test('pictures of people are never left in the browser\'s own store, and clothes may be', async () => {
  saveLogin(3600)
  const sent: string[] = []
  network((_, init) => { sent.push(String((init.body as FormData).get('cacheControl'))); return Response.json({ Key: 'k', path: 'p' }) })
  for (const path of ['people/oompa/a.webp', 'tryons/o/a.webp', 'items/a/a.webp']) await connect().writeFile(path, new Blob(['x'], { type: 'image/webp' }))
  expect(sent).toEqual(['0', '0', '3600'])
})

test('pictures only go out for labels when that was switched on', () => {
  expect(connect().label).toBeUndefined()
  expect(supabaseBackend('https://example.supabase.co', 'public-key', { labels: true }).label).toBeTypeOf('function')
})

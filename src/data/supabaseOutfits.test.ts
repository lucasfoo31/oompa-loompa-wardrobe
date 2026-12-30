import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { OutfitDraft } from './backend'
import { supabaseBackend } from './supabaseBackend'

const calls: { url: string; method?: string; body: any }[] = []
const zone = process.env.TZ
let answer: { status: number; body: unknown }
beforeEach(() => {
  calls.length = 0
  answer = { status: 200, body: null }
  vi.stubGlobal('fetch', async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), method: init?.method, body: init?.body ? JSON.parse(String(init.body)) : null })
    return new Response(JSON.stringify(answer.body), { status: answer.status, headers: { 'content-type': 'application/json' } })
  })
  // 10 in the evening in New York, when it is already the next day in UTC.
  process.env.TZ = 'America/New_York'
  vi.useFakeTimers({ now: new Date('2026-12-27T03:00:00Z'), toFake: ['Date'] })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
  if (zone === undefined) delete process.env.TZ
  else process.env.TZ = zone
})
const backend = () => supabaseBackend('http://closet.test', 'public-key')
const draft: OutfitDraft = {
  owner: 'oompa', name: 'Beach', note: null, seasons: ['summer'], favorite: true,
  layers: [{ itemId: 'tee', x: 500, y: 310, width: 480, rotation: 5, z: 2, open: 0.5 }],
}

test('saving an outfit sends its layers and the date on this phone', async () => {
  answer.body = 'new-id'
  expect(await backend().saveOutfit(draft)).toBe('new-id')
  expect(calls).toHaveLength(1)
  expect(calls[0].url).toBe('http://closet.test/rest/v1/rpc/save_outfit')
  expect(calls[0].body).toEqual({
    p_outfit: { owner: 'oompa', name: 'Beach', note: null, seasons: ['summer'], favorite: true },
    p_layers: [{ item_id: 'tee', x: 500, y: 310, width: 480, rotation: 5, z: 2, open: 0.5 }],
    p_today: '2026-12-26',
  })
})
test('an outfit without a season is refused before anything is sent', async () => {
  await expect(backend().saveOutfit({ ...draft, seasons: [] })).rejects.toThrow('Choose at least one season.')
  expect(calls).toEqual([])
})
test('an outfit the database refuses is not reported as saved', async () => {
  answer = { status: 409, body: { message: 'violates foreign key constraint', code: '23503' } }
  await expect(backend().saveOutfit(draft)).rejects.toMatchObject({ code: '23503' })
})
test('changing an outfit sends only what changed, and says when it is gone', async () => {
  answer.body = [{ id: 'o' }]
  await backend().updateOutfit('o', { deletedAt: null })
  expect(calls[0]).toMatchObject({ method: 'PATCH', body: { deleted_at: null } })
  expect(calls[0].url).toContain('/outfits?id=eq.o')
  answer.body = []
  await expect(backend().updateOutfit('o', { favorite: true })).rejects.toThrow('Outfit not found')
})

// @vitest-environment node
import { beforeEach, expect, test, vi } from 'vitest'
import { type IngestDeps, handleIngest } from './handler'

let files: string[], rows: { id: string; owner: string }[], deps: IngestDeps
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  files = []; rows = []
  deps = {
    tokens: { oompa: 'token-for-oompa', loompa: 'token-for-loompa' },
    newId: () => 'id-1',
    upload: async (path) => void files.push(path),
    insertItem: async (row) => void rows.push(row),
    remove: vi.fn(async (paths: string[]) => void (files = files.filter((f) => !paths.includes(f)))),
  }
})
function request(token: string | null, fields: Record<string, Blob>) {
  const body = new FormData()
  for (const [name, blob] of Object.entries(fields)) body.append(name, blob, name)
  return new Request('http://x/ingest', { method: 'POST', body, headers: token ? { 'x-upload-token': token } : {} })
}
const both = { cutout: new Blob(['c'], { type: 'image/png' }), original: new Blob(['o'], { type: 'image/jpeg' }) }

test("Loompa's token puts the item in Loompa's closet", async () => {
  const res = await handleIngest(request('token-for-loompa', both), deps)
  expect(res.status).toBe(201)
  expect(await res.json()).toEqual({ id: 'id-1' })
  expect(rows).toEqual([{ id: 'id-1', owner: 'loompa' }])
  expect(files).toEqual(['incoming/id-1/cutout.png', 'incoming/id-1/original.jpg'])
})
test('a wrong or missing token stores nothing', async () => {
  expect((await handleIngest(request('guess', both), deps)).status).toBe(401)
  expect((await handleIngest(request(null, both), deps)).status).toBe(401)
  expect(files).toEqual([])
})
test('an unset token never matches an empty one', async () => {
  deps.tokens = { oompa: '', loompa: '' }
  expect((await handleIngest(request('', both), deps)).status).toBe(401)
})
test('both pictures are required', async () => {
  expect((await handleIngest(request('token-for-oompa', { original: both.original }), deps)).status).toBe(400)
  expect(rows).toEqual([])
})
test('refuses uploads over 20 MB', async () => {
  const huge = new Blob([new Uint8Array(20 * 1024 * 1024 + 1)])
  expect((await handleIngest(request('token-for-oompa', { ...both, cutout: huge }), deps)).status).toBe(413)
  expect(files).toEqual([])
})
test('a failed save leaves no half-finished item behind', async () => {
  deps.insertItem = async () => { throw new Error('down') }
  expect((await handleIngest(request('token-for-oompa', both), deps)).status).toBe(500)
  expect(files).toEqual([])
})
test('only accepts uploads', async () => {
  expect((await handleIngest(new Request('http://x/ingest'), deps)).status).toBe(405)
})

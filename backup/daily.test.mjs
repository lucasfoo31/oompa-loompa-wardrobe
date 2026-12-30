// @vitest-environment node
import { createClient } from '@supabase/supabase-js'
import { beforeEach, expect, test } from 'vitest'
import { backUp, cleanUp, readOptions, supabaseDeps } from './daily.mjs'

const now = new Date('2026-12-28T04:00:00Z') // a Monday
const item = (id, deleted_at = null, more = {}) => ({
  id, deleted_at, image_path: `items/${id}/i`, thumb_path: `items/${id}/t`, original_path: `items/${id}/o`, alt_photo: null, back_photo: null, ...more })
const waiting = (id, deleted_at = null, more = {}) => item(id, deleted_at, { image_path: null, thumb_path: null, original_path: null, status: 'incoming', ...more })
const raw = (id) => [`incoming/${id}/cutout.png`, `incoming/${id}/original.jpg`]
const photos = (...names) => ({ imagePath: names[0], thumbPath: names[1], originalPath: names[2] })

let tables, files, saved, log, said, deps, made
beforeEach(() => {
  tables = {
    profiles: [{ id: 'oompa' }], calendar_entries: [], fittings: [],
    items: [item('old', '2026-11-27T00:00:00Z', { alt_photo: photos('items/old/ai', 'items/old/at', 'items/old/ao') }),
      item('recent', '2026-11-29T00:00:00Z'), item('kept')],
    outfits: [{ id: 'only-old', deleted_at: null }, { id: 'mixed', deleted_at: null }, { id: 'binned', deleted_at: '2026-11-01T00:00:00Z' }, { id: 'was-empty', deleted_at: null }],
    outfit_items: [{ outfit_id: 'only-old', item_id: 'old' }, { outfit_id: 'mixed', item_id: 'old' }, { outfit_id: 'mixed', item_id: 'kept' }],
  }
  files = new Set(tables.items.flatMap((i) => [i.image_path, i.thumb_path, i.original_path]).concat('items/old/ai', 'items/old/at', 'items/old/ao'))
  saved = new Map(); log = []; said = []; made = {}
  // Behaves like the database: rows go only if the condition still holds at that moment, and take their layers along.
  const drop = (name, goes) => {
    const gone = tables[name].filter(goes)
    tables[name] = tables[name].filter((r) => !gone.includes(r))
    const key = name === 'items' ? 'item_id' : 'outfit_id'
    for (const child of ['outfit_items', 'fittings']) tables[child] = tables[child].filter((l) => !gone.some((r) => r.id === l[key]))
    return structuredClone(gone)
  }
  deps = {
    readTable: async (name) => (log.push(`read ${name}`), structuredClone(tables[name])),
    listPeople: async () => [...files].filter((f) => /^(people|tryons)\//.test(f)).map((path) => ({ path, createdAt: made[path] ?? '2026-12-01T00:00:00Z' })),
    listUploads: async () => (log.push('list uploads'), [...files].filter((f) => f.startsWith('incoming/'))),
    deleteExpired: async (name, ids, cutoff) => (log.push(`rows ${name}`), drop(name, (r) => ids.includes(r.id) && r.deleted_at && Date.parse(r.deleted_at) <= Date.parse(cutoff))),
    deleteEmptied: async (ids) => (log.push('rows emptied'), drop('outfits', (r) => ids.includes(r.id) && !tables.outfit_items.some((l) => l.outfit_id === r.id)).map((r) => r.id)),
    removeFiles: async (paths) => { log.push('files'); paths.forEach((p) => files.delete(p)) },
    download: async (path) => {
      if (!files.has(path)) throw new Error('Object not found')
      return `bytes of ${path}`
    },
    hasSaved: async (path) => saved.has(path),
    readSaved: async (path) => saved.get(path) ?? null,
    save: async (path, content) => void saved.set(path, content),
    say: (line) => void said.push(line),
  }
})
const ids = (name) => tables[name].map((r) => r.id)
/** The usual day: everything was saved and pushed, then the clean-up starts. */
const wholeDay = async () => { await backUp(deps); log = []; await cleanUp(deps, { now }) }

// Backing up ---------------------------------------------------------------------

test('every day it saves every table and photo, and deletes nothing', async () => {
  const before = JSON.stringify(tables)
  await backUp(deps)
  expect(JSON.parse(saved.get('tables/items.json')).map((i) => i.id)).toEqual(['old', 'recent', 'kept'])
  expect(saved.has('tables/outfit_items.json')).toBe(true)
  expect(saved.get('photos/items/old/ai')).toBe('bytes of items/old/ai')
  expect(JSON.stringify(tables)).toBe(before)
  expect(log.filter((l) => !/^(read|list)/.test(l))).toEqual([])
})
test('photos already saved are not downloaded again', async () => {
  saved.set('photos/items/kept/i', 'x')
  const fetched = []
  deps.download = async (p) => (fetched.push(p), 'y')
  await backUp(deps)
  expect(fetched).not.toContain('items/kept/i')
  expect(fetched).toContain('items/kept/o')
})
test('a missing photo is reported and makes the run fail, but everything else is saved', async () => {
  files.delete('items/recent/o')
  await expect(backUp(deps)).rejects.toThrow(/1 photo/)
  expect(said.join('\n')).toContain('items/recent/o')
  expect(saved.has('photos/items/recent/o')).toBe(false)
  expect(saved.has('photos/items/kept/o')).toBe(true)
})
test('a photo that was edited or finished while the backup ran is not a missing one', async () => {
  tables.items.push(waiting('new'))
  raw('new').forEach((f) => files.add(f))
  const download = deps.download
  deps.download = async (path) => {
    if (path === 'items/kept/i') {
      files.delete('items/kept/i'); files.add('items/kept/i2')
      tables.items.find((i) => i.id === 'kept').image_path = 'items/kept/i2'
      raw('new').forEach((f) => files.delete(f))
      Object.assign(tables.items.find((i) => i.id === 'new'), { image_path: 'items/new/i', thumb_path: 'items/new/t', original_path: 'items/new/o' })
      for (const f of ['i', 't', 'o']) files.add(`items/new/${f}`)
    }
    return download(path)
  }
  await backUp(deps)
  for (const path of ['items/kept/i2', 'items/new/i', 'items/new/o']) expect(saved.has(`photos/${path}`), path).toBe(true)
})
test('uploads that never finished are saved, and so are originals kept beside a finished item', async () => {
  tables.items.push(waiting('new'), waiting('stuck', null, { status: 'check', check_reason: 'failed' }))
  for (const f of [...raw('new'), ...raw('stuck'), ...raw('kept')]) files.add(f)
  await backUp(deps)
  for (const f of [...raw('new'), ...raw('stuck'), ...raw('kept')]) expect(saved.get(`photos/${f}`)).toBe(`bytes of ${f}`)
})
test('an unfinished item whose upload is gone is reported', async () => {
  tables.items.push(waiting('lost'))
  await expect(backUp(deps)).rejects.toThrow(/2 photos/)
  expect(said.join('\n')).toContain('incoming/lost/original.jpg')
})
test('a dry run changes nothing', async () => {
  const before = JSON.stringify(tables)
  await backUp(deps, { dryRun: true })
  expect(saved.size).toBe(0)
  await backUp(deps)
  log = []
  await cleanUp(deps, { now, dryRun: true })
  expect(JSON.stringify(tables)).toBe(before)
  expect(log.filter((l) => !/^(read|list)/.test(l))).toEqual([])
  expect(said.at(-1)).toBe('Clean-up: 1 item, 2 outfits, 6 files')
})

// Cleaning up --------------------------------------------------------------------

test('removes items after 30 days, with every photo they had, and nothing else', async () => {
  await wholeDay()
  expect(ids('items')).toEqual(['recent', 'kept'])
  expect([...files].some((f) => f.startsWith('items/old/'))).toBe(false)
  expect(files.has('items/recent/i')).toBe(true)
})
test('outfits left with nothing go too, but not ones that still have something', async () => {
  await wholeDay()
  expect(ids('outfits')).toEqual(['mixed', 'was-empty'])
})
test('uploads are listed before the tables are read, and rows go before files', async () => {
  await wholeDay()
  expect(log.indexOf('list uploads')).toBeLessThan(log.indexOf('read items'))
  expect(log.indexOf('rows items')).toBeGreaterThan(-1)
  expect(log.lastIndexOf('rows emptied')).toBeLessThan(log.indexOf('files'))
})
test('when removing files fails, no item is left without its photo', async () => {
  await backUp(deps)
  deps.removeFiles = async () => { throw new Error('down') }
  await expect(cleanUp(deps, { now })).rejects.toThrow('down')
  for (const i of tables.items) for (const f of [i.image_path, i.thumb_path, i.original_path]) expect(files.has(f), f).toBe(true)
})
test('when deleting rows fails, no file is removed', async () => {
  await backUp(deps)
  const had = [...files]
  deps.deleteExpired = async () => { throw new Error('down') }
  await expect(cleanUp(deps, { now })).rejects.toThrow('down')
  expect([...files]).toEqual(had)
})
test.each(['list uploads', 'read items', 'read fittings', 'rows outfits', 'rows items'])(
  'something restored at the moment of "%s" stays, with its photos', async (moment) => {
    await backUp(deps)
    let done = false
    for (const [name, original] of Object.entries(deps)) {
      deps[name] = async (...args) => {
        const step = name === 'readTable' ? `read ${args[0]}` : name === 'deleteExpired' ? `rows ${args[0]}` : name === 'listUploads' ? 'list uploads' : ''
        if (step === moment && !done) { // just before this step reaches the database
          done = true
          tables.items.find((i) => i.id === 'old').deleted_at = null
          const binned = tables.outfits.find((o) => o.id === 'binned')
          if (binned) binned.deleted_at = null
        }
        return original(...args)
      }
    }
    await cleanUp(deps, { now })
    expect(done).toBe(true)
    expect(ids('items')).toEqual(['old', 'recent', 'kept'])
    expect(ids('outfits')).toContain('only-old')
    if (moment !== 'rows items') expect(ids('outfits')).toContain('binned') // its own row was deleted a step earlier
    for (const f of ['i', 't', 'o', 'ai', 'at', 'ao']) expect(files.has(`items/old/${f}`), f).toBe(true)
  })
test('an outfit that gets new clothes just before it would go stays', async () => {
  await backUp(deps)
  const deleteEmptied = deps.deleteEmptied
  deps.deleteEmptied = async (some) => {
    tables.outfit_items.push({ outfit_id: 'only-old', item_id: 'kept' })
    return deleteEmptied(some)
  }
  tables.fittings = [{ outfit_id: 'only-old', profile: 'oompa', result_path: 'tryons/only-old/o' }]
  files.add('tryons/only-old/o')
  await cleanUp(deps, { now })
  expect(ids('outfits')).toContain('only-old')
  expect(files.has('tryons/only-old/o')).toBe(true)
})
test('restored and deleted again starts a new 30 days', async () => {
  await backUp(deps)
  const deleteExpired = deps.deleteExpired
  deps.deleteExpired = async (...args) => { tables.items[0].deleted_at = now.toISOString(); return deleteExpired(...args) }
  await cleanUp(deps, { now })
  expect(ids('items')).toContain('old')
})
test('raw uploads go together with their item, and others stay', async () => {
  tables.items.push(waiting('never', '2026-11-01T00:00:00Z'), waiting('new'))
  for (const f of [...raw('never'), ...raw('old'), ...raw('new')]) files.add(f)
  await wholeDay()
  expect([...files].filter((f) => f.startsWith('incoming/'))).toEqual(raw('new'))
  expect(ids('items')).not.toContain('never')
})
test('try-on pictures go with their outfit, and others stay', async () => {
  tables.fittings = [
    { outfit_id: 'binned', profile: 'oompa', result_path: 'tryons/binned/o' }, { outfit_id: 'only-old', profile: 'oompa', result_path: 'tryons/only-old/o' },
    { outfit_id: 'mixed', profile: 'oompa', result_path: 'tryons/mixed/o' }, { outfit_id: 'binned', profile: 'loompa', result_path: null }]
  for (const f of tables.fittings) if (f.result_path) files.add(f.result_path)
  await wholeDay()
  expect([...files].filter((f) => f.startsWith('tryons/'))).toEqual(['tryons/mixed/o'])
})
test('pictures of people never go into the backup, and a missing one is no reason to stop', async () => {
  tables.profiles = [{ id: 'oompa', body_photo_path: 'people/oompa/me' }, { id: 'loompa', body_photo_path: 'people/loompa/gone' }]
  tables.fittings = [{ outfit_id: 'mixed', profile: 'oompa', result_path: 'tryons/mixed/o' }]
  files.add('people/oompa/me').add('tryons/mixed/o')
  await wholeDay()
  expect([...saved.keys()].filter((f) => /people|tryons/.test(f))).toEqual([])
  expect(files.has('people/oompa/me') && files.has('tryons/mixed/o')).toBe(true)
})
test('pictures of people that nothing uses are removed after a day, but a new one that is still being saved stays', async () => {
  tables.profiles = [{ id: 'oompa', body_photo_path: 'people/oompa/now' }]
  for (const f of ['people/oompa/now', 'people/oompa/before', 'people/loompa/new', 'tryons/mixed/left']) files.add(f)
  made['people/loompa/new'] = '2026-12-27T20:00:00Z'
  await cleanUp(deps, { now, dryRun: true })
  expect(files.has('people/oompa/before')).toBe(true)
  await cleanUp(deps, { now })
  expect([...files].filter((f) => /^(people|tryons)/.test(f)).sort()).toEqual(['people/loompa/new', 'people/oompa/now'])
})
test('a file that an item that stays still uses is never removed, even if it started using it just now', async () => {
  tables.items.find((i) => i.id === 'recent').back_photo = photos('items/old/ai', 'items/old/at', 'items/old/ao')
  await backUp(deps)
  const deleteExpired = deps.deleteExpired
  deps.deleteExpired = async (...args) => {
    tables.items.find((i) => i.id === 'kept').alt_photo = photos('items/old/i', 'items/old/t', 'items/old/o')
    return deleteExpired(...args)
  }
  await cleanUp(deps, { now })
  expect(ids('items')).not.toContain('old')
  for (const f of ['i', 't', 'o', 'ai', 'at', 'ao']) expect(files.has(`items/old/${f}`), f).toBe(true)
})
test('without any backup, nothing is deleted', async () => {
  const before = JSON.stringify(tables), had = [...files]
  await cleanUp(deps, { now })
  expect(JSON.stringify(tables)).toBe(before)
  expect([...files]).toEqual(had)
  expect(said.join('\n')).toMatch(/not in the backup/)
})
test('an item with a file that is not in the backup is skipped, and the rest is cleaned up', async () => {
  tables.items.push(item('old2', '2026-11-01T00:00:00Z'), waiting('never', '2026-11-01T00:00:00Z'))
  tables.outfits.push({ id: 'binned2', deleted_at: '2026-11-01T00:00:00Z' })
  for (const f of ['items/old2/i', 'items/old2/t', 'items/old2/o', ...raw('never')]) files.add(f)
  await backUp(deps)
  for (const f of ['items/old/ao', 'incoming/never/original.jpg']) saved.delete(`photos/${f}`)
  await cleanUp(deps, { now })
  expect(ids('items')).toEqual(['old', 'recent', 'kept', 'never'])
  expect(ids('outfits')).toEqual(['only-old', 'mixed', 'was-empty'])
  for (const f of ['items/old/i', 'items/old/ao', ...raw('never')]) expect(files.has(f), f).toBe(true)
  expect(files.has('items/old2/i')).toBe(false)
})
test('an item whose details are not in the backup is skipped', async () => {
  await backUp(deps)
  saved.set('tables/items.json', JSON.stringify([{ id: 'kept' }]))
  await cleanUp(deps, { now })
  expect(ids('items')).toContain('old')
})
test('an outfit that is not in the backup keeps the clothes it is made of', async () => {
  await backUp(deps)
  saved.set('tables/outfits.json', JSON.stringify([{ id: 'mixed' }, { id: 'binned' }]))
  await cleanUp(deps, { now })
  expect(ids('outfits')).toContain('only-old')
  expect(ids('items')).toContain('old')
})

// The real connection, with a stand-in for the network --------------------------------

const server = (rows, most, calls = []) => async (address, init = {}) => {
  const url = new URL(address), q = url.searchParams
  calls.push({ method: init.method, path: url.pathname, q, body: init.body })
  const name = url.pathname.split('/').at(-1)
  const keys = q.get('order')?.split(',').map((k) => k.split('.')[0]) ?? []
  const compare = (a, b) => keys.map((k) => (a[k] < b[k] ? -1 : a[k] > b[k] ? 1 : 0)).find(Boolean) ?? 0
  const start = q.get('id')?.replace('gt.', '')
  const pair = q.get('or')?.match(/^\((\w+)\.gt\."?([\w-]+)"?,and\(\1\.eq\."?\2"?,(\w+)\.gt\."?([\w-]+)"?\)\)$/)
  if (q.get('or') && !pair) throw new Error(`unexpected filter ${q.get('or')}`)
  const last = pair ? { [pair[1]]: pair[2], [pair[3]]: pair[4] } : start ? { id: start } : null
  if (Number(q.get('offset') ?? 0)) throw new Error('pages by position')
  const left = [...rows[name]].sort(compare).filter((r) => !last || compare(r, last) > 0)
  const page = left.slice(0, Math.min(most, Number(q.get('limit') ?? most)))
  return Response.json(page, { headers: { 'content-range': `0-${page.length - 1}/${left.length}` } })
}
const connect = (fetch) => supabaseDeps(createClient('https://x.supabase.co', 'secret', { auth: { persistSession: false }, global: { fetch } }))

test.each([1000, 7])('reads every row of every kind of table when the server gives %i at a time', async (most) => {
  const n = most === 7 ? 60 : 2300
  const id = (i) => String((i * 7919) % 100_000).padStart(5, '0')
  const rows = {
    items: Array.from({ length: n }, (_, i) => ({ id: id(i) })),
    outfit_items: Array.from({ length: n }, (_, i) => ({ outfit_id: id(Math.floor(i / 9)), item_id: id(i) })),
    fittings: Array.from({ length: n }, (_, i) => ({ outfit_id: id(Math.floor(i / 2)), profile: i % 2 ? 'oompa' : 'loompa' })),
  }
  for (const name of Object.keys(rows)) {
    const got = await connect(server(rows, most)).readTable(name)
    expect(new Set(got.map((r) => JSON.stringify(r))).size, name).toBe(n)
    expect(got, name).toHaveLength(n)
  }
})
test('a row that disappears while the pages load never hides another one', async () => {
  const rows = { items: Array.from({ length: 30 }, (_, i) => ({ id: String(i).padStart(3, '0') })) }
  const answer = server(rows, 10)
  let calls = 0
  const got = await connect(async (...args) => {
    if (calls++ === 1) rows.items = rows.items.filter((r) => r.id !== '002')
    return answer(...args)
  }).readTable('items')
  expect(got).toHaveLength(30)
})
test('rows are deleted only while they are still deleted and old enough, and the answer says which really went', async () => {
  const calls = []
  const live = connect(async (address, init) => {
    calls.push({ method: init.method, url: decodeURIComponent(address), body: init.body, prefer: new Headers(init.headers).get('prefer') })
    return Response.json(address.includes('/rpc/') ? ['c'] : [{ id: 'a' }])
  })
  expect(await live.deleteExpired('items', ['a', 'b'], '2026-11-28T04:00:00.000Z')).toEqual([{ id: 'a' }])
  expect(calls[0].method).toBe('DELETE')
  expect(calls[0].url).toContain('id=in.(a,b)')
  expect(calls[0].url).toContain('deleted_at=lte.2026-11-28T04:00:00.000Z')
  expect(calls[0].prefer).toContain('return=representation')
  expect(await live.deleteEmptied(['c', 'd'])).toEqual(['c'])
  expect(calls[1].url).toContain('/rpc/delete_emptied_outfits')
  expect(JSON.parse(calls[1].body)).toEqual({ p_ids: ['c', 'd'] })
})
test('a mistyped option stops the job instead of doing the real thing', () => {
  expect(readOptions([])).toEqual({ dryRun: false, cleaning: false })
  expect(readOptions(['--dry-run', '--clean-up'])).toEqual({ dryRun: true, cleaning: true })
  for (const typo of ['--dryrun', '--dry-run --clean-up', 'dry-run', '']) expect(() => readOptions([typo])).toThrow(/Unknown option/)
})
test('finds every picture of a person, with the time it was made', async () => {
  const folders = { people: ['oompa'], 'people/oompa': ['a.webp', 'b.webp'], tryons: ['o1'], 'tryons/o1': ['c.webp'] }
  const live = connect(async (_, init) => Response.json((folders[JSON.parse(init.body).prefix] ?? []).map((name) => ({ name, created_at: '2026-12-01T00:00:00Z' }))))
  expect(await live.listPeople()).toEqual(['people/oompa/a.webp', 'people/oompa/b.webp', 'tryons/o1/c.webp'].map((path) => ({ path, createdAt: '2026-12-01T00:00:00Z' })))
})

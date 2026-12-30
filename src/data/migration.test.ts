// @vitest-environment node
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { beforeEach, expect, test } from 'vitest'

const MEMBER = '10000000-0000-0000-0000-000000000001', STRANGER = '10000000-0000-0000-0000-000000000002'
// Stand-ins for the parts of Supabase the migration relies on. Like the real one, it hands every new table
// and function in "public" to everybody unless the migration takes that back.
const SUPABASE = `
  create role anon; create role authenticated; create role service_role bypassrls;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
  create schema auth; grant usage on schema auth to anon, authenticated, service_role;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create schema storage; grant usage on schema storage to anon, authenticated;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint);
  create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text);
  alter table storage.objects enable row level security;
  grant all on storage.objects to anon, authenticated;`
const MIGRATION = readFileSync('supabase/migrations/0001_init.sql', 'utf8')
const TABLES = ['profiles', 'items', 'outfits', 'outfit_items', 'calendar_entries', 'fittings']
let db: PGlite
const as = async (role: string, sql: string, user = role === 'authenticated' ? MEMBER : '') => {
  await db.exec(`set request.jwt.claim.sub = '${user}'; set role ${role}`)
  try { return (await db.query<Record<string, any>>(sql)).rows } finally { await db.exec('reset role') }
}
const stranger = (sql: string) => as('authenticated', sql, STRANGER)
const A = '00000000-0000-0000-0000-00000000000a', B = '00000000-0000-0000-0000-00000000000b'
const ready = (id: string, img: string) =>
  `insert into items (id, owner, type, color, status, image_path, thumb_path, original_path, width, height, crop)
   values ('${id}','oompa','top','white','ready','${img}','t','o',10,20,'{"x":0,"y":0,"w":10,"h":20}')`

beforeEach(async () => {
  db = new PGlite()
  await db.exec(SUPABASE)
  await db.exec(`insert into auth.users values ('${MEMBER}')`)
  await db.exec(MIGRATION)
  await db.exec(`insert into auth.users values ('${STRANGER}')`) // an account made later is not a member
})

const everything = async () => {
  await db.exec(ready(A, 'img')); await db.exec(ready(B, 'b'))
  await db.exec(`insert into outfits (id, owner, seasons) values ('${A}','oompa','{summer}');
    insert into outfit_items (outfit_id, item_id, x, y, width, z) values ('${A}','${A}',1,1,1,0);
    insert into calendar_entries (owner, date, outfit_id, item_ids) values ('oompa','2026-12-27','${A}','{${A}}');
    insert into fittings (outfit_id, profile, base, layers) values ('${A}','oompa','photo','[]');
    insert into storage.objects (bucket_id, name) values ('wardrobe','items/x.webp')`)
}
const contents = async () => JSON.stringify(await Promise.all([...TABLES, 'members', 'storage.objects'].map(async (t) => (await db.query(`select * from ${t}`)).rows)))

test('the migration stops with clear advice, and leaves nothing behind, when the login does not exist yet', async () => {
  const empty = new PGlite()
  await empty.exec(SUPABASE)
  await expect(empty.exec(MIGRATION)).rejects.toThrow(/create the shared login first/i)
  expect((await empty.query(`select tablename from pg_tables where schemaname = 'public'`)).rows).toEqual([])
})
test('another logged-in account sees nothing', async () => {
  await everything()
  for (const table of [...TABLES, 'storage.objects']) {
    expect(await stranger(`select * from ${table}`), table).toEqual([])
    expect((await as('authenticated', `select * from ${table}`)).length, table).toBeGreaterThan(0)
  }
})
test('another logged-in account can change nothing', async () => {
  await everything()
  const before = await contents()
  for (const [table, column] of [['profiles', 'body_photo_path'], ['items', 'name'], ['outfits', 'name'], ['outfit_items', 'x'],
    ['calendar_entries', 'owner'], ['fittings', 'result_path'], ['storage.objects', 'name']]) {
    await stranger(`update ${table} set ${column} = ${column === 'x' ? 9 : "'loompa'"}`)
    await stranger(`delete from ${table}`)
  }
  for (const insert of [
    `items (owner) values ('oompa')`, `outfits (owner, seasons) values ('oompa','{summer}')`,
    `outfit_items (outfit_id, item_id, x, y, width, z) values ('${A}','${B}',1,1,1,1)`,
    `calendar_entries (owner, date, item_ids) values ('oompa','2026-12-28','{}')`,
    `fittings (outfit_id, profile, base, layers) values ('${A}','loompa','photo','[]')`,
    `storage.objects (bucket_id, name) values ('wardrobe','y')`,
  ]) await expect(stranger(`insert into ${insert}`), insert).rejects.toThrow(/row-level security/)
  await expect(stranger(`select save_outfit('{"owner":"oompa","seasons":["summer"]}','[]','2026-12-27')`)).rejects.toThrow(/row-level security/)
  await expect(stranger(`select switch_photo('${A}')`)).rejects.toThrow()
  await expect(stranger(`select replace_photo('${A}','${B}','main')`)).rejects.toThrow()
  await stranger(`select use_photo('${A}', '{"imagePath":"theirs"}')`)
  expect(await stranger(`select claim_item('${A}') as id`)).toEqual([{ id: null }])
  for (const table of TABLES) await expect(stranger(`truncate ${table} cascade`)).rejects.toThrow(/permission denied/)
  expect(await contents()).toBe(before)
})
test('nobody can read the list of members or join it through the app', async () => {
  for (const [role, user] of [['anon', ''], ['authenticated', STRANGER], ['authenticated', MEMBER], ['service_role', '']]) {
    for (const sql of ['select * from members', `insert into members values ('${STRANGER}')`, 'delete from members',
      `update members set user_id = '${STRANGER}'`]) await expect(as(role, sql, user), `${role}: ${sql}`).rejects.toThrow(/permission denied/)
  }
  await expect(as('anon', 'select private.is_member()')).rejects.toThrow(/permission denied/)
  expect(await as('authenticated', 'select private.is_member() as yes')).toEqual([{ yes: true }])
  expect(await stranger('select private.is_member() as yes')).toEqual([{ yes: false }])
})
test('a table made to look like the member list does not fool the check', async () => {
  await db.exec(`create schema fake; create table fake.members (user_id uuid); insert into fake.members values ('${STRANGER}');
    grant usage on schema fake to authenticated; grant select on fake.members to authenticated`)
  await db.exec(`set search_path = fake, public`)
  expect(await stranger('select private.is_member() as yes')).toEqual([{ yes: false }])
})
test('only the member check runs with extra rights', async () => {
  const { rows } = await db.query(`select n.nspname || '.' || p.proname as name, p.proconfig from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace where p.prosecdef and n.nspname in ('public', 'private')`)
  expect(rows).toEqual([{ name: 'private.is_member', proconfig: ['search_path=""'] }])
})
test('every table asks for membership, so a new one cannot be forgotten', async () => {
  const { rows } = await db.query<{ name: string; safe: boolean; rules: string[] | null }>(`select c.relname as name, c.relrowsecurity as safe,
    (select array_agg(pg_get_expr(polqual, polrelid) || pg_get_expr(polwithcheck, polrelid)) from pg_policy where polrelid = c.oid) as rules
    from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' order by 1`)
  expect(rows.map((r) => r.name)).toEqual([...TABLES, 'members'].sort())
  for (const { name, safe, rules } of rows) {
    expect(safe, name).toBe(true)
    if (name === 'members') expect(rules).toBeNull()
    else for (const rule of rules!) expect(rule.match(/private\.is_member\(\)/g), name).toHaveLength(2)
  }
})

test('someone without the login can read and change nothing', async () => {
  await db.exec(ready(A, 'img'))
  await db.exec(`insert into storage.objects (bucket_id, name) values ('wardrobe','items/x.webp')`)
  for (const table of TABLES) {
    await expect(as('anon', `select * from ${table}`)).rejects.toThrow(/permission denied/)
  }
  expect(await as('anon', 'select * from storage.objects')).toEqual([])
  for (const call of [`claim_item('${A}')`, `switch_photo('${A}')`, `replace_photo('${A}','${B}','main')`, `save_outfit('{}','[]',current_date)`, `use_photo('${A}','{}')`, `photo_of(null)`]) {
    await expect(as('anon', `select ${call}`)).rejects.toThrow(/permission denied/)
  }
})
test('the login can use everything, and the upload function can add items', async () => {
  await as('service_role', `insert into items (id, owner) values ('${A}','loompa')`)
  expect(await as('authenticated', 'select owner, status from items')).toEqual([{ owner: 'loompa', status: 'incoming' }])
  await as('authenticated', `insert into storage.objects (bucket_id, name) values ('wardrobe','x')`)
  expect(await as('authenticated', 'select name from storage.objects')).toHaveLength(1)
})
test('the photo bucket is private', async () => {
  expect((await db.query('select public from storage.buckets')).rows).toEqual([{ public: false }])
})
test('only one phone can claim an item until the claim goes stale', async () => {
  await db.exec(`insert into items (id, owner) values ('${A}','oompa')`)
  const claim = async () => (await as('authenticated', `select claim_item('${A}') as id`))[0].id
  const first = await claim()
  expect(first).toMatch(/^[0-9a-f-]{36}$/)
  expect(await claim()).toBeNull()
  await db.exec(`update items set claimed_at = now() - interval '3 minutes'`)
  const second = await claim()
  expect(second).not.toBeNull()
  expect(second).not.toBe(first)
  expect(await as('authenticated', 'select claim_id::text as id, attempts from items')).toEqual([{ id: second, attempts: 2 }])
  await db.exec(`update items set status='ready', type='top', color='red', image_path='i', claimed_at = null`)
  expect(await claim()).toBeNull()
})
test('an item cannot reach the closet without a known type and color', async () => {
  await expect(db.exec(`insert into items (owner, status) values ('oompa','ready')`)).rejects.toThrow()
  await expect(db.exec(`insert into items (owner, type) values ('oompa','cape')`)).rejects.toThrow()
})
test('an item without a photo cannot reach the closet, but can wait as failed', async () => {
  await expect(db.exec(`insert into items (owner, type, color, status) values ('oompa','top','red','ready')`)).rejects.toThrow()
  await db.exec(`insert into items (owner, status, check_reason) values ('oompa','check','failed')`)
})
test('an outfit needs at least one real season', async () => {
  const save = (seasons: string) =>
    as('authenticated', `select save_outfit('{"owner":"oompa","seasons":${seasons},"favorite":false}','[]','2026-12-27')`)
  await expect(save('[]')).rejects.toThrow()
  await expect(save('["monsoon"]')).rejects.toThrow()
  await expect(save('["spring","autumn"]')).resolves.toHaveLength(1)
})
test('editing an outfit updates today and later but not the past', async () => {
  await db.exec(ready(A, 'a')); await db.exec(ready(B, 'b'))
  const layer = (id: string) => `[{"item_id":"${id}","x":1,"y":2,"width":3,"rotation":0,"z":0,"open":0.5}]`
  const [{ id }] = await as('authenticated', `select save_outfit('{"owner":"oompa","seasons":["summer"],"favorite":true}','${layer(A)}','2026-12-27') as id`)
  for (const day of ['2026-12-26', '2026-12-27', '2026-12-28'])
    await db.exec(`insert into calendar_entries (owner, date, outfit_id, item_ids) values ('oompa','${day}','${id}', array['${A}'::uuid])`)
  await as('authenticated', `select save_outfit('{"id":"${id}","owner":"oompa","seasons":["summer"],"favorite":true}','${layer(B)}','2026-12-27')`)
  const days = await as('authenticated', 'select item_ids[1]::text as item from calendar_entries order by date')
  expect(days.map((d) => d.item)).toEqual([A, B, B])
  expect(await as('authenticated', 'select item_id::text, open from outfit_items')).toEqual([{ item_id: B, open: 0.5 }])
})
test('a shop photo replaces the main one and can be switched back', async () => {
  await db.exec(ready(A, 'mine')); await db.exec(ready(B, 'shop'))
  await as('authenticated', `select replace_photo('${A}','${B}','main')`)
  const main = async () => (await as('authenticated', `select image_path, alt_photo->>'imagePath' as alt from items`))
  expect(await main()).toEqual([{ image_path: 'shop', alt: 'mine' }])
  await as('authenticated', `select switch_photo('${A}')`)
  expect(await main()).toEqual([{ image_path: 'mine', alt: 'shop' }])
})
test('the mark of a perfect picture stays with its own photo', async () => {
  await db.exec(ready(A, 'mine')); await db.exec(ready(B, 'ironed'))
  await db.exec(`update items set clean = true where id = '${B}'`)
  const shown = async () => (await as('authenticated', `select clean, alt_photo->'clean' as other from items`))[0]
  await as('authenticated', `select replace_photo('${A}','${B}','main')`)
  expect(await shown()).toEqual({ clean: true, other: false })
  await as('authenticated', `select switch_photo('${A}')`)
  expect(await shown()).toEqual({ clean: false, other: true })
  await db.exec(`update items set alt_photo = alt_photo - 'clean'`) // a photo saved without the mark is an ordinary one
  await as('authenticated', `select switch_photo('${A}')`)
  expect((await shown()).clean).toBe(false)
})
test('an item can be tight or baggy or neither, and nothing else', async () => {
  await db.exec(ready(A, 'a'))
  for (const cut of ["'tight'", "'baggy'", 'null']) await as('authenticated', `update items set cut = ${cut}`)
  await expect(as('authenticated', `update items set cut = 'huge'`)).rejects.toThrow()
  await db.exec(`update items set cut = 'tight'`)
  await db.exec(ready(B, 'b'))
  await as('authenticated', `select replace_photo('${A}','${B}','main')`)
  expect(await as('authenticated', 'select cut from items')).toEqual([{ cut: 'tight' }]) // it belongs to the garment, not the photo
})
test('a body can be kept with each person, and only members see it', async () => {
  expect(await as('authenticated', 'select shape from profiles')).toEqual([{ shape: null }, { shape: null }])
  await as('authenticated', `update profiles set shape = '{"height":1.5}' where id = 'loompa'`)
  expect(await as('authenticated', `select shape from profiles where id = 'loompa'`)).toEqual([{ shape: { height: 1.5 } }])
  expect(await stranger('select shape from profiles')).toEqual([])
})
test('what was measured on a photo goes along with it when photos are switched', async () => {
  await db.exec(ready(A, 'mine')); await db.exec(ready(B, 'shop'))
  await db.exec(`update items set fit = '{"tilt":5}' where id = '${A}'`)
  const shown = async () => (await as('authenticated', `select fit, alt_photo->'fit' as other from items`))[0]
  await as('authenticated', `select replace_photo('${A}','${B}','main')`)
  expect(await shown()).toEqual({ fit: null, other: { tilt: 5 } })
  await as('authenticated', `select switch_photo('${A}')`)
  expect(await shown()).toEqual({ fit: { tilt: 5 }, other: null })
})
const C = '00000000-0000-0000-0000-00000000000c'
test('replacing the photo again keeps my own photo and drops the first shop one', async () => {
  await db.exec(ready(A, 'mine')); await db.exec(ready(B, 'shop1')); await db.exec(ready(C, 'shop2'))
  await as('authenticated', `select replace_photo('${A}','${B}','main')`)
  const [{ dropped }] = await as('authenticated', `select replace_photo('${A}','${C}','main') as dropped`)
  const photos = async () => await as('authenticated', `select image_path, alt_photo->>'imagePath' as alt from items`)
  expect(await photos()).toEqual([{ image_path: 'shop2', alt: 'mine' }])
  expect(dropped.imagePath).toBe('shop1')
  await as('authenticated', `select switch_photo('${A}')`)
  expect(await photos()).toEqual([{ image_path: 'mine', alt: 'shop2' }])
})
test('replacing after switching back still keeps my own photo', async () => {
  await db.exec(ready(A, 'mine')); await db.exec(ready(B, 'shop1')); await db.exec(ready(C, 'shop2'))
  await as('authenticated', `select replace_photo('${A}','${B}','main')`)
  await as('authenticated', `select switch_photo('${A}')`)
  const [{ dropped }] = await as('authenticated', `select replace_photo('${A}','${C}','main') as dropped`)
  expect(await as('authenticated', `select image_path, alt_photo->>'imagePath' as alt from items`)).toEqual([{ image_path: 'shop2', alt: 'mine' }])
  expect(dropped.imagePath).toBe('shop1')
})
test('a back photo leaves the front alone', async () => {
  await db.exec(ready(A, 'front')); await db.exec(ready(B, 'back'))
  await as('authenticated', `select replace_photo('${A}','${B}','back')`)
  expect(await as('authenticated', `select image_path, alt_photo, back_photo->>'imagePath' as back from items`)).toEqual([
    { image_path: 'front', alt_photo: null, back: 'back' }])
})
test('an item used in an outfit cannot be swallowed as a photo', async () => {
  await db.exec(ready(A, 'a')); await db.exec(ready(B, 'b'))
  await as('authenticated', `select save_outfit('{"owner":"oompa","seasons":["summer"],"favorite":false}','[{"item_id":"${B}","x":1,"y":1,"width":1,"rotation":0,"z":0,"open":0}]','2026-12-27')`)
  await expect(as('authenticated', `select replace_photo('${A}','${B}','main')`)).rejects.toThrow(/outfit/)
  await expect(as('authenticated', `select replace_photo('${A}','${A}','main')`)).rejects.toThrow()
})

// An odd-shaped upload is stored with two photos that are both the person's own.
const twoOfMine = async () => {
  await db.exec(ready(A, 'my-cutout')); await db.exec(ready(B, 'shop1')); await db.exec(ready(C, 'shop2'))
  await db.exec(`update items set alt_is_own = true, alt_photo = '{"imagePath":"my-whole-photo","thumbPath":"t","originalPath":"o"}' where id = '${A}'`)
}
const swap = async (from: string) => (await as('authenticated', `select replace_photo('${A}','${from}','main') as dropped`))[0].dropped
const turn = () => as('authenticated', `select switch_photo('${A}')`)
const state = async () => (await as('authenticated', `select image_path as now, alt_photo->>'imagePath' as other, photo_is_shop as shop, alt_is_own as own from items where id = '${A}'`))[0]

test.each([[0, 'my-cutout', 'my-whole-photo'], [1, 'my-whole-photo', 'my-cutout'], [2, 'my-cutout', 'my-whole-photo']])(
  'with two photos of my own, after %i switches a shop photo keeps the one in use', async (switches, inUse, other) => {
    await twoOfMine()
    for (let i = 0; i < switches; i++) await turn()
    expect(await state()).toEqual({ now: inUse, other, shop: false, own: true })
    expect((await swap(B)).imagePath).toBe(other)
    expect(await state()).toEqual({ now: 'shop1', other: inUse, shop: true, own: false })
    expect((await swap(C)).imagePath).toBe('shop1')
    await turn()
    expect(await state()).toEqual({ now: inUse, other: 'shop2', shop: false, own: false })
  })
test('an emptied outfit goes only if it is really empty at that moment, and only through the backup job', async () => {
  await db.exec(ready(A, 'a'))
  const outfit = (id: string) => `insert into outfits (id, owner, seasons) values ('${id}','oompa','{summer}')`
  await db.exec(outfit(A)); await db.exec(outfit(B)); await db.exec(outfit(C))
  await db.exec(`insert into outfit_items (outfit_id, item_id, x, y, width, z) values ('${A}','${A}',1,1,1,0)`)
  const call = `select delete_emptied_outfits(array['${A}','${B}']::uuid[])::text as id`
  for (const role of ['anon', 'authenticated']) await expect(as(role, call)).rejects.toThrow(/permission denied/)
  expect(await as('service_role', call)).toEqual([{ id: B }])
  expect((await db.query('select id::text from outfits order by id')).rows).toEqual([{ id: A }, { id: C }])
})
test('after losing a phone, one line locks out every login, and a new one can be let in', async () => {
  await everything()
  await db.exec('delete from members')
  for (const table of [...TABLES, 'storage.objects']) expect(await as('authenticated', `select * from ${table}`), table).toEqual([])
  await db.exec(`insert into members values ('${STRANGER}')`)
  expect((await stranger('select * from items')).length).toBeGreaterThan(0)
  expect(await as('authenticated', 'select * from items')).toEqual([])
})

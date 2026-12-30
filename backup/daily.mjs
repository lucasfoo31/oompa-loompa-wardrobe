// Runs once a day from the private backup repository, in two steps. The first saves a backup, which also keeps the
// free database awake. Once that backup is safely on GitHub, "--clean-up" permanently removes what has been in
// Recently deleted for 30 days. With "--dry-run" either step only says what it would do.
import { access, mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

const TABLES = ['profiles', 'items', 'outfits', 'outfit_items', 'calendar_entries', 'fittings']
const KEEP_MS = 30 * 86_400_000
const PAGE = 1000

const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`

const photosOf = (item) =>
  [item.image_path, item.thumb_path, item.original_path,
    ...[item.alt_photo, item.back_photo].flatMap((p) => (p ? [p.imagePath, p.thumbPath, p.originalPath] : []))].filter(Boolean)

const uploadsOf = (item) => [`incoming/${item.id}/cutout.png`, `incoming/${item.id}/original.jpg`]

async function readAll(deps) {
  const data = {}
  for (const table of TABLES) data[table] = await deps.readTable(table) // reading also keeps the project awake
  return data
}

/** Pictures of people never go into the backup. It keeps everything forever, and someone who deletes a photo of
 *  themselves must be able to count on it. They still have their own photo, and a try-on can be made again. */
const PEOPLE = ['people', 'tryons']
const DAY = 86_400_000

/** Everything worth saving. An item without a photo is still waiting, so its raw upload has to be there. */
const photosToSave = (data, uploads) => [...new Set([
  ...data.items.flatMap((i) => (i.image_path ? photosOf(i) : uploadsOf(i))),
  ...uploads,
].filter(Boolean))]

export async function backUp(deps, { dryRun = false } = {}) {
  const saveOnce = async () => {
    const data = await readAll(deps)
    const photos = photosToSave(data, await deps.listUploads())
    deps.say(`Backup: ${count(data.items.length, 'item')}, ${count(data.outfits.length, 'outfit')}, ${count(photos.length, 'photo')}`)
    const missing = []
    if (dryRun) return missing
    for (const table of TABLES) await deps.save(`tables/${table}.json`, JSON.stringify(data[table], null, 1))
    for (const path of photos) {
      if (await deps.hasSaved(`photos/${path}`)) continue
      let photo
      try {
        photo = await deps.download(path)
      } catch (error) {
        missing.push(`${path} (${error.message})`)
        continue
      }
      await deps.save(`photos/${path}`, photo)
    }
    return missing
  }
  if (!(await saveOnce()).length) return
  // Somebody may have edited or finished a photo meanwhile, which gives it new files. Look again before worrying.
  const missing = await saveOnce()
  for (const path of missing) deps.say(`Could not save ${path}`)
  // Failing makes GitHub send an email. What could be saved has been saved.
  if (missing.length) throw new Error(`${count(missing.length, 'photo')} could not be saved. The list is above.`)
}

/** Picks what was deleted 30 days ago, and leaves out everything that is not completely in the backup. */
async function findExpired(deps, data, uploads, cutoff) {
  const inBackup = {}
  for (const table of ['items', 'outfits'])
    inBackup[table] = new Set(JSON.parse((await deps.readSaved(`tables/${table}.json`)) ?? '[]').map((row) => row.id))
  const isSaved = async (table, row, files) => {
    let saved = inBackup[table].has(row.id)
    for (const path of files) saved &&= await deps.hasSaved(`photos/${path}`)
    if (!saved) deps.say(`Kept ${table.slice(0, -1)} ${row.id}, because it is not in the backup yet`)
    return saved
  }
  const expired = (row) => row.deleted_at && Date.parse(row.deleted_at) <= Date.parse(cutoff)
  const filesOf = {
    items: (row) => [...photosOf(row), ...uploadsAmong(uploads, row.id)],
    outfits: () => [],
  }
  const pick = async (table) => {
    const ids = new Set()
    for (const row of data[table].filter(expired)) if (await isSaved(table, row, filesOf[table](row))) ids.add(row.id)
    return ids
  }
  const items = await pick('items'), outfits = await pick('outfits')

  // An outfit whose clothes all go is removed with them. If that outfit is not saved, its clothes wait as well.
  const waits = new Set()
  let emptied
  for (let waiting = true; waiting;) {
    waiting = false
    emptied = []
    for (const row of data.outfits.filter((o) => !expired(o) && !waits.has(o.id))) {
      const parts = data.outfit_items.filter((l) => l.outfit_id === row.id).map((l) => l.item_id)
      if (!parts.length || !parts.every((id) => items.has(id))) continue
      if (await isSaved('outfits', row, filesOf.outfits(row))) {
        emptied.push({ id: row.id, parts })
        continue
      }
      parts.forEach((id) => items.delete(id))
      waits.add(row.id)
      waiting = true
    }
  }
  return { items: [...items], outfits: [...outfits], emptied }
}
const uploadsAmong = (uploads, id) => uploads.filter((path) => path.split('/')[1] === id)

export async function cleanUp(deps, { now, dryRun = false }) {
  const cutoff = new Date(now - KEEP_MS).toISOString()
  const uploads = await deps.listUploads()
  const data = await readAll(deps)
  const plan = await findExpired(deps, data, uploads, cutoff)

  let goneItems = data.items.filter((i) => plan.items.includes(i.id))
  let goneOutfits = [...plan.outfits, ...plan.emptied.map((o) => o.id)]
  let left = { items: data.items.filter((i) => !goneItems.includes(i)), profiles: data.profiles, fittings: data.fittings.filter((f) => !goneOutfits.includes(f.outfit_id)) }
  if (!dryRun) {
    // Rows go first, and only those the database still finds expired: something restored a moment ago keeps
    // everything. If a later step fails, the worst that is left behind is a file that nothing uses.
    goneOutfits = plan.outfits.length ? (await deps.deleteExpired('outfits', plan.outfits, cutoff)).map((row) => row.id) : []
    goneItems = plan.items.length ? await deps.deleteExpired('items', plan.items, cutoff) : []
    const ids = new Set(goneItems.map((row) => row.id))
    const empty = plan.emptied.filter((o) => o.parts.every((id) => ids.has(id))).map((o) => o.id)
    if (empty.length) goneOutfits.push(...(await deps.deleteEmptied(empty)))
    left = { items: await deps.readTable('items'), profiles: await deps.readTable('profiles'), fittings: await deps.readTable('fittings') }
  }

  const needed = new Set([...left.items.flatMap(photosOf), ...left.fittings.map((f) => f.result_path), ...left.profiles.map((p) => p.body_photo_path)])
  const unused = new Set([
    ...goneItems.flatMap((row) => [...photosOf(row), ...uploadsAmong(uploads, row.id)]),
  ])
  const files = []
  for (const path of unused) if (!needed.has(path) && (await deps.hasSaved(`photos/${path}`))) files.push(path)
  if (!dryRun && files.length) await deps.removeFiles(files)
  // Pictures of people that nothing uses: of outfits that are gone, or left behind when a phone lost its connection.
  // A new one may be on its way into the tables, so they get a day.
  const loose = (await deps.listPeople()).filter(({ path, createdAt }) => !needed.has(path) && Date.parse(createdAt) < now - DAY).map(({ path }) => path)
  if (!dryRun && loose.length) await deps.removeFiles(loose)
  deps.say(`Clean-up: ${count(goneItems.length, 'item')}, ${count(goneOutfits.length, 'outfit')}, ${count(files.length + loose.length, 'file')}`)
}

export function readOptions(args) {
  const unknown = args.find((arg) => !['--dry-run', '--clean-up'].includes(arg))
  if (unknown !== undefined) throw new Error(`Unknown option "${unknown}". Use --dry-run, --clean-up or nothing.`)
  return { dryRun: args.includes('--dry-run'), cleaning: args.includes('--clean-up') }
}

/** What both steps need, using the real project and the folder this runs in. */
export function supabaseDeps(db) {
  const bucket = db.storage.from('wardrobe')
  const ok = ({ data, error }) => { if (error) throw error; return data }
  const inGroups = async (list, run) => {
    const answers = []
    for (let i = 0; i < list.length; i += 100) answers.push(...(ok(await run(list.slice(i, i + 100))) ?? []))
    return answers
  }
  const entriesIn = async (folder) => {
    const entries = []
    for (;;) {
      const page = ok(await bucket.list(folder, { limit: PAGE, offset: entries.length, sortBy: { column: 'name', order: 'asc' } }))
      entries.push(...page)
      if (page.length < PAGE) return entries
    }
  }
  const namesIn = async (folder) => (await entriesIn(folder)).map((entry) => entry.name)
  const KEYS = { outfit_items: ['outfit_id', 'item_id'], fittings: ['outfit_id', 'profile'] }

  return {
    /** Each page starts after the last row of the one before, so a change meanwhile cannot make it skip a row. */
    async readTable(name) {
      const rows = [], [first, second] = KEYS[name] ?? ['id']
      for (;;) {
        let query = db.from(name).select('*', { count: 'exact' }).order(first).limit(PAGE)
        if (second) query = query.order(second)
        const last = rows.at(-1)
        if (last) query = second
          ? query.or(`${first}.gt.${last[first]},and(${first}.eq.${last[first]},${second}.gt.${last[second]})`)
          : query.gt(first, last[first])
        const page = await query
        rows.push(...ok(page))
        if (!page.data.length || page.data.length === page.count) return rows
      }
    },
    deleteExpired: (name, ids, cutoff) => inGroups(ids, (some) => db.from(name).delete().in('id', some).lte('deleted_at', cutoff).select('*')),
    deleteEmptied: (ids) => inGroups(ids, (some) => db.rpc('delete_emptied_outfits', { p_ids: some })),
    removeFiles: async (paths) => void (await inGroups(paths, (some) => bucket.remove(some))),
    async listUploads() {
      const paths = []
      for (const id of await namesIn('incoming'))
        for (const name of await namesIn(`incoming/${id}`)) paths.push(`incoming/${id}/${name}`)
      return paths
    },
    async listPeople() {
      const found = []
      for (const top of PEOPLE) for (const folder of await namesIn(top))
        for (const { name, created_at: createdAt } of await entriesIn(`${top}/${folder}`)) found.push({ path: `${top}/${folder}/${name}`, createdAt })
      return found
    },
    download: async (path) => Buffer.from(await ok(await bucket.download(path)).arrayBuffer()),
    hasSaved: (path) => access(path).then(() => true, () => false),
    readSaved: (path) => readFile(path, 'utf8').catch(() => null),
    async save(path, content) {
      await mkdir(dirname(path), { recursive: true })
      await writeFile(`${path}.part`, content)
      await rename(`${path}.part`, path) // so a run that is cut short never leaves half a photo behind
    },
    say: console.log,
  }
}

async function main() {
  const { dryRun, cleaning } = readOptions(process.argv.slice(2))
  const { createClient } = await import('@supabase/supabase-js')
  const { SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env
  if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) throw new Error('Set SUPABASE_URL and SUPABASE_SECRET_KEY')
  const deps = supabaseDeps(createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, { auth: { persistSession: false } }))
  if (cleaning) await cleanUp(deps, { now: new Date(), dryRun })
  else await backUp(deps, { dryRun })
}

if (process.argv[1]?.endsWith('daily.mjs')) await main()

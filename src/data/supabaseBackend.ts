import { type PostgrestError, type SupabaseClient, createClient, isAuthRetryableFetchError } from '@supabase/supabase-js'
import { todayLocal } from '../domain/dates'
import type { CalendarEntry, Item, Layer, Outfit, Photo, Profile, ProfileId } from '../domain/types'
import { parseLabel } from '../domain/types'
import { type Backend, NoAccessError, needSeason } from './backend'
import { fromRow, toRow } from './rows'

function check<T>({ data, error }: { data: T; error: PostgrestError | Error | null }): NonNullable<T> {
  if (error) throw error
  return data as NonNullable<T>
}

const PAGE = 1000 // the server never returns more rows than this at once
const LOGIN = 'wardrobe-login'
/** Pictures of people are never left in the browser's own store, so a deleted one is really gone. */
const ofPeople = (path: string) => /^(people|tryons)\//.test(path)
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

function hasSavedLogin(): boolean {
  try { return localStorage.getItem(LOGIN) !== null } catch { return false }
}

/** "Too many requests" and "project asleep" pass by themselves, but the library would take them for a refused login and
 *  throw it away. It does wait and try again after a 503. */
const patientFetch: typeof fetch = async (input, init) => {
  const res = await fetch(input, init)
  const address = input instanceof Request ? input.url : String(input)
  const temporary = res.status === 429 || res.status >= 500
  return temporary && address.includes('/auth/v1/token') ? new Response(res.body, { status: 503, headers: res.headers }) : res
}

export function supabaseBackend(url: string, publishableKey: string, { labels = false } = {}): Backend {
  const db: SupabaseClient = createClient(url, publishableKey, { auth: { storageKey: LOGIN }, global: { fetch: patientFetch } })
  const files = db.storage.from('wardrobe')

  /** Each page starts after the last id of the one before, so a change meanwhile cannot make it skip a row. */
  async function readAll<Row extends { id: string }>(table: string, columns: string): Promise<Row[]> {
    const rows: Row[] = []
    for (;;) {
      let query = db.from(table).select<string, Row>(columns, { count: 'exact' }).order('id').limit(PAGE)
      if (rows.length) query = query.gt('id', rows.at(-1)!.id)
      const { data, count, error } = await query
      if (error) throw error
      rows.push(...(data as Row[]))
      if (!data.length || data.length === count) return rows
    }
  }

  /** The access rules hide every row from an account that is not a member, which looks just like an empty closet. The two
   *  profiles always exist, so an account that cannot see them has no access. */
  async function orNoAccess<Row>(rows: Row[]): Promise<Row[]> {
    if (!rows.length && !check(await db.from('profiles').select('id').limit(1)).length) throw new NoAccessError()
    return rows
  }

  return {
    persistent: true,
    async isLoggedIn() {
      const answer = db.auth.getSession().then(({ data, error }) => !!data.session || isAuthRetryableFetchError(error))
      // An expired login takes up to 30 seconds to give up without a connection. The closet opens with what is saved
      // meanwhile, and `watchLogin` reports it if the login turns out to be refused.
      return Promise.race([answer, wait(navigator.onLine ? 400 : 0).then(hasSavedLogin)])
    },
    watchLogin(changed) {
      const { data } = db.auth.onAuthStateChange((event, session) => {
        // The first event covers a login that was refused just before anyone was listening.
        const ended = event === 'SIGNED_OUT' || (event === 'INITIAL_SESSION' && !session && !hasSavedLogin())
        // Supabase asks not to call it again from inside this callback.
        if (ended || event === 'TOKEN_REFRESHED') setTimeout(() => changed(!ended))
      })
      return () => data.subscription.unsubscribe()
    },
    async logIn(email, password) {
      const { error } = await db.auth.signInWithPassword({ email, password })
      if (error) throw error
    },
    async logOut() {
      // Tells the server too, but never waits long for it: the login always leaves this phone.
      await Promise.race([db.auth.signOut({ scope: 'local' }), wait(3000)]).catch(() => {})
      try { localStorage.removeItem(LOGIN) } catch { /* Storage is blocked, so it was never saved. */ }
    },
    async listItems() {
      return (await orNoAccess(await readAll('items', '*'))).map((row) => fromRow<Item>(row))
    },
    async listOutfits() {
      const rows = await orNoAccess(await readAll<{ id: string; layers: object[]; fittings?: { profile: ProfileId; result_path: string | null }[] }>('outfits', '*, layers:outfit_items(*), fittings(profile, result_path)'))
      return rows.map(({ fittings, ...row }) => ({
        ...fromRow<Outfit>(row), layers: row.layers.map((l) => fromRow<Layer>(l)),
        ...(fittings && { tryOns: fittings.flatMap((f) => (f.result_path ? [{ profile: f.profile, resultPath: f.result_path }] : [])) }),
      }))
    },
    async listProfiles() {
      return (await orNoAccess(await readAll('profiles', 'id, shape, body_photo_path'))).map((row) => fromRow<Profile>(row))
    },
    async updateItem(id, patch, only) {
      const endClaim = only?.claimId ? {} : { claim_id: null, claimed_at: null }
      let query = db.from('items').update({ ...toRow(patch), ...endClaim }).eq('id', id)
      if (only?.claimId) query = query.eq('claim_id', only.claimId)
      if (only?.imagePath) query = query.eq('image_path', only.imagePath)
      const saved = check(await query.select('id')).length > 0
      if (!saved && !only) throw new Error('Item not found')
      return saved
    },
    async claimItem(id) {
      const { data, error } = await db.rpc('claim_item', { p_id: id })
      if (error) throw error
      return data as string | null
    },
    async releaseItem(id, claimId) {
      const { error } = await db.from('items').update({ claim_id: null, claimed_at: null }).eq('id', id).eq('claim_id', claimId)
      if (error) throw error
    },
    async addUpload(owner, cutout, original) {
      const id = crypto.randomUUID()
      await this.writeFile(`incoming/${id}/cutout.png`, cutout)
      await this.writeFile(`incoming/${id}/original.jpg`, original)
      check(await db.from('items').insert({ id, owner }).select('id').single())
    },
    async replacePhoto(itemId, fromId, slot) {
      const { data, error } = await db.rpc('replace_photo', { p_item: itemId, p_from: fromId, p_slot: slot })
      if (error) throw error
      const unused = data as Photo | null
      // If this fails, the old shop photo only takes up a little space.
      if (unused) await this.removeFiles([unused.imagePath, unused.thumbPath, unused.originalPath]).catch(() => {})
    },
    async switchPhoto(itemId) {
      const { error } = await db.rpc('switch_photo', { p_item: itemId })
      if (error) throw error
    },
    async saveOutfit(outfit) {
      needSeason(outfit)
      const { layers, ...details } = outfit
      return check(await db.rpc('save_outfit', { p_outfit: details, p_layers: layers.map(toRow), p_today: todayLocal() })) as string
    },
    async updateOutfit(id, patch) {
      const saved = check(await db.from('outfits').update(toRow(patch)).eq('id', id).select('id'))
      if (!saved.length) throw new Error('Outfit not found')
    },
    async listCalendar() {
      return (await orNoAccess(await readAll('calendar_entries', '*'))).map((row) => fromRow<CalendarEntry>(row))
    },
    async addEntry(entry) {
      check(await db.from('calendar_entries').upsert(toRow(entry)).select('id').single())
    },
    async removeEntry(id) {
      const { error } = await db.from('calendar_entries').delete().eq('id', id)
      if (error) throw error
    },
    async saveBodyPhoto(owner, path) {
      check(await db.from('profiles').update({ body_photo_path: path }).eq('id', owner).select('id').single())
    },
    async saveTryOn(outfitId, profile, path) {
      if (path) {
        check(await db.from('fittings').upsert({ outfit_id: outfitId, profile, base: 'photo', layers: [], result_path: path }).select('profile').single())
        return
      }
      const { error } = await db.from('fittings').delete().eq('outfit_id', outfitId).eq('profile', profile)
      if (error) throw error
    },
    label: labels ? async (imageBase64) => {
      const { data, error } = await db.functions.invoke('label-item', { body: { imageBase64 } })
      if (error) return error.context?.status === 429 ? 'limit' : 'unavailable'
      return parseLabel(data) ?? 'unavailable'
    } : undefined,
    async readFile(path) {
      return check(await files.download(path))
    },
    async writeFile(path, file) {
      check(await files.upload(path, file, { contentType: file.type, upsert: true, ...(ofPeople(path) && { cacheControl: '0' }) }))
    },
    async removeFiles(paths) {
      check(await files.remove(paths))
    },
  }
}

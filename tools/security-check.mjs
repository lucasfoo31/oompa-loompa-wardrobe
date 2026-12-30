// Asks a live project, as a visitor who is not logged in, for everything private, and expects to be refused.
// It only reads. Run it after setup, once at least one photo is in the closet:
//   VITE_SUPABASE_URL=... VITE_SUPABASE_KEY=... node tools/security-check.mjs

export const TABLES = ['members', 'profiles', 'items', 'outfits', 'outfit_items', 'calendar_entries', 'fittings']

const NOBODY = '00000000-0000-0000-0000-000000000000'
// Asking with GET makes the database run a function read-only, so even an unprotected one could change nothing.
// photo_of cannot be asked that way, but it only rearranges what it is given.
export const FUNCTIONS = [
  { name: 'claim_item', ask: { p_id: NOBODY } },
  { name: 'save_outfit', ask: { p_outfit: '{}', p_layers: '[]', p_today: '2000-01-01' } },
  { name: 'photo_of', send: { i: {} } },
  { name: 'use_photo', ask: { p_item: NOBODY, p_photo: '{}' } },
  { name: 'switch_photo', ask: { p_item: NOBODY } },
  { name: 'replace_photo', ask: { p_item: NOBODY, p_from: NOBODY, p_slot: 'main' } },
  { name: 'delete_emptied_outfits', ask: { p_ids: '{}' } },
]
const SERVER_FUNCTIONS = ['ingest', 'label-item']
const NOT_ALLOWED = '42501' // the database's own code for "permission denied"

export function isSecret(key) {
  if (key.startsWith('sb_secret_')) return true
  try { return JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString()).role !== 'anon' } catch { return false }
}

/** Prints one line per check and returns true only when every one passed. */
export async function checkSecurity({ url, key, fetch, say }) {
  if (isSecret(key)) {
    say('FAIL This is a secret key. Use the publishable key, the one the app itself uses.')
    return false
  }
  const base = url.replace(/\/+$/, '')
  let safe = true

  async function check(what, path, send, verdict) {
    let problem
    try {
      const res = await fetch(base + path, {
        method: send ? 'POST' : 'GET',
        headers: { apikey: key, ...(send && { 'Content-Type': 'application/json' }) },
        ...(send && { body: JSON.stringify(send) }),
      })
      const body = await res.json().catch(() => null)
      problem = verdict(res.status, body)
    } catch (error) {
      problem = `no answer (${error.message})`
    }
    if (problem) safe = false
    say(problem ? `FAIL ${what}: ${problem}` : `OK   ${what}`)
  }
  // Any other refusal, such as a mistyped key, says nothing about whether the door is locked.
  const refused = (status, body) => {
    if (body?.code === NOT_ALLOWED) return null
    return status < 300 ? 'a visitor gets an answer' : `not clearly refused (${status} ${body?.code ?? body?.message ?? 'no reason given'})`
  }

  await check('Address and key are right, and public sign-ups are off', '/auth/v1/settings', null, (status, body) =>
    status !== 200 ? `could not read the settings (${status}). Check the address and the key`
      : body?.disable_signup === true ? null : 'anyone can make an account. Turn off sign-ups in Supabase under Authentication')
  for (const table of TABLES) await check(`Table ${table} refuses visitors`, `/rest/v1/${table}?select=*&limit=1`, null, refused)
  for (const { name, ask, send } of FUNCTIONS)
    await check(`Function ${name} refuses visitors`, `/rest/v1/rpc/${name}${ask ? `?${new URLSearchParams(ask)}` : ''}`, send, refused)
  // Storage answers "Bucket not found" for a private bucket, and "Object not found" for a public one.
  await check('Photos have no public address', '/storage/v1/object/public/wardrobe/none', null, (status, body) =>
    status >= 400 && /bucket not found/i.test(`${body?.error} ${body?.message}`) ? null : `the bucket looks public (${status} ${body?.message ?? 'no reason given'})`)
  await check('Visitors see no photos', '/storage/v1/object/list/wardrobe', { prefix: '', limit: 1 }, (status, body) =>
    (status === 200 && Array.isArray(body) && body.length === 0) || body?.code === NOT_ALLOWED ? null
      : status === 200 ? 'a visitor can list photos' : `not clearly refused (${status} ${body?.message ?? 'no reason given'})`)
  for (const name of SERVER_FUNCTIONS)
    await check(`Server function ${name} refuses visitors`, `/functions/v1/${name}`, {}, (status) =>
      status === 401 || (status === 404 && name === 'label-item') ? null // without automatic labels it is not there at all
        : `expected a refusal, got ${status}`)
  return safe
}

if (process.argv[1]?.endsWith('security-check.mjs')) {
  const { VITE_SUPABASE_URL: url, VITE_SUPABASE_KEY: key } = process.env
  if (!url || !key) {
    console.error('Set VITE_SUPABASE_URL and VITE_SUPABASE_KEY first. Use the publishable key, never the secret one.')
    process.exitCode = 1
  } else if (await checkSecurity({ url, key, fetch, say: console.log })) {
    console.log('\nEverything is private.')
  } else {
    console.log('\nSomething is not right. Do not add more photos until every line says OK.')
    process.exitCode = 1
  }
}

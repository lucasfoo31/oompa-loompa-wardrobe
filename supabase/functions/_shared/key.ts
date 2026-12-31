/** The key that lets a server function save things. Supabase gives it to every function: the new ones as a list by name,
 *  and until they are gone in 2027 also the old one. */
export function secretKey(env: (name: string) => string | undefined): string {
  let keys: Record<string, string> = {}
  try {
    keys = JSON.parse(env('SUPABASE_SECRET_KEYS') ?? '{}')
  } catch { /* Then the old one has to do. */ }
  const key = keys?.default ?? env('SUPABASE_SERVICE_ROLE_KEY')
  if (!key) throw new Error('No secret key')
  return key
}

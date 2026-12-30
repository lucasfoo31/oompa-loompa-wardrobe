type Deps = {
  url: string
  fetch(url: string, init: { headers: Record<string, string> }): Promise<Response>
}

/**
 * True for a real, current login that belongs to this wardrobe. The two profiles always exist and only members can
 * read them, so asking for one with the person's own login gives the same answer as the database rules. The app sends
 * its public key along with every request, so this function needs no key of its own.
 */
export async function isMember(req: Request, { url, fetch }: Deps): Promise<boolean> {
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s*/i, '')
  const key = req.headers.get('apikey')
  if (!token || !key || token === key) return false
  const headers = { apikey: key, Authorization: `Bearer ${token}` }
  try {
    if (!(await fetch(`${url}/auth/v1/user`, { headers })).ok) return false
    const profiles = await fetch(`${url}/rest/v1/profiles?select=id&limit=1`, { headers })
    return profiles.ok && ((await profiles.json()) as unknown[]).length > 0
  } catch (error) {
    console.error('Could not check the login', error)
    return false
  }
}

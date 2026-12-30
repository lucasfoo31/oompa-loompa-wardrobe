export type IngestDeps = {
  tokens: { oompa: string; loompa: string }
  newId(): string
  upload(path: string, file: Blob): Promise<void>
  insertItem(row: { id: string; owner: 'oompa' | 'loompa' }): Promise<void>
  remove(paths: string[]): Promise<void>
}

const MAX_BYTES = 20 * 1024 * 1024
const reply = (status: number, body: unknown) => Response.json(body, { status })

/** Compares fixed-length digests, so timing says nothing about how close a guess was. */
async function sameText(a: string, b: string): Promise<boolean> {
  const digest = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))
  const [x, y] = await Promise.all([digest(a), digest(b)])
  return x.reduce((diff, byte, i) => diff | (byte ^ y[i]), 0) === 0
}

async function ownerOf(token: string | null, tokens: IngestDeps['tokens']) {
  if (!token) return null
  for (const owner of ['oompa', 'loompa'] as const) {
    if (tokens[owner] && (await sameText(token, tokens[owner]))) return owner
  }
  return null
}

export async function handleIngest(req: Request, deps: IngestDeps): Promise<Response> {
  if (req.method !== 'POST') return reply(405, { error: 'Use POST' })
  const owner = await ownerOf(req.headers.get('x-upload-token'), deps.tokens)
  if (!owner) return reply(401, { error: 'Wrong upload token' })

  const form = await req.formData().catch(() => null)
  const cutout = form?.get('cutout')
  const original = form?.get('original')
  if (!(cutout instanceof Blob) || !(original instanceof Blob)) {
    return reply(400, { error: 'Send both "cutout" and "original"' })
  }
  if (cutout.size > MAX_BYTES || original.size > MAX_BYTES) return reply(413, { error: 'Photo is over 20 MB' })

  const id = deps.newId()
  const paths = [`incoming/${id}/cutout.png`, `incoming/${id}/original.jpg`]
  try {
    await deps.upload(paths[0], cutout)
    await deps.upload(paths[1], original)
    await deps.insertItem({ id, owner })
  } catch (error) {
    console.error('Upload failed', error)
    await deps.remove(paths).catch(() => {})
    return reply(500, { error: 'Could not save the photo' })
  }
  return reply(201, { id })
}

import { createClient } from 'npm:@supabase/supabase-js@2'
import { secretKey } from '../_shared/key.ts'
import { handleIngest } from './handler.ts'

const db = createClient(Deno.env.get('SUPABASE_URL')!, secretKey((name) => Deno.env.get(name)))
const files = db.storage.from('wardrobe')

Deno.serve((req) =>
  handleIngest(req, {
    tokens: {
      oompa: Deno.env.get('INGEST_TOKEN_OOMPA') ?? '',
      loompa: Deno.env.get('INGEST_TOKEN_LOOMPA') ?? '',
    },
    newId: () => crypto.randomUUID(),
    async upload(path, file) {
      const { error } = await files.upload(path, file, { contentType: path.endsWith('.png') ? 'image/png' : 'image/jpeg' })
      if (error) throw error
    },
    async insertItem(row) {
      const { error } = await db.from('items').insert(row)
      if (error) throw error
    },
    async remove(paths) {
      await files.remove(paths)
    },
  }),
)

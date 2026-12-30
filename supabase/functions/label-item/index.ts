import { handleLabel } from './handler.ts'
import { isMember } from './member.ts'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors })
  const res = await handleLabel(req, {
    isMember: (r) => isMember(r, { url: Deno.env.get('SUPABASE_URL')!, fetch }),
    askGemini: (body) =>
      fetch(`https://generativelanguage.googleapis.com/v1beta/models/${Deno.env.get('GEMINI_MODEL')}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': Deno.env.get('GEMINI_API_KEY')! },
        body: JSON.stringify(body),
      }),
  })
  for (const [name, value] of Object.entries(cors)) res.headers.set(name, value)
  return res
})

import { COLORS, ITEM_TYPES, parseLabel } from '../_shared/labels.ts'

export type LabelDeps = {
  isMember(req: Request): Promise<boolean>
  askGemini(body: unknown): Promise<Response>
}

const MAX_BASE64 = 1_500_000
const PROMPT =
  'Identify the single clothing item or accessory. The plain blue-grey background is not part of it. ' +
  'A sweater, hoodie or fleece is a jumper. Use multicolor only when no one color clearly dominates. ' +
  'Set sure to false if the type or color is a guess.'

const reply = (status: number, body: unknown) => Response.json(body, { status })

function question(imageBase64: string) {
  return {
    contents: [{ parts: [{ inlineData: { mimeType: 'image/jpeg', data: imageBase64 } }, { text: PROMPT }] }],
    generationConfig: {
      temperature: 0,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          type: { type: 'STRING', enum: ITEM_TYPES },
          color: { type: 'STRING', enum: COLORS },
          sure: { type: 'BOOLEAN' },
        },
        required: ['type', 'color', 'sure'],
      },
    },
  }
}

export async function handleLabel(req: Request, deps: LabelDeps): Promise<Response> {
  if (!(await deps.isMember(req))) return reply(401, { error: 'Log in first' })
  const { imageBase64 } = await req.json().catch(() => ({}))
  if (typeof imageBase64 !== 'string' || !imageBase64) return reply(400, { error: 'Send imageBase64' })
  if (imageBase64.length > MAX_BASE64) return reply(413, { error: 'Picture is too large' })

  try {
    const answer = await deps.askGemini(question(imageBase64))
    if (answer.status === 429) return reply(429, { error: 'limit' })
    const text = (await answer.json())?.candidates?.[0]?.content?.parts?.[0]?.text
    const label = parseLabel(JSON.parse(text))
    if (label) return reply(200, label)
  } catch (error) {
    console.error('Labeling failed', error)
  }
  return reply(502, { error: 'unavailable' })
}

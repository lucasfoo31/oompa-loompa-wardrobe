import type { ProfileId } from './types'

/** The id of an outfit on someone's day. It is always the same for the same three, so a second tap, a second try or the
 *  other phone can never put it there twice. (The mixing is cyrb128, a public-domain hash.) */
export function dayId(owner: ProfileId, date: string, outfitId: string): string {
  let a = 1779033703, b = 3144134277, c = 1013904242, d = 2773480762
  for (const letter of `${owner} ${date} ${outfitId}`) {
    const k = letter.charCodeAt(0)
    a = b ^ Math.imul(a ^ k, 597399067)
    b = c ^ Math.imul(b ^ k, 2869860233)
    c = d ^ Math.imul(c ^ k, 951274213)
    d = a ^ Math.imul(d ^ k, 2716044179)
  }
  a = Math.imul(c ^ (a >>> 18), 597399067)
  b = Math.imul(d ^ (b >>> 22), 2869860233)
  c = Math.imul(a ^ (c >>> 17), 951274213)
  d = Math.imul(b ^ (d >>> 19), 2716044179)
  const hex = [a ^ b ^ c ^ d, b, c, d].map((part) => (part >>> 0).toString(16).padStart(8, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20)}`
}

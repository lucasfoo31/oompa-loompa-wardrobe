import type { Outfit } from './types'

const KEEP_DAYS = 30
const DAY = 86_400_000

export function daysLeft(deletedAt: string, now: Date): number {
  return Math.max(0, Math.ceil(KEEP_DAYS - (now.getTime() - Date.parse(deletedAt)) / DAY))
}

export function outfitsUsing(outfits: Outfit[], itemId: string): Outfit[] {
  return outfits.filter((o) => !o.deletedAt && o.layers.some((l) => l.itemId === itemId))
}

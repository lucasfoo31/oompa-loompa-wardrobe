import { expect, test } from 'vitest'
import { dayId } from './dayId'

test('the same outfit on the same day of the same person always has the same id, and it is one the database takes', () => {
  const id = dayId('oompa', '2026-12-31', 'a')
  expect(dayId('oompa', '2026-12-31', 'a')).toBe(id)
  expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/)
})
test('another day, person or outfit always has another id', () => {
  const ids = new Set<string>()
  for (const owner of ['oompa', 'loompa'] as const) for (let day = 0; day < 1000; day++) for (let outfit = 0; outfit < 40; outfit++)
    ids.add(dayId(owner, `20${10 + Math.floor(day / 372)}-${10 + Math.floor((day % 372) / 31)}-${10 + (day % 31)}`, `7d1f0c52-1111-4111-8111-0000000000${10 + outfit}`))
  expect(ids.size).toBe(80_000)
})

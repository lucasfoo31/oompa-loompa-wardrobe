import { afterEach, expect, test } from 'vitest'
import { todayLocal } from './dates'

const zone = process.env.TZ
afterEach(() => void (zone === undefined ? delete process.env.TZ : (process.env.TZ = zone)))

test("today is the phone's own date, not the date in UTC", () => {
  process.env.TZ = 'Europe/London'
  expect(todayLocal(new Date('2027-06-30T23:30:00Z'))).toBe('2027-07-01')
  process.env.TZ = 'America/New_York'
  expect(todayLocal(new Date('2027-01-05T03:00:00Z'))).toBe('2027-01-04')
})

import { expect, test } from 'vitest'
import { addMonths, dayName, monthName, monthWeeks, shortDay } from './calendarDays'

test('weeks start on Monday, and every day of the month is there once', () => {
  const weeks = monthWeeks('2027-01') // 1 January 2027 is a Friday
  expect(weeks[0]).toEqual([null, null, null, null, '2027-01-01', '2027-01-02', '2027-01-03'])
  expect(weeks.every((week) => week.length === 7)).toBe(true)
  expect(weeks.flat().filter(Boolean)).toHaveLength(31)
  expect(weeks.at(-1)!.at(-1)).toBe('2027-01-31')
})
test('a month that starts on Monday or ends on Sunday has no empty week', () => {
  expect(monthWeeks('2027-02')).toHaveLength(4) // Monday 1 to Sunday 28
  expect(monthWeeks('2027-02')[0][0]).toBe('2027-02-01')
  expect(monthWeeks('2028-02').flat().filter(Boolean)).toHaveLength(29) // a leap year
})
test('months go on over New Year, both ways', () => {
  expect(addMonths('2026-12', 1)).toBe('2027-01')
  expect(addMonths('2027-01', -1)).toBe('2026-12')
  expect(addMonths('2026-12', 14)).toBe('2028-02')
  expect(monthName('2026-12')).toBe('December 2026')
})
test('days have names people use, with the year only when it is another one', () => {
  expect(dayName('2026-12-28')).toBe('Monday 28 December')
  expect(dayName('2028-02-29')).toBe('Tuesday 29 February')
  expect(shortDay('2026-12-12', '2026-12-28')).toBe('12 December')
  expect(shortDay('2025-12-12', '2026-12-28')).toBe('12 December 2025')
})
test('the names do not depend on the time zone', () => {
  const zone = process.env.TZ
  for (const TZ of ['Pacific/Kiritimati', 'Pacific/Pago_Pago']) {
    process.env.TZ = TZ
    expect(dayName('2027-01-01')).toBe('Friday 1 January')
  }
  if (zone === undefined) delete process.env.TZ
  else process.env.TZ = zone
})

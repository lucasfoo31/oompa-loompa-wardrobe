// Days are text like 2027-01-31 and months like 2027-01 everywhere, so no time zone can move them.
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const WEEKDAYS = DAYS.map((name) => name.slice(0, 3))

const two = (n: number) => String(n).padStart(2, '0')
const numbers = (text: string) => text.split('-').map(Number)
/** 0 is Monday. */
const weekday = (year: number, month: number, day: number) => (new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 6) % 7

export const monthOf = (day: string) => day.slice(0, 7)

export function addMonths(month: string, by: number): string {
  const [year, number] = numbers(month), months = year * 12 + number - 1 + by
  return `${Math.floor(months / 12)}-${two((months % 12) + 1)}`
}

/** The month in rows of seven, Monday first, with null where another month's days would be. */
export function monthWeeks(month: string): (string | null)[][] {
  const [year, number] = numbers(month)
  const length = new Date(Date.UTC(year, number, 0)).getUTCDate()
  const cells = [...Array<null>(weekday(year, number, 1)).fill(null), ...Array.from({ length }, (_, i) => `${month}-${two(i + 1)}`)]
  return Array.from({ length: Math.ceil(cells.length / 7) }, (_, week) => Array.from({ length: 7 }, (_, i) => cells[week * 7 + i] ?? null))
}

export function monthName(month: string): string {
  const [year, number] = numbers(month)
  return `${MONTHS[number - 1]} ${year}`
}
export function dayName(day: string): string {
  const [year, month, number] = numbers(day)
  return `${DAYS[weekday(year, month, number)]} ${number} ${MONTHS[month - 1]}`
}
/** Like 12 December, with the year when it is not this one. */
export function shortDay(day: string, today: string): string {
  const [year, month, number] = numbers(day)
  return `${number} ${MONTHS[month - 1]}${year === numbers(today)[0] ? '' : ` ${year}`}`
}

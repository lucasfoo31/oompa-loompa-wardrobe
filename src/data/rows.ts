const camel = (s: string) => s.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase())
const snake = (s: string) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)
const rename = (by: (s: string) => string) => (row: object) =>
  Object.fromEntries(Object.entries(row).map(([key, value]) => [by(key), value]))

/** Only the outer names change. Nested photos are stored exactly as the app writes them. */
export const fromRow = rename(camel) as <T>(row: object) => T
export const toRow = rename(snake)

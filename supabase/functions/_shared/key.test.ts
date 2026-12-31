import { expect, test } from 'vitest'
import { secretKey } from './key.ts'

const env = (vars: Record<string, string>) => (name: string) => vars[name]
test('uses the new secret key, and the old one only while there is no new one', () => {
  const old = { SUPABASE_SERVICE_ROLE_KEY: 'old' }
  expect(secretKey(env({ ...old, SUPABASE_SECRET_KEYS: '{"default":"new","backup":"other"}' }))).toBe('new')
  expect(secretKey(env(old))).toBe('old')
  expect(secretKey(env({ ...old, SUPABASE_SECRET_KEYS: '{}' }))).toBe('old')
  expect(secretKey(env({ ...old, SUPABASE_SECRET_KEYS: 'not a list' }))).toBe('old')
})
test('says what is missing when there is no key at all', () => {
  expect(() => secretKey(env({}))).toThrow('No secret key')
})

import '@testing-library/jest-dom/vitest'
import { cleanup, configure } from '@testing-library/react'
import { afterEach } from 'vitest'

configure({ asyncUtilTimeout: 5000 }) // the usual second is too short on a busy computer

afterEach(() => {
  if (typeof document === 'undefined') return // server tests run without a browser
  cleanup()
  localStorage.clear()
})

if (typeof document !== 'undefined') {
  URL.createObjectURL = () => 'blob:test'
  URL.revokeObjectURL = () => {}
}

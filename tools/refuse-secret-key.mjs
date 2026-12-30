// Runs before every build on GitHub. The key ends up in the public website, so it must be the publishable one.
import { isSecret } from './security-check.mjs'

if (isSecret(process.env.VITE_SUPABASE_KEY ?? '')) {
  console.error('VITE_SUPABASE_KEY holds a secret key. Delete that key in Supabase, make a new one, and use the publishable key here.')
  process.exitCode = 1
}

import { type FormEvent, useState } from 'react'
import { useBackend } from '../../data/hooks'

export function Login({ onDone }: { onDone: () => void }) {
  const backend = useBackend()
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    setBusy(true)
    setProblem('')
    try {
      await backend.logIn(String(form.get('email')).trim(), String(form.get('password')))
      onDone()
    } catch (error) {
      const wrong = error instanceof Error && /credentials/i.test(error.message)
      setProblem(wrong ? "That email and password don't match." : "Couldn't reach the wardrobe. Check your connection and try again.")
      setBusy(false)
    }
  }
  return (
    <main className="welcome">
      <h1>Oompa Loompa Wardrobe</h1>
      <p>Log in once on each phone.</p>
      <form onSubmit={submit}>
        <label>Email<input name="email" type="email" autoComplete="username" required /></label>
        <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
        {problem && <p role="alert">{problem}</p>}
        <button className="primary" disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</button>
      </form>
    </main>
  )
}

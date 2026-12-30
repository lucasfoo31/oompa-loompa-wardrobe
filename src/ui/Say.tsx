import { type ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'

type Said = {
  /** What it is about. A newer message about the same thing takes its place. */
  about: string
  text: string
  failed?: boolean
  /** For something that goes on until it is taken away. */
  stays?: boolean
  action?: { label: string; run: () => void }
  /** Runs when someone closes it without the action. */
  onClose?: () => void
}
type Say = { say: (said: Said) => void; unsay: (about: string) => void }
const Context = createContext<Say | null>(null)
const READ = 10_000 // ms

/** Says in one line what was just done, with Undo, or that it failed. It stays while pages open and close. */
export function SayProvider({ children }: { children: ReactNode }) {
  const [all, setAll] = useState<Said[]>([])
  const unsay = useCallback((about: string) => setAll((list) => list.filter((s) => s.about !== about)), [])
  const say = useCallback((said: Said) => setAll((list) => [...list.filter((s) => s.about !== said.about), said]), [])
  const drop = useCallback((said: Said) => setAll((list) => list.filter((s) => s !== said)), [])
  return (
    <Context.Provider value={useMemo(() => ({ say, unsay }), [say, unsay])}>
      {children}
      {all.length > 0 && <div className="messages">{all.map((said) => <Message key={said.about} said={said} onDone={drop} />)}</div>}
    </Context.Provider>
  )
}

/** What failed stays until someone has seen to it, because trying again can be the only way to get something back. */
function Message({ said, onDone }: { said: Said; onDone: (said: Said) => void }) {
  const { text, failed, stays, action, onClose } = said
  useEffect(() => {
    if (failed || stays) return
    const timer = setTimeout(() => onDone(said), READ)
    return () => clearTimeout(timer)
  }, [said, failed, stays, onDone])
  return (
    <div className="message" role={failed ? 'alert' : 'status'}>
      <span>{text}</span>
      {action && <button onClick={() => { onDone(said); action.run() }}>{action.label}</button>}
      {failed && <button className="shut" aria-label="Close message" onClick={() => { onDone(said); onClose?.() }}>×</button>}
    </div>
  )
}

export function useSay(): Say {
  const say = useContext(Context)
  if (!say) throw new Error('SayProvider is missing')
  return say
}

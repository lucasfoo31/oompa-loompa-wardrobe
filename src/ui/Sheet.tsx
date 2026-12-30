import { type ReactNode, useEffect, useId, useRef } from 'react'

export function Sheet({ title, onClose, full = false, children }: { title: string; onClose: () => void; full?: boolean; children: ReactNode }) {
  const heading = useId()
  const box = useRef<HTMLDivElement>(null)
  const close = useRef(onClose)
  close.current = onClose

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    box.current?.focus()
    // An item page can lie over an outfit page, and Escape closes only the one in front.
    const isFront = () => [...document.querySelectorAll('.sheet')].at(-1) === box.current
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && isFront() && close.current()
    addEventListener('keydown', onKey)
    document.body.classList.add('sheet-open')
    return () => {
      removeEventListener('keydown', onKey)
      if (!document.querySelector('.sheet')) document.body.classList.remove('sheet-open')
      before?.focus?.()
    }
  }, [])

  return (
    <div className="backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className={full ? 'sheet full' : 'sheet'} role="dialog" aria-modal="true" aria-labelledby={heading} tabIndex={-1} ref={box}>
        <header>
          <h2 id={heading}>{title}</h2>
          <button className="quiet" onClick={onClose}>Close</button>
        </header>
        {children}
      </div>
    </div>
  )
}

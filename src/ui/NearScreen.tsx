import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react'

const canWatch = () => 'IntersectionObserver' in globalThis

/** Draws what is inside only while it is on the screen or close to it. Pictures, and zips above all, use a lot of an iPhone's memory.
 *  In a row that scrolls sideways, `within` is that row. */
export function NearScreen({ children, className, within }: { children: ReactNode; className: string; within?: RefObject<HTMLElement | null> }) {
  const box = useRef<HTMLSpanElement>(null)
  const [near, setNear] = useState(() => !canWatch())
  useEffect(() => {
    if (!canWatch()) return
    const watch = new IntersectionObserver((entries) => setNear(entries.at(-1)!.isIntersecting),
      within ? { root: within.current, rootMargin: '0px 400px' } : { rootMargin: '600px 0px' })
    watch.observe(box.current!)
    return () => watch.disconnect()
  }, [within])
  return <span className={className} aria-hidden="true" ref={box}>{near && children}</span>
}

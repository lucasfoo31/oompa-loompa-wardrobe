import { useEffect, useLayoutEffect, useRef } from 'react'
import { describeItem } from '../../domain/names'
import type { Item } from '../../domain/types'
import { NearScreen } from '../../ui/NearScreen'
import { ItemPicture } from '../closet/ItemGrid'

const wantsStillness = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

/** One row to swipe. The piece in the middle is the chosen one, starting with none. */
export function SwipeRow({ name, items, chosen, empty, off, onChoose }: {
  name: string; items: Item[]; chosen: string | null; empty: string
  /** Why this row does not count right now. */
  off?: string
  /** `bySwipe` is true while the row slides under a finger, passing one piece after another. */
  onChoose: (id: string | null, bySwipe: boolean) => void
}) {
  const strip = useRef<HTMLDivElement>(null)
  const ids = [null, ...items.map((i) => i.id)]
  const at = Math.max(0, ids.indexOf(chosen))
  const list = ids.join()
  const shownList = useRef('')
  /** What the finger last chose. The row must never pull itself back while it is still sliding. */
  const swiped = useRef<string | null | undefined>(undefined)
  /** True while a finger or wheel moves the row. When it slides for another reason, nothing is chosen on the way. */
  const byHand = useRef(false)
  /** How wide the row was when it was last put in place. */
  const width = useRef(0)

  const step = (el: Element) => (el.scrollWidth - el.clientWidth) / (ids.length - 1)
  const middle = (el: Element) => Math.min(ids.length - 1, Math.max(0, Math.round(el.scrollLeft / step(el))))
  function place() {
    const el = strip.current!
    width.current = el.clientWidth
    el.scrollLeft = at * step(el)
  }
  // Turning the phone changes how far apart the pieces are, which must not choose another one.
  const placeAgain = useRef(place)
  placeAgain.current = place
  const hasItems = items.length > 0
  useEffect(() => {
    if (!hasItems || !('ResizeObserver' in globalThis)) return
    const watch = new ResizeObserver(() => strip.current && strip.current.clientWidth !== width.current && placeAgain.current())
    watch.observe(strip.current!)
    return () => watch.disconnect()
  }, [hasItems])

  useLayoutEffect(() => {
    const el = strip.current
    if (!el) return
    const isNew = shownList.current !== list
    shownList.current = list
    if (!isNew && (swiped.current === chosen || middle(el) === at)) return
    swiped.current = undefined
    byHand.current = false
    if (isNew) place()
    else el.scrollTo({ left: at * step(el), behavior: wantsStillness() ? 'instant' : 'smooth' })
  }, [list, chosen])
  function slid() {
    const el = strip.current!
    if (el.clientWidth !== width.current) return place()
    const now = middle(el)
    if (!byHand.current || now === at) return
    swiped.current = ids[now]
    onChoose(ids[now], true)
  }
  const hand = () => void (byHand.current = true)
  function tap(id: string | null) {
    swiped.current = undefined
    onChoose(id, false)
  }

  const picked = items.find((i) => i.id === chosen)
  return (
    <section className="look-row" role="group" aria-label={name} data-off={!!off}>
      <div className="split">
        <h2>{name}</h2>
        <span>{off ?? (picked ? describeItem(picked) : items.length ? 'None' : '')}</span>
      </div>
      {items.length ? (
        <div
          className="looks" ref={strip} inert={!!off} onScroll={slid} onPointerDown={hand} onWheel={hand}
          // Tab brings a piece into view without choosing it. Leaving the row brings the chosen one back.
          onFocus={() => (byHand.current = false)}
          onBlur={(e) => { if (!byHand.current && !e.currentTarget.contains(e.relatedTarget)) place() }}
        >
          <button type="button" className="tile" aria-label="None" aria-pressed={at === 0} onClick={() => tap(null)}><span>None</span></button>
          {items.map((item) => (
            <button key={item.id} type="button" className="tile" aria-label={describeItem(item)} aria-pressed={item.id === chosen} onClick={() => tap(item.id)}>
              <NearScreen className="look-tile" within={strip}><ItemPicture path={item.thumbPath} alt="" /></NearScreen>
            </button>
          ))}
        </div>
      ) : <p className="hint">{empty}</p>}
    </section>
  )
}

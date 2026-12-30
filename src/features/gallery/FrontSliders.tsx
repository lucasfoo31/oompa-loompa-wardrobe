import { type ReactNode, useEffect, useRef } from 'react'
import { describeItem } from '../../domain/names'
import type { Item, Layer } from '../../domain/types'
import { frontOf } from '../../domain/zip'

const howOpen = (open: number) => (open < 0.03 ? 'Closed' : open < 0.35 ? 'A little open' : open < 0.65 ? 'Half open' : open < 0.97 ? 'Mostly open' : 'Fully open')

const LET_GO = ['change', 'pointerup', 'touchend', 'touchcancel', 'blur']

/** One slider for each piece with a zip or buttons. Sliding shows it at once; it is saved when the finger lets go. */
export function FrontSliders({ layers, items, off, why, onSlide, onSet, children }: {
  layers: Layer[]; items: Item[]; off?: boolean
  /** Says why they are off. */
  why?: string
  onSlide: (itemId: string, open: number) => void
  onSet: (itemId: string, open: number) => void
  /** Goes beside the heading. */
  children?: ReactNode
}) {
  const fronts = [...layers].sort((a, b) => b.z - a.z).flatMap((layer) => {
    const item = items.find((i) => i.id === layer.itemId && i.zip)
    return item ? [{ layer, item }] : []
  })
  if (!fronts.length) return null
  return (
    <section className="fronts" aria-label="Zips and buttons">
      <div className="split"><h2>Zips and buttons</h2>{children}</div>
      {why && <p className="hint">{why}</p>}
      {fronts.map(({ layer, item }) => <Front key={item.id} item={item} open={layer.open} off={off} onSlide={onSlide} onSet={onSet} />)}
    </section>
  )
}

function Front({ item, open, off, onSlide, onSet }: {
  item: Item; open: number; off?: boolean; onSlide: (itemId: string, open: number) => void; onSet: (itemId: string, open: number) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  /** True from the first step until the finger lets go. */
  const moved = useRef(false)
  // React calls every little step a change. The browser's own event only comes when the finger lets go, and in Safari
  // not when the slider is back where it was, so the finger itself counts too.
  useEffect(() => {
    const slider = input.current!
    const save = () => {
      if (!moved.current) return
      moved.current = false
      onSet(item.id, +slider.value / 100)
    }
    for (const event of LET_GO) slider.addEventListener(event, save)
    return () => LET_GO.forEach((event) => slider.removeEventListener(event, save))
  }, [item.id, onSet])
  useEffect(() => {
    if (off) moved.current = false // nothing can be saved now
  }, [off])
  const name = describeItem(item), percent = Math.round(open * 100), how = howOpen(open)
  return (
    <label className="front">
      <span>{name}</span><span className="how">{how}</span>
      <input
        ref={input} type="range" min={0} max={100} step={5} value={percent} disabled={off}
        aria-label={`${name}, ${frontOf(item)}`} aria-valuetext={percent % 100 ? `${how}, ${percent}%` : how}
        onInput={(e) => { moved.current = true; onSlide(item.id, +e.currentTarget.value / 100) }} onChange={() => {}}
      />
    </label>
  )
}

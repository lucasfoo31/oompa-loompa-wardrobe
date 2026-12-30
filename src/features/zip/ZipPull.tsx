import { type KeyboardEvent, type PointerEvent, useId, useRef } from 'react'
import type { Item } from '../../domain/types'
import { fingerAt, frontOf, hemOpen, openFromDrag, sliderAt, zipGap } from '../../domain/zip'

type Props = { item: Item; open: number; onChange: (open: number) => void; onHold?: () => void; rotation?: number }

/** The metal pull of an item's zip. Put it in a positioned box that is exactly as large as the item's photo.
 *  `onHold` is called as soon as someone takes hold of it.
 *  `rotation` is how far that box is turned, in degrees, so the pull still follows the finger. */
export function ZipPull({ item, open, onChange, onHold, rotation = 0 }: Props) {
  const { zip, fit } = item, buttons = frontOf(item) === 'buttons'
  const metal = useId()
  const held = useRef<{ pointer: number; x: number; y: number; from: number } | null>(null)
  if (!zip) return null

  const end = sliderAt(zip, open), at = { ...end, y: end.y - 0.04 * hemOpen(zip, open) } // above the round corner
  function down(e: PointerEvent<HTMLElement>) {
    e.stopPropagation() // on the canvas, pulling the zip must not drag the jacket along
    if (held.current) return // a second finger
    e.currentTarget.setPointerCapture?.(e.pointerId)
    onHold?.()
    held.current = { pointer: e.pointerId, x: e.clientX, y: e.clientY, from: fingerAt(zip!, open) }
  }
  function move(e: PointerEvent<HTMLElement>) {
    if (held.current?.pointer !== e.pointerId) return
    const turned = (rotation * Math.PI) / 180
    const moved = (e.clientY - held.current.y) * Math.cos(turned) - (e.clientX - held.current.x) * Math.sin(turned)
    onChange(openFromDrag(zip!, held.current.from + moved / e.currentTarget.parentElement!.offsetHeight))
  }
  function drop(e: PointerEvent) {
    if (held.current?.pointer === e.pointerId) held.current = null
  }
  function key(e: KeyboardEvent) {
    const next = { ArrowDown: open + 0.05, ArrowUp: open - 0.05, Home: 0, End: 1 }[e.key]
    if (next === undefined) return
    e.preventDefault()
    onChange(Math.min(1, Math.max(0, next)))
  }

  const percent = Math.round(open * 100)
  return (
    <button
      type="button" className={hemOpen(zip, open) ? 'zip-pull loose' : 'zip-pull'} role="slider" aria-label={buttons ? 'Buttons' : 'Zip'} aria-orientation="vertical"
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}
      aria-valuetext={percent === 0 ? 'Closed' : percent === 100 ? 'Fully open' : `${percent}% open`}
      // Once the hem is open, the pull hangs from the end of one side, like a real one.
      style={{ left: `${(at.x + zipGap(zip, open, at.y, fit)) * 100}%`, top: `${at.y * 100}%` }}
      onPointerDown={down} onPointerMove={move} onPointerUp={drop} onPointerCancel={drop} onKeyDown={key}
    >
      {buttons ? <svg viewBox="0 0 22 48" aria-hidden="true"><g fill="#fbfaf7" stroke="#55565a" strokeWidth="1"><circle cx="11" cy="12" r="9" /><circle cx="11" cy="12" r="6" fill="none" strokeOpacity=".35" /></g>{[[8.8, 9.8], [13.2, 9.8], [8.8, 14.2], [13.2, 14.2]].map(([x, y]) => <circle key={`${x} ${y}`} cx={x} cy={y} r="1.1" fill="#55565a" />)}</svg>
        : <svg viewBox="0 0 22 48" aria-hidden="true">
        <defs>
          <linearGradient id={metal}>
            <stop offset="0" stopColor="#77797d" /><stop offset=".22" stopColor="#c9cbce" /><stop offset=".4" stopColor="#eceded" />
            <stop offset=".6" stopColor="#b4b6b9" /><stop offset=".85" stopColor="#8b8d91" /><stop offset="1" stopColor="#5f6165" />
          </linearGradient>
        </defs>
        <g fill={`url(#${metal})`} stroke="#4b4d50" strokeOpacity=".7" strokeWidth=".6" strokeLinejoin="round">
          <path d="M5 2.6 Q11 .6 17 2.6 L15.2 13.4 Q11 15.2 6.8 13.4Z" />
          <path fillRule="evenodd" d="M8.4 14.6 Q8.4 11.6 11 11.6 Q13.6 11.6 13.6 14.6 L14.8 42.6 Q14.8 46.4 11 46.4 Q7.2 46.4 7.2 42.6Z M9.7 36.6 L9.3 41.6 Q9.3 44 11 44 Q12.7 44 12.7 41.6 L12.3 36.6 Q11 35.2 9.7 36.6Z" />
          <rect x="9.4" y="4.6" width="3.2" height="9.6" rx="1.6" />
        </g>
        <path d="M10.2 17 L9.7 34 M11.6 17 L11.7 34" stroke="#fff" strokeOpacity=".35" strokeWidth=".4" />
      </svg>}
    </button>
  )
}

import { type KeyboardEvent, type PointerEvent, useRef } from 'react'
import type { Zip } from '../../domain/types'
import { type Body, moveEnd, slideZip } from '../../domain/zipBody'

type Handle = 'middle' | 'top' | 'bottom'
const NAMES: Record<Handle, string> = { middle: 'Slide the', top: 'Top of the', bottom: 'Bottom of the' }
const KEYS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
const percent = (n: number) => Math.round(n * 100)

/** Handles for correcting where a zip is. However they are dragged, the zip stays sensible. */
export function ZipHandles({ zip, front, body, slanted, onChange }: { zip: Zip; front: 'zip' | 'buttons'; body: Body; slanted: boolean; onChange: (zip: Zip) => void }) {
  const held = useRef<{ pointer: number; handle: Handle; x: number; y: number; zip: Zip } | null>(null)
  const middle = { x: (zip.top.x + zip.bottom.x) / 2, y: (zip.top.y + zip.bottom.y) / 2 }

  const moveBy = (handle: Handle, from: Zip, x: number, y: number) => onChange(handle === 'middle'
    ? slideZip(from, body, x)
    : moveEnd(from, body, handle, { x: from[handle].x + x, y: from[handle].y + y }, slanted))
  function down(handle: Handle, e: PointerEvent<HTMLElement>) {
    if (held.current) return // a second finger
    e.currentTarget.setPointerCapture?.(e.pointerId)
    held.current = { pointer: e.pointerId, handle, x: e.clientX, y: e.clientY, zip }
  }
  function move(e: PointerEvent<HTMLElement>) {
    if (held.current?.pointer !== e.pointerId) return
    const { offsetWidth, offsetHeight } = e.currentTarget.parentElement!
    const { handle, x, y, zip: from } = held.current
    moveBy(handle, from, (e.clientX - x) / offsetWidth, (e.clientY - y) / offsetHeight)
  }
  function drop(e: PointerEvent) {
    if (held.current?.pointer === e.pointerId) held.current = null
  }
  function key(handle: Handle, e: KeyboardEvent) {
    const way = KEYS[e.key]
    if (!way) return
    e.preventDefault()
    const step = e.shiftKey ? 0.05 : 0.01
    moveBy(handle, zip, way[0] * step, way[1] * step)
  }

  return (
    <>
      <svg className="zip-line" aria-hidden="true">
        <line x1={`${zip.top.x * 100}%`} y1={`${zip.top.y * 100}%`} x2={`${zip.bottom.x * 100}%`} y2={`${zip.bottom.y * 100}%`} />
      </svg>
      {(['top', 'middle', 'bottom'] as const).map((handle) => {
        const at = handle === 'middle' ? middle : zip[handle]
        const value = percent(handle === 'middle' ? at.x : at.y)
        return (
          <button
            key={handle} type="button" className={`zip-handle ${handle}`} role="slider" aria-label={`${NAMES[handle]} ${front}`}
            aria-orientation={handle === 'middle' ? 'horizontal' : 'vertical'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value}
            aria-valuetext={`${value}% ${handle === 'middle' ? 'across' : 'down'}`} style={{ left: `${at.x * 100}%`, top: `${at.y * 100}%` }}
            onPointerDown={(e) => down(handle, e)} onPointerMove={move} onPointerUp={drop} onPointerCancel={drop} onKeyDown={(e) => key(handle, e)}
          >
            <span aria-hidden="true">{{ middle: '↔', top: '↕ Top', bottom: '↕ Bottom' }[handle]}</span>
          </button>
        )
      })}
    </>
  )
}

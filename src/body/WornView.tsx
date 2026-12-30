import { type CSSProperties, type JSX, type PointerEvent, useCallback, useEffect, useRef, useState } from 'react'
import type { ItemType } from '../domain/types'
import { Dresser } from './dresser'
import { type Figure, orderOf } from './order'
import type { Dressed } from './parts'
import type { Stage } from './scene'
import type { Shapes } from './shape'

export type { Figure, WornItem } from './order'
export type { PoseName } from './poses'
export type { BodyShape, Shapes } from './shape'

/** The types it can dress well today. */
export const WEARABLE: ItemType[] = ['top', 'jumper', 'jacket', 'bottom', 'dress']

export type Problem = { kind: 'not-supported' } | { kind: 'cannot-dress'; itemIds: string[] } | { kind: 'failed' }

/** False on a phone without 3D drawing or background work. `WornView` then shows nothing, so show the flat photo. */
export const canShowBody = () => typeof WebGL2RenderingContext !== 'undefined' && typeof Worker !== 'undefined'

const GLIDE = 420 // milliseconds
const RETURN = 2000 // milliseconds a lost drawing gets to come back by itself
const FINE = 30_000 // milliseconds after which an earlier loss is forgiven
const APART = 0.8 // metres between two people whose pose does not say where they stand
const box: CSSProperties = { position: 'relative', width: '100%', aspectRatio: '5 / 7', background: 'var(--tile)', overflow: 'hidden' }
const over: CSSProperties = { position: 'absolute', inset: 0, display: 'grid', placeContent: 'center', justifyItems: 'center', gap: 12, padding: 16, textAlign: 'center' }

/** People wearing clothes, seen from the front. Drag sideways to turn them. */
/** `quiet` leaves it to `onProblem` to say which clothes are missing. */
export function WornView({ figures, label, shapes, quiet = false, onProblem }: { figures: Figure[]; label: string; shapes?: Shapes; quiet?: boolean; onProblem?: (p: Problem) => void }): JSX.Element {
  const able = canShowBody()
  const told = useRef(onProblem)
  useEffect(() => { told.current = onProblem })
  useEffect(() => { if (!able) told.current?.({ kind: 'not-supported' }) }, [able])
  return able ? <Turntable figures={figures} label={label} shapes={shapes} quiet={quiet} onProblem={(p) => told.current?.(p)} /> : <></>
}
export default WornView

function Turntable({ figures, label, shapes, quiet, onProblem }: { figures: Figure[]; label: string; shapes?: Shapes; quiet: boolean; onProblem: (p: Problem) => void }) {
  const host = useRef<HTMLDivElement>(null), stage = useRef<Promise<Stage> | null>(null), drawn = useRef<Stage | null>(null), dresser = useRef<Dresser | null>(null)
  const angle = useRef(0), frame = useRef(0), held = useRef<{ x: number; id: number } | null>(null), report = useRef(onProblem)
  const [state, setState] = useState<'busy' | 'ready' | 'failed'>('busy'), [facing, setFacing] = useState<'Front' | 'Back' | null>('Front'), [skipped, setSkipped] = useState<string[]>([]), [round, setRound] = useState(0)
  const done = useRef<{ same: string; people: Dressed[] } | null>(null), rebuilt = useRef(false), fine = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => { report.current = onProblem })
  const forgive = useCallback(() => { clearTimeout(fine.current); fine.current = setTimeout(() => { rebuilt.current = false }, FINE) }, [])
  const fail = useCallback(() => { setState('failed'); report.current({ kind: 'failed' }) }, [])

  /** Draws once on the next frame. Nothing is drawn while nothing changes. */
  const draw = useCallback(() => {
    cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(() => drawn.current?.draw(angle.current))
  }, [])

  useEffect(() => {
    const own = (dresser.current = new Dresser())
    return () => own.stop()
  }, [])

  // A new round starts with a new canvas: on another try, or when the phone took the drawing away.
  useEffect(() => {
    // React may mount twice, and a canvas whose drawing was given up cannot be used again, so each mount has its own.
    const canvas = document.createElement('canvas'), at = host.current!
    let gone = false, wait: ReturnType<typeof setTimeout> | undefined
    canvas.style.cssText = 'display:block;width:100%;height:100%'
    at.append(canvas)
    const fit = () => { if (at.clientWidth) { drawn.current?.resize(at.clientWidth, at.clientHeight); draw() } }
    const lost = (e: Event) => {
      e.preventDefault() // allows the browser to give it back
      clearTimeout(wait)
      clearTimeout(fine.current)
      wait = setTimeout(() => {
        if (rebuilt.current) return fail()
        rebuilt.current = true
        setRound((n) => n + 1)
      }, RETURN)
    }
    const back = () => { clearTimeout(wait); forgive(); draw() }, watch = new ResizeObserver(fit)
    canvas.addEventListener('webglcontextlost', lost)
    canvas.addEventListener('webglcontextrestored', back)
    // Loaded only now, so three.js stays out of the main bundle.
    const made = import('./scene').then(({ Stage }) => { if (gone) throw new Error('gone'); return (drawn.current = new Stage(canvas)) })
    made.catch(() => {})
    stage.current = made
    watch.observe(at)
    return () => {
      gone = true
      clearTimeout(wait)
      clearTimeout(fine.current)
      watch.disconnect()
      cancelAnimationFrame(frame.current)
      canvas.removeEventListener('webglcontextlost', lost)
      canvas.removeEventListener('webglcontextrestored', back)
      drawn.current?.dispose()
      drawn.current = null
      canvas.remove()
    }
  }, [draw, fail, forgive, round])

  const orders = figures.map((f) => orderOf(f, shapes)), same = orders.map((o) => o.same).join('|')
  useEffect(() => {
    let old = false
    setState('busy')
    const work = done.current?.same === same ? Promise.resolve(done.current.people) : dresser.current!.dress(orders)
    Promise.all([work, stage.current!]).then(([people, on]) => {
      if (old) return
      done.current = { same, people }
      const spread = people.every((p) => p.place.x === 0)
      on.show(people.map((p, i) => (spread ? { ...p, place: { ...p.place, x: (i - (people.length - 1) / 2) * APART } } : p)))
      const at = host.current!
      on.resize(at.clientWidth || 1, at.clientHeight || 1)
      on.draw(angle.current)
      const left = people.flatMap((p) => p.skipped)
      setSkipped(left)
      setState('ready')
      forgive()
      if (left.length) report.current({ kind: 'cannot-dress', itemIds: left })
    }).catch(() => { if (!old) fail() })
    return () => { old = true }
    // `same` says whether the orders would give another result.
  }, [same, round])

  const turnTo = (side: 'Front' | 'Back') => {
    cancelAnimationFrame(frame.current)
    setFacing(side)
    const from = angle.current, half = side === 'Front' ? 0 : Math.PI, to = half + Math.round((from - half) / (2 * Math.PI)) * 2 * Math.PI
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { angle.current = to; drawn.current?.draw(to); return }
    const start = performance.now()
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / GLIDE)), k = t * t * (3 - 2 * t)
      angle.current = from + (to - from) * k
      drawn.current?.draw(angle.current)
      if (t < 1) frame.current = requestAnimationFrame(step)
    }
    frame.current = requestAnimationFrame(step)
  }
  const down = (e: PointerEvent) => { if (e.button) return; held.current = { x: e.clientX, id: e.pointerId }; host.current?.setPointerCapture?.(e.pointerId) }
  const move = (e: PointerEvent) => {
    const h = held.current
    if (!h || h.id !== e.pointerId || e.clientX === h.x) return
    angle.current += ((e.clientX - h.x) / (host.current?.clientWidth || 393)) * Math.PI * 1.3
    h.x = e.clientX
    if (facing) setFacing(null)
    draw()
  }
  const up = () => { held.current = null }

  const names = figures.flatMap((f) => f.clothes).filter((c) => skipped.includes(c.item.id)).map((c) => c.item.name ?? `This ${c.item.type}`)
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <div style={box}>
        <div ref={host} role="img" aria-label={label} style={{ position: 'absolute', inset: 0, touchAction: 'pan-y', cursor: 'grab', opacity: state === 'ready' ? 1 : 0.25 }}
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
        {state === 'busy' && <p role="status" style={{ ...over, pointerEvents: 'none' }}>Dressing the model…</p>}
        {state === 'failed' && <div role="alert" style={over}><p>The model could not be dressed.</p><button type="button" onClick={() => { rebuilt.current = false; setRound((n) => n + 1) }}>Try again</button></div>}
      </div>
      <div className="chips center">
        {(['Front', 'Back'] as const).map((side) => <button key={side} type="button" aria-pressed={facing === side} onClick={() => turnTo(side)} style={facing === side ? { borderColor: 'var(--ink)' } : undefined}>{side}</button>)}
      </div>
      {state === 'ready' && !quiet && names.map((n) => <p key={n} className="notice">{n} cannot be shown on the model.</p>)}
    </div>
  )
}

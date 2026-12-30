import { type PointerEvent, useCallback, useEffect, useRef, useState } from 'react'
import { useBackend, useChange, useOnline } from '../../data/hooks'
import type { Adjust, Crop, Item } from '../../domain/types'
import { NO_ADJUST, applyAdjust } from '../../processing/adjust'
import type { Pixels } from '../../processing/alpha'
import { readPixels } from '../../processing/browser'
import { placeMask } from '../../processing/cut'
import { saveEdit } from '../../processing/photo'
import { EditSession } from '../../processing/session'
import { Sheet } from '../../ui/Sheet'

type Tool = 'erase' | 'restore'
type Point = { x: number; y: number }
const SLIDERS: [keyof Adjust, string, string, string][] = [
  ['warmth', 'Warmth', 'Cooler', 'Warmer'],
  ['brightness', 'Brightness', 'Darker', 'Brighter'],
  ['strength', 'Color strength', 'Softer', 'Stronger'],
]
const PROBLEMS: Record<string, string> = {
  empty: 'Everything is erased. Restore part of the item first.',
  changed: 'This photo was changed on the other phone. Close this and open it again.',
}
const BACKDROPS = ['paper', 'pink', 'blue'] as const

export function PhotoEditor({ item, onClose }: { item: Item; onClose: () => void }) {
  const backend = useBackend()
  const [session, setSession] = useState<EditSession | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let current = true
    async function load() {
      const original = await readPixels(await backend.readFile(item.originalPath!))
      const cutout = await readPixels(await backend.readFile(item.imagePath!))
      if (current) setSession(new EditSession(original, placeMask(cutout, item.crop!, original.width, original.height)))
    }
    load().catch(() => current && setFailed(true))
    return () => void (current = false)
  }, [backend, item.originalPath, item.imagePath, item.crop])

  return (
    <Sheet title="Edit photo" onClose={onClose}>
      {failed && <p role="alert">Couldn't open this photo. Check your connection and try again.</p>}
      {!failed && !session && <p>Opening the photo…</p>}
      {session && <Editor item={item} session={session} onDone={onClose} />}
    </Sheet>
  )
}

function Editor({ item, session, onDone }: { item: Item; session: EditSession; onDone: () => void }) {
  const online = useOnline()
  const { width, height } = session.original
  const [tab, setTab] = useState<'edges' | 'color'>('edges')
  const [tool, setTool] = useState<Tool>('erase')
  const [size, setSize] = useState(40)
  const [adjust, setAdjust] = useState<Adjust>(item.adjust ?? NO_ADJUST)
  const [backdrop, setBackdrop] = useState<(typeof BACKDROPS)[number]>('paper')
  const [canUndo, setCanUndo] = useState(false)
  const [view, setView] = useState({ scale: 1, x: 0, y: 0 })

  const canvas = useRef<HTMLCanvasElement>(null)
  const ghost = useRef<HTMLCanvasElement>(null)
  const colors = useRef<Pixels>(session.original)
  const fingers = useRef(new Map<number, Point>())
  const painting = useRef<Point | null>(null)
  const pinch = useRef<{ distance: number; middle: Point; view: typeof view } | null>(null)

  const draw = useCallback((area: Crop) => {
    if (!area.w || !area.h) return
    const out = new ImageData(area.w, area.h)
    const from = colors.current.data
    for (let y = 0; y < area.h; y++) {
      for (let x = 0; x < area.w; x++) {
        const source = (y + area.y) * width + x + area.x
        const target = (y * area.w + x) * 4
        out.data[target] = from[source * 4]
        out.data[target + 1] = from[source * 4 + 1]
        out.data[target + 2] = from[source * 4 + 2]
        out.data[target + 3] = session.mask[source]
      }
    }
    canvas.current!.getContext('2d')!.putImageData(out, area.x, area.y)
  }, [session, width])
  const drawAll = useCallback(() => draw({ x: 0, y: 0, w: width, h: height }), [draw, width, height])

  useEffect(() => {
    const { data } = session.original
    ghost.current!.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0)
  }, [session, width, height])
  useEffect(() => {
    colors.current = applyAdjust(session.original, adjust)
    drawAll()
  }, [session, adjust, drawAll])

  function toPhoto(e: PointerEvent): Point {
    const box = canvas.current!.getBoundingClientRect()
    return { x: ((e.clientX - box.left) / box.width) * width, y: ((e.clientY - box.top) / box.height) * height }
  }
  /** The brush keeps its size on screen, so zooming in gives finer control. */
  const radius = () => (size / 2) * (width / canvas.current!.getBoundingClientRect().width)

  function down(e: PointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId)
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (fingers.current.size === 2) {
      if (painting.current) undo() // the first finger was the start of a pinch, not a stroke
      painting.current = null
      pinch.current = { ...spread([...fingers.current.values()]), view }
    } else if (fingers.current.size === 1 && tab === 'edges') {
      const point = toPhoto(e)
      session.begin()
      setCanUndo(true)
      painting.current = point
      draw(session.drag(point, point, radius(), tool))
    }
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    if (!fingers.current.has(e.pointerId)) return
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pinch.current && fingers.current.size === 2) {
      const start = pinch.current
      const now = spread([...fingers.current.values()])
      const scale = Math.min(8, Math.max(1, (start.view.scale * now.distance) / start.distance))
      const box = e.currentTarget.getBoundingClientRect()
      const centre = { x: box.left + box.width / 2, y: box.top + box.height / 2 }
      const grow = scale / start.view.scale
      setView(scale === 1 ? { scale, x: 0, y: 0 } : {
        scale,
        x: now.middle.x - centre.x - (start.middle.x - centre.x - start.view.x) * grow,
        y: now.middle.y - centre.y - (start.middle.y - centre.y - start.view.y) * grow,
      })
    } else if (painting.current) {
      const point = toPhoto(e)
      draw(session.drag(painting.current, point, radius(), tool))
      painting.current = point
    }
  }
  function up(e: PointerEvent) {
    fingers.current.delete(e.pointerId)
    painting.current = null
    if (fingers.current.size < 2) pinch.current = null
  }
  function undo() {
    session.undo()
    setCanUndo(session.canUndo)
    drawAll()
  }

  const save = useChange<void>((backend) => saveEdit(backend, item, session.original, session.mask, adjust), onDone)
  const problem = save.error instanceof Error ? PROBLEMS[save.error.message] : undefined

  return (
    <>
      <div className="stage" data-backdrop={backdrop} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <div className="photo" style={{ aspectRatio: `${width} / ${height}`, transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}>
          <canvas ref={ghost} width={width} height={height} className="ghost" data-on={tab === 'edges' && tool === 'restore'} aria-hidden="true" />
          <canvas ref={canvas} width={width} height={height} role="img" aria-label="Photo being edited" />
        </div>
      </div>
      <div className="editor-bar">
        <div className="chips" role="group" aria-label="Edit">
          <button className="chip" aria-pressed={tab === 'edges'} onClick={() => setTab('edges')}>Edges</button>
          <button className="chip" aria-pressed={tab === 'color'} onClick={() => setTab('color')}>Color</button>
        </div>
        <div className="backdrops" role="group" aria-label="Backdrop">
          {BACKDROPS.map((b) => (
            <button key={b} data-backdrop={b} aria-label={`${b} backdrop`} aria-pressed={backdrop === b} onClick={() => setBackdrop(b)} />
          ))}
        </div>
      </div>
      {tab === 'edges' ? (
        <>
          <div className="chips" role="group" aria-label="Brush">
            <button className="chip" aria-pressed={tool === 'erase'} onClick={() => setTool('erase')}>Erase</button>
            <button className="chip" aria-pressed={tool === 'restore'} onClick={() => setTool('restore')}>Restore</button>
            <button className="chip" disabled={!canUndo} onClick={undo}>Undo</button>
          </div>
          <label>Brush size<input type="range" min={8} max={100} value={size} onChange={(e) => setSize(+e.target.value)} /></label>
          <p className="hint">Use one finger to paint and two to zoom.</p>
          <button onClick={() => { session.useWholePhoto(); setCanUndo(true); drawAll() }}>Use the whole photo</button>
        </>
      ) : (
        <>
          {SLIDERS.map(([key, name, low, high]) => (
            <label key={key}>{name}
              <input type="range" min={-1} max={1} step={0.05} value={adjust[key]} onChange={(e) => setAdjust({ ...adjust, [key]: +e.target.value })} />
              <span className="ends"><span>{low}</span><span>{high}</span></span>
            </label>
          ))}
          <button onClick={() => setAdjust(NO_ADJUST)}>Reset color</button>
        </>
      )}
      {save.isError && <p role="alert">{problem ?? "That didn't save. Try again."}</p>}
      <button className="primary" disabled={!online || save.isPending} onClick={() => save.mutate()}>{save.isPending ? 'Saving…' : 'Save photo'}</button>
    </>
  )
}

function spread([a, b]: Point[]) {
  return { distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), middle: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }
}

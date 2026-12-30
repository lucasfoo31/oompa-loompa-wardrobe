import { useGesture } from '@use-gesture/react'
import { type RefObject, useRef } from 'react'
import { CANVAS } from '../../domain/placement'
import type { Item, Layer } from '../../domain/types'
import { drawOrder } from '../../domain/zip'
import { OutfitPreview } from '../gallery/OutfitPreview'
import { LayerView } from './LayerView'
import { clothUnderFinger } from './cloth'
import { type Point, pieceAt, pieceToPinch, pinched, within, zipIsFree } from './arrange'

/** The canvas: drag a piece to move it, use two fingers to resize and turn it, pull a zip to open it. */
export function Stage({ stage, layers, items, chosen, onChoose, onChange, onSettle }: {
  stage: RefObject<HTMLDivElement | null>; layers: Layer[]; items: Item[]; chosen: string | null; onChoose: (id: string | null) => void
  /** Changes with the same `step` belong together until `onSettle`. */
  onChange: (layer: Layer, step?: string) => void; onSettle: () => void
}) {
  /** From the moment a second finger lands until all are lifted, the first one does not drag. */
  const pinching = useRef(false)
  const itemOf = (layer?: Layer) => items.find((i) => i.id === layer?.itemId) // none once it is gone for good
  const layerOf = (id: string | null) => layers.find((l) => l.itemId === id)
  /** From screen pixels to canvas units. */
  function units([x, y]: [number, number]) {
    const box = stage.current!.getBoundingClientRect()
    return { x: ((x - box.left) * CANVAS.w) / box.width, y: ((y - box.top) * CANVAS.h) / box.height }
  }
  /** The library gives the point between two fingers, how far apart they are, and their angle from straight down. */
  function fingers([x, y]: [number, number], apart: number, angle: number): [Point, Point] {
    const turned = ((angle + 90) * Math.PI) / 180
    const dx = (Math.cos(turned) * apart) / 2, dy = (Math.sin(turned) * apart) / 2
    return [units([x - dx, y - dy]), units([x + dx, y + dy])]
  }

  const bind = useGesture({
    onDrag({ first, last, tap, initial, xy, memo }) {
      if (pinching.current) return memo
      const from = units(initial)
      if (tap) return onChoose(pieceAt(from, layers, items, clothUnderFinger(stage.current)))
      const held: Layer | undefined = first ? layerOf(pieceAt(from, layers, items, clothUnderFinger(stage.current))) : memo?.held
      const item = itemOf(held)
      if (held && item) {
        if (first && chosen) onChoose(held.itemId) // only a tap opens the buttons
        const to = units(xy)
        onChange(within({ ...held, x: held.x + to.x - from.x, y: held.y + to.y - from.y }, item), `drag ${held.itemId}`)
      }
      if (last) onSettle()
      return { held }
    },
    onPinch({ first, last, origin, da: [apart, angle], movement: [scale, turn], memo }) {
      pinching.current = true
      const at = units(origin)
      const from: { x: number; y: number } = first ? at : memo.from
      const held: Layer | undefined = first ? layerOf(pieceToPinch(fingers(origin, apart, angle), chosen, layers, items, clothUnderFinger(stage.current))) : memo.held
      const item = itemOf(held)
      if (held && item) {
        if (first && chosen) onChoose(held.itemId)
        onChange(pinched(held, item, { scale, turn, dx: at.x - from.x, dy: at.y - from.y }), `pinch ${held.itemId}`)
      }
      if (last) onSettle()
      return { from, held }
    },
  }, { drag: { filterTaps: true } })

  const pieces = drawOrder(layers, items).filter((d) => d.part === 'front')
  return (
    <div className="canvas-room" onPointerDownCapture={(e) => { if (e.isPrimary) pinching.current = false }} onPointerUp={onSettle} onPointerCancel={onSettle}>
      <div className="canvas" role="group" aria-label="Outfit" ref={stage} {...bind()}>
        <div aria-hidden="true"><OutfitPreview layers={layers} items={items} label="" /></div>
        {!pieces.length && <p className="canvas-empty">Tap clothes to add them</p>}
        {pieces.map(({ layer, item }) => (
          <LayerView
            key={item.id} layer={layer} item={item} selected={item.id === chosen} showZip={chosen ? item.id === chosen : zipIsFree(layer, item, layers, items)}
            onSelect={() => onChoose(item.id)} onChange={(patch, step) => onChange(within({ ...layer, ...patch }, item), step)}
          />
        ))}
      </div>
    </div>
  )
}

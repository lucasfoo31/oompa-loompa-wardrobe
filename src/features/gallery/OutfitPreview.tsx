import { type CSSProperties, Fragment } from 'react'
import { CANVAS } from '../../domain/placement'
import { hemShadow, seenPart } from '../../domain/fit'
import type { Item, Layer } from '../../domain/types'
import { drawOrder } from '../../domain/zip'
import { ZippedImage } from '../zip/ZippedImage'

/** Where a layer goes inside a box shaped like the canvas, at any size. */
export const layerStyle = (layer: Layer, item: Item): CSSProperties => ({
  left: `${(layer.x / CANVAS.w) * 100}%`,
  top: `${(layer.y / CANVAS.h) * 100}%`,
  width: `${(layer.width / CANVAS.w) * 100}%`,
  aspectRatio: `${item.width || 1} / ${item.height || 1}`,
  transform: `translate(-50%, -50%) rotate(${layer.rotation}deg)`,
})

const percent = (n: number) => `${(n * 100).toFixed(2)}%`
/** Hides what an open jacket covers, so a shirt never sticks out beside it. */
function clip(layer: Layer, layers: Layer[], items: Item[]): CSSProperties {
  const seen = seenPart(layer, layers, items)
  return seen ? { clipPath: `polygon(${seen.map(({ x, y }) => `${percent(x)} ${percent(y)}`).join()})` } : {}
}

/** The shadow of a hem on the trousers, soft at its ends and at the edges of an open jacket. */
function HemShadow(props: { layer: Layer; layers: Layer[]; items: Item[] }) {
  const shade = hemShadow(props.layer, props.layers, props.items)
  if (!shade) return null
  const { x, y, width, rotation, gap } = shade, soft = 0.1
  // Each side fades in and out on its own, also when only a little of it is left.
  const [left, right] = gap ?? [1, 1]
  const stops = gap ? [`#000 ${percent(Math.min(soft, left / 2))}`, `#000 ${percent(Math.max(left - soft, left / 2))}`, `transparent ${percent(left)}`, `transparent ${percent(right)}`,
    `#000 ${percent(Math.min(right + soft, (1 + right) / 2))}`, `#000 ${percent(Math.max(1 - soft, (1 + right) / 2))}`] : ['#000 10%', '#000 90%']
  return <span className="hem-shadow" style={{
    left: percent(x / CANVAS.w), top: percent(y / CANVAS.h), width: percent(width / CANVAS.w), transform: `translate(-50%, -25%) rotate(${rotation}deg)`,
    maskImage: `linear-gradient(90deg, transparent, ${stops.join()}, transparent)`,
  }} />
}

/** Draws an outfit from its item photos. Use `small` for tiles, so a long list stays light on the phone. */
export function OutfitPreview({ layers, items, label, small = false }: { layers: Layer[]; items: Item[]; label: string; small?: boolean }) {
  return (
    <div className="outfit" role="img" aria-label={label}>
      {drawOrder(layers, items).map(({ layer, item, part }) => (
        <Fragment key={`${item.id} ${part}`}>
          {part === 'front' && <HemShadow layer={layer} layers={layers} items={items} />}
          <div className="outfit-layer" style={{ ...layerStyle(layer, item), ...clip(layer, layers, items) }} data-item={item.id} data-part={part}>
            <ZippedImage item={item} open={layer.open} part={part} small={small} />
          </div>
        </Fragment>
      ))}
    </div>
  )
}

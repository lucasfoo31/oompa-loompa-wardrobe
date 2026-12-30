import type { WornItem } from '../../body/order'
import type { Item, ItemType, ProfileId } from '../../domain/types'

// Plain clothes drawn here, so nobody stands on an item page half dressed. Calm and light gray: clearly not the person's own.
const W = 700, H = 1000
const DRAWN = {
  tee: { type: 'top', fill: '#dfe0e2', shape: 'M286 78 Q350 112 414 78 L520 108 L668 232 L598 330 L552 290 L556 640 L144 640 L148 290 L102 330 L32 232 L180 108Z', seams: 'M286 78 Q350 126 414 78' },
  trousers: { type: 'bottom', fill: '#c9cbcf', shape: 'M222 40 L478 40 L524 200 L516 950 L384 950 L352 300 L316 950 L184 950 L176 200Z', seams: 'M222 66 L478 66 M350 66 L350 190' },
} as const
type Name = keyof typeof DRAWN

export const isBasic = (id: string) => id.startsWith('basic-')

/** What someone wears together with one item of the given type. */
export function basicsFor(type: ItemType, zipped: boolean): Name[] {
  if (type === 'dress') return []
  if (type === 'bottom') return ['tee']
  return type === 'jacket' || (type === 'jumper' && zipped) ? ['tee', 'trousers'] : ['trousers']
}

const drawings = new Map<Name, Promise<Blob>>()
function draw(name: Name): Promise<Blob> {
  const known = drawings.get(name)
  if (known) return known
  const made = new Promise<Blob>((done, fail) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H }), c = canvas.getContext('2d')
    if (!c) return fail(new Error('This browser cannot draw.'))
    c.fillStyle = DRAWN[name].fill
    c.fill(new Path2D(DRAWN[name].shape))
    c.strokeStyle = 'rgba(0,0,0,.12)'
    c.lineWidth = 3
    c.stroke(new Path2D(DRAWN[name].seams))
    canvas.toBlob((blob) => (blob ? done(blob) : fail(new Error('The drawing is empty.'))), 'image/png')
  })
  made.catch(() => drawings.delete(name))
  drawings.set(name, made)
  return made
}

/** A basic in the size of the person who wears it. */
export async function basic(name: Name, wearer: ProfileId): Promise<WornItem> {
  const path = `basic/${name}-1` // raise the number when a drawing changes, or phones keep showing the old one
  const item: Item = {
    id: `basic-${name}`, owner: wearer, type: DRAWN[name].type, color: 'grey', name: null, brand: null, note: null, cut: null,
    imagePath: path, thumbPath: path, originalPath: null, width: W, height: H, crop: null, zip: null, adjust: null, fit: null, clean: true,
    altPhoto: null, photoIsShop: false, altIsOwn: false, backPhoto: null, status: 'ready', checkReason: null, attempts: 0, createdAt: '', deletedAt: null,
  }
  return { item, image: await draw(name), clean: true }
}

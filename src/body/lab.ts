// Development page for looking at the body view. Not part of the app.
import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import type { ItemType, ProfileId } from '../domain/types'
import { readPixels } from '../processing/browser'
import { makeItem } from '../test/makeItem'
import { type Figure, orderOf } from './order'
import type { Dressed } from './parts'
import type { Shapes } from './shape'
import { Stage } from './scene'
import { bare, dress } from './work'
import { WornView } from './WornView'
import '../styles.css'

// ?who=loompa,oompa&wear=top:/path/to/photo.png:white|bottom:/path/to/other.png:blue:owner:open
const query = new URLSearchParams(location.search)
const who = (query.get('who') ?? 'loompa').split(',') as ProfileId[]
const canvas = document.createElement('canvas')
document.getElementById('root')!.append(canvas)
const stage = new Stage(canvas), info: Record<string, number> = {}
const wear = await Promise.all((query.get('wear') ?? '').split('|').filter(Boolean).map(async (w) => {
  const [type, path, color, owner, open, clean] = w.split(':')
  return { path, type: type as ItemType, color: color || null, owner, open: Number(open || 0), clean: Boolean(clean), image: await (await fetch(`/oompa-loompa-wardrobe/@fs${path}`)).blob() }
}))
// Private body shapes come from a file outside the project: &shapes=/path/to/shapes.json
const shapes: Shapes = query.has('shapes') ? await (await fetch(`/oompa-loompa-wardrobe/@fs${query.get('shapes')}`)).json() : {}
const people: Figure[] = who.map((profile) => ({ profile, clothes: wear.map((w) => ({ item: makeItem({ type: w.type, color: w.color as null, owner: (w.owner || profile) as ProfileId, imagePath: w.path }), image: w.image, open: w.open, clean: w.clean })) }))
if (query.has('view')) { // the real thing: worker, kept results and buttons
  canvas.remove()
  document.body.style.background = '#fff'
  const root = createRoot(document.getElementById('root')!), show = (open: boolean) => root.render(open ? createElement(WornView, { figures: people, shapes, label: 'Clothes on the model' }) : null)
  Object.assign(window, { show }) // for measuring memory over many visits
  show(true)
  await new Promise(() => {})
}
const orders = people.map((p) => orderOf(p, shapes))
const photos = await Promise.all(orders.map((o) => Promise.all(o.clothes.map(async (c) => ({ front: await readPixels(c.image, 1000) })))))
const started = performance.now(), figures: Dressed[] = []
for (const [i, order] of orders.entries()) {
  let t = performance.now()
  const told = (step: string) => { info[`${who[i]} ${step}`] = Math.round(performance.now() - t); t = performance.now() }, body = bare(order)
  told('body')
  const { figure } = dress(order, body, photos[i], told)
  figures.push({ ...figure, place: { x: (i - (who.length - 1) / 2) * 0.85, z: 0, turn: 0 } })
}
info.points = figures.flatMap((f) => f.garments).reduce((n, g) => n + g.position.length / 3, 0)
stage.show(figures)
Object.assign(window, {
  stage, info, ms: Math.round(performance.now() - started), skipped: figures.flatMap((f) => f.skipped),
  look(degrees: number, zoom = 1, y?: number, x = 0) { stage.resize(innerWidth, innerHeight); if (zoom !== 1) stage.zoom(zoom, y ?? 0.9, x); stage.draw((degrees * Math.PI) / 180) },
})
document.body.dataset.ready = 'yes'

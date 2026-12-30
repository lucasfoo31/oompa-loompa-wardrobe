import { Component, type ReactNode, Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import type { Figure, WornItem } from '../../body/order'
import { prepareBody } from '../../body/ready'
import type { Problem } from '../../body/WornView'
import type { Backend } from '../../data/backend'
import { loadPhoto, useBackend, useOnline, useShapes } from '../../data/hooks'
import { CLOTHES } from '../../domain/fit'
import { PROFILE_NAMES, describeItem } from '../../domain/names'
import { outfitName } from '../../domain/outfitFilters'
import type { Item, Outfit, ProfileId } from '../../domain/types'
import { ItemPicture } from '../closet/ItemGrid'
import { basic, basicsFor, isBasic } from './basics'

// The 3D code is large, so it loads only when someone looks at the model.
const loadView = () => import('../../body/WornView')
const WornView = lazy(loadView)

export const canWear = (item: Item) => item.type !== null && CLOTHES.includes(item.type) && item.imagePath !== null

type Piece = { item: Item; open: number }
type Loaded = { same: string; who: ProfileId; worn: WornItem[]; missing: Item[] }

/** Reads the photos of all pieces. One that cannot be read is left out and reported, so the rest still shows. */
async function load(backend: Backend, pieces: Piece[]): Promise<Pick<Loaded, 'worn' | 'missing'>> {
  const missing: Item[] = []
  const worn = await Promise.all(pieces.map(async ({ item, open }): Promise<WornItem | null> => {
    try {
      const back = item.backPhoto && await loadPhoto(backend, item.backPhoto.imagePath).catch(() => null)
      return {
        // Only the real closet keeps figures and bodies on the phone. Without a path there is no name to keep them under.
        item: backend.persistent ? item : { ...item, imagePath: null },
        image: await loadPhoto(backend, item.imagePath!), back: back ?? undefined, open,
        clean: item.clean && (!back || !!item.backPhoto?.clean),
      }
    } catch {
      missing.push(item)
      return null
    }
  }))
  return { worn: worn.filter((w) => w !== null), missing }
}

/** Shows what is inside, or `instead` when the 3D code cannot be loaded. */
class OrElse extends Component<{ instead: ReactNode; children: ReactNode }, { broken: boolean }> {
  state = { broken: false }
  static getDerivedStateFromError = () => ({ broken: true })
  render() { return this.state.broken ? this.props.instead : this.props.children }
}

const IDLE = 4000 // milliseconds; by then the closet is on screen

const Busy = () => <div className="worn-wait"><p role="status">Dressing the model…</p></div>

/** One person wearing clothes, with a switch for who that is. */
function Model({ id, pieces, others = [], owner, label, alone, flat }: {
  /** Which item or outfit this is. Another one starts with its own owner again. */
  id: string
  pieces: Piece[]
  /** What belongs to it but is never worn, like a bag. */
  others?: Item[]
  owner: ProfileId; label: string
  /** True for a single item, which gets plain basics to go with it. */
  alone: boolean
  /** The usual picture, shown when the model cannot wear this. */
  flat: ReactNode
}) {
  const backend = useBackend()
  const online = useOnline()
  const { shapes, waiting } = useShapes()
  const [chosen, setChosen] = useState<{ id: string; who: ProfileId } | null>(null)
  const who = chosen?.id === id ? chosen.who : owner
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [refused, setRefused] = useState<{ by: string; ids: string[] }>({ by: '', ids: [] })
  /** True once this phone has said that it cannot draw in 3D, for whoever and whatever it is asked. */
  const [without3D, setWithout3D] = useState(false)
  /** Goes up with every new try. Each has its own copy of the 3D code, because a failed load is remembered. */
  const [tries, setTries] = useState(0)
  const View = useMemo(() => (tries ? lazy(loadView) : WornView), [tries])

  const same = JSON.stringify([who, tries, pieces.map(({ item, open }) => [item.id, item.imagePath, item.backPhoto?.imagePath, item.type, item.color, item.owner, item.cut, item.clean, item.photoIsShop, alone && !!item.zip, open])])
  // A garment's size comes from its owner, so the sizes of both may matter.
  const build = JSON.stringify([who, ...pieces.map((p) => p.item.owner)].map((p) => shapes[p]))
  useEffect(() => {
    let current = true
    const basics = alone && pieces[0] ? basicsFor(pieces[0].item.type!, !!pieces[0].item.zip) : []
    Promise.all([load(backend, pieces), Promise.all(basics.map((name) => basic(name, who).catch(() => null)))]).then(([{ worn, missing }, plain]) => {
      if (current) setLoaded({ same, who, worn: [...worn, ...plain.filter((p) => p !== null)], missing })
    })
    return () => void (current = false)
    // `same` says everything about the pieces that matters here.
  }, [backend, same])

  const isNow = loaded?.same === same, missing = isNow ? loaded.missing : []
  const wasOnline = useRef(online)
  useEffect(() => {
    if (online && !wasOnline.current && missing.length) setTries((n) => n + 1)
    wasOnline.current = online
  })

  const figures = useMemo((): Figure[] => (loaded ? [{ profile: loaded.who, clothes: loaded.worn }] : []), [loaded])
  // An answer is about the clothes it was asked for, not about those chosen meanwhile.
  const asked = loaded && loaded.same + build, no = asked && refused.by === asked ? refused.ids : []
  function onProblem(p: Problem) {
    if (p.kind === 'not-supported') setWithout3D(true)
    if (p.kind === 'cannot-dress') setRefused({ by: asked!, ids: p.itemIds.filter((i) => !isBasic(i)) })
  }
  const left = isNow ? loaded.worn.filter((w) => !isBasic(w.item.id) && !no.includes(w.item.id)) : []
  const lost = without3D || (isNow && !left.length), offline = !without3D && lost && missing.length === pieces.length
  const isMissing = (i: Item) => missing.some((m) => m.id === i.id), apart = [...others, ...pieces.map((p) => p.item).filter((i) => isMissing(i) || (isNow && no.includes(i.id)))]
  const retry = () => setTries((n) => n + 1)
  const again = (
    <div className="worn-trouble">
      <p role="alert">{alone ? 'The photo' : 'The clothes'} could not be loaded. Check your connection.</p>
      <button onClick={retry}>Try again</button>
    </div>
  )
  return (
    <>
      <div className="worn">
        {lost ? <>
          {flat}
          {offline ? again : <p className="hint">{alone
            ? 'This one can\'t be shown on the model. A photo where it lies flat and straight works best.'
            : 'This outfit can\'t be shown on the model.'}</p>}
        </> : (
          <OrElse key={tries} instead={<>{flat}{again}</>}>
            {/* The drawing stays while other clothes load, so it never has to start again, but nobody sees it under the wrong name. */}
            {loaded && !waiting && (
              <div className={isNow ? undefined : 'worn-hidden'} aria-hidden={!isNow}>
                <Suspense fallback={<Busy />}><View figures={figures} shapes={shapes} label={`${label} on ${PROFILE_NAMES[who]}`} quiet onProblem={onProblem} /></Suspense>
              </div>
            )}
            {(!isNow || waiting) && <Busy />}
          </OrElse>
        )}
        <div className="chips center" role="group" aria-label="Who wears it">
          {(['loompa', 'oompa'] as const).map((p) => (
            <button key={p} className="chip" aria-pressed={who === p} onClick={() => setChosen({ id, who: p })}>On {PROFILE_NAMES[p]}</button>
          ))}
        </div>
      </div>
      {!alone && !lost && apart.length > 0 && (
        <div className="worn-rest">
          <p className="hint">Not shown on the model</p>
          <ul>{apart.map((item) => <li key={item.id}><span className="tile small"><ItemPicture path={item.thumbPath} alt={describeItem(item)} /></span></li>)}</ul>
          {missing.length > 0 && <><p className="hint">{missing.length > 1 ? 'Some photos' : 'One photo'} could not be loaded.</p><button className="quiet" onClick={retry}>Try again</button></>}
        </div>
      )}
    </>
  )
}

/** Makes the bare body of the person whose closet is open while the app is idle, so their first look is quicker. */
export function useBodyAhead(who: ProfileId) {
  const backend = useBackend()
  const { shapes, waiting } = useShapes()
  const shape = shapes[who]
  useEffect(() => {
    if (waiting || !backend.persistent) return
    const timer = setTimeout(() => void prepareBody(who, shape), IDLE)
    return () => clearTimeout(timer)
  }, [backend, who, shape, waiting])
}

/** One item on the model, together with plain basics. */
export function WornItemView({ item }: { item: Item }) {
  return (
    <Model id={item.id} pieces={[{ item, open: 0 }]} owner={item.owner} label={describeItem(item)} alone
      flat={<div className="gallery"><figure><ItemPicture path={item.imagePath} alt={describeItem(item)} /></figure></div>} />
  )
}

/** A whole outfit on the model. What cannot be worn there is shown beneath it. */
export function WornOutfit({ outfit, items, flat }: { outfit: Outfit; items: Item[]; flat: ReactNode }) {
  const layers = [...outfit.layers].sort((a, b) => a.z - b.z)
  const all = layers.flatMap((l) => { const item = items.find((i) => i.id === l.itemId); return item ? [{ item, open: l.open }] : [] })
  const pieces = all.filter(({ item }) => canWear(item))
  if (!pieces.length) return <>{flat}<p className="hint worn-note">Nothing in this outfit can be worn by the model yet.</p></>
  return <Model id={outfit.id} pieces={pieces} others={all.map((p) => p.item).filter((i) => !canWear(i))} owner={outfit.owner} label={outfitName(outfit)} alone={false} flat={flat} />
}

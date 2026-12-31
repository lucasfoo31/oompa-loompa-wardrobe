import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { HashRouter, Link, Route, Routes, useLocation } from 'react-router-dom'
import { forgetFigures } from './body/ready'
import type { Backend } from './data/backend'
import { BackendProvider, forgetPhotos, useBackend, useItems, useOnline } from './data/hooks'
import { forgetLists } from './data/offline'
import { PROFILE_NAMES } from './domain/names'
import { Login } from './features/auth/Login'
import { CalendarPage } from './features/calendar/CalendarPage'
import { DayChanges, useDays } from './features/calendar/DayChanges'
import { CanvasPage } from './features/canvas/CanvasBuilder'
import { forgetDrafts, hasAnyDraft } from './features/canvas/draft'
import { CheckTray, Closet } from './features/closet/Closet'
import { type BodyView, Gallery, GalleryFilters } from './features/gallery/Gallery'
import { ProfileProvider, useProfile } from './features/profile/ProfileContext'
import { SwipePage } from './features/swipe/SwipeBuilder'
import { Trash } from './features/trash/Trash'
import { useTidyPhone } from './features/tryon/useTidyPhone'
import { WornOutfit, useBodyAhead } from './features/worn/Worn'
import { queueDeps } from './processing/photo'
import { createQueue } from './processing/queue'
import type { Recognize } from './recognize/recognizer'
import { SayProvider } from './ui/Say'
import { Sheet } from './ui/Sheet'

const newQueries = () => new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } })

export function App({ backend, processing = true, recognize, demo = false, queries: given }: {
  backend: Backend; processing?: boolean; recognize?: Recognize; demo?: boolean; queries?: QueryClient
}) {
  const [loggedIn, setLoggedIn] = useState<boolean | null>(null)
  const queries = useMemo(() => given ?? newQueries(), [given])
  /** Shows the login page and removes the closet from this phone. Unfinished outfits exist nowhere else, so they stay. */
  const leave = useCallback(() => {
    setLoggedIn(false)
    queries.clear()
    if (backend.persistent) {
      forgetLists()
      // The screens close first. Nobody waits for this: if the phone is slow, the login page tries again next time.
      setTimeout(() => void forgetFigures())
    }
    forgetPhotos(backend).catch((error) => console.warn('Could not remove the saved photos', error))
  }, [backend, queries])
  useEffect(() => {
    backend.isLoggedIn().then((yes) => (yes ? setLoggedIn(true) : leave()), () => setLoggedIn(false))
  }, [backend, leave])

  const [finishing, setFinishing] = useState(false)
  const finishPhotos = useMemo(
    () => (processing ? createQueue(queueDeps(backend, () => void queries.invalidateQueries({ queryKey: ['items'] }), recognize)) : async () => {}),
    [backend, processing, recognize, queries],
  )
  const refresh = useCallback(() => {
    if (!navigator.onLine) return
    setFinishing(true)
    finishPhotos().catch((error) => console.warn('Could not finish new photos', error)).finally(() => setFinishing(false))
  }, [finishPhotos])
  useEffect(() => {
    if (!loggedIn) return
    refresh()
    const onShow = () => document.visibilityState === 'visible' && refresh()
    const onReconnect = () => {
      void queries.invalidateQueries()
      refresh()
    }
    document.addEventListener('visibilitychange', onShow)
    addEventListener('online', onReconnect)
    const stopWatching = backend.watchLogin?.((stillIn) => (stillIn ? onReconnect() : leave()))
    return () => {
      document.removeEventListener('visibilitychange', onShow)
      removeEventListener('online', onReconnect)
      stopWatching?.()
    }
  }, [loggedIn, refresh, backend, queries, leave])

  async function logOut() {
    await backend.logOut()
    leave()
    forgetDrafts(backend)
  }

  if (loggedIn === null) return null
  return (
    <BackendProvider value={backend}>
      <QueryClientProvider client={queries}>
        {loggedIn ? (
          <ProfileProvider>
            <HashRouter>
              <SayProvider><DayChanges><GalleryFilters><Shell demo={demo} onLogOut={logOut}>
                <Routes>
                  <Route path="/check" element={<CheckTray onRetry={refresh} />} />
                  <Route path="/trash" element={<Trash />} />
                  <Route path="/outfits/:id?" element={<Gallery bodyView={bodyView} />} />
                  <Route path="/calendar/:tab?" element={<CalendarPage />} />
                  <Route path="/create" element={<SwipePage />} />
                  <Route path="/canvas/:id?" element={<CanvasPage />} />
                  <Route path="*" element={<Closet onAdded={refresh} finishing={finishing && !!recognize} />} />
                </Routes>
              </Shell></GalleryFilters></DayChanges></SayProvider>
            </HashRouter>
          </ProfileProvider>
        ) : <Login onDone={() => setLoggedIn(true)} />}
      </QueryClientProvider>
    </BackendProvider>
  )
}

const bodyView: BodyView = (outfit, items, flat) => <WornOutfit outfit={outfit} items={items} flat={flat} />

function Shell({ children, demo, onLogOut }: { children: React.ReactNode; demo: boolean; onLogOut: () => void }) {
  const { active, defaultProfile, switchTo, setDefault } = useProfile()
  const backend = useBackend()
  const [leaving, setLeaving] = useState(false)
  const isSaving = useDays().saving.size > 0
  const online = useOnline()
  const { data: items, error } = useItems()
  const noAccess = error?.name === 'NoAccessError'
  const other = active === 'oompa' ? 'loompa' : 'oompa'
  const page = useLocation().pathname.split('/')[1]
  // The canvas fills the screen, like an item page.
  const isCanvas = page === 'canvas'
  useBodyAhead(active)
  useTidyPhone()
  useEffect(() => void (document.documentElement.scrollTop = 0), [page])
  return (
    <div className={isCanvas ? 'app whole' : 'app'}>
      {!isCanvas && <header className="top">
        <p className="brand">Oompa Loompa Wardrobe</p>
        <button className="who" aria-label={`Switch to ${PROFILE_NAMES[other]}`} onClick={() => switchTo(other)}>{PROFILE_NAMES[active]}</button>
      </header>}
      {demo && <p className="notice" role="status">Demo closet with made-up clothes. Nothing here is saved.</p>}
      {!online && <p className="notice" role="status">You're offline. You can browse, but not save.</p>}
      {noAccess && (
        <p className="notice" role="alert">
          This account has no access. Log out, then log in with the login you share. If you made a new login, look for "If you make a new login" in the README.
        </p>
      )}
      {(!noAccess || items) && <main>{children}</main>}
      {!isCanvas && <footer>
        {active !== defaultProfile && (
          <button className="quiet" onClick={() => setDefault(active)}>Make {PROFILE_NAMES[active]} the default on this phone</button>
        )}
        <button className="quiet" onClick={() => (isSaving || hasAnyDraft(backend) ? setLeaving(true) : onLogOut())}>Log out</button>
      </footer>}
      {!isCanvas && <BottomBar page={page} />}
      {leaving && (
        <Sheet title="Log out?" onClose={() => setLeaving(false)}>
          {hasAnyDraft(backend) && <p>You have an unfinished outfit. Logging out deletes it.</p>}
          {isSaving && <p>The calendar is still being saved. Wait a moment, or your last change is lost.</p>}
          <div className="actions">
            <button onClick={() => setLeaving(false)}>Stay</button>
            <button className="danger" onClick={onLogOut}>Log out</button>
          </div>
        </Sheet>
      )}
    </div>
  )
}

const PAGES = [{ name: 'Closet', at: '' }, { name: 'Create', at: 'create' }, { name: 'Outfits', at: 'outfits' }, { name: 'Calendar', at: 'calendar' }]

function BottomBar({ page }: { page: string }) {
  const current = PAGES.some((p) => p.at === page) ? page : '' // Check these and Recently deleted belong to the closet
  return (
    <nav className="bar">
      {PAGES.map(({ name, at }) => <Link key={at} to={`/${at}`} aria-current={at === current ? 'page' : undefined}>{name}</Link>)}
    </nav>
  )
}

import { Download, RefreshCw } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { AuthFrame } from './components/AuthFrame'
import { Crash } from './components/Crash'
import { TITLES } from './components/FeatureHub'
import { MiniVoice, Sidebar } from './components/Nav'
import { Sheet } from './components/Sheet'
import { Loading } from './components/Ui'
import { Tour } from './components/Tour'
import './styles/discover.css'
import { registerPush, syncReminders } from './lib/notify'
import { read, write } from './lib/storage'
import { openDownload, useUpdates } from './lib/updates'
import { partsOf, tourOf } from './lib/tours'
import { useVoice, VoiceProvider } from './lib/voice'
import { Chat } from './screens/Chat'
import { Home } from './screens/Home'
import { Language } from './screens/Language'
import { Login } from './screens/Login'
import { Splash } from './screens/Splash'
import { Voice } from './screens/Voice'
import { useApp, type Route } from './state'

const Arrival = lazy(() => import('./screens/Arrival').then((module) => ({ default: module.Arrival })))
const Call = lazy(() => import('./screens/Call').then((module) => ({ default: module.Call })))
const Playground = lazy(() => import('./screens/Playground'))
/** Each area loads on its own, so the app opens fast; the rest is fetched while the farmer reads the first screen. */
const areas = {
  market: () => import('./screens/Market'), farm: () => import('./screens/Farm'), crops: () => import('./screens/Crops'), books: () => import('./screens/Books'), weather: () => import('./screens/Weather'),
  doctor: () => import('./screens/Doctor'), schemes: () => import('./screens/Schemes'), exchange: () => import('./screens/Exchange'), more: () => import('./screens/More'), tools: () => import('./screens/Tools'),
  trade: () => import('./screens/life/Trade'), fields: () => import('./screens/life/Land'),
}
const screen = <K extends string>(load: () => Promise<Record<K, React.ComponentType>>, name: K) => lazy(() => load().then((module) => ({ default: module[name] })))
const SCREENS: Record<Route, React.ComponentType> = {
  home: Home, market: screen(areas.market, 'Market'), price: screen(areas.market, 'Price'), land: screen(areas.farm, 'Land'), mark: screen(areas.farm, 'Mark'), crops: screen(areas.crops, 'Crops'), calendar: screen(areas.crops, 'Calendar'),
  diary: screen(areas.books, 'Diary'), money: screen(areas.books, 'Money'), weather: screen(areas.weather, 'Weather'), doctor: screen(areas.doctor, 'Doctor'), schemes: screen(areas.schemes, 'Schemes'), forms: screen(areas.schemes, 'Forms'),
  exchange: screen(areas.exchange, 'Exchange'), alerts: screen(areas.more, 'Alerts'), tools: screen(areas.tools, 'Tools'), profile: screen(areas.more, 'Profile'), play: Playground,
  claim: screen(areas.fields, 'Claim'), bill: screen(areas.trade, 'Bill'), label: screen(areas.fields, 'Label'), health: screen(areas.fields, 'Health'), near: screen(areas.fields, 'Near'), truck: screen(areas.trade, 'Truck'), 
}

export function App() {
  const { token, profile } = useApp()
  const [splash, setSplash] = useState(true)
  const [picked, setPicked] = useState(() => read('km.language', null) !== null)
  const [arrived, setArrived] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setSplash(false), token ? 700 : 1500)
    return () => window.clearTimeout(timer)
  }, [token])
  const [entering, setEntering] = useState(false)
  useEffect(() => { if (token && profile && !profile.onboarded) setEntering(true) }, [token, profile])

  if (splash) return <div className="shell"><Splash /></div>
  if (!token || !profile) return <div className="frame"><AuthFrame>{picked ? <Login onBack={() => setPicked(false)} /> : <Language onNext={() => setPicked(true)} />}</AuthFrame></div>
  return <VoiceProvider>{entering && !arrived
    ? <Suspense fallback={<div className="shell"><Splash /></div>}><Arrival onDone={() => setArrived(true)} /><MiniVoice arriving /></Suspense>
    : <Shell welcome={arrived} />}</VoiceProvider>
}

/** The pages already explained. Before v29 only Home was, kept as `true`. */
const seenTours = (): string[] => { const kept = read<unknown>('km.toured', []); return Array.isArray(kept) ? kept : kept ? ['home'] : [] }

function Shell({ welcome }: { welcome: boolean }) {
  const { t, tr, place, overlay, message, takeBack, home, go, show, touring, setTouring } = useApp()
  const { active, begin, focus, phase } = useVoice()
  const page = overlay === 'chat' ? 'chat' : place.route
  const updates = useUpdates(active)
  const Screen = SCREENS[place.route] ?? Home
  const bare = place.route === 'mark'
  useEffect(() => { if (welcome) { show('voice'); begin() } }, [])

  const steps = useMemo(() => tourOf(page, t, page === 'price' ? t.marketTitle : TITLES[page as Route] ? t[TITLES[page as Route]!] : 'Kisan Mitra'), [page, t])
  useEffect(() => {
    // A page explains itself on the first visit, never in the middle of a talk.
    if (!home || overlay || active || !steps.length || seenTours().includes(page)) return
    const timer = window.setTimeout(() => setTouring(true), 1200)
    return () => window.clearTimeout(timer)
  }, [Boolean(home), overlay, active, page])
  const spot = focus.card === 'page' && phase === 'speaking' ? focus.part : -1
  useEffect(() => {
    const part = partsOf(page, t)[spot]
    const node = part && [...document.querySelectorAll<HTMLElement>(part.target)].find((item) => item.getClientRects().length)
    if (!node) return
    node.scrollIntoView({ block: node.offsetHeight > window.innerHeight * 0.4 ? 'start' : 'center', behavior: 'smooth' })
    node.classList.add('voice-point')
    return () => node.classList.remove('voice-point')
  }, [spot, page, t])
  const endTour = useCallback(() => {
    write('km.toured', [...new Set([...seenTours(), page])])
    setTouring(false)
  }, [page, setTouring])
  useEffect(() => { if (home) void syncReminders(home.tasks, { done: t.done, later: t.later, open: t.tapToOpen }, tr).catch(() => undefined) }, [home?.tasks, t, tr])
  useEffect(() => { void registerPush((screen) => go(screen as Route)).catch(() => undefined) }, [go])
  useEffect(() => {
    let live = true
    const timer = window.setTimeout(async () => { for (const load of Object.values(areas)) if (live) await load().catch(() => undefined) }, 4000)
    return () => { live = false; window.clearTimeout(timer) }
  }, [])

  return (
    <div className="shell farm-shell"><div className={`frame ${place.route === 'home' ? 'frame-landing' : ''}`}>
      {!bare && place.route !== 'home' && <Sidebar />}
      <div className="content"><Crash key={`${place.route}${place.crop ?? ''}${place.route === 'forms' ? place.view : ''}`}><Suspense fallback={<div className="page"><Loading /></div>}><Screen /></Suspense></Crash></div></div>
      {(active || place.route !== 'home') && <MiniVoice arriving={bare} />}
      {overlay === 'voice' && <Voice />}
      {overlay === 'call' && <Suspense fallback={null}><Call /></Suspense>}
      {overlay === 'chat' && <Chat />}
      {message && <div className="toast" role="status">{message}{takeBack && <button onClick={() => takeBack.run()}>{t.undo}</button>}</div>}
      {touring && (!overlay || overlay === 'chat') && steps.length > 0 && <Tour key={page} steps={steps} onDone={endTour} />}
      {updates.webReady && <div className="banner"><span className="grow">{t.updateReady}</span><button className="btn sm" onClick={() => window.location.reload()}><RefreshCw size={15} />{t.refresh}</button></div>}
      <Sheet open={Boolean(updates.apk)} onClose={() => updates.dismissApk?.()} label={t.updateApp}>{updates.apk && <><h2 className="subtitle">{t.updateApp}</h2><p className="body">{updates.apk.version}</p><button className="btn block" onClick={() => void openDownload(updates.apk!.url)}><Download size={18} />{t.download}</button></>}</Sheet>
    </div>
  )
}

import { Download, RefreshCw } from 'lucide-react'
import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { AuthFrame } from './components/AuthFrame'
import { MiniVoice, Sidebar } from './components/Nav'
import { Sheet } from './components/Sheet'
import { Tour } from './components/Tour'
import './styles/discover.css'
import { registerPush, syncReminders } from './lib/notify'
import { read, write } from './lib/storage'
import { openDownload, useUpdates } from './lib/updates'
import { useVoice, VoiceProvider } from './lib/voice'
import { Chat } from './screens/Chat'
import { Doctor } from './screens/Doctor'
import { Exchange } from './screens/Exchange'
import { Diary, Money } from './screens/Books'
import { Calendar, Crops } from './screens/Crops'
import { Land, Mark } from './screens/Farm'
import { Home } from './screens/Home'
import { Language } from './screens/Language'
import { Login } from './screens/Login'
import { Market, Price } from './screens/Market'
import { Alerts, Profile } from './screens/More'
import { Tools } from './screens/Tools'
import { Forms, Schemes } from './screens/Schemes'
import { Splash } from './screens/Splash'
import { Voice } from './screens/Voice'
import { Weather } from './screens/Weather'
import { useApp, type Route } from './state'

const Arrival = lazy(() => import('./screens/Arrival').then((module) => ({ default: module.Arrival })))
const Playground = lazy(() => import('./screens/Playground'))
const SCREENS: Record<Route, React.ComponentType> = {
  home: Home, market: Market, price: Price, land: Land, mark: Mark, crops: Crops, calendar: Calendar, diary: Diary, money: Money, weather: Weather,
  doctor: Doctor, schemes: Schemes, forms: Forms, exchange: Exchange, alerts: Alerts, tools: Tools, profile: Profile, play: Playground,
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

function Shell({ welcome }: { welcome: boolean }) {
  const { t, tr, place, overlay, message, home, go, show, touring, setTouring } = useApp()
  const { active, begin } = useVoice()
  const updates = useUpdates(active)
  const Screen = SCREENS[place.route] ?? Home
  const bare = place.route === 'mark'
  useEffect(() => { if (welcome) { show('voice'); begin() } }, [])

  useEffect(() => {
    if (home && !read('km.toured', false) && !overlay && place.route === 'home') {
      const timer = window.setTimeout(() => setTouring(true), 1600)
      return () => window.clearTimeout(timer)
    }
  }, [Boolean(home), overlay, place.route, setTouring])
  useEffect(() => { if (home) void syncReminders(home.tasks, { done: t.done, later: t.later, open: t.tapToOpen }, tr).catch(() => undefined) }, [home?.tasks, t, tr])
  useEffect(() => { void registerPush((screen) => go(screen as Route)).catch(() => undefined) }, [go])
  const steps = useMemo(() => ([['talk', 'tourTalk'], ['type', 'tourType'], ['ahead', 'tourAhead'], ['farm', 'tourFarm']] as const)
    .map(([target, name]) => ({ target, title: t[name], body: t[`${name}Body`] })), [t])

  return (
    <div className="shell farm-shell"><div className={`frame ${place.route === 'home' ? 'frame-landing' : ''}`}>
      {!bare && place.route !== 'home' && <Sidebar />}
      <div className="content"><Suspense fallback={null}><Screen key={`${place.route}${place.crop ?? ''}${place.route === 'forms' ? place.view : ''}`} /></Suspense></div></div>
      {(active || place.route !== 'home') && <MiniVoice arriving={bare} />}
      {overlay === 'voice' && <Voice />}
      {overlay === 'chat' && <Chat />}
      {message && <div className="toast" role="status">{message}</div>}
      {touring && !overlay && place.route === 'home' && <Tour steps={steps} onDone={() => { write('km.toured', true); setTouring(false) }} />}
      {updates.webReady && <div className="banner"><span className="grow">{t.updateReady}</span><button className="btn sm" onClick={() => window.location.reload()}><RefreshCw size={15} />{t.refresh}</button></div>}
      <Sheet open={Boolean(updates.apk)} onClose={() => updates.dismissApk?.()} label={t.updateApp}>{updates.apk && <><h2 className="subtitle">{t.updateApp}</h2><p className="body">{updates.apk.version}</p><button className="btn block" onClick={() => void openDownload(updates.apk!.url)}><Download size={18} />{t.download}</button></>}</Sheet>
    </div>
  )
}

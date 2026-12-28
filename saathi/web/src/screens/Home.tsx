import { ArrowRight, AudioLines, CloudSun, MapPinned, PencilLine, UserRound } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Wordmark } from '../components/Brand'
import { DayAhead } from '../components/DayAhead'
import { Farm3D, plotOf } from '../components/Farm3D'
import { FEATURES, GROUPS } from '../components/FeatureHub'
import { dayMoves, useMoves } from '../components/friends'
import { Orb } from '../components/Orb'
import { api } from '../lib/api'
import { clock, dayText, rupee, todayIso } from '../lib/format'
import { haptic } from '../lib/haptics'
import type { Task } from '../lib/types'
import { useVoice } from '../lib/voice'
import { fmt, useApp } from '../state'

export function TaskRow({ task }: { task: Task }) {
  const { t, tr, language, cropName, refresh, toast } = useApp()
  const [gone, setGone] = useState(false)
  const today = todayIso()
  const step = async (name: 'done' | 'later') => {
    haptic.success()
    setGone(true)
    await api.post(`/tasks/${task.id}/${name}`).then(refresh).catch(() => { setGone(false); toast(t.tryAgain) })
  }
  return <div className={`task ${gone ? 'gone' : ''}`}>
    <button className="tick" aria-label={fmt(t.markDone, { title: tr(task.title) })} onClick={() => void step('done')} />
    <span className="grow"><b>{tr(task.title)}</b><small className={task.day < today ? 'late' : ''}>{[task.day === today ? t.today : dayText(task.day, language), task.time && clock(task.time, language), task.crop && cropName(task.crop)].filter(Boolean).join(' · ')}</small></span>
    {task.day <= today && <button className="link" onClick={() => void step('later')}>{t.tomorrow}</button>}
  </div>
}

const TOOLS = FEATURES.filter(([id]) => ['market', 'doctor', 'schemes', 'exchange', 'crops', 'money', 'forms', 'tools'].includes(id))
const MORE = GROUPS.map(([title, ids]) => ({ title, rows: FEATURES.filter(([id]) => (ids as readonly string[]).includes(id) && !TOOLS.some(([one]) => one === id) && !['weather', 'calendar', 'profile'].includes(id)) }))

export function Home() {
  const { t, tr, home, profile, go, show, cropName, crops } = useApp()
  const { begin, active } = useVoice()
  const hour = new Date().getHours()
  const field = home?.fields[0]
  const growing = home?.crops[0]
  const info = crops.find((crop) => crop.id === growing?.crop)
  const today = todayIso()
  const due = (home?.tasks ?? []).filter((task) => task.day <= today)
  const sky = home?.weather
  const move = useMoves(dayMoves(hour, sky?.now.sky))
  const warning = sky?.warnings[0]
  const hit = home?.hits[0]
  const name = profile?.name?.split(' ')[0]
  const [heavy, setHeavy] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setHeavy(true), 250)
    return () => window.clearTimeout(timer)
  }, [])
  const next = (text: string, note: string, open: () => void) => <button className="home-next" type="button" onClick={open}><span>{text}</span><span>{note}</span><ArrowRight size={17} /></button>

  return (
    <main className="page home-choice">
      <div className="topbar">
        <span className="home-top"><Wordmark /></span>
        <span className="grow" />
        <button className="icon-btn" onClick={() => go('weather')} aria-label={t.weather}><CloudSun size={21} /></button>
        <DayAhead />
        <button className="icon-btn" onClick={() => go('profile')} aria-label={t.profile}><UserRound size={21} /></button>
      </div>
      <h1 className="display home-greeting">{name ? fmt(t.hello, { name }) : t.helloAnon}</h1>
      {warning ? next(t[`warn_${warning.kind}` as 'warn_heat'], '', () => go('weather'))
        : hit ? next(fmt(t.priceReached, { crop: cropName(hit.alert?.crop ?? hit.crop), price: rupee(hit.quote.modal) }), '', () => go('alerts'))
          : due.length > 0 && next(tr(due[0].title), due.length > 1 ? `+${due.length - 1}` : t.today, () => go('calendar'))}
      <div className="home-grid home-choices-grid">
        <div className="stack">
          <button className="card meadow tap home-voice-choice" onClick={() => { show('voice'); if (!active) begin() }} data-tour="talk">
            <div className="row">
              <div className="grow">
                <div className="title" style={{ marginTop: 10 }}>{t.talkToMitra}</div>
                <span className="row strong" style={{ gap: 8, marginTop: 12, fontSize: 14 }}><AudioLines size={18} /> {t.startConversation}</span>
              </div>
              <div className="orb-stage"><Orb size={112} move={move} /></div>
            </div>
          </button>
          <button className="card tap row" onClick={() => show('chat')} data-tour="type"><PencilLine size={20} /><div className="grow"><div className="strong">{t.preferType}</div></div><ArrowRight size={20} /></button>
          <button className="card tap home-farm" onClick={() => go(field ? 'land' : 'mark')} data-tour="farm">
            {field && heavy ? <Farm3D still label={t.farm3d} plan={{ points: field.points, heights: field.height, soil: field.soil?.texture, plots: plotOf(info, growing ? growing.age / growing.days : 0.5), sky: sky?.now.sky, hour }} /> : <span className="farm3d" />}
            <span className="home-farm-name"><MapPinned size={18} /><span className="grow"><b>{field ? tr(field.name) : t.addLand}</b><small>{field ? [fmt(t.acres, { n: field.acres }), growing && `${cropName(growing.crop)} ${fmt(t.dayN, { n: Math.max(0, growing.age) })}`].filter(Boolean).join(' · ') : t.addLandNote}</small></span><ArrowRight size={18} /></span>
          </button>
          <nav className="home-tools" aria-label={t.featureTitle}>{TOOLS.map(([id, Icon, title]) => <button type="button" key={id} onClick={() => go(id)}><span><Icon size={21} aria-hidden /></span>{t[title]}</button>)}</nav>
          {MORE.map(({ title, rows }) => <nav key={title} className="home-more" aria-label={t[title]}><h2 className="subtitle">{t[title]}</h2><div>{rows.map(([id, Icon, name, note]) => <button type="button" key={id} onClick={() => go(id)}><span><Icon size={20} aria-hidden /></span><b>{t[name]}</b><small>{t[note]}</small></button>)}</div></nav>)}
        </div>
      </div>
    </main>
  )
}

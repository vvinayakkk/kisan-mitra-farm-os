import { CalendarPlus, Clock3, Pause, Play, RotateCcw } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Glyph } from '../components/Glyph'
import { Tabs } from '../components/Kit'
import { Empty, Loading, Page, ReadAloud, Source } from '../components/Ui'
import { useData } from '../lib/api'
import { clock, dayLong, dayText, hourOf, todayIso, weekday } from '../lib/format'
import type { Sky } from '../lib/types'
import { fmt, useApp } from '../state'
import '../styles/sky.css'
import { Planner } from './weather/Planner'
import { RainLand } from './weather/RainLand'
import { Ribbon } from './weather/Ribbon'
import { Scene } from './weather/Scene'
import { hourAt, momentAt, noonOf, type Plan } from './weather/sky'
import { Week } from './weather/Week'
import { Added, useWork } from './weather/work'

type FullSky = Sky & { sunrise?: string; sunset?: string; work?: Plan; soil_temp?: number }
type Tab = 'work' | 'week' | 'water'
const share = (time: string | undefined, usual: number) => (time ? Number(time.slice(0, 2)) + Number(time.slice(3, 5)) / 60 : usual)

export function Weather() {
  const { t, home, profile, go } = useApp()
  const { data, error } = useData<FullSky>(profile?.lat ? '/weather' : null)
  const sky = data ?? (home?.weather as FullSky | null)
  if (!sky?.hours?.length) return <Page title={t.weather}>{!profile?.lat ? <Empty art={'pin'} text={t.needPlace}><button className="btn" onClick={() => go('mark')}>{t.addLand}</button></Empty> : error ? <Empty art={'cloud'} text={t.noNetwork} /> : <Loading rows={6} />}</Page>
  return <Skies sky={sky} />
}

function Skies({ sky }: { sky: FullSky }) {
  const { t, language, profile, place, home } = useApp()
  const work = useWork()
  const [at, setAt] = useState<number | null>(0)
  const [far, setFar] = useState(0)
  const [used, setUsed] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [tab, setTab] = useState<Tab>('work')
  useEffect(() => { if (place.view === 'work' || place.view === 'water' || place.view === 'week') setTab(place.view) }, [place.view])
  const last = sky.hours.length - 1
  const move = (next: number) => { setUsed(true); setAt(Math.min(last, Math.max(0, next))) }
  useEffect(() => {
    if (!playing) return
    const timer = window.setInterval(() => setAt((old) => { const next = (old ?? 0) + 0.12; if (next >= Math.min(last, 48)) { setPlaying(false); return 0 } return next }), 50)
    return () => window.clearInterval(timer)
  }, [playing, last])
  const live = at === 0
  const shown = at === null ? noonOf(sky.days[far]) : live ? { ...momentAt(sky.hours, 0), temp: sky.now.temp, wind: sky.now.wind, humidity: sky.now.humidity, sky: sky.now.sky } : momentAt(sky.hours, at)
  const hour = sky.hours[Math.round(at ?? 0)]
  const day = hour.time.slice(0, 10)
  const title = at === null ? dayLong(sky.days[far].day, language) : live ? `${t.now} · ${[profile?.village, profile?.district].filter(Boolean).join(', ')}` : `${day === todayIso() ? t.today : weekday(day, language)}, ${hourOf(hour.time, language)}`
  const change = Math.round(shown.temp - sky.now.temp)
  const note = live || at === null ? '' : change ? fmt(change > 0 ? t.wx_warmer : t.wx_cooler, { n: Math.abs(change) }) : t.wx_same
  const showDay = (index: number) => {
    const noon = sky.hours.findIndex((row) => row.time.startsWith(sky.days[index].day) && hourAt(row.time) >= 12)
    setPlaying(false); setUsed(true); setFar(index); setAt(noon >= 0 ? noon : index ? null : 0); window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const summary = useMemo(() => {
    const wet = sky.days.find((row) => row.chance >= 60 || row.rain >= 5)
    const spray = sky.spray[0]
    return [fmt(t.wx_say_now, { temp: Math.round(sky.now.temp), sky: t[`sky_${sky.now.sky}` as 'sky_clear'] }), sky.days[0] && fmt(t.wx_say_day, { max: Math.round(sky.days[0].max), min: Math.round(sky.days[0].min) }),
      wet ? fmt(t.wx_say_rain, { day: dayLong(wet.day, language), mm: Math.round(wet.rain) }) : t.wx_say_dry, spray ? fmt(t.wx_say_spray, { day: weekday(spray.from.slice(0, 10), language), from: hourOf(spray.from, language), to: hourOf(spray.to, language) }) : t.sprayNone, home?.water ? t[`water_${home.water.level}`] : ''].filter(Boolean).join(' ')
  }, [sky, t, language, home?.water])
  return (
    <Page title={t.weather} className="wx" action={<ReadAloud text={summary} />}>
      <Scene now={shown} rise={share(sky.sunrise, 6.2)} set={share(sky.sunset, 18.4)} title={title} note={note} used={used} onTurn={(hours) => { setPlaying(false); move((at ?? 0) + hours) }}>
        <div className="wx-tools"><button type="button" aria-label={playing ? t.wx_pause : t.wx_play} onClick={() => { setUsed(true); if (at === null) setAt(0); setPlaying(!playing) }}>{playing ? <Pause size={18} /> : <Play size={18} />}</button>{at !== 0 && !playing && <button type="button" aria-label={t.wx_now} onClick={() => setAt(0)}><RotateCcw size={18} /></button>}</div>
      </Scene>
      <Ribbon hours={sky.hours} at={at} onChange={(next) => { setPlaying(false); move(next) }} />
      <p className="wx-sun"><Clock3 size={14} />{sky.sunrise && fmt(t.wx_sunrise, { time: clock(sky.sunrise, language) })} · {sky.sunset && fmt(t.wx_sunset, { time: clock(sky.sunset, language) })}</p>
      {sky.warnings.map((item) => <div className="wx-warn" key={item.kind + item.day}><Glyph of={'warning'} /><span className="grow"><b>{t[`warn_${item.kind}` as 'warn_heat']} · {fmt(t[`wx_warn_value_${item.kind}` as 'wx_warn_value_heat'], { n: item.value })}</b><small>{dayText(item.day, language)} · {t[`wx_do_${item.kind}` as 'wx_do_heat']}</small></span>
        <button type="button" className="icon-btn soft" aria-label={`${t.wx_do_add}: ${t[`wx_do_${item.kind}` as 'wx_do_heat']}`} disabled={work.busy} onClick={() => void work.add([{ title: t[`wx_do_${item.kind}` as 'wx_do_heat'], day: item.day }])}><CalendarPlus size={18} /></button></div>)}
      <Added work={work} />
      <div className="wx-tabs"><Tabs<Tab> label={t.weather} value={tab} onChange={setTab} options={[['work', t.wx_tab_work], ['week', t.wx_tab_week], ['water', t.wx_tab_water]]} /></div>
      {tab === 'work' && (sky.work ? <Planner sky={sky} plan={sky.work} crop={home?.crops[0]?.crop} /> : <Loading rows={4} />)}
      {tab === 'week' && <Week sky={sky} onShow={showDay} />}
      {tab === 'water' && <RainLand sky={sky} />}
      <Source name={sky.source.name} url={sky.source.url} asOf={sky.as_of} />
    </Page>
  )
}

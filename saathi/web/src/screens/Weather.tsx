import { Glyph } from '../components/Glyph'
import { TempLine } from '../components/Charts'
import { SprayStrip } from '../components/Cards'
import { Empty, Loading, Page, Section, Source } from '../components/Ui'
import { useData } from '../lib/api'
import { skyArt } from '../lib/art'
import { dayText, hourOf, todayIso, weekday } from '../lib/format'
import type { Sky } from '../lib/types'
import { fmt, useApp } from '../state'

export function Weather() {
  const { t, home, language, profile, go } = useApp()
  const { data, error } = useData<Sky & { sunrise?: string; sunset?: string }>(profile?.lat ? '/weather' : null)
  const sky = data ?? home?.weather
  if (!sky) return <Page title={t.weather}>{!profile?.lat ? <Empty art={'pin'} text={t.needPlace}><button className="btn" onClick={() => go('mark')}>{t.addLand}</button></Empty> : error ? <Empty art={'cloud'} text={t.noNetwork} /> : <Loading rows={6} />}</Page>
  const water = home?.water
  return (
    <Page title={t.weather}>
      <div className={`sky-hero ${sky.now.sky}`}><div><small>{[profile?.village, profile?.district].filter(Boolean).join(', ')}</small><b>{Math.round(sky.now.temp)}°</b><span>{t[`sky_${sky.now.sky}` as 'sky_clear']}</span></div><Glyph of={skyArt(sky.now.sky, new Date().getHours())} size={120} /><ul><li>{t.wind} <b>{Math.round(sky.now.wind)} km/h</b></li><li>{t.humidity} <b>{sky.now.humidity}%</b></li><li>{t.rainToday} <b>{sky.days[0]?.rain ?? 0} mm</b></li></ul></div>
      {sky.warnings.map((item) => <div className="warn" key={item.kind + item.day}><Glyph of={'warning'} /><span><b>{t[`warn_${item.kind}` as 'warn_heat']}</b><small>{dayText(item.day, language)} · {t.warnNote}</small></span></div>)}
      <Section title={t.nextHours}><div className="hours">{sky.hours.slice(0, 24).map((hour) => <div key={hour.time}><small>{hourOf(hour.time, language)}</small><Glyph of={skyArt(hour.sky, Number(hour.time.slice(11, 13)))} /><b>{Math.round(hour.temp)}°</b><small className="rainy">{hour.chance >= 20 ? `${hour.chance}%` : ''}</small></div>)}</div></Section>
      <Section title={t.sevenDays}><div className="card"><TempLine days={sky.days.slice(0, 7)} language={language} /><div className="days seven">{sky.days.slice(0, 7).map((day) => <div key={day.day}><small>{day.day === todayIso() ? t.today : weekday(day.day, language)}</small><Glyph of={skyArt(day.sky)} size={44} /><b>{Math.round(day.max)}°</b><small>{Math.round(day.min)}°</small><small className="rainy">{day.rain >= 0.5 ? `${Math.round(day.rain * 10) / 10}` : ''}</small></div>)}</div></div></Section>
      <Section title={t.sprayTitle}><div className="card"><div className="fc-head"><Glyph of={'spray'} /><div className="grow"><b>{sky.spray.length ? t.sprayGood : t.sprayNone}</b><small>{sky.spray[0] ? `${dayText(sky.spray[0].from.slice(0, 10), language)} · ${hourOf(sky.spray[0].from, language)} – ${hourOf(sky.spray[0].to, language)}` : t.sprayWait}</small></div></div><SprayStrip hours={sky.hours} windows={sky.spray} /><p className="tiny">{t.sprayRule}</p></div></Section>
      {water && <Section title={t.waterTitle}><div className="card"><div className="fc-head"><Glyph of={'water'} /><div className="grow"><b>{t[`water_${water.level}`]}</b><small>{fmt(t.waterLine, { mm: water.need_mm, rain: water.next_rain_mm })}</small></div></div></div></Section>}
      <Source name={sky.source.name} url={sky.source.url} asOf={sky.as_of} />
    </Page>
  )
}

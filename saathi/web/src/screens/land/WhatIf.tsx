import { CloudHail, CloudLightning, CloudRain, Phone, Sun, SunSnow, ThermometerSun, Wind, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { Slide, Verdict } from '../../components/Kit'
import { Section } from '../../components/Ui'
import { clock } from '../../lib/format'
import { haptic } from '../../lib/haptics'
import { openLink } from '../../lib/native'
import { fmt } from '../../state'
import type { Panel } from './useLand'

const EVENTS: [string, LucideIcon][] = [['clear', Sun], ['rain', CloudRain], ['storm', CloudLightning], ['hail', CloudHail], ['gale', Wind], ['heat', ThermometerSun], ['frost', SunSnow]]

export function WhatIf({ land }: Panel) {
  const { t, sky, setSky, hour, setHour, thirst, setThirst, flood, setFlood, scene, language, go, setLayer } = land
  const [event, setEvent] = useState('clear')
  const label = (key: string) => (t as Record<string, string>)[key]
  const run = (name: string) => {
    haptic.tap()
    setEvent(name)
    setLayer('farm')
    scene.current?.clean()
    setThirst(name === 'heat' ? 0.7 : 0)
    setFlood(name === 'storm' ? 0.45 : 0)
    setSky(name)
    if (sky === name) scene.current?.hit(name as 'clear')
  }
  return <>
    <div className="land-jobs" role="group" aria-label={t.ld_whatif}>{EVENTS.map(([name, Icon]) => <button key={name} className={event === name ? 'on' : ''} aria-pressed={event === name} onClick={() => run(name)}><span><Icon size={21} /></span>{label(`ld_sky_${name}`)}</button>)}</div>
    {event !== 'clear' && <Verdict tone={['hail', 'storm', 'gale'].includes(event) ? 'bad' : 'warn'} title={label(`ld_then_${event}`)}>
      <div className="land-next">
        {['hail', 'storm', 'gale'].includes(event) && <><button className="btn soft sm" onClick={() => void openLink('tel:14447')}><Phone size={15} />14447</button><button className="btn soft sm" onClick={() => go('schemes')}>{t.ld_insurance}</button></>}
        {['heat', 'frost'].includes(event) && <button className="btn soft sm" onClick={() => land.setMode('water')}>{t.ld_water}</button>}
        <button className="btn soft sm" onClick={() => go('weather')}>{t.ld_realWeather}</button>
      </div>
    </Verdict>}
    <Section title={t.ld_sunTitle}><div className="card"><Slide label={t.ld_sunTime} value={hour} min={5} max={20} step={0.5} show={(value) => clock(`${String(Math.floor(value)).padStart(2, '0')}:${value % 1 ? '30' : '00'}`, language)} onChange={setHour} note={t.ld_sunNote} /></div></Section>
    <Section title={t.ld_dryTitle}><div className="card">
      <Slide label={t.ld_noWater} value={Math.round(thirst * 100)} min={0} max={100} show={(value) => `${value}%`} onChange={(value) => setThirst(value / 100)} note={t.ld_dryNote} />
      <Slide label={t.ld_floodLevel} value={Math.round(flood * 100)} min={0} max={100} show={(value) => `${value}%`} onChange={(value) => setFlood(value / 100)} note={flood ? fmt(t.ld_drowned, { n: Math.round((scene.current?.drowned() ?? 0) * 100) }) : t.ld_floodNote} />
    </div></Section>
  </>
}

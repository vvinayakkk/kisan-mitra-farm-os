import { ArrowLeft, Bug, Camera, Check, CloudSun, Droplets, Flower2, Leaf, MapPin, Milk, NotebookPen, ShieldAlert, Shovel, Sprout, Trash2, Waves, X, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { addDays, dayText, todayIso } from '../../lib/format'
import { haptic } from '../../lib/haptics'
import { fmt } from '../../state'
import type { Panel } from './useLand'

export const MARKS: [string, LucideIcon][] = [['sick', ShieldAlert], ['pest', Bug], ['weed', Flower2], ['dry', CloudSun], ['wet', Waves], ['good', Leaf], ['note', NotebookPen]]

/** What can be done at the place, plant or thing that was tapped. */
export function Place({ land }: Panel) {
  const { t, tr, pick, setPick, scene, go, field, cropName, language } = land
  const [marking, setMarking] = useState(false)
  const [text, setText] = useState('')
  if (!pick) return null
  const { spot } = pick
  const name = pick.kind === 'thing' ? pick.name : 'spot'
  const mark = land.marks.find((row) => pick.kind === 'thing' && row.id === pick.id)
  const thing = land.things.find((row) => pick.kind === 'thing' && row.key === pick.id)
  const label = (key: string) => (t as Record<string, string>)[key] ?? key
  const close = () => { setPick(null); setMarking(false) }
  const here = () => { scene.current?.choose(null); scene.current?.dig(spot); setPick(null) }
  const save = (kind: string) => land.act(async () => {
    await land.saveMark({ field: field.id, kind, lat: spot.lat, lon: spot.lon, day: todayIso(), text: kind === 'note' ? text : undefined })
    haptic.success()
    if (kind === 'sick' || kind === 'pest') await land.plan(`${label(`ld_mark_${kind}`)}: ${t.ld_checkAgain}`, addDays(todayIso(), 2))
    close()
  })
  const back = () => (marking ? setMarking(false) : close())
  const Act = ({ icon: Icon, text: words, run, danger }: { icon: LucideIcon; text: string; run: () => void; danger?: boolean }) => <button className={danger ? 'danger' : ''} onClick={run}><span><Icon size={19} /></span>{words}</button>
  const title = mark ? label(`ld_mark_${mark.kind}`) : thing ? label(`ld_item_${thing.kind}`) : name === 'spot' ? (spot.inside ? fmt(t.ld_spotTitle, { m: Math.round(spot.edge) }) : t.ld_outside) : label(`ld_thing_${name}`)
  return (
    <div className="land-place" role="dialog" aria-label={title}>
      <div className="row between"><b>{title}</b><button className="icon-btn" aria-label={marking ? t.back : t.close} onClick={back}>{marking ? <ArrowLeft size={18} /> : <X size={18} />}</button></div>
      {mark && <small>{dayText(mark.day, language)}{mark.text ? ` · ${mark.text}` : ''}</small>}
      {name === 'spot' && <div className="land-facts">
        {field.height && <span><b>{spot.rise.toFixed(1)} m</b>{t.ld_aboveLow}</span>}
        {field.height && <span><b>{spot.slope.toFixed(1)}%</b>{t.ld_slope}</span>}
        <span><b>{spot.low ? t.ld_yes : t.ld_no}</b>{t.ld_waterStands}</span>
        {land.info && spot.inside && <span><b>{cropName(land.info.id)}</b>{fmt(t.ld_dayN, { n: land.age })}</span>}
      </div>}
      {name !== 'spot' && !mark && !thing && <small>{label(`ld_say_${name}`)}</small>}
      {marking ? <>
        <div className="land-kinds">{MARKS.map(([kind, Icon]) => <button key={kind} className={`k-${kind}`} onClick={() => (kind === 'note' && !text ? undefined : save(kind))}><span><Icon size={19} /></span>{label(`ld_mark_${kind}`)}</button>)}</div>
        <input className="land-note" value={text} onChange={(event) => setText(event.target.value)} placeholder={t.ld_noteHere} aria-label={t.ld_noteHere} onKeyDown={(event) => event.key === 'Enter' && text && save('note')} />
      </> : <div className="land-acts">
        {mark && <><Act icon={Check} text={t.ld_solved} run={() => land.act(async () => { await land.dropMark(mark.key); await land.note(`${label(`ld_mark_${mark.kind}`)}: ${t.ld_solved}`); close() })} />
          {['sick', 'pest'].includes(mark.kind) && <Act icon={Camera} text={t.takePhoto} run={() => go('doctor', { view: 'camera' })} />}
          {mark.kind === 'dry' && <Act icon={Droplets} text={t.ld_waterHere} run={() => { scene.current?.pour(spot); close() }} />}
          <Act icon={Trash2} text={t.remove} danger run={() => land.act(async () => { await land.dropMark(mark.key); close() })} /></>}
        {thing && <><Act icon={MapPin} text={t.ld_details} run={() => { land.setMode('plan'); close() }} /><Act icon={Trash2} text={t.remove} danger run={() => land.act(async () => { await land.dropPlaced(thing.key); close() })} /></>}
        {name === 'spot' && <>
          {land.placing && <Act icon={MapPin} text={fmt(t.ld_putHere, { item: label(`ld_item_${land.placing}`) })} run={() => land.act(async () => { await land.savePlaced({ field: field.id, kind: land.placing!, lat: spot.lat, lon: spot.lon }); haptic.success(); land.setPlacing(null); close() })} />}
          {spot.inside && <Act icon={MapPin} text={t.ld_markHere} run={() => setMarking(true)} />}
          {spot.inside && <Act icon={Shovel} text={t.ld_dig} run={here} />}
          {spot.inside && <Act icon={Droplets} text={t.ld_waterHere} run={() => { scene.current?.pour(spot); land.act(() => land.note(t.ld_wateredSpot)); close() }} />}
          <Act icon={Camera} text={t.ld_photoHere} run={() => go('doctor', { view: 'camera' })} />
        </>}
        {name === 'tractor' && <Act icon={Sprout} text={t.ld_giveWork} run={() => { land.setMode('work'); close() }} />}
        {name === 'well' && <><Act icon={Droplets} text={t.ld_startWater} run={() => { land.setMode('water'); scene.current?.pour(); close() }} /><Act icon={CloudSun} text={t.weather} run={() => go('weather')} /></>}
        {name === 'house' && <><Act icon={NotebookPen} text={t.diary} run={() => go('diary')} /><Act icon={Check} text={t.moneyTitle} run={() => go('money')} /><Act icon={Leaf} text={t.calendar} run={() => go('calendar')} /></>}
        {name === 'cow' && <><Act icon={Milk} text={t.ld_milk} run={() => go('tools', { view: 'milk' })} /><Act icon={NotebookPen} text={t.ld_cowNote} run={() => land.act(() => land.note(t.ld_cowFed))} /></>}
        {name === 'hay' && <><Act icon={Leaf} text={t.ld_compost} run={() => { land.setMode('plan'); land.setPlacing('compost'); close() }} /><Act icon={Check} text={t.ld_sellStraw} run={() => go('exchange')} /></>}
        {name === 'tree' && <><Act icon={Sprout} text={t.ld_moreTrees} run={() => { land.setMode('plan'); land.setPlacing('tree'); close() }} /><Act icon={Shovel} text={t.ld_shade} run={() => { land.setMode('weather'); close() }} /></>}
        {name === 'scarecrow' && <><Act icon={Bug} text={t.ld_birds} run={() => scene.current?.scare()} /><Act icon={MapPin} text={t.ld_markBirds} run={() => save('pest')} /></>}
      </div>}
      {name === 'spot' && field.soil && spot.inside && !marking && <small className="muted">{tr(field.soil.texture.replaceAll('_', ' '))} · pH {field.soil.ph}</small>}
    </div>
  )
}

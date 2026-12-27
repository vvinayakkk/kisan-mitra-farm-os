import { RotateCcw, Shirt, Shuffle, Volume2, VolumeX } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { GROUPS, type GroupId, type PlayId } from '../buddy/plays'
import { quiet, wakeSounds } from '../buddy/sounds'
import { Stage } from '../buddy/stage'
import { FRIENDS } from '../components/friends'
import { Orb } from '../components/Orb'
import { Chips, Page } from '../components/Ui'
import { haptic } from '../lib/haptics'
import { read, write } from '../lib/storage'
import { useVoice } from '../lib/voice'
import { useApp } from '../state'

const groups = Object.keys(GROUPS) as GroupId[]
const all = Object.values(GROUPS).flat() as PlayId[]

export default function Playground() {
  const { t, friend, setFriend, scarf, setScarf } = useApp()
  const { active } = useVoice()
  const host = useRef<HTMLDivElement>(null)
  const stage = useRef<Stage | null>(null)
  const [failed, setFailed] = useState(false)
  const [group, setGroup] = useState<GroupId>('dance')
  const [play, setPlay] = useState<PlayId>('wave')
  const [loud, setLoud] = useState(() => read('km.playSound', true))

  useEffect(() => {
    try { stage.current = new Stage(host.current!) } catch { setFailed(true) }
    return () => { stage.current?.dispose(); stage.current = null; quiet() }
  }, [])
  useEffect(() => { stage.current?.show(friend, scarf) }, [friend, scarf])
  // The microphone would hear the sounds, so they wait while the farmer is talking.
  useEffect(() => { if (stage.current) stage.current.loud = loud && !active }, [loud, active])

  const start = (next: PlayId) => {
    if (loud && !active) wakeSounds()
    haptic.tap()
    setPlay(next)
    stage.current?.start(next)
  }
  const surprise = () => {
    const others = all.filter((id) => id !== play)
    const next = others[Math.floor(Math.random() * others.length)]
    setGroup(groups.find((id) => (GROUPS[id] as PlayId[]).includes(next))!)
    start(next)
  }
  const sounds = () => { write('km.playSound', !loud); setLoud(!loud); if (!loud) wakeSounds() }

  return <Page title={t.playTitle} className="play">
    <div className="play-stage" ref={host} onPointerDown={() => { if (loud && !active) wakeSounds() }} role="img" aria-label={`${t[`friend_${friend}`]}, ${t[`play_${play}`]}`}>
      {failed && <Orb size={240} label="" />}
      <button type="button" className="icon-btn play-turn" onClick={() => stage.current?.face()} aria-label={t.playFront}><RotateCcw size={18} /></button>
      <button type="button" className="icon-btn play-sound" onClick={sounds} aria-label={t.playSound} aria-pressed={loud}>{loud ? <Volume2 size={19} /> : <VolumeX size={19} />}</button>
    </div>
    <p className="play-now" aria-live="polite"><b>{t[`play_${play}`]}</b><small>{t.playNote}</small></p>
    <div className="play-row">
      {FRIENDS.map((id) => <button key={id} type="button" className={`chip ${id === friend ? 'on' : ''}`} aria-pressed={id === friend} onClick={() => setFriend(id)}>{t[`friend_${id}`]}</button>)}
      <button type="button" className={`chip ${scarf ? 'on' : ''}`} aria-pressed={scarf} onClick={() => setScarf(!scarf)}><Shirt size={16} />{t.scarf}</button>
      <button type="button" className="chip" onClick={surprise}><Shuffle size={16} />{t.playSurprise}</button>
    </div>
    <Chips options={groups.map((id) => [id, t[`plays_${id}`]] as [GroupId, string])} value={group} onChange={setGroup} label={t.playTitle} />
    <div className="play-grid">{GROUPS[group].map((id) => <button key={id} type="button" className={id === play ? 'on' : ''} aria-pressed={id === play} onClick={() => start(id)}>{t[`play_${id}`]}</button>)}</div>
  </Page>
}

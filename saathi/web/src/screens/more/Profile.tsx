import { ChevronDown, ChevronRight, Download, Languages, LogOut, Package } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { FarmCard } from '../../components/Cards'
import { FriendOptions } from '../../components/FriendOptions'
import { Glyph } from '../../components/Glyph'
import { LanguageOptions } from '../../components/LanguageOptions'
import { Orb } from '../../components/Orb'
import { Sheet } from '../../components/Sheet'
import { Page, Section } from '../../components/Ui'
import { api, useData } from '../../lib/api'
import { cropArt } from '../../lib/art'
import { saveRecords } from '../../lib/files'
import type { Card, Profile as Person } from '../../lib/types'
import { APP_VERSION } from '../../lib/version'
import { fmt, useApp } from '../../state'
import { useUndo } from '../crops/lib'
import { ASKS, has, Lines, Passport, type Key } from './Passport'

export function Profile() {
  const { place, t, profile, setProfile, home, friend, setFriend, foundFriends, language, setLanguage, signOut, toast, refresh, crops, cropName, config, go } = useApp()
  const [sheet, setSheet] = useState<'language' | 'friend' | 'crops' | null>(null)
  const [line, setLine] = useState<Key | null>(null)
  const [more, setMore] = useState(false)
  const { data: history } = useData<Card[]>('/cards')
  const [bar, offer] = useUndo()
  useEffect(() => { if (place.view === 'friend' && foundFriends) setSheet('friend') }, [place, foundFriends])
  const taps = useRef<number[]>([])
  const knock = () => {
    taps.current = [...taps.current.filter((at) => Date.now() - at < 3000), Date.now()]
    if (taps.current.length < 5) return
    taps.current = []
    setFriend(friend)
    setSheet('friend')
  }
  const own = profile?.crops ?? []
  const save = async (body: Partial<Person>) => {
    const old = Object.fromEntries(Object.keys(body).map((key) => [key, profile?.[key as Key] ?? (key === 'crops' ? [] : '')])) as Partial<Person>
    await api.patchMe(body).then((next) => { setProfile(next); void refresh(); offer(t.pf_saved, () => api.patchMe(old).then(setProfile)) }).catch(() => toast(t.tryAgain))
  }
  const open = (key: Key | null) => { if (key === 'crops') return setSheet('crops'); setLine(key); if (key) window.setTimeout(() => document.querySelector('.pf-edit')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60) }
  const next = ASKS.find(([key]) => !has(profile, key))
  const cards = history ?? []
  return <Page title={t.profile} className="pf-page">
    <div className="pf-sides">
      <div>
        <Passport profile={profile} points={home?.fields[0]?.points ?? []} onField={open} onKnock={knock} onLand={() => go('land')} />
        {next ? <button type="button" className="pf-next" onClick={() => open(next[0])}><span className="grow"><b>{fmt(t.pf_add, { name: t[next[1]] })}</b><small>{t[next[2]]}</small></span><ChevronRight size={19} /></button> : <p className="pf-full">{t.pf_full}</p>}
        <Lines profile={profile} open={line} onOpen={open} onSave={save} />
      </div>
      <div>
        <div className="menu">
          <button onClick={() => setSheet('language')}><span className="glyph-sm"><Languages size={18} /></span><span className="grow"><b>{t.language}</b><small>{config?.languages.find((item) => item.code === language)?.native}</small></span><ChevronRight size={17} /></button>
          {foundFriends && <button onClick={() => setSheet('friend')}><span className="glyph-sm"><Orb size={24} still label="" /></span><span className="grow"><b>{t.friendTitle}</b><small>{t[`friend_${friend}`]}</small></span><ChevronRight size={17} /></button>}
          <button onClick={() => void saveRecords().catch(() => toast(t.tryAgain))}><span className="glyph-sm"><Package size={18} /></span><span className="grow"><b>{t.myData}</b><small>{t.myDataNote}</small></span><Download size={17} /></button>
        </div>
        {profile?.username && <p className="pf-user"><span>{t.username}</span><b>{profile.username}</b></p>}
        {(profile?.memory?.length ?? 0) > 0 && <Section title={t.remembers}><ul className="ticks plain">{profile!.memory!.map((text) => <li key={text}>{text}</li>)}</ul></Section>}
        {cards.length > 0 && <Section title={t.oldCards}><div className="stack">{cards.slice(0, more ? 12 : 2).map((card) => <FarmCard key={card.id} card={card} />)}</div>{cards.length > 2 && !more && <button type="button" className="link pf-more" onClick={() => setMore(true)}>{t.pf_showAll}<ChevronDown size={17} /></button>}</Section>}
        <div className="stack pf-end"><button className="btn soft block" onClick={signOut}><LogOut size={17} />{t.signOut}</button><button className="btn ghost block danger" onClick={() => { if (window.confirm(t.eraseAsk)) void api.del('/me').then(signOut).catch(() => toast(t.tryAgain)) }}>{t.erase}</button><p className="tiny">{t.privacyLine}<br />Kisan Mitra {APP_VERSION}</p></div>
      </div>
    </div>
    <Sheet open={sheet === 'language'} onClose={() => setSheet(null)} label={t.language}><h2 className="subtitle" style={{ marginBottom: 12 }}>{t.langTitle}</h2><LanguageOptions selected={language} onSelect={setLanguage} /></Sheet>
    <Sheet open={sheet === 'friend'} onClose={() => setSheet(null)} label={t.friendTitle}><h2 className="subtitle">{t.friendTitle}</h2><p className="body" style={{ margin: '4px 0 14px' }}>{t.friendNote}</p><FriendOptions /></Sheet>
    <Sheet open={sheet === 'crops'} onClose={() => setSheet(null)} label={t.cropsIGrow}><h2 className="subtitle">{t.cropsIGrow}</h2><div className="crop-pick">{crops.map((crop) => { const on = own.includes(crop.id); return <button key={crop.id} className={on ? 'on' : ''} aria-pressed={on} onClick={() => void save({ crops: on ? own.filter((id) => id !== crop.id) : [...own, crop.id] })}><Glyph of={cropArt(crop.id)} /><span>{cropName(crop.id)}</span></button> })}</div></Sheet>
    {bar}
  </Page>
}

import '../../styles/life.css'
import { ArrowRight, Bug, CloudSun, CloudRain, Droplets, Film, Hand, KeyRound, ListChecks, MapPinned, Pause, Play, Plus, Radio as RadioIcon, RotateCcw, Scissors, Share2, ShieldCheck, SkipBack, SkipForward, Sparkles, Sprout, Star, Trash2, TrendingUp, UserPlus, Volume2, Wallet, Wheat, type LucideIcon } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Farm3D } from '../../components/Farm3D'
import { Slide, Tabs, Verdict } from '../../components/Kit'
import { Sheet } from '../../components/Sheet'
import { Chips, Empty, Field, Loading, Section, Source, speakOnce } from '../../components/Ui'
import { makeFilm } from '../../life3d/film'
import { Scene } from '../../life3d/Scene'
import type { LifeStage } from '../../life3d/stage'
import { api, useData } from '../../lib/api'
import { saveFile } from '../../lib/files'
import { dayText, monthShort, rupee } from '../../lib/format'
import { haptic } from '../../lib/haptics'
import { openLink } from '../../lib/native'
import { SpeechPlayer } from '../../lib/player'
import type { Json } from '../../lib/types'
import { useVoice } from '../../lib/voice'
import { fmt, useApp, type Route } from '../../state'
import { Demo, pictureOf } from './common'
import { LifePage } from './Stage'

const PARTS: Record<string, [LucideIcon, Route?]> = { hello: [Hand], sky: [CloudSun, 'weather'], work: [ListChecks, 'calendar'], price: [TrendingUp, 'market'], near: [Bug, 'near'], tip: [Sprout], bye: [Sparkles] }

/** The day's news as a show: it plays by itself, and each part opens the page it talks about. */
export function Radio() {
  const { t, language, config, go } = useApp()
  const { active, end } = useVoice()
  const { data, error, reload } = useData<{ parts: Json[]; day: string }>('/life/radio')
  const parts = data?.parts ?? []
  const [at, setAt] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [failed, setFailed] = useState(false)
  const player = useRef(new SpeechPlayer())
  const round = useRef(0)
  const stop = () => { round.current += 1; player.current.reset(); setPlaying(false) }
  useEffect(() => () => { round.current += 1; player.current.reset() }, [])
  const play = async (from = at) => {
    if (active) end()
    stop()
    const mine = round.current
    player.current.unlock()
    setPlaying(true); setFailed(false)
    let next = api.speak(parts[from].text, language)
    for (let i = from; i < parts.length; i += 1) {
      const url = await next.catch(() => '')
      if (mine !== round.current) return
      // The part after is fetched while this one plays, so the show has no gaps.
      if (parts[i + 1]) { next = api.speak(parts[i + 1].text, language); next.catch(() => undefined) }
      setAt(i)
      const heard = url ? await player.current.playUrl(url).then(() => true, () => false) : false
      if (mine !== round.current) return
      if (!heard) { setFailed(true); return stop() }
    }
    setPlaying(false)
    setAt(0)
  }
  useEffect(() => { if (active) stop() }, [active])
  const jump = (to: number) => { const next = Math.min(parts.length - 1, Math.max(0, to)); setAt(next); if (playing) void play(next) }
  const part = parts[at]
  const scene = useMemo(() => ({ ...part, playing, share: parts.length ? at / Math.max(1, parts.length - 1) : 0 }), [part, playing, at, parts.length])
  return <LifePage className="tall" title={part ? t[`rd_p_${part.kind}` as 'rd_p_sky'] : t.lf_radio} eyebrow={data ? fmt(t.lv_r_part, { n: at + 1, all: parts.length }) : t.rd_eyebrow} hello={t.lv_h_radio}
    scene={<Scene name="radio" state={scene} label={t.lf_radio} onPick={() => (playing ? stop() : parts.length && void play())} />}
    hud={<span className={`hud-pill ${playing ? 'bad' : ''}`}><RadioIcon size={18} /><small>{playing ? t.lv_r_live : t.lf_radio}</small></span>}
    over={part && <div className="crop-says" aria-live="polite">{part.text}</div>}
    main={<div className="radio-deck"><button className="walk-round" aria-label={t.rd_back} onClick={() => jump(at - 1)}><SkipBack size={20} /></button><button className="btn grow life-go" disabled={!config?.voice.tts || !parts.length} onClick={() => (playing ? stop() : void play())}>{playing ? <Pause size={24} /> : <Play size={24} />}{playing ? t.rd_pause : t.rd_play}</button><button className="walk-round" aria-label={t.rd_next} onClick={() => jump(at + 1)}><SkipForward size={20} /></button></div>}>
    {!data && !error && <Loading rows={3} />}
    {error && !data && <Failed onRetry={reload} />}
    {failed && <Verdict tone="warn" title={t.rd_failed} />}
    <ol className="show-list">{parts.map((row, i) => { const [Icon, page] = PARTS[row.kind] ?? [RadioIcon]; return <li key={i} className={i === at ? 'on' : i < at ? 'past' : ''}><button aria-pressed={i === at} onClick={() => { setAt(i); void play(i) }}><Icon size={22} /><span className="grow"><b>{t[`rd_p_${row.kind}` as 'rd_p_sky']}</b><small>{row.text}</small></span></button>{page && <button className="icon-btn" aria-label={fmt(t.lv_r_open, { name: t[`rd_p_${row.kind}` as 'rd_p_sky'] })} onClick={() => go(page)}><ArrowRight size={19} /></button>}</li> })}</ol>
    <p className="tiny">{t.rd_note}</p>
  </LifePage>
}

const TOPICS: [string, LucideIcon][] = [['need', ListChecks], ['water', Droplets], ['cut', Scissors], ['fear', Bug]]

/** The farmer's own crop with a face. It answers by touch, and by voice it is the crop that talks. */
export function Talk() {
  const { t, language, place, cropName, go } = useApp()
  const { active, phase, items } = useVoice()
  const [crop, setCrop] = useState(place.crop ?? '')
  useEffect(() => { if (place.crop) setCrop(place.crop) }, [place])
  const { data, error, reload } = useData<{ talk: Json | null; crops: Json[] }>(`/life/crop?crop=${crop}`)
  const [about, setAbout] = useState('hello')
  const [speaking, setSpeaking] = useState(false)
  const [poke, setPoke] = useState(0)
  const talk = data?.talk
  // The voice hears which crop is on the page through the place.
  useEffect(() => { if (talk) place.crop = talk.crop }, [talk?.crop, place])
  const say = async (topic: string) => { setAbout(topic); setSpeaking(true); haptic.tap(); await speakOnce(talk!.lines[topic], language); setSpeaking(false) }
  const talking = speaking || (active && phase === 'speaking')
  const scene = useMemo(() => ({ crop: talk?.crop, share: talk ? talk.age / talk.days : 0.5, mood: talk?.mood ?? 'happy', speaking: talking, poke }), [talk, talking, poke])
  const order = ['hello', ...TOPICS.map(([name]) => name)]
  const names = data?.crops.map((row, i, all) => [row.id, all.filter((one) => one.crop === row.crop).length > 1 ? `${cropName(row.crop)} ${all.slice(0, i + 1).filter((one) => one.crop === row.crop).length}` : cropName(row.crop)] as [string, string]) ?? []
  return <LifePage className="tall" title={talk ? fmt(t.lv_k_name, { crop: cropName(talk.crop) }) : t.lf_talk} eyebrow={talk ? `${t[`tk_m_${talk.mood}` as 'tk_m_happy']} · ${fmt(t.st_day, { n: talk.age })}` : t.tk_eyebrow} hello={talk?.lines.hello ?? t.tk_none}
    scene={<Scene name="talking" state={scene} label={t.lf_talk} onPick={() => { if (!talk) return; setPoke(poke + 1); void say(order[(order.indexOf(about) + 1) % order.length]) }} />}
    over={talk && !(active && items.length) && <button className="crop-says" onClick={() => void say(about)}>{talk.lines[about]}</button>}>
    {!data && (error ? <Failed onRetry={reload} /> : <Loading rows={2} />)}
    {data && !talk && <Empty art="sprout" text={t.tk_none}><button className="btn" onClick={() => go('crops')}>{t.myCrops}</button></Empty>}
    {talk && <>
      {names.length > 1 && <Chips label={t.crop} value={talk.id} onChange={(id) => { setCrop(id); setAbout('hello') }} options={names} />}
      <div className="crop-ask">{TOPICS.map(([name, Icon]) => <button key={name} className={about === name ? 'on' : ''} aria-pressed={about === name} onClick={() => void say(name)}><Icon size={22} />{t[`tk_${name}` as 'tk_need']}</button>)}</div>
      <div className="gauge-row"><p><small>{t.tk_days}</small><b>{talk.age} / {talk.days}</b><i style={{ '--at': `${Math.min(100, (talk.age / talk.days) * 100)}%` } as CSSProperties} /></p>{talk.water && <p><small>{t.tk_drinks}</small><b>{talk.water.daily_mm} mm</b><i style={{ '--at': `${Math.min(100, talk.water.daily_mm * 12)}%` } as CSSProperties} /></p>}</div>
      <div><p className="tiny">{t.tk_note}</p><Source {...talk.source} /></div>
    </>}
  </LifePage>
}

const SEES: [string, LucideIcon][] = [['work', ListChecks], ['crops', Wheat], ['money', Wallet], ['land', MapPinned]]

/** Who may look into the farm: each face has its own open and closed doors. */
export function Family() {
  const { t, tr, language, toast, cropName } = useApp()
  const { data, error, reload } = useData<{ members: Json[]; farms: Json[] }>('/life/family')
  const [tab, setTab] = useState<'mine' | 'theirs'>('mine')
  const [at, setAt] = useState('')
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [relation, setRelation] = useState('son')
  const [sees, setSees] = useState<string[]>(['work', 'crops', 'land'])
  const [code, setCode] = useState('')
  const [work, setWork] = useState('')
  const [busy, setBusy] = useState(false)
  const members = data?.members ?? []
  const member = members.find((row) => row.id === at) ?? members[0]
  const act = async (job: () => Promise<unknown>, done?: string, wrong = t.tryAgain) => { setBusy(true); try { await job(); await reload(); haptic.success(); if (done) toast(done) } catch { toast(wrong) } finally { setBusy(false) } }
  const open: string[] = adding || !member ? sees : member.sees
  const flip = (id: string) => {
    const next = open.includes(id) ? open.filter((row) => row !== id) : [...open, id]
    haptic.tap()
    if (adding || !member) setSees(next)
    else void act(() => api.put(`/life/family/${member.id}`, { sees: next }))
  }
  const scene = useMemo(() => ({ people: members.filter((row) => row.status === 'joined').length + (adding ? 1 : 0), sees: open }), [data, adding, open.join()])
  const share = (row: Json) => openLink(`https://wa.me/?text=${encodeURIComponent(fmt(t.fm_message, { code: row.code }))}`)
  const farm = data?.farms[0]
  const end = (id: string) => act(async () => { await api.del(`/life/family/${id}`); toast(t.fm_ended, () => act(() => api.post(`/life/family/${id}/back`))) })
  const makes = () => void act(async () => { const made = await api.post<Json>('/life/family', { name, relation, sees }); setAdding(false); setName(''); setAt(made.id) })
  return <LifePage title={tab === 'theirs' ? farm ? fmt(t.lv_f_farm, { name: farm.farmer }) : t.fm_theirs : member ? fmt(t.lv_f_sees, { name: member.name }) : t.lf_family} eyebrow={tab === 'mine' && !member ? t.fm_eyebrow : tab === 'theirs' ? farm?.village : undefined} hello={t.lv_h_family}
    scene={tab === 'theirs' && farm?.land?.[0]?.points ? <Farm3D className="life-farm" label={t.farm3d} plan={{ points: farm.land[0].points, heights: farm.land[0].height, soil: farm.land[0].soil?.texture }} /> : <Scene name="home" state={scene} label={t.lf_family} onPick={(id) => { if (adding || member) flip(id) }} />}
    main={tab === 'mine' ? <button className="btn" onClick={() => { setAdding(true) }}><UserPlus size={20} />{t.fm_add}</button> : undefined}>
    <Tabs label={t.lf_family} value={tab} onChange={setTab} options={[['mine', t.fm_mine], ['theirs', t.fm_theirs]]} />
    {!data && (error ? <Failed onRetry={reload} /> : <Loading rows={2} />)}
    {tab === 'mine' && <>
      {members.length > 0 && <div className="faces" role="group" aria-label={t.lf_family}>{members.map((row) => <button key={row.id} aria-pressed={row.id === member?.id} className={`${row.id === member?.id ? 'on' : ''} ${row.status === 'joined' ? '' : 'wait'}`} onClick={() => { haptic.tap(); setAt(row.id) }}><i>{[...row.name][0]}</i>{row.name}</button>)}</div>}
      {member ? <>
        <p className="small">{[member.relation && (t[`fm_r_${member.relation}` as 'fm_r_son'] ?? member.relation), member.status === 'joined' ? t.fm_joined : member.old ? t.fm_oldCode : fmt(t.fm_waiting, { day: dayText(member.until.slice(0, 10), language) })].filter(Boolean).join(' · ')} <Demo on={member.demo} /></p>
        {member.status !== 'joined' && <div className="code-card"><small>{t.lv_f_code}</small>{member.old ? <button className="btn block" disabled={busy} onClick={() => void act(() => api.post(`/life/family/${member.id}/code`))}><KeyRound size={18} />{t.fm_newCode}</button> : <><b>{member.code}</b><button className="btn block" onClick={() => void share(member)}><Share2 size={18} />{t.lv_f_send}</button></>}</div>}
        <Doors open={member.sees} busy={busy} onFlip={flip} />
        <button className="link" disabled={busy} onClick={() => void end(member.id)}><Trash2 size={15} /> {fmt(t.fm_stop, { name: member.name })}</button>
      </> : data && <p className="body">{t.lv_f_why}</p>}
      <p className="tiny">{t.fm_note}</p>
    </>}
    {tab === 'theirs' && <>
      {data?.farms.map((row) => <div className="stack" key={row.id}>{data.farms.length > 1 && <h2 className="subtitle">{row.farmer}</h2>}
        {row.money && <div className="figures"><div className="figure"><b>{rupee(row.money.income)}</b><small>{t.income}</small></div><div className="figure"><b>{rupee(row.money.expense)}</b><small>{t.expense}</small></div><div className="figure"><b>{rupee(row.money.profit)}</b><small>{t.profit}</small></div></div>}
        {row.crops?.map((crop: Json, i: number) => <p key={i} className="life-bar"><span>{cropName(crop.crop)}</span><i><b style={{ width: `${crop.percent}%` }} /></i><small>{crop.percent}%</small></p>)}
        {row.tasks && <ul className="ticks">{row.tasks.map((task: Json) => <li key={task.id}><ListChecks size={14} /><span>{tr(task.title)} · {dayText(task.day, language)}</span></li>)}</ul>}
        {row.tasks && <form className="row life-ask" onSubmit={(event) => { event.preventDefault(); if (work.trim().length > 1) void act(async () => { await api.post(`/life/family/${row.id}/tasks`, { title: work.trim() }); setWork('') }, t.fm_added) }}><input value={work} onChange={(event) => setWork(event.target.value)} aria-label={t.fm_task} placeholder={t.fm_task} /><button className="btn soft" aria-label={t.fm_addTask} disabled={busy}><Plus size={18} /></button></form>}
        <button className="link" disabled={busy} onClick={() => void end(row.id)}><Trash2 size={15} /> {fmt(t.fm_leaveFarm, { name: row.farmer })}</button>
      </div>)}
      <form className="code-card" onSubmit={(event) => { event.preventDefault(); void act(async () => { await api.post('/life/family/join', { code }); setCode('') }, t.fm_joined, t.fm_badCode) }}><Field label={t.fm_noFarm}><input value={code} maxLength={12} autoCapitalize="characters" onChange={(event) => setCode(event.target.value.toUpperCase())} /></Field><button className="btn block" disabled={busy || code.length < 6}><KeyRound size={18} />{t.fm_join}</button></form>
    </>}
    <Sheet open={adding} onClose={() => setAdding(false)} label={t.fm_add}><div className="stack"><Field label={t.fm_name}><input value={name} maxLength={40} onChange={(event) => setName(event.target.value)} /></Field>
      <Chips label={t.fm_relation} value={relation} onChange={setRelation} options={(['son', 'daughter', 'wife', 'husband', 'brother', 'helper'] as const).map((id) => [id, t[`fm_r_${id}`]])} />
      <p className="small">{t.fm_choose}</p><Doors open={sees} busy={busy} onFlip={flip} />
      <button className="btn block" disabled={busy || !name.trim()} onClick={makes}><KeyRound size={18} />{t.fm_make}</button></div></Sheet>
  </LifePage>
}

function Failed({ onRetry }: { onRetry: () => unknown }) {
  const { t } = useApp()
  return <Empty art="cloud" text={t.loadFailed}><button className="btn soft" onClick={() => void onRetry()}><RotateCcw size={18} />{t.loadAgain}</button></Empty>
}

function Doors({ open, busy, onFlip }: { open: string[]; busy: boolean; onFlip: (id: string) => void }) {
  const { t } = useApp()
  return <div className="door-list">{SEES.map(([id, Icon]) => <button key={id} type="button" role="switch" disabled={busy} aria-checked={open.includes(id)} className={open.includes(id) ? 'on' : ''} onClick={() => onFlip(id)}><Icon size={22} /><span className="grow"><b>{t[`fm_${id}` as 'fm_work']}</b><small>{open.includes(id) ? t.fm_open : t.fm_shut}</small></span><u /></button>)}</div>
}

const ART: Record<string, LucideIcon> = { stage: Sprout, food: Wheat, water: Droplets, enemy: Bug, spray: ShieldCheck, cover: CloudRain, price: TrendingUp }

/** Lessons as stops on a path. Each is a few spoken cards and a short quiz that wins a badge. */
export function School() {
  const { t, tr, language, toast, cropName, home } = useApp()
  const [crop, setCrop] = useState('')
  const { data, error, reload } = useData<{ crop: string; rows: Json[]; at: Json | null }>(`/life/school?crop=${crop}`)
  const rows = data?.rows ?? []
  const badges = rows.filter((row) => row.badge).length
  const [id, setId] = useState('')
  const [step, setStep] = useState(0)
  const [answers, setAnswers] = useState<number[]>([])
  const [right, setRight] = useState<boolean | undefined>()
  const [marked, setMarked] = useState(-1)
  const spoken = data?.at
  useEffect(() => { if (spoken?.lesson && rows.some((row) => row.id === spoken.lesson) && Date.now() - Date.parse(spoken.when ?? 0) < 60000) { const from = rows.find((row) => row.id === spoken.lesson)!; setId(spoken.lesson); setStep(99); setAnswers(from.quiz.slice(0, spoken.quiz).map((one: Json, i: number) => (i < spoken.right ? one.answer : -1))) } }, [spoken?.lesson, spoken?.quiz])
  const lesson = rows.find((row) => row.id === id)
  const cards: string[] = lesson?.cards ?? []
  const quiz = lesson && step >= cards.length ? lesson.quiz[answers.length] : null
  const done = lesson && answers.length >= lesson.quiz.length
  const start = (row: Json) => { setId(row.id); setStep(0); setAnswers([]); setRight(undefined); setMarked(-1); haptic.tap(); void speakOnce(row.cards[0], language) }
  const next = () => { const to = step + 1; setStep(to); void speakOnce(cards[to] ?? [lesson!.quiz[0].ask, ...lesson!.quiz[0].options].join('. '), language) }
  const answer = (index: number) => {
    const good = index === quiz!.answer
    setRight(good); setMarked(index); if (good) haptic.success(); else haptic.tap()
    void speakOnce(good ? t.sc_right : fmt(t.sc_wrong, { answer: tr(quiz!.options[quiz!.answer]) }), language)
  }
  const goOn = async () => {
    const all = [...answers, marked]
    setAnswers(all); setRight(undefined); setMarked(-1)
    const ask = lesson!.quiz[all.length]
    if (ask) return void speakOnce([ask.ask, ...ask.options].join('. '), language)
    const won = lesson!.quiz.filter((one: Json, i: number) => one.answer === all[i]).length
    void speakOnce(won === all.length ? t.sc_won : t.sc_retry, language)
    await api.post(`/life/school/${lesson!.id}`, { crop: data!.crop, answers: all }).catch(() => toast(t.tryAgain)); await reload()
  }
  const scene = useMemo(() => ({ art: lesson?.art, kind: lesson?.kind, crop: data?.crop, title: lesson ? lesson.title : data ? cropName(data.crop) : '', badges, total: rows.length, right, score: lesson ? '★'.repeat(lesson.badge ? 3 : 0) : '' }), [lesson, data, badges, rows.length, right, cropName])
  const mine = [...new Set((home?.crops ?? []).map((row) => row.crop))]
  const first = rows.findIndex((row) => !row.badge)
  const good = lesson ? answers.filter((value, i) => value === lesson.quiz[i]?.answer).length : 0
  const open = done ? rows.find((row) => !row.badge && row.id !== id) : null
  return <LifePage title={lesson ? lesson.title : data ? fmt(t.lv_e_path, { crop: cropName(data.crop) }) : t.lf_school} eyebrow={lesson ? undefined : fmt(t.sc_badges, { n: badges, all: rows.length })} hello={lesson ? t.lv_h_lesson : t.lv_h_school}
    scene={<Scene name="school" state={scene} label={t.lf_school} />}
    hud={<span className="hud-pill"><Star size={18} /><b>{badges}</b><small>/ {rows.length}</small></span>}
    main={!lesson ? first >= 0 ? <button className="btn" onClick={() => start(rows[first])}><Play size={20} />{t.lv_e_start}</button> : undefined
      : step < cards.length ? <button className="btn" onClick={next}>{step + 1 < cards.length ? t.sc_next : t.sc_quiz}<ArrowRight size={20} /></button>
        : done ? open ? <button className="btn" onClick={() => start(open)}>{t.lv_e_more}<ArrowRight size={20} /></button> : <button className="btn" onClick={() => setId('')}>{t.sc_all}</button> : right !== undefined ? <button className="btn" onClick={() => void goOn()}>{t.lv_next}<ArrowRight size={20} /></button> : undefined}>
    {!data && (error ? <Failed onRetry={reload} /> : <Loading rows={4} />)}
    {mine.length > 1 && !lesson && <Chips label={t.crop} value={data?.crop ?? ''} onChange={setCrop} options={mine.map((one) => [one, cropName(one)])} />}
    {lesson && <>
      <div className="life-dots" aria-hidden>{[...cards, ...lesson.quiz].map((_, i) => <i key={i} className={i <= step + answers.length - (done ? 1 : 0) ? 'on' : ''} />)}</div>
      {step < cards.length && <button className="lesson-card" key={step} onClick={() => void speakOnce(cards[step], language)}><span>{cards[step]} <Volume2 size={19} /></span></button>}
      {quiz && !done && <><h2 className="title">{quiz.ask}</h2><div className="life-options">{quiz.options.map((text: string, i: number) => <button key={i} disabled={right !== undefined} className={right === undefined ? '' : i === quiz.answer ? 'right' : i === marked ? 'wrong' : ''} onClick={() => answer(i)}><b>{i + 1}</b>{tr(text)}</button>)}</div>{right !== undefined && <Verdict tone={right ? 'good' : 'warn'} title={right ? t.sc_right : fmt(t.sc_wrong, { answer: tr(quiz.options[quiz.answer]) })} />}</>}
      {done && <><div className="deal-stars" role="img" aria-label={fmt(t.sc_score, { n: good, all: lesson.quiz.length })}>{lesson.quiz.map((_: Json, i: number) => <span key={i} className={i < good ? 'on' : ''}>★</span>)}</div><Verdict tone={good === lesson.quiz.length ? 'good' : 'warn'} icon={Sparkles} title={good === lesson.quiz.length ? t.sc_won : t.sc_retry}>{fmt(t.sc_score, { n: good, all: lesson.quiz.length })}</Verdict></>}
      <div className="row"><button className="link" onClick={() => start(lesson)}><RotateCcw size={15} /> {t.sc_again}</button><span className="grow" /><button className="link" onClick={() => setId('')}>{t.sc_all}</button></div>
      <Source {...lesson.source} />
    </>}
    {!lesson && <div className="trail">{rows.map((row, i) => { const Icon = ART[row.art] ?? Sprout; return <button key={row.id} style={{ '--bend': Math.round((1 - Math.cos(i * 0.95)) * 11) } as CSSProperties} className={row.badge ? 'won' : i === first ? 'next' : ''} onClick={() => start(row)}><i>{row.badge ? <Star size={28} fill="currentColor" /> : <Icon size={28} />}</i><span><b>{row.title}</b><small>{row.badge ? t.sc_earned : t[`sc_a_${row.art}` as 'sc_a_stage']}</small></span></button> })}</div>}
  </LifePage>
}

/** The season as a film in five scenes, and a look back at what another week would have paid. */
export function Story() {
  const { t, place, language, cropName, go, toast, profile } = useApp()
  const [tab, setTab] = useState<'film' | 'back'>(place.view === 'back' ? 'back' : 'film')
  useEffect(() => { if (place.view) setTab(place.view === 'back' ? 'back' : 'film') }, [place])
  const [crop, setCrop] = useState('')
  const { data } = useData<{ story: Json | null }>(tab === 'film' ? `/life/story?crop=${crop}` : null)
  const back = useData<Json>(tab === 'back' ? '/life/replay' : null)
  const story = data?.story
  const [at, setAt] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [making, setMaking] = useState(0)
  const stage = useRef<LifeStage | null>(null)
  useEffect(() => {
    if (!playing) return
    const began = performance.now()
    let frame = 0
    const from = at >= 1 ? 0 : at
    const run = (now: number) => { const share = Math.min(1, from + (now - began) / 20000); setAt(share); if (share < 1) frame = requestAnimationFrame(run); else setPlaying(false) }
    frame = requestAnimationFrame(run)
    return () => cancelAnimationFrame(frame)
  }, [playing])
  const lines = useMemo(() => story ? [
    { to: 0.16, title: fmt(t.st_l_sown, { crop: cropName(story.crop) }), note: `${dayText(story.sown, language)}${story.acres ? ` · ${fmt(t.acres, { n: story.acres })}` : ''}` },
    { to: 0.4, title: story.sky ? fmt(t.st_l_rain, { mm: story.sky.rain, n: story.sky.wet }) : fmt(t.st_l_days, { n: story.days }), note: story.works[0]?.text ?? '' },
    { to: 0.62, title: fmt(t.st_l_work, { n: story.works.length }), note: story.works.slice(1, 3).map((row: Json) => row.text).join(' · ') },
    { to: 0.84, title: story.over ? fmt(t.st_l_days, { n: story.days }) : fmt(t.st_l_growing, { n: story.percent }), note: story.harvest ? `${story.harvest.qty} ${story.harvest.unit}` : '' },
    { to: 1.01, title: story.income ? fmt(t.st_l_money, { amount: rupee(story.income) }) : t.st_l_hope, note: story.income ? `${t.profit} ${rupee(story.profit)}` : '' },
  ] : [], [story, t, cropName, language])
  const line = lines.find((row) => at < row.to) ?? lines.at(-1)
  const scene = useMemo(() => ({ at, crop: story?.crop, rain: Boolean(story?.sky?.rain) || !story?.sky }), [at, story])
  // The film begins by itself, like a story on a phone.
  useEffect(() => { if (story && tab === 'film') { setAt(0); setPlaying(true) } }, [story?.id, tab])
  const film = async () => {
    if (!stage.current || making || !story) return
    setPlaying(false); setMaking(0.01)
    try {
      const photos = (await Promise.all(story.photos.slice(0, 4).map((id: string) => pictureOf(id).catch(() => '')))).filter(Boolean) as string[]
      const file = await makeFilm(stage.current, { lines, name: profile?.name ?? '', crop: story.crop, title: fmt(t.st_title, { crop: cropName(story.crop) }), photos, rain: Boolean(story.sky?.rain) }, setMaking)
      await saveFile(file)
      haptic.success()
    } catch { toast(t.st_noFilm) } finally { setMaking(0); setAt(0) }
  }
  if (tab === 'back') return <Back data={back.data} onFilm={() => setTab('film')} />
  const ends = lines.map((row) => Math.min(1, row.to))
  return <LifePage className="tall" title={story ? fmt(t.st_title, { crop: cropName(story.crop) }) : t.lf_story} eyebrow={story ? `${dayText(story.sown, language)} · ${fmt(t.lv_y_days, { n: story.days })}` : t.st_eyebrow} hello={t.lv_h_story}
    scene={<Scene name="season" state={scene} label={t.lf_story} onStage={(made) => { stage.current = made }} />}
    hud={making > 0 ? <span className="hud-pill"><span className="spinner" /><small>{fmt(t.st_making, { n: Math.round(making * 100) })}</small></span> : undefined}
    over={story && <><div className="reel-bars">{ends.map((to, i) => { const from = ends[i - 1] ?? 0; return <button key={i} aria-label={lines[i].title} onClick={() => { setPlaying(false); setAt(from + 0.02) }}><i style={{ '--at': `${Math.min(1, Math.max(0, (at - from) / (to - from))) * 100}%` } as CSSProperties} /></button> })}</div>{line && <div className="reel-words"><em>{fmt(t.st_day, { n: Math.round(story.days * at) })}</em><b>{line.title}</b>{line.note && <small>{line.note}</small>}</div>}</>}
    main={story && <><button className="btn" disabled={making > 0} onClick={() => setPlaying(!playing)}>{playing ? <Pause size={20} /> : <Play size={20} />}{playing ? t.rd_pause : t.st_play}</button><button className="btn soft" disabled={making > 0} aria-label={t.st_save} onClick={() => void film()}><Film size={22} /></button></>}>
    <Tabs label={t.lf_story} value={tab} onChange={setTab} options={[['film', t.lf_s_film], ['back', t.lf_s_back]]} />
    {data && !story && <Empty art="sprout" text={t.st_none}><button className="btn" onClick={() => go('crops')}>{t.myCrops}</button></Empty>}
    {story && <>
      <Slide label={t.st_when} value={Math.round(at * 100)} min={0} max={100} show={(n) => fmt(t.st_day, { n: Math.round((story.days * n) / 100) })} onChange={(n) => { setPlaying(false); setAt(n / 100) }} />
      {story.others.length > 1 && <Chips label={t.crop} value={story.id} onChange={setCrop} options={story.others.map((row: Json) => [row.id, `${cropName(row.crop)} · ${dayText(row.sown, language)}`])} />}
      <div className="figures"><div className="figure"><b>{rupee(story.income)}</b><small>{t.income}</small></div><div className="figure"><b>{rupee(story.expense)}</b><small>{t.expense}</small></div><div className={`figure ${story.profit < 0 ? 'down' : 'up'}`}><b>{rupee(story.profit)}</b><small>{t.profit}</small></div></div>
      <button className="btn soft block" disabled={making > 0} onClick={() => void film()}><Film size={18} />{t.st_save}</button>
      {story.sky && <Source {...story.sky.source} />}
    </>}
  </LifePage>
}

function Back({ data, onFilm }: { data: Json | null; onFilm: () => void }) {
  const { t, cropName, language, go } = useApp()
  const [sale, setSale] = useState('')
  const [at, setAt] = useState<number | null>(null)
  const rows: Json[] = data?.rows ?? []
  const row = rows.find((one) => one.id === (sale || data?.missed?.id)) ?? rows[0]
  const points: Json[] = row?.points ?? []
  const index = at ?? Math.max(0, points.findIndex((p) => p.week === (row?.best?.week ?? 0)))
  const point = points[index]
  const scene = useMemo(() => ({ points, at: index }), [row, index])
  const top = Math.max(...(data?.months ?? []).map((m: Json) => m.level), 1)
  const title = !point ? t.lf_s_back : point.week === 0 ? fmt(t.rp_sold, { rate: rupee(row.rate) }) : point.gain > 0 ? fmt(t.rp_more, { amount: rupee(point.gain) }) : fmt(t.rp_less, { amount: rupee(-point.gain) })
  return <LifePage title={title} eyebrow={row ? `${fmt(t.rp_line, { crop: cropName(row.crop), qty: row.quantity, day: dayText(row.day, language) })}${row.guessed ? ` · ${t.rp_guess}` : ''}` : undefined} hello={t.lv_h_back}
    scene={<Scene name="river" state={scene} label={t.lf_s_back} onPick={(id) => { haptic.tap(); setAt(Number(id)) }} />}
    hud={point && <span className={`hud-pill ${point.gain > 0 ? 'good' : point.gain < 0 ? 'bad' : ''}`}><small>{dayText(point.day, language)}</small><b>{point.gain > 0 ? '+ ' : point.gain < 0 ? '− ' : ''}{rupee(Math.abs(point.gain))}</b></span>}
    main={<button className="btn" onClick={() => go('market')}><TrendingUp size={20} />{t.lv_y_now}</button>}>
    <Tabs label={t.lf_story} value={'back' as 'film' | 'back'} onChange={(to) => { if (to === 'film') onFilm() }} options={[['film', t.lf_s_film], ['back', t.lf_s_back]]} />
    {!data && <Loading rows={4} />}
    {data && !row && <Empty art="coins" text={t.rp_none}><button className="btn" onClick={() => go('money')}>{t.moneyTitle}</button></Empty>}
    {row && <>
      <Slide label={t.rp_slide} value={index} min={0} max={points.length - 1} show={() => point ? dayText(point.day, language) : ''} onChange={setAt} />
      {rows.length > 1 && <Chips label={t.rp_sales} value={row.id} onChange={(id) => { setSale(id); setAt(null) }} options={rows.map((one) => [one.id, `${cropName(one.crop)} · ${dayText(one.day, language)}`])} />}
      {data!.months.length > 6 && <Section title={fmt(t.rp_months, { crop: cropName(data!.crop) })}><div className="life-months">{data!.months.map((m: Json) => <span key={m.month} className={m.month === data!.top?.month ? 'top' : ''}><i style={{ height: `${Math.max(6, (m.level / top) * 76)}px` }} /><small>{monthShort(m.month, language)}</small></span>)}</div>{data!.top && <p className="small">{fmt((data!.years ?? 3) >= 3 ? t.rp_plan : t.rp_planOne, { crop: cropName(data!.crop), month: monthShort(data!.top.month, language), share: data!.top.level - 100 })}</p>}</Section>}
      <div><p className="tiny">{t.rp_note}</p><Source name={data!.source.name} url={data!.source.url} /></div>
    </>}
  </LifePage>
}

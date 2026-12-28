import '../../styles/life.css'
import { Bug, CloudSun, Droplets, Film, Hand, KeyRound, ListChecks, Pause, Play, Plus, Radio as RadioIcon, Scissors, Share2, SkipBack, SkipForward, Sparkles, Sprout, Trash2, TrendingUp, UserPlus, type LucideIcon } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Farm3D } from '../../components/Farm3D'
import { Slide, Tabs, Verdict } from '../../components/Kit'
import { Chips, Empty, Field, Loading, Page, Section, Source, speakOnce } from '../../components/Ui'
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
import { fmt, useApp } from '../../state'
import { Bubble, Demo, pictureOf } from './common'

const PARTS: Record<string, LucideIcon> = { hello: Hand, sky: CloudSun, work: ListChecks, price: TrendingUp, near: Bug, tip: Sprout, bye: Sparkles }

export function Radio() {
  const { t, language, config } = useApp()
  const { data, error } = useData<{ parts: Json[]; day: string }>('/life/radio')
  const parts = data?.parts ?? []
  const [at, setAt] = useState(0)
  const [playing, setPlaying] = useState(false)
  const player = useRef(new SpeechPlayer())
  const round = useRef(0)
  const stop = () => { round.current += 1; player.current.reset(); setPlaying(false) }
  useEffect(() => () => { round.current += 1; player.current.reset() }, [])
  const play = async (from = at) => {
    stop()
    const mine = round.current
    player.current.unlock()
    setPlaying(true)
    let next = api.speak(parts[from].text, language)
    for (let i = from; i < parts.length; i += 1) {
      const url = await next.catch(() => '')
      if (mine !== round.current) return
      // The part after is fetched while this one plays, so the show has no gaps.
      if (parts[i + 1]) { next = api.speak(parts[i + 1].text, language); next.catch(() => undefined) }
      setAt(i)
      if (url) await player.current.playUrl(url).catch(() => undefined)
      else await new Promise((resolve) => window.setTimeout(resolve, 2600))
      if (mine !== round.current) return
    }
    setPlaying(false)
    setAt(0)
  }
  const jump = (to: number) => { const next = Math.min(parts.length - 1, Math.max(0, to)); setAt(next); if (playing) void play(next) }
  const part = parts[at]
  const scene = useMemo(() => ({ ...part, playing, share: parts.length ? at / Math.max(1, parts.length - 1) : 0 }), [part, playing, at, parts.length])
  return <Page title={t.lf_radio} eyebrow={t.rd_eyebrow}>
    <Scene name="radio" state={scene} label={t.lf_radio} height={330} onPick={() => (playing ? stop() : parts.length && void play())} />
    {!data && !error && <Loading rows={3} />}
    {error && !data && <Empty art="bell" text={t.tryAgain} />}
    {part && <>
      <Bubble>{part.text}</Bubble>
      <div className="life-deck"><button className="icon-btn soft" aria-label={t.rd_back} onClick={() => jump(at - 1)}><SkipBack size={20} /></button><button className="life-play" disabled={!config?.voice.tts} aria-label={playing ? t.rd_pause : t.rd_play} onClick={() => (playing ? stop() : void play())}>{playing ? <Pause size={28} /> : <Play size={28} />}</button><button className="icon-btn soft" aria-label={t.rd_next} onClick={() => jump(at + 1)}><SkipForward size={20} /></button></div>
      <div className="life-track">{parts.map((row, i) => { const Icon = PARTS[row.kind] ?? RadioIcon; return <button key={i} className={i === at ? 'on' : i < at ? 'past' : ''} aria-pressed={i === at} onClick={() => jump(i)}><span className="feature-icon"><Icon size={16} /></span><small>{t[`rd_p_${row.kind}` as 'rd_p_sky']}</small></button> })}</div>
    </>}
    <p className="tiny">{t.rd_note}</p>
  </Page>
}

const TOPICS: [string, LucideIcon][] = [['hello', Hand], ['need', ListChecks], ['water', Droplets], ['cut', Scissors], ['fear', Bug]]

export function Talk() {
  const { t, language, place, cropName, go } = useApp()
  const [crop, setCrop] = useState(place.crop ?? '')
  useEffect(() => { if (place.crop) setCrop(place.crop) }, [place])
  const { data } = useData<{ talk: Json | null; crops: Json[] }>(`/life/crop?crop=${crop}`)
  const [about, setAbout] = useState('hello')
  const [speaking, setSpeaking] = useState(false)
  const [poke, setPoke] = useState(0)
  const talk = data?.talk
  const say = async (topic: string) => { setAbout(topic); setSpeaking(true); haptic.tap(); await speakOnce(talk!.lines[topic], language); setSpeaking(false) }
  const scene = useMemo(() => ({ crop: talk?.crop, share: talk ? talk.age / talk.days : 0.5, mood: talk?.mood ?? 'happy', speaking, poke }), [talk, speaking, poke])
  return <Page title={t.lf_talk} eyebrow={t.tk_eyebrow}>
    <Scene name="talking" state={scene} label={t.lf_talk} height={360} onPick={() => { if (!talk) return; setPoke(poke + 1); void say(TOPICS[(TOPICS.findIndex(([name]) => name === about) + 1) % TOPICS.length][0]) }} />
    {!data && <Loading rows={2} />}
    {data && !talk && <Empty art="sprout" text={t.tk_none}><button className="btn" onClick={() => go('crops')}>{t.myCrops}</button></Empty>}
    {talk && <>
      {data!.crops.length > 1 && <Chips label={t.crop} value={talk.id} onChange={setCrop} options={data!.crops.map((row) => [row.id, cropName(row.crop)])} />}
      <Bubble>{talk.lines[about]}</Bubble>
      <div className="life-topics">{TOPICS.map(([name, Icon]) => <button key={name} className={about === name ? 'on' : ''} aria-pressed={about === name} onClick={() => void say(name)}><span className="feature-icon"><Icon size={17} /></span>{t[`tk_${name}` as 'tk_hello']}</button>)}</div>
      <div className="figures"><div className="figure"><b>{t[`tk_m_${talk.mood}` as 'tk_m_happy']}</b><small>{t.tk_mood}</small></div><div className="figure"><b>{talk.age} / {talk.days}</b><small>{t.tk_days}</small></div>{talk.water && <div className="figure"><b>{talk.water.daily_mm} mm</b><small>{t.tk_drinks}</small></div>}</div>
      <p className="tiny">{t.tk_note}</p><Source {...talk.source} />
    </>}
  </Page>
}

const SEES = ['work', 'crops', 'money', 'land'] as const

export function Family() {
  const { t, tr, language, toast, cropName } = useApp()
  const { data, reload } = useData<{ members: Json[]; farms: Json[] }>('/life/family')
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
  const act = async (job: () => Promise<unknown>, done?: string) => { setBusy(true); try { await job(); await reload(); haptic.success(); if (done) toast(done) } catch { toast(t.tryAgain) } finally { setBusy(false) } }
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
  return <Page title={t.lf_family} eyebrow={t.fm_eyebrow}>
    <Tabs label={t.lf_family} value={tab} onChange={setTab} options={[['mine', t.fm_mine], ['theirs', t.fm_theirs]]} />
    {tab === 'mine' && <>
      <Scene name="home" state={scene} label={t.lf_family} height={320} onPick={(id) => flip(id)} />
      <p className="small">{adding || !member ? t.fm_choose : fmt(t.fm_canSee, { name: member.name })}</p>
      <div className="life-doors">{SEES.map((id) => <button key={id} disabled={busy} aria-pressed={open.includes(id)} className={open.includes(id) ? 'on' : ''} onClick={() => flip(id)}>{t[`fm_${id}`]}<small>{open.includes(id) ? t.fm_open : t.fm_shut}</small></button>)}</div>
      {!data && <Loading rows={2} />}
      {members.map((row) => <div key={row.id} className={`life-person ${row.id === member?.id && !adding ? 'on' : ''}`}><button className="grow" onClick={() => { setAt(row.id); setAdding(false) }}><b>{row.name}</b> <Demo on={row.demo} /><small>{[row.relation && (t[`fm_r_${row.relation}` as 'fm_r_son'] ?? row.relation), row.status === 'joined' ? t.fm_joined : fmt(t.fm_waiting, { day: dayText(row.until.slice(0, 10), language) })].filter(Boolean).join(' · ')}</small></button>
        {row.status !== 'joined' && <button className="chip sm" onClick={() => void share(row)}><Share2 size={14} />{row.code}</button>}
        <button className="icon-btn" aria-label={fmt(t.fm_stop, { name: row.name })} disabled={busy} onClick={() => void act(() => api.del(`/life/family/${row.id}`))}><Trash2 size={17} /></button></div>)}
      {adding ? <div className="card"><Field label={t.fm_name}><input value={name} maxLength={40} onChange={(event) => setName(event.target.value)} /></Field>
        <Chips label={t.fm_relation} value={relation} onChange={setRelation} options={(['son', 'daughter', 'wife', 'husband', 'brother', 'helper'] as const).map((id) => [id, t[`fm_r_${id}`]])} />
        <div className="row"><button className="btn grow" disabled={busy || !name.trim()} onClick={() => void act(async () => { const made = await api.post<Json>('/life/family', { name, relation, sees }); setAdding(false); setName(''); setAt(made.id) })}><KeyRound size={18} />{t.fm_make}</button><button className="btn soft" onClick={() => setAdding(false)}>{t.close}</button></div></div>
        : <button className="btn block" onClick={() => setAdding(true)}><UserPlus size={18} />{t.fm_add}</button>}
      <p className="tiny">{t.fm_note}</p>
    </>}
    {tab === 'theirs' && <>
      {farm?.land?.[0]?.points && <Farm3D className="life-farm" label={t.farm3d} plan={{ points: farm.land[0].points, heights: farm.land[0].height, soil: farm.land[0].soil?.texture }} />}
      {data?.farms.map((row) => <div className="card" key={row.id}><h2 className="subtitle">{row.farmer}</h2><p className="small">{row.village}</p>
        {row.money && <div className="figures"><div className="figure"><b>{rupee(row.money.income)}</b><small>{t.income}</small></div><div className="figure"><b>{rupee(row.money.expense)}</b><small>{t.expense}</small></div><div className="figure"><b>{rupee(row.money.profit)}</b><small>{t.profit}</small></div></div>}
        {row.crops?.map((crop: Json, i: number) => <p key={i} className="life-bar"><span>{cropName(crop.crop)}</span><i><b style={{ width: `${crop.percent}%` }} /></i><small>{crop.percent}%</small></p>)}
        {row.tasks && <ul className="ticks">{row.tasks.map((task: Json) => <li key={task.id}><ListChecks size={14} /><span>{tr(task.title)} · {dayText(task.day, language)}</span></li>)}</ul>}
        {row.tasks && <form className="row life-ask" onSubmit={(event) => { event.preventDefault(); if (work.trim().length > 1) void act(async () => { await api.post(`/life/family/${row.id}/tasks`, { title: work.trim() }); setWork('') }, t.fm_added) }}><input value={work} onChange={(event) => setWork(event.target.value)} aria-label={t.fm_task} placeholder={t.fm_task} /><button className="btn soft" aria-label={t.fm_addTask} disabled={busy}><Plus size={18} /></button></form>}
      </div>)}
      {data && !data.farms.length && <Empty art="house" text={t.fm_noFarm} />}
      <form className="card" onSubmit={(event) => { event.preventDefault(); void act(async () => { await api.post('/life/family/join', { code }); setCode('') }, t.fm_joined) }}><Field label={t.fm_code}><input value={code} maxLength={12} autoCapitalize="characters" onChange={(event) => setCode(event.target.value.toUpperCase())} /></Field><button className="btn block" disabled={busy || code.length < 6}>{t.fm_join}</button></form>
    </>}
  </Page>
}

export function School() {
  const { t, tr, language, cropName, home } = useApp()
  const [crop, setCrop] = useState('')
  const { data, reload } = useData<{ crop: string; rows: Json[]; at: Json | null }>(`/life/school?crop=${crop}`)
  const rows = data?.rows ?? []
  const badges = rows.filter((row) => row.badge).length
  const [id, setId] = useState('')
  const [step, setStep] = useState(0)
  const [answers, setAnswers] = useState<number[]>([])
  const [right, setRight] = useState<boolean | undefined>()
  const spoken = data?.at
  useEffect(() => { if (spoken?.lesson && rows.some((row) => row.id === spoken.lesson) && Date.now() - Date.parse(spoken.when ?? 0) < 60000) { const from = rows.find((row) => row.id === spoken.lesson)!; setId(spoken.lesson); setStep(99); setAnswers(from.quiz.slice(0, spoken.quiz).map((one: Json, i: number) => (i < spoken.right ? one.answer : -1))) } }, [spoken?.lesson, spoken?.quiz])
  const lesson = rows.find((row) => row.id === id)
  const cards: string[] = lesson?.cards ?? []
  const quiz = lesson && step >= cards.length ? lesson.quiz[answers.length] : null
  const done = lesson && answers.length >= lesson.quiz.length
  const start = (row: Json) => { setId(row.id); setStep(0); setAnswers([]); setRight(undefined); haptic.tap(); void speakOnce(row.cards[0], language) }
  const next = () => { const to = step + 1; setStep(to); void speakOnce(cards[to] ?? [lesson!.quiz[0].ask, ...lesson!.quiz[0].options].join('. '), language) }
  const answer = async (index: number) => {
    const good = index === quiz!.answer
    setRight(good); if (good) haptic.success(); else haptic.tap()
    const all = [...answers, index]
    window.setTimeout(async () => {
      setAnswers(all); setRight(undefined)
      if (all.length >= lesson!.quiz.length) { await api.post(`/life/school/${lesson!.id}`, { crop: data!.crop, answers: all }).catch(() => undefined); await reload() }
    }, 1500)
  }
  const scene = useMemo(() => ({ art: lesson?.art, crop: data?.crop, title: lesson ? lesson.title : data ? cropName(data.crop) : '', badges, total: rows.length, right, score: lesson ? '★'.repeat(lesson.badge ? 3 : 0) : '' }), [lesson, data, badges, rows.length, right, cropName])
  const mine = [...new Set((home?.crops ?? []).map((row) => row.crop))]
  return <Page title={t.lf_school} eyebrow={fmt(t.sc_badges, { n: badges, all: rows.length })}>
    <Scene name="school" state={scene} label={t.lf_school} height={320} />
    {!data && <Loading rows={4} />}
    {mine.length > 1 && !lesson && <Chips label={t.crop} value={data?.crop ?? ''} onChange={setCrop} options={mine.map((one) => [one, cropName(one)])} />}
    {lesson && <div className="card life-lesson">
      {step < cards.length && <><div className="life-dots" aria-hidden>{[...cards, 'q'].map((_, i) => <i key={i} className={i <= step ? 'on' : ''} />)}</div><p className="life-card">{cards[step]}</p><button className="btn block" onClick={next}>{step + 1 < cards.length ? t.sc_next : t.sc_quiz}</button></>}
      {quiz && !done && <><b>{quiz.ask}</b><div className="life-options">{quiz.options.map((text: string, i: number) => <button key={i} disabled={right !== undefined} className={right !== undefined && i === quiz.answer ? 'right' : ''} onClick={() => void answer(i)}><b>{i + 1}</b>{tr(text)}</button>)}</div>{right !== undefined && <Verdict tone={right ? 'good' : 'warn'} title={right ? t.sc_right : fmt(t.sc_wrong, { answer: quiz.options[quiz.answer] })} />}</>}
      {done && <Verdict tone={lesson.badge ? 'good' : 'warn'} icon={Sparkles} title={lesson.badge ? t.sc_won : t.sc_retry}>{fmt(t.sc_score, { n: answers.filter((value, i) => value === lesson.quiz[i].answer).length, all: lesson.quiz.length })}</Verdict>}
      {(done || step > 0) && <div className="row"><button className="btn soft grow" onClick={() => start(lesson)}>{t.sc_again}</button><button className="btn soft grow" onClick={() => setId('')}>{t.sc_all}</button></div>}
      <Source {...lesson.source} />
    </div>}
    {!lesson && <div className="life-lessons">{rows.map((row) => <button key={row.id} className={row.badge ? 'won' : ''} onClick={() => start(row)}><span className="feature-icon">{row.badge ? <Sparkles size={17} /> : <Play size={16} />}</span><span className="grow"><b>{row.title}</b><small>{row.badge ? t.sc_earned : t[`sc_a_${row.art}` as 'sc_a_stage']}</small></span></button>)}</div>}
  </Page>
}

export function Story() {
  const { t, place, language, cropName, go, toast, profile } = useApp()
  const [tab, setTab] = useState<'film' | 'back'>(place.view === 'back' ? 'back' : 'film')
  useEffect(() => { if (place.view) setTab(place.view === 'back' ? 'back' : 'film') }, [place])
  const [crop, setCrop] = useState('')
  const { data } = useData<{ story: Json | null }>(tab === 'film' ? `/life/story?crop=${crop}` : null)
  const back = useData<Json>(tab === 'back' ? '/life/replay' : null)
  const story = data?.story
  const [at, setAt] = useState(0.55)
  const [playing, setPlaying] = useState(false)
  const [making, setMaking] = useState(0)
  const stage = useRef<LifeStage | null>(null)
  useEffect(() => {
    if (!playing) return
    const began = performance.now()
    let frame = 0
    const run = (now: number) => { const share = Math.min(1, (now - began) / 16000); setAt(share); if (share < 1) frame = requestAnimationFrame(run); else setPlaying(false) }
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
  const film = async () => {
    if (!stage.current || making || !story) return
    setPlaying(false); setMaking(0.01)
    try {
      const photos = (await Promise.all(story.photos.slice(0, 4).map((id: string) => pictureOf(id).catch(() => '')))).filter(Boolean) as string[]
      const file = await makeFilm(stage.current, { lines, name: profile?.name ?? '', crop: story.crop, title: fmt(t.st_title, { crop: cropName(story.crop) }), photos, rain: Boolean(story.sky?.rain) }, setMaking)
      await saveFile(file)
      haptic.success()
    } catch { toast(t.st_noFilm) } finally { setMaking(0); setAt(0.55) }
  }
  return <Page title={t.lf_story} eyebrow={t.st_eyebrow}>
    <Tabs label={t.lf_story} value={tab} onChange={setTab} options={[['film', t.lf_s_film], ['back', t.lf_s_back]]} />
    {tab === 'film' && <>
      {data && !story && <Empty art="sprout" text={t.st_none}><button className="btn" onClick={() => go('crops')}>{t.myCrops}</button></Empty>}
      {(!data || story) && <div className="life-over life-film"><Scene name="season" state={scene} label={t.lf_story} height={380} onStage={(made) => { stage.current = made }} />{line && <div className="life-caption"><b>{line.title}</b>{line.note && <small>{line.note}</small>}</div>}{making > 0 && <span className="life-wait"><span className="spinner" />{fmt(t.st_making, { n: Math.round(making * 100) })}</span>}</div>}
      {story && <>
        <Slide label={t.st_when} value={Math.round(at * 100)} min={0} max={100} show={(n) => fmt(t.st_day, { n: Math.round((story.days * n) / 100) })} onChange={(n) => { setPlaying(false); setAt(n / 100) }} />
        <div className="row"><button className="btn grow" disabled={making > 0} onClick={() => setPlaying(!playing)}>{playing ? <Pause size={18} /> : <Play size={18} />}{playing ? t.rd_pause : t.st_play}</button><button className="btn soft grow" disabled={making > 0} onClick={() => void film()}><Film size={18} />{t.st_save}</button></div>
        {story.others.length > 1 && <Chips label={t.crop} value={story.id} onChange={setCrop} options={story.others.map((row: Json) => [row.id, `${cropName(row.crop)} · ${dayText(row.sown, language)}`])} />}
        <div className="figures"><div className="figure"><b>{rupee(story.income)}</b><small>{t.income}</small></div><div className="figure"><b>{rupee(story.expense)}</b><small>{t.expense}</small></div><div className={`figure ${story.profit < 0 ? 'down' : 'up'}`}><b>{rupee(story.profit)}</b><small>{t.profit}</small></div></div>
        {story.sky && <Source {...story.sky.source} />}
      </>}
    </>}
    {tab === 'back' && <Back data={back.data} />}
  </Page>
}

function Back({ data }: { data: Json | null }) {
  const { t, cropName, language, go } = useApp()
  const [sale, setSale] = useState(0)
  const [at, setAt] = useState<number | null>(null)
  const rows: Json[] = data?.rows ?? []
  const start = Math.max(0, rows.findIndex((row) => row.id === data?.missed?.id))
  const row = rows[Math.min(sale || start, rows.length - 1)]
  const points: Json[] = row?.points ?? []
  const index = at ?? Math.max(0, points.findIndex((p) => p.week === (row?.best?.week ?? 0)))
  const point = points[index]
  const scene = useMemo(() => ({ points, at: index }), [row, index])
  if (!data) return <Loading rows={4} />
  if (!row) return <Empty art="coins" text={t.rp_none}><button className="btn" onClick={() => go('money')}>{t.moneyTitle}</button></Empty>
  const top = Math.max(...data.months.map((m: Json) => m.level), 1)
  return <>
    <Scene name="river" state={scene} label={t.lf_s_back} height={320} onPick={(id) => { haptic.tap(); setAt(Number(id)) }} />
    <Slide label={t.rp_slide} value={index} min={0} max={points.length - 1} show={() => point ? dayText(point.day, language) : ''} onChange={setAt} />
    {point && <Verdict tone={point.gain > 0 ? 'warn' : 'good'} title={point.week === 0 ? fmt(t.rp_sold, { rate: rupee(row.rate) }) : point.gain > 0 ? fmt(t.rp_more, { amount: rupee(point.gain) }) : fmt(t.rp_less, { amount: rupee(-point.gain) })}>{fmt(t.rp_line, { crop: cropName(row.crop), qty: row.quantity, day: dayText(row.day, language) })}{row.guessed ? ` · ${t.rp_guess}` : ''}</Verdict>}
    {rows.length > 1 && <Chips label={t.rp_sales} value={row.id} onChange={(id) => { setSale(rows.findIndex((one) => one.id === id) || 0.001); setAt(null) }} options={rows.map((one) => [one.id, `${cropName(one.crop)} · ${dayText(one.day, language)}`])} />}
    {data.months.length > 6 && <Section title={fmt(t.rp_months, { crop: cropName(data.crop) })}><div className="life-months">{data.months.map((m: Json) => <span key={m.month} className={m.month === data.top?.month ? 'top' : ''}><i style={{ height: `${Math.max(6, (m.level / top) * 76)}px` }} /><small>{monthShort(m.month, language)}</small></span>)}</div>{data.top && <p className="small">{fmt(t.rp_plan, { crop: cropName(data.crop), month: monthShort(data.top.month, language), share: data.top.level - 100 })}</p>}</Section>}
    <p className="tiny">{t.rp_note}</p><Source name={data.source.name} url={data.source.url} />
  </>
}

import { ArrowLeftRight, Coins, FileText, FolderCheck, ListFilter, MapPin, Mic, Phone, Route as Road } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Tabs } from '../components/Kit'
import { Empty, Loading, Page, SearchBox } from '../components/Ui'
import { api, useData } from '../lib/api'
import { rupee } from '../lib/format'
import { openLink } from '../lib/native'
import type { Json } from '../lib/types'
import { useVoice } from '../lib/voice'
import { fmt, useApp } from '../state'
import '../styles/schemes.css'
import { useQuick } from './books/keep'
import { Compare } from './schemes/Compare'
import { fit, known, nextQuestions, yearly, type Answers, type Fit, type Plan, type State } from './schemes/fit'
import { BRANCHES, dial, FORM_OF } from './schemes/kinds'
import { SchemeRows } from './schemes/List'
import { Papers, type Held } from './schemes/Papers'
import { Quiz } from './schemes/Quiz'
import { SchemeSheet } from './schemes/SchemeSheet'
import { Claims, type Claim } from './schemes/Track'
import { Fruit, Tree } from './schemes/Tree'

export { Forms } from './schemes/Forms'

const TABS = ['list', 'papers', 'applications', 'help'] as const
type Tab = (typeof TABS)[number]

export function Schemes() {
  const { t, tr, place, go, profile, show, crops, setProfile } = useApp()
  const { begin } = useVoice()
  const { data, error } = useData<{ rows: Plan[]; helplines: Json[] }>('/schemes')
  const { data: forms } = useData<Json[]>('/forms')
  const kept = useQuick<Answers>('answers')
  const papers = useQuick<{ state: 'have' | 'need' }>('papers')
  const claims = useQuick<Claim>('applications')
  const [tab, setTab] = useState<Tab>('list')
  const [query, setQuery] = useState('')
  const [only, setOnly] = useState<State | 'all'>('all')
  const [branch, setBranch] = useState<string | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const [pair, setPair] = useState<string[] | null>(null)
  const [ripened, setRipened] = useState(0)
  const lists = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (TABS.includes(place.view as Tab)) { setOpenId(null); return setTab(place.view as Tab) }
    if (place.view?.includes('~')) { setOpenId(null); return setPair(place.view.split('~')) }
    if (data?.rows.some((row) => row.id === place.view)) setOpenId(place.view!)
  }, [data, place])

  const told = useMemo(() => known(profile, (profile?.crops ?? []).map((id) => crops.find((crop) => crop.id === id)?.category ?? '')), [profile, crops])
  const { key: _key, at: _at, ...mine } = (kept.map.get('mine') ?? {}) as Json
  const answers: Answers = { ...told, ...mine }
  const judged = (given: Answers) => (data?.rows ?? []).map((row) => fit(row, given))
  const all = useMemo(() => judged(answers), [data, JSON.stringify(answers)])
  const rows = useMemo(() => all.filter((row) => profile?.state || row.plan.level !== 'state'), [all, profile?.state])
  const held = Object.fromEntries(papers.list.map((row) => [row.key, row.state])) as Held
  const acres = profile?.land_acres || 1
  const cash = yearly(rows, acres)
  const count = (state: State) => rows.filter((row) => row.state === state).length

  const answer = (name: string, value: boolean | null) => {
    const { [name]: _old, ...rest } = mine as Answers
    const next = value === null ? rest : { ...rest, [name]: value }
    setRipened(Math.max(0, judged({ ...told, ...next }).filter((row) => row.state === 'ripe').length - all.filter((row) => row.state === 'ripe').length))
    kept.put('mine', Object.keys(next).length ? next : null)
    if (name === 'owner' && value !== null) void api.patchMe({ owner: value } as Json).then(setProfile).catch(() => undefined)
  }
  const jump = () => window.setTimeout(() => lists.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
  const showOnly = (state: State | 'all') => { setTab('list'); setBranch(null); setOnly(only === state ? 'all' : state); jump() }
  const open = (row: Fit) => { setPair(null); setOpenId(row.plan.id) }
  const kinds = BRANCHES.find(([key]) => key === branch)?.[1]
  const shown = rows.filter((row) => (only === 'all' || row.state === only) && (!kinds || kinds.includes(row.plan.category)) && `${row.plan.name} ${tr(row.plan.name)} ${row.plan.benefit} ${tr(row.plan.benefit)}`.toLowerCase().includes(query.trim().toLowerCase())).sort((a, b) => Number(b.plan.id === 'pm-kisan') - Number(a.plan.id === 'pm-kisan'))
  const tracked = claims.list.filter((claim) => claim.status).map((claim) => ({ claim, plan: all.find((row) => row.plan.id === claim.key)?.plan })).filter((row): row is { claim: typeof row.claim; plan: Plan } => Boolean(row.plan))
  const current = all.find((row) => row.plan.id === openId) ?? null

  return (
    <Page eyebrow={profile?.state ? tr(profile.state) : undefined} title={t.schemesTitle} className="sc-page">
      {!data ? error ? <Empty art="cloud" text={t.noNetwork} /> : <Loading rows={8} /> : <>
        <div className="sc-top">
          <div className="sc-side">
            <Quiz queue={nextQuestions(rows)} answers={answers} set={answer} ripened={ripened} state={Boolean(profile?.state)} />
            {cash.total > 0 && <div className="sc-cash"><span className="glyph-sm"><Coins size={19} /></span><span className="grow"><small>{t.sc_cashTitle}</small><b>{rupee(cash.total)}</b><small>{cash.from.map((row) => tr(row.plan.name)).join(' + ')}. {t.sc_cashNote}</small></span></div>}
          </div>
          <div className="sc-grove">
            <Tree fits={rows} applied={new Set(tracked.map((row) => row.plan.id))} onPick={open} onBranch={(key) => { setTab('list'); setOnly('all'); setBranch(key); jump() }} />
            <div className="sc-legend" role="group" aria-label={t.sc_filter}>{(['ripe', 'green', 'grey'] as State[]).map((state) => <button type="button" key={state} aria-pressed={only === state} className={only === state ? 'on' : ''} onClick={() => showOnly(state)}><Fruit state={state} size={22} /><b>{count(state)}</b><span>{state === 'ripe' ? t.sc_ripe : state === 'green' ? t.sc_green : t.sc_grey}</span></button>)}</div>
          </div>
        </div>
        <div ref={lists} className="sc-lists">
          <Tabs<Tab> label={t.sc_sections} value={tab} onChange={setTab} options={[['list', t.sc_tabList, ListFilter], ['papers', t.sc_tabPapers, FolderCheck], ['applications', t.sc_tabClaims, Road], ['help', t.sc_tabHelp, Phone]]} />
          {tab === 'list' && <>
            <SearchBox value={query} onChange={setQuery} label={t.searchScheme} />
            <div className="sc-tools">{branch || only !== 'all' ? <button type="button" className="chip sm on" onClick={() => { setBranch(null); setOnly('all') }}>{branch ? t[branch as 'stage_money'] : only === 'ripe' ? t.sc_ripe : only === 'green' ? t.sc_green : t.sc_grey} ×</button> : <span className="small">{fmt(t.schemesCount, { n: shown.length })}</span>}
              {rows.length > 1 && <button type="button" className="link" onClick={() => setPair([shown[0] ?? rows[0], shown[1] ?? rows[1]].map((row) => row.plan.id))}><ArrowLeftRight size={16} />{t.sc_compare}</button>}</div>
            {shown.length ? <SchemeRows rows={shown} onOpen={open} /> : <Empty art="search" text={t.nothingFound} />}
            <button type="button" className="btn soft block" onClick={() => { show('voice'); begin(t.ask5) }}><Mic size={18} />{t.schemesAsk}</button>
          </>}
          {tab === 'papers' && <Papers fits={rows} held={held} set={(key, state) => papers.put(key, { state })} onOpen={open} />}
          {tab === 'applications' && <Claims rows={tracked} onOpen={(plan) => setOpenId(plan.id)}><button type="button" className="btn soft" onClick={() => showOnly('ripe')}>{t.sc_seeRipe}</button></Claims>}
          {tab === 'help' && <div className="sc-help"><button type="button" className="btn soft block" onClick={() => void openLink(`https://www.google.com/maps/search/${encodeURIComponent(`Krishi Seva Kendra agriculture office ${profile?.district ?? ''}`)}`)}><MapPin size={17} />{t.officeNear}</button>
            {data.helplines.filter((row) => !row.state || !profile?.state || row.state === profile.state).map((row) => <button type="button" className="sc-phone" key={row.number + row.name} aria-label={`${tr(row.name)}, ${row.number}`} onClick={() => void openLink(dial(row.number))}><span className="glyph-sm"><Phone size={17} /></span><span className="grow"><b>{tr(row.name)}</b><small>{tr(row.for)}{row.hours ? ` · ${tr(row.hours)}` : ''}</small></span><em>{row.number}</em></button>)}</div>}
          <button type="button" className="sc-forms" onClick={() => go('forms')}><FileText size={20} /><span className="grow"><b>{t.formsTitle}</b><small>{t.formsBody}</small></span></button>
        </div>
      </>}
      <SchemeSheet row={current} onClose={() => setOpenId(null)} answers={answers} answer={answer} held={held} setPaper={(key, state) => papers.put(key, { state })} claim={openId ? claims.map.get(openId) : undefined} put={(claim) => openId && claims.put(openId, claim as Claim | null)} acres={acres}
        hasForm={Boolean(openId && forms?.some((form) => form.form === FORM_OF[openId]))} onCompare={() => { const other = rows.find((row) => row.plan.id !== openId && row.plan.category === current?.plan.category) ?? rows.find((row) => row.plan.id !== openId); setPair([openId!, other?.plan.id ?? openId!]); setOpenId(null) }} />
      <Compare rows={all} pair={pair} set={setPair} held={held} onClose={() => setPair(null)} onOpen={open} />
    </Page>
  )
}

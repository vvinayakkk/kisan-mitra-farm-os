import { Beaker, CalendarCheck, CloudRain, Droplets, Flag, MoveHorizontal, ScanSearch, Sprout, TestTube, Wheat, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { Icon } from '../../components/Glyph'
import { Stepper, Tabs, Verdict } from '../../components/Kit'
import { Field, Page, Section, Source } from '../../components/Ui'
import { api, useData } from '../../lib/api'
import { cropArt } from '../../lib/art'
import { addDays, dayText, gap, monthShort, rupee, short, todayIso } from '../../lib/format'
import type { CropInfo, Disease } from '../../lib/types'
import { fmt, useApp } from '../../state'
import { cutMonths, litresOf, middle, monthOf, nextSowing, soilFit, sowMonths, stagesFrom, useDrag, useHint, usePrices, useUndo, worth } from './lib'
import { Road } from './Road'

const BACK = 30
const AHEAD = 300

/** Everything about one crop, led by a sowing date the farmer can slide along the year. */
export function CropPage({ info }: { info: CropInfo }) {
  const { t, tr, home, cropName, language, toast, refresh, go } = useApp()
  const growing = home?.crops.find((item) => item.crop === info.id)
  const [sown, setSown] = useState(() => nextSowing(info))
  const [acres, setAcres] = useState(home?.profile.land_acres || 1)
  const [tab, setTab] = useState<'work' | 'need' | 'sick'>('work')
  const [busy, setBusy] = useState(false)
  const [bar, offer] = useUndo()
  const { board, priceOf } = usePrices()
  const price = priceOf(info.id)
  const stages = stagesFrom(info, sown)
  const harvest = addDays(sown, info.days)
  const sowOk = sowMonths(info).has(monthOf(sown))
  const cutOk = cutMonths(info).has(monthOf(harvest))
  const sum = worth(info, price, acres)
  const fit = soilFit(info, home?.fields[0]?.soil)
  const week = home?.weather?.days ?? []
  const inWeek = week.length > 0 && sown >= todayIso() && sown <= week.at(-1)!.day
  const rain = week.filter((day) => day.day >= sown && day.day <= addDays(sown, 3)).reduce((total, day) => total + day.rain, 0)
  const start = async () => {
    setBusy(true)
    try {
      const reply = await api.tool('start_crop', { crop: info.id, sown, acres })
      await refresh()
      offer(t.cropStarted, async () => { if (reply.card) await api.card(reply.card.id, 'undo') })
    } catch { toast(t.tryAgain) }
    setBusy(false)
  }
  const [n, p, k] = info.npk_kg_acre
  const need = (Icon: LucideIcon, value: string, label: string, view: string) => <button type="button" onClick={() => go('tools', { crop: info.id, view })}><Icon size={22} strokeWidth={1.7} /><b>{value}</b><small>{label}</small></button>
  return <Page title={cropName(info.id)} eyebrow={fmt(t.cropDays, { n: info.days })} className="cr-page">
    <section className="card cr-sim">
      <SowLine info={info} sown={sown} setSown={setSown} />
      <Field label={t.sowingDate}><input type="date" value={sown} min={addDays(todayIso(), -400)} max={addDays(todayIso(), AHEAD)} onChange={(event) => event.target.value && setSown(event.target.value)} /></Field>
    </section>
    <div className="cr-split">
      <div>
        <Verdict tone={sowOk && cutOk ? 'good' : sowOk ? 'plain' : 'warn'} icon={CalendarCheck} title={sowOk ? t.cr_sowOk : fmt(t.cr_sowOff, { months: [...sowMonths(info)].map((month) => monthShort(month, language)).join(', ') })}>
          <span>{cutOk ? fmt(t.cr_cutOk, { month: monthShort(monthOf(harvest), language) }) : fmt(t.cr_cutOff, { month: monthShort(monthOf(harvest), language) })}</span></Verdict>
        {inWeek && <p className="cr-rain"><CloudRain size={18} />{fmt(t.cr_rainSow, { mm: Math.round(rain) })}</p>}
      </div>
      <div className="cr-start"><Stepper label={t.landAcres} value={acres} step={0.25} min={0.25} onChange={setAcres} />
        <button className="btn block" disabled={busy} onClick={() => void start()}>{busy ? <span className="spinner" /> : <><Sprout size={18} />{t.makeCalendar}</>}</button>
        {growing && <button type="button" className="link" onClick={() => go('crops', { view: `mine:${growing.id}` })}>{t.cr_growingNow}</button>}</div>
    </div>
    <div className="cr-cash"><button type="button" onClick={() => go('tools', { crop: info.id, view: 'profit' })}><small>{t.expense}</small><b>{short(sum.cost)}</b></button><i>→</i><button type="button" onClick={() => go('price', { crop: info.id })}><small>{t.cr_mayBring}</small><b>{sum.income === null ? '—' : short(sum.income)}</b></button><i>=</i><button type="button" className={(sum.left ?? 0) < 0 ? 'bad' : 'good'} onClick={() => go('tools', { crop: info.id, view: 'breakeven' })}><small>{t.cr_left}</small><b>{sum.left === null ? '—' : short(sum.left)}</b></button></div>
    <p className="tiny">{price === null ? t.noPrice : fmt(t.cr_cashNote, { price: rupee(price), q: middle(info) })}{info.msp ? ` ${t.msp}: ${rupee(info.msp.price)}.` : ''}</p>
    <div style={{ marginTop: 20 }}><Tabs label={cropName(info.id)} value={tab} onChange={setTab} options={[['work', t.cr_tabWork], ['need', t.cr_tabNeed], ['sick', t.cr_tabSick]]} /></div>
    {tab === 'work' && <Section title={t.cr_roadTitle}><div className="card"><Road key={sown} stages={stages} day={null} crop={info.id} offer={offer} /></div></Section>}
    {tab === 'need' && <Section title={fmt(t.cr_needTitle, { n: acres })}>
      <div className="cr-needs">
        {info.seed_kg_acre > 0 && need(Wheat, `${(info.seed_kg_acre * acres).toLocaleString('en-IN', { maximumFractionDigits: 1 })} kg`, t.cat_seed, 'seed')}
        {need(Beaker, `${Math.round(n * acres)}-${Math.round(p * acres)}-${Math.round(k * acres)}`, t.cr_npk, 'fertiliser_dose')}
        {need(Droplets, fmt(t.cr_lakh, { n: Math.round(litresOf(info.water_mm, acres) / 1e5) }), t.cr_waterFull, 'pump')}
        {need(Sprout, `${info.spacing_cm.join(' × ')} cm`, t.cr_spacing, 'plants')}
        {need(Flag, `${info.yield_q_acre.map((q) => Math.round(q * acres)).join('–')} q`, t.yieldLikely, 'bags')}
        <button type="button" onClick={() => go('land')} className={fit === false ? 'warn' : ''}><TestTube size={22} strokeWidth={1.7} /><b>pH {info.ph.join('–')}</b><small>{fit === null ? t.cr_soilUnknown : fmt(fit ? t.cr_soilOk : t.cr_soilOff, { n: home!.fields[0].soil!.ph })}</small></button>
      </div><p className="small" style={{ marginTop: 10 }}>{tr(info.soil)}</p><Source {...info.source} /></Section>}
    {tab === 'sick' && <Problems crop={info.id} />}
    {board && <Source name={board.source.name} url={board.source.url} asOf={board.as_of} />}
    {bar}
  </Page>
}

function Problems({ crop }: { crop: string }) {
  const { t, tr, go } = useApp()
  const { data } = useData<{ library: Disease[] }>('/doctor')
  const [open, setOpen] = useState('')
  const rows = data?.library.filter((item) => item.crops.includes(crop)) ?? []
  return <Section title={t.cr_sickTitle} action={<button className="link" onClick={() => go('doctor', { crop, view: 'camera' })}><ScanSearch size={17} />{t.checkPlant}</button>}>
    {data && !rows.length && <p className="soft-line">{t.nothingFound}</p>}
    {rows.map((item) => <div key={item.id} className={`cr-sick ${open === item.id ? 'on' : ''}`}><button type="button" aria-expanded={open === item.id} onClick={() => setOpen(open === item.id ? '' : item.id)}><span className="glyph" style={{ width: 38, height: 38 }}><Icon name={/insect|pest|mite/.test(item.kind) ? 'bug' : 'leaf'} /></span><span className="grow"><b>{tr(item.name)}</b><small>{tr(item.symptoms[0])}</small></span></button>
      {open === item.id && <div><b className="small-title">{t.doNow}</b><ul className="ticks">{item.now.map((line) => <li key={line}>{tr(line)}</li>)}</ul><b className="small-title">{t.prevent}</b><ul className="ticks">{item.prevent.map((line) => <li key={line}>{tr(line)}</li>)}</ul><Source {...item.source} /></div>}</div>)}
  </Section>
}

/** The crop's stages as a block that slides over the months. Green months suit sowing, gold months suit harvest. */
function SowLine({ info, sown, setSown }: { info: CropInfo; sown: string; setSown: (day: string) => void }) {
  const { t, language } = useApp()
  const [hint, used] = useHint('sow')
  const first = addDays(todayIso(), -BACK)
  const span = BACK + AHEAD + Math.max(60, info.days - 100)
  const x = (day: string) => 14 + (gap(first, day) / span) * 332
  const drag = useDrag((at) => { used(); const days = Math.round(((at - 14) / 332) * span); setSown(addDays(first, Math.min(BACK + AHEAD, Math.max(0, days)))) })
  const months = Array.from({ length: Math.ceil(span / 30.4) + 1 }, (_, i) => { const date = new Date(`${first.slice(0, 7)}-01T12:00:00`); date.setMonth(date.getMonth() + i); return date.toISOString().slice(0, 10) }).filter((day) => x(day) < 340)
  const stages = stagesFrom(info, sown)
  const left = x(sown)
  const right = Math.min(350, x(addDays(sown, info.days)))
  return <div className="cr-sow">
    <svg viewBox="0 0 360 176" role="img" aria-label={`${t.sowing} ${dayText(sown, language)}, ${t.harvest} ${dayText(addDays(sown, info.days), language)}`}>
      <clipPath id="cr-sow"><rect x="6" y="0" width="348" height="176" rx="14" /></clipPath>
      <g clipPath="url(#cr-sow)">
        <rect x="6" y="98" width="348" height="78" fill="#efe6d4" />
        {months.map((day, i) => { const from = Math.max(6, x(day)); const to = Math.min(354, x(months[i + 1] ?? addDays(day, 30))); const month = monthOf(day); const sow = sowMonths(info).has(month); const cut = cutMonths(info).has(month)
          return <g key={day}>{sow && <rect x={from} y="128" width={to - from} height="9" fill="var(--sage)" />}{cut && <rect x={from} y="139" width={to - from} height="9" fill="var(--sun)" />}<path d={`M${from} 126v24`} stroke="#d8ccb2" />{(months.length < 15 || i % 2 === 0) && to - from > (months.length < 15 ? 17 : 9) && <text x={from + 3} y="166" fontSize="11" fill="var(--muted)" fontWeight="600">{monthShort(month, language).slice(0, 3)}</text>}</g> })}
        {stages.map((stage, i) => { const from = x(stage.from); const to = Math.min(354, x(stage.to)); const tall = 14 + ((i + 1) / stages.length) * 40
          return to > from && <g key={i}><rect x={from} y="98" width={to - from - 1.5} height="24" rx="4" fill={info.color} opacity={0.45 + (0.55 * (i + 1)) / stages.length} />{Array.from({ length: Math.max(1, Math.floor((to - from) / 13)) }, (_, j) => { const cx = from + 7 + j * 13; return cx < to - 2 && <path key={j} d={`M${cx} 98v${-tall}M${cx} ${98 - tall * 0.45}q-6 -1 -6 -8q6 0 6 8M${cx} ${98 - tall * 0.7}q6 -1 6 -8q-6 0 -6 8`} stroke="var(--sage)" fill="var(--leaf)" strokeWidth="1.5" strokeLinecap="round" /> })}</g> })}
        <path d={`M${x(todayIso())} 60v66`} stroke="var(--clay)" strokeWidth="1.5" strokeDasharray="3 3" />
      </g>
      <text x={Math.min(300, Math.max(8, x(todayIso()) - 14))} y="54" fontSize="11" fill="var(--clay)" fontWeight="600">{x(todayIso()) + 30 < left || left + 30 < x(todayIso()) ? t.today : ''}</text>
      <g transform={`translate(${right} 98)`}><circle r="13" fill="#fff" stroke="var(--sun)" strokeWidth="2.5" /><g transform="translate(-7.5 -7.5)" color="var(--ink)"><Icon name={cropArt(info.id)} size={15} /></g></g>
      <text x="350" y="20" textAnchor="end" fontSize="12" fontWeight="600" fill="var(--ink)">{t.harvest} {dayText(addDays(sown, info.days), language)}</text>
      <g {...drag} aria-hidden="true"><rect x={left - 26} y="66" width="52" height="66" fill="transparent" /><circle cx={left} cy="104" r="19" fill="var(--forest)" stroke="#fff" strokeWidth="3" /><g transform={`translate(${left - 9} 95)`} color="#fff" pointerEvents="none"><MoveHorizontal size={18} /></g></g>
      <text x="10" y="20" fontSize="12" fontWeight="600" fill="var(--forest)">{t.sowing} {dayText(sown, language)}</text>
    </svg>
    <p className="tiny cr-key"><span><i style={{ background: 'var(--sage)' }} />{t.cr_goodSow}</span><span><i style={{ background: 'var(--sun)' }} />{t.cr_usualCut}</span></p>
    {hint && <p className="cr-hint"><MoveHorizontal size={16} />{t.cr_sowHint}</p>}
  </div>
}

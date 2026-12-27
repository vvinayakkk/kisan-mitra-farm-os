import { useState } from 'react'
import { Glyph } from '../components/Glyph'
import { FarmCard } from '../components/Cards'
import { Field, Page } from '../components/Ui'
import { api } from '../lib/api'
import { rupee } from '../lib/format'
import type { Card, Json, Profile as Person } from '../lib/types'
import { fmt, useApp } from '../state'

import { CropSelect } from '../components/Kit'

const TOOLS = [['fertiliser_dose', 'flask'], ['loan_cost', 'bank'], ['units', 'compass'], ['water_need', 'water'], ['profit', 'scale']] as const
const AREA: Record<string, number> = { acre: 1, hectare: 2.47105, guntha: 0.025, bigha_up: 0.625, bigha_wb: 0.33, cent: 0.01, 'square metre': 0.000247105 }

export function Tools() {
  const { t, home, crops, toast, cropName } = useApp()
  const [tool, setTool] = useState<(typeof TOOLS)[number][0]>('fertiliser_dose')
  const [crop, setCrop] = useState(home?.crops[0]?.crop ?? home?.profile.crops?.[0] ?? 'wheat')
  const [acres, setAcres] = useState(String(home?.profile.land_acres ?? 1))
  const [loan, setLoan] = useState({ amount: '100000', rate: '7', months: '12' })
  const [area, setArea] = useState({ value: '1', unit: 'acre' })
  const [card, setCard] = useState<Card | null>(null)
  const info = crops.find((item) => item.id === crop)
  const [sale, setSale] = useState('')
  const run = async (name: string, input: Json) => { setCard(null); await api.tool(name, input).then((reply) => setCard(reply.card)).catch(() => toast(t.tryAgain)) }
  const middle = info ? (info.yield_q_acre[0] + info.yield_q_acre[1]) / 2 : 0
  const gain = info ? (Number(sale) * middle - info.cost_acre) * Number(acres) : 0
  return <Page title={t.toolsTitle}>
    <div className="tool-tabs">{TOOLS.map(([name, image]) => <button key={name} className={tool === name ? 'on' : ''} aria-pressed={tool === name} onClick={() => { setTool(name); setCard(null) }}><Glyph of={image} /><small>{t[`tool_${name}`]}</small></button>)}</div>
    <div className="card stack">
      {['fertiliser_dose', 'water_need', 'profit'].includes(tool) && <CropSelect value={crop} onChange={setCrop} own={home?.profile.crops ?? []} all={crops.map((item) => item.id)} />}
      {['fertiliser_dose', 'profit'].includes(tool) && <Field label={t.landAcres}><input inputMode="decimal" value={acres} onChange={(event) => setAcres(event.target.value.replace(/[^\d.]/g, ''))} /></Field>}
      {tool === 'loan_cost' && <><Field label={t.loanAmount}><input inputMode="numeric" value={loan.amount} onChange={(event) => setLoan({ ...loan, amount: event.target.value.replace(/\D/g, '') })} /></Field><div className="two"><Field label={t.yearlyRate}><input inputMode="decimal" value={loan.rate} onChange={(event) => setLoan({ ...loan, rate: event.target.value.replace(/[^\d.]/g, '') })} /></Field><Field label={t.monthsLabel}><input inputMode="numeric" value={loan.months} onChange={(event) => setLoan({ ...loan, months: event.target.value.replace(/\D/g, '') })} /></Field></div></>}
      {tool === 'units' && <><div className="two"><Field label={t.landSize}><input inputMode="decimal" value={area.value} onChange={(event) => setArea({ ...area, value: event.target.value.replace(/[^\d.]/g, '') })} /></Field><Field label={t.unit}><select value={area.unit} onChange={(event) => setArea({ ...area, unit: event.target.value })}>{Object.keys(AREA).map((unit) => <option key={unit} value={unit}>{t[`unit_${unit.replace(' ', '_')}` as 'unit_acre']}</option>)}</select></Field></div>
        <div className="units">{Object.entries(AREA).filter(([unit]) => unit !== area.unit).map(([unit, size]) => <div key={unit}><b>{((Number(area.value) * AREA[area.unit]) / size).toLocaleString('en-IN', { maximumFractionDigits: 3 })}</b><small>{t[`unit_${unit.replace(' ', '_')}` as 'unit_acre']}</small></div>)}</div><p className="tiny">{t.bighaNote}</p></>}
      {tool === 'profit' && info && <><Field label={t.pricePerQuintal}><input inputMode="numeric" value={sale} onChange={(event) => setSale(event.target.value.replace(/\D/g, ''))} /></Field>
        <div className="figures"><div className="figure"><b>{(middle * Number(acres)).toFixed(0)} q</b><small>{t.yieldLikely}</small></div><div className="figure"><b>{rupee(info.cost_acre * Number(acres))}</b><small>{t.expense}</small></div><div className={`figure ${gain < 0 ? 'down' : 'up'}`}><b>{Number(sale) ? rupee(gain) : '—'}</b><small>{t.profit}</small></div></div><p className="small">{fmt(t.breakEven, { crop: cropName(crop), price: rupee(info.cost_acre / middle) })}</p><p className="tiny">{t.growCaution}</p></>}
      {!['units', 'profit'].includes(tool) && <button className="btn block" onClick={() => void run(tool, tool === 'loan_cost' ? { amount: Number(loan.amount), rate: Number(loan.rate), months: Number(loan.months) } : tool === 'fertiliser_dose' ? { crop, acres: Number(acres) || 1 } : { crop })}>{t.workOut}</button>}
    </div>
    {card && <FarmCard card={card} />}
  </Page>
}

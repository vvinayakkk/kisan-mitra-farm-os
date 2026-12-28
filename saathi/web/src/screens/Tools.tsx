import { Trash2 } from 'lucide-react'
import { useKept } from '../components/Kit'
import { Page, Section } from '../components/Ui'
import { dayText } from '../lib/format'
import { haptic } from '../lib/haptics'
import type { StringKey } from '../lib/i18n'
import type { Json } from '../lib/types'
import { fmt, useApp } from '../state'
import '../styles/crops.css'
import '../styles/tools.css'
import { useUndo } from './crops/lib'
import { TOOLS, type Values } from './tools/defs'
import { ToolBench } from './tools/Tool'

interface Result extends Json { tool: string; values: Values; crop: string; main: string; label: string; at?: string }

/** The saved result being opened. Kept outside because the screen is made new when the crop changes. */
let opened: Result | undefined

export function Tools() {
  const { t, place, go, cropName, language } = useApp()
  const results = useKept<Result>('results')
  const [bar, offer] = useUndo()
  const tool = TOOLS.find((item) => item.id === place.view)
  const name = (id: string) => t[`tl_${id}` as StringKey]
  const open = (id: string, row?: Result) => { haptic.press(); opened = row; go('tools', { view: id, ...(row?.crop ? { crop: row.crop } : {}) }) }
  const keep = async (row: Json) => { const key = await results.save(row as Result); if (key) offer(t.tl_saved, () => results.drop(key)) }

  if (tool) return <Page title={name(tool.id)} eyebrow={t.toolsTitle} className="tl-page"><ToolBench key={tool.id + (opened?.at ?? '')} tool={tool} start={opened?.tool === tool.id ? opened : undefined} onSave={(row) => void keep(row)} onAll={() => go('tools')} />
    {saved(results.rows.filter((row) => row.tool === tool.id))}{bar}</Page>
  return <Page title={t.toolsTitle} className="tl-page">
    <div className="tl-list">{TOOLS.map((item) => <button key={item.id} type="button" className="mandi" onClick={() => open(item.id)}><span className="glyph-sm"><item.icon size={19} /></span><span className="grow"><b>{name(item.id)}</b><small>{t[`tl_d_${item.id}` as StringKey]}</small></span></button>)}</div>
    {saved(results.rows)}
    {bar}
  </Page>

  function saved(rows: (Result & { key: string })[]) {
    if (!rows.length) return null
    return <Section title={t.tl_results}>{[...rows].sort((a, b) => (b.at ?? '').localeCompare(a.at ?? '')).slice(0, 20).map((row) => { const item = TOOLS.find((entry) => entry.id === row.tool); return item && <div className="mandi" key={row.key}><span className="glyph" style={{ width: 38, height: 38 }}><item.icon size={19} strokeWidth={1.8} /></span><button type="button" className="grow cr-plain" onClick={() => open(row.tool, row)}><b>{row.main}</b><small>{[name(row.tool), row.crop && cropName(row.crop), row.at && dayText(row.at.slice(0, 10), language)].filter(Boolean).join(' · ')}</small></button><button type="button" className="icon-btn" aria-label={fmt(t.tl_remove, { name: name(row.tool) })} onClick={() => { const { key, at: _at, ...value } = row; void results.drop(key).then(() => offer(t.removed, () => results.save(value as Result, key))) }}><Trash2 size={17} /></button></div> })}</Section>
  }
}

import { Heart, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useKept } from '../components/Kit'
import { Empty, Page, SearchBox, Section } from '../components/Ui'
import { dayText } from '../lib/format'
import { haptic } from '../lib/haptics'
import type { StringKey } from '../lib/i18n'
import { read, write } from '../lib/storage'
import type { Json } from '../lib/types'
import { fmt, useApp } from '../state'
import '../styles/crops.css'
import '../styles/tools.css'
import { useUndo } from './crops/lib'
import { TOOLS, type Group, type Tool, type Values } from './tools/defs'
import { ToolBench } from './tools/Tool'

const GROUPS: Group[] = ['grow', 'water', 'field', 'sell', 'money']
interface Result extends Json { tool: string; values: Values; crop: string; main: string; label: string; at?: string }

/** The saved result being opened. Kept outside because the screen is made new when the crop changes. */
let opened: Result | undefined

export function Tools() {
  const { t, place, go, cropName, language } = useApp()
  const [query, setQuery] = useState('')
  const [recent, setRecent] = useState<string[]>(() => read('km.tools', []))
  const likes = useKept('toolfav')
  const results = useKept<Result>('results')
  const [bar, offer] = useUndo()
  const tool = TOOLS.find((item) => item.id === place.view)
  const name = (id: string) => t[`tl_${id}` as StringKey]
  useEffect(() => {
    if (!tool) return
    const next = [tool.id, ...recent.filter((id) => id !== tool.id)].slice(0, 4)
    setRecent(next)
    write('km.tools', next)
    window.scrollTo(0, 0)
  }, [tool?.id])
  const open = (id: string, row?: Result) => { haptic.press(); opened = row; go('tools', { view: id, ...(row?.crop ? { crop: row.crop } : {}) }) }
  const like = (id: string) => (likes.rows.some((row) => row.key === id) ? likes.drop(id) : likes.save({ on: true }, id))
  const keep = async (row: Json) => { const key = await results.save(row as Result); if (key) offer(t.tl_saved, () => results.drop(key)) }
  const shown = TOOLS.filter((item) => `${name(item.id)} ${t[`tl_d_${item.id}` as StringKey]} ${item.id}`.toLowerCase().includes(query.trim().toLowerCase()))
  const liked = TOOLS.filter((item) => likes.rows.some((row) => row.key === item.id))
  const hang = (item: Tool, i: number) => <button key={item.id} type="button" className="tl-hang" style={{ '--drop': `${[16, 26, 12, 22][i % 4]}px` } as React.CSSProperties} aria-label={name(item.id)} onClick={() => open(item.id)}><span className="tl-tag"><item.icon size={27} strokeWidth={1.6} />{liked.includes(item) && <Heart size={12} fill="currentColor" className="tl-mark" />}</span><b>{name(item.id)}</b></button>
  const rail = (title: string, items: Tool[]) => items.length > 0 && <section key={title} className="tl-rail" aria-label={title}><h2>{title}</h2><div>{items.map(hang)}</div></section>

  if (tool) return <Page title={name(tool.id)} eyebrow={t.toolsTitle} className="tl-page"><ToolBench key={tool.id + (opened?.at ?? '')} tool={tool} start={opened?.tool === tool.id ? opened : undefined} liked={liked.includes(tool)} onLike={() => void like(tool.id)} onSave={(row) => void keep(row)} onAll={() => go('tools')} />
    {saved(results.rows.filter((row) => row.tool === tool.id))}{bar}</Page>
  return <Page title={t.toolsTitle} className="tl-page">
    <SearchBox value={query} onChange={setQuery} label={t.tl_search} />
    <div className="tl-wall">
      {query.trim() ? shown.length ? rail(t.tl_search, shown) : <Empty art="tractor" text={t.nothingFound} /> : <>
        {rail(t.tl_mine, [...new Set([...liked, ...recent.map((id) => TOOLS.find((item) => item.id === id)).filter((item): item is Tool => Boolean(item))])].slice(0, 8))}
        {GROUPS.map((group) => rail(t[`tl_g_${group}`], TOOLS.filter((item) => item.group === group)))}</>}
    </div>
    {saved(results.rows)}
    {bar}
  </Page>

  function saved(rows: (Result & { key: string })[]) {
    if (!rows.length) return null
    return <Section title={t.tl_results}>{[...rows].sort((a, b) => (b.at ?? '').localeCompare(a.at ?? '')).slice(0, 20).map((row) => { const item = TOOLS.find((entry) => entry.id === row.tool); return item && <div className="mandi" key={row.key}><span className="glyph" style={{ width: 38, height: 38 }}><item.icon size={19} strokeWidth={1.8} /></span><button type="button" className="grow cr-plain" onClick={() => open(row.tool, row)}><b>{row.main}</b><small>{[name(row.tool), row.crop && cropName(row.crop), row.at && dayText(row.at.slice(0, 10), language)].filter(Boolean).join(' · ')}</small></button><button type="button" className="icon-btn" aria-label={fmt(t.tl_remove, { name: name(row.tool) })} onClick={() => { const { key, at: _at, ...value } = row; void results.drop(key).then(() => offer(t.removed, () => results.save(value as Result, key))) }}><Trash2 size={17} /></button></div> })}</Section>
  }
}

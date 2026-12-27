import { Check, ChevronRight, Droplets, Fish, Grape, HandCoins, Handshake, House, Landmark, Leaf, Milk, RotateCcw, Ruler, UserRound, Users, Warehouse, Wheat, X, type LucideIcon } from 'lucide-react'
import { useRef, useState } from 'react'
import { Sheet } from '../../components/Sheet'
import { haptic } from '../../lib/haptics'
import { fmt, useApp } from '../../state'
import type { Answers } from './fit'

export const ASKED: Record<string, LucideIcon> = { owner: House, tenant: Handshake, tax: HandCoins, small: Ruler, young: UserRound, bank: Landmark, water: Droplets, fruit: Grape, cattle: Milk, fish: Fish, natural: Leaf, group: Users, shg: Users, store: Warehouse, millet: Wheat }
export const questionKey = (name: string) => `sc_q_${name}` as 'sc_q_owner'

/** One question at a time. Swipe right for yes, left for no, or press the buttons. */
export function Quiz({ queue, answers, set, ripened, state }: { queue: string[]; answers: Answers; set: (name: string, value: boolean | null) => void; ripened: number; state: boolean }) {
  const { t, go } = useApp()
  const [later, setLater] = useState<string[]>([])
  const [drag, setDrag] = useState(0)
  const [editing, setEditing] = useState(false)
  const from = useRef<number | null>(null)
  const open = queue.filter((name) => !later.includes(name))
  const name = open[0]
  const done = Object.keys(answers).length
  const pick = (value: boolean) => { haptic.press(); setDrag(0); set(name, value) }
  const release = () => { if (from.current !== null && Math.abs(drag) > 84) pick(drag > 0); from.current = null; setDrag(0) }
  const Icon = ASKED[name] ?? Leaf
  return <section className="sc-quiz" aria-label={t.sc_quizTitle}>
    {name ? <div key={name} className="sc-ask" style={{ transform: `translateX(${drag}px) rotate(${drag / 26}deg)`, transition: from.current === null ? undefined : 'none' }}
      onPointerDown={(event) => { if (!(event.target as Element).closest('button')) { from.current = event.clientX; event.currentTarget.setPointerCapture(event.pointerId) } }}
      onPointerMove={(event) => from.current !== null && setDrag(event.clientX - from.current)} onPointerUp={release} onPointerCancel={release}>
      <span className="sc-ask-art"><Icon size={30} strokeWidth={1.6} /></span>
      <p aria-live="polite">{t[questionKey(name)]}</p>
      <div className="sc-yesno"><button type="button" className="no" onClick={() => pick(false)}><X size={19} />{t.no}</button><button type="button" className="yes" onClick={() => pick(true)}><Check size={19} />{t.sc_yes}</button></div>
      {Math.abs(drag) > 30 && <b className={`sc-swipe ${drag > 0 ? 'yes' : 'no'}`} aria-hidden>{drag > 0 ? t.sc_yes : t.no}</b>}
    </div> : <div className="sc-ask over"><span className="sc-ask-art"><Check size={30} strokeWidth={1.8} /></span><p>{t.sc_quizDone}</p></div>}
    <div className="sc-quiz-foot">
      <small aria-live="polite">{ripened > 0 ? fmt(ripened === 1 ? t.sc_ripenedOne : t.sc_ripened, { n: ripened }) : name ? fmt(open.length === 1 ? t.sc_leftOne : t.sc_left, { n: open.length }) : ''}</small>
      {name ? <button type="button" className="link" onClick={() => setLater([...later, name])}>{t.sc_notSure}<ChevronRight size={15} /></button> : later.length > 0 && queue.length > 0 && <button type="button" className="link" onClick={() => setLater([])}><RotateCcw size={14} />{t.sc_askAgain}</button>}
      {done > 0 && <button type="button" className="link" onClick={() => setEditing(true)}>{t.sc_myAnswers}</button>}
    </div>
    {!state && <button type="button" className="sc-place" onClick={() => go('profile')}>{t.sc_addState}<ChevronRight size={16} /></button>}
    <Sheet open={editing} onClose={() => setEditing(false)} label={t.sc_myAnswers}><h2 className="subtitle">{t.sc_myAnswers}</h2><p className="small">{t.sc_answersBody}</p>
      <div className="sc-answers">{Object.keys(ASKED).filter((key) => key in answers || queue.includes(key)).map((key) => <Answer key={key} name={key} value={answers[key]} set={set} />)}</div></Sheet>
  </section>
}

export function Answer({ name, value, set }: { name: string; value: boolean | undefined; set: (name: string, value: boolean | null) => void }) {
  const { t } = useApp()
  const Icon = ASKED[name]
  return <div className="sc-answer" role="group" aria-label={t[questionKey(name)]}><Icon size={19} /><span>{t[questionKey(name)]}</span><div>
    {([[true, t.sc_yes], [false, t.no]] as const).map(([side, text]) => <button type="button" key={text} aria-pressed={value === side} className={value === side ? 'on' : ''} onClick={() => set(name, value === side ? null : side)}>{text}</button>)}</div></div>
}

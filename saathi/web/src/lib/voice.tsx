import { createContext, type RefObject, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { isFriend } from '../components/friends'
import { useApp, type Route } from '../state'
import { api, ApiError, reloadKept, streamTurn, useData } from './api'
import { saveAccounts, saveRecords } from './files'
import { haptic } from './haptics'
import { Live } from './live'
import { openLink } from './native'
import { act, onOverlay, readControls, scroll, settle, topSheet, whatIsOpen } from './screen'
import { partsOf } from './tours'
import { note, readTrail } from './trail'
import { SpeechPlayer } from './player'
import { VoiceRecorder } from './recorder'
import type { Card, Scan, UiAction } from './types'
import { write } from './storage'

export type Phase = 'idle' | 'listening' | 'thinking' | 'speaking'
export type Item =
  | { id: string; kind: 'user' | 'mitra' | 'notice'; text: string }
  | { id: string; kind: 'card'; card: Card }

interface Voice {
  phase: Phase
  level: number
  items: Item[]
  past: { role: string; text: string; ts: number }[]
  active: boolean
  form: string
  setForm: (form: string) => void
  /** Start the talk; greet first when nothing was said yet, or with `hello`. */
  begin: (seed?: string, hello?: string) => void
  /** The camera of a call; every question then goes out with its picture. */
  eye: RefObject<(() => Promise<Blob | null>) | null>
  /** The plant check of the last question on a call. */
  scan: Scan | null
  clearScan: () => void
  /** Opens the live line of a camera call; without it the ordinary talk goes on with a picture per question. */
  call: (hello: string, look: () => Promise<Blob | null>) => void
  /** The camera closed; the talk goes on without it. */
  leave: () => void
  /** True while Google hears and sees directly. */
  direct: boolean
  end: () => void
  tap: () => void
  send: (text: string) => void
  /** Say something that did not come from a turn, such as a photo result, then listen again. */
  tell: (words: string) => void
  putCard: (card: Card) => void
  decide: (card: Card, step: 'confirm' | 'undo' | 'dismiss') => Promise<void>
  latency: number | null
  /** The part of a card being talked about right now, counted from 0; -1 for none. */
  focus: { card: string; part: number }
  /** What the helper says while the answer is being made. */
  lead: string
  clear: () => void
  /** Forgets what was said after this item; a camera talk ends with the camera. */
  cut: (from: string) => void
  /** Be quiet while something else speaks. Gives back how to go on. */
  hold: () => () => void
}

const Context = createContext<Voice | null>(null)
export const useVoice = () => useContext(Context)!

const STEPS = 5
/** Cards of work that was really done, not answers to a question. */
const DID = new Set(['task', 'money', 'diary', 'harvest', 'alert', 'done', 'crop', 'listing', 'removed', 'form', 'samples', 'kept', 'loss', 'trucks'])
let counter = 0
const key = () => `i${(counter += 1)}`

/** The words the farmer can see right now, so "this" and "here" have a meaning. */
function pageWords(): string {
  // An open box hides the page, so its words are the ones that count.
  const page = topSheet() ?? document.querySelector<HTMLElement>('.content')
  if (!page) return ''
  const bottom = window.innerHeight
  const parts = [...page.querySelectorAll<HTMLElement>('h1, h2, h3, b, .strong, p, small, dt, dd')].filter((node) => {
    const box = node.getBoundingClientRect()
    return box.height > 0 && box.bottom > 0 && box.top < bottom && box.width > 0
  }).map((node) => node.innerText.replace(/\s+/g, ' ').trim()).filter(Boolean)
  const cards = [...document.querySelectorAll<HTMLElement>('.voice-cards .fcard')].map((node) => node.innerText.replace(/\s+/g, ' ').trim()).join(' | ')
  const notes = [...document.querySelectorAll<HTMLElement>('.toast, .sheet h2, .notice')].map((node) => node.innerText.trim()).filter(Boolean).join(' | ')
  return [notes && `Message shown now: ${notes}`, [...new Set(parts)].join(' | ').slice(0, cards ? 500 : 1500), cards && `On the voice screen: ${cards.slice(0, 900)}`].filter(Boolean).join(' | ').slice(0, 1950)
}

/** The parts of the drawing on the screen, so "explain this" is about them and it stays there. */
function shownParts(): string[] {
  const card = [...document.querySelectorAll<HTMLElement>('.voice-cards .fcard, .chat-log .fcard')].at(-1)
  if (!card) return []
  const parts = [...card.querySelectorAll<HTMLElement>('[data-part]')].map((node) => node.dataset.part ?? '')
  return (parts.length ? parts : [...card.children].map((node) => (node as HTMLElement).innerText.replace(/\s+/g, ' ').trim())).filter(Boolean).slice(0, 14)
}

export function VoiceProvider({ children }: { children: ReactNode }) {
  const app = useApp()
  const { language, token, refresh, toast } = app
  const [phase, setPhase] = useState<Phase>('idle')
  const [level, setLevel] = useState(0)
  const [items, setItems] = useState<Item[]>([])
  const [active, setActive] = useState(false)
  const [form, setForm] = useState('')
  const [focus, setFocus] = useState({ card: '', part: -1 })
  const [lead, setLead] = useState('')
  const talk = useRef<{ card: string; parts: Map<number, number> }>({ card: '', parts: new Map() })
  const eye = useRef<(() => Promise<Blob | null>) | null>(null)
  const [scan, setScan] = useState<Scan | null>(null)
  /** Said once the present words are over. */
  const next = useRef('')
  const tellRef = useRef<(words: string) => void>(() => undefined)
  const [latency, setLatency] = useState<number | null>(null)
  const { data: past } = useData<Voice['past']>(token ? '/messages' : null)
  const recorder = useRef(new VoiceRecorder())
  const player = useRef(new SpeechPlayer())
  const abort = useRef<AbortController | null>(null)
  const run = useRef(0)
  const live = useRef<Live | null>(null)
  const calls = useRef(0)
  const working = useRef(false)
  const dialing = useRef(false)
  const [direct, setDirect] = useState(false)
  const quiet = useRef(0)
  /** Something else speaks, such as a tour: the mic stays off. */
  const held = useRef(false)
  const handsFree = useRef(false)
  const ending = useRef(false)
  const turnRef = useRef<(input: { text?: string; audio?: Blob; step?: number; before?: string; sight?: string; shows?: string }) => Promise<string>>(async () => '')
  const listenRef = useRef<() => void>(() => undefined)
  const decideRef = useRef<Voice['decide']>(async () => undefined)
  const latest = useRef({ app, form, items })
  latest.current = { app, form, items }
  player.current.language = language

  const add = useCallback((item: Item) => setItems((list) => [...list, item].slice(-80)), [])
  const putCard = useCallback((card: Card) => setItems((list) =>
    list.some((item) => item.kind === 'card' && item.card.id === card.id)
      ? list.map((item) => (item.kind === 'card' && item.card.id === card.id ? { ...item, card } : item))
      : [...list, { id: key(), kind: 'card', card }]), [])

  const hang = useCallback(() => {
    calls.current += 1
    dialing.current = false
    live.current?.close()
    live.current = null
    setDirect(false)
  }, [])

  const stop = useCallback(() => {
    hang()
    run.current += 1
    abort.current?.abort()
    recorder.current.stop('cancel')
    player.current.reset()
    setLevel(0)
    setPhase('idle')
  }, [hang])

  const end = useCallback(() => {
    handsFree.current = false
    ending.current = false
    stop()
    recorder.current.close()
    setActive(false)
    if (latest.current.app.overlay === 'voice' || latest.current.app.overlay === 'call') latest.current.app.show(null)
  }, [stop])

  const onUi = useCallback(async (action: UiAction): Promise<string> => {
    const { app } = latest.current
    haptic.press()
    if (action.type === 'act' && action.steps) {
      if (app.overlay && !onOverlay(action.steps)) app.show(null)
      return act(action.steps)
    }
    if (action.type === 'open') {
      if (action.screen === 'call') {
        app.show('call')
        return 'opened the camera call'
      }
      if (action.screen === 'chat' || action.screen === 'more') {
        app.show('chat')
        return 'opened chat'
      }
      const route = action.crop && action.screen === 'market' ? 'price' : (action.screen as Route)
      app.go(route, { crop: action.crop, view: action.view })
    } else if (action.type === 'scroll') return scroll(action.to)
    else if (action.type === 'back') {
      if (document.querySelector('.sheet')) { history.back(); return 'closed the open box' }
      app.back()
      return 'went one step back'
    } else if (action.type === 'scan') {
      document.querySelector<HTMLButtonElement>('.life-main button')?.click()
    } else if (action.type === 'open_camera') app.go('doctor', { view: 'camera' })
    else if (action.type === 'language' && action.language) app.setLanguage(action.language)
    else if (action.type === 'friend' && isFriend(action.friend)) {
      app.setFriend(action.friend)
      if (action.scarf !== undefined) app.setScarf(action.scarf)
    }
    else if (action.type === 'scarf' && action.scarf !== undefined) app.setScarf(action.scarf)
    else if (action.type === 'profile' && action.profile) app.setProfile(action.profile)
    else if (action.type === 'tour') app.setTouring(true)
    else if (action.type === 'end') ending.current = true
    else if (action.type === 'call' && action.number) void openLink(`tel:${action.number}`)
    else if (action.type === 'download') void (action.what === 'all' ? saveRecords() : saveAccounts(app.home?.entries ?? [])).catch(() => undefined)
    else if (action.type === 'pace') write('km.pace', action.pace)
    else if (action.type === 'sign_out') app.signOut()
    return action.type === 'open' ? `opened the ${action.screen} page` : action.type
  }, [])

  const turn = useCallback(async (input: { text?: string; audio?: Blob; step?: number; before?: string; sight?: string; shows?: string }): Promise<string> => {
    const direct = Boolean(live.current)
    const mine = ++run.current
    abort.current?.abort()
    const control = new AbortController()
    abort.current = control
    player.current.reset()
    setPhase('thinking')
    const reply = key()
    const began = performance.now()
    let words = ''
    let voiced = false
    let changed = false
    let finished = false
    const late = window.setTimeout(() => control.abort(), 20000)
    let said = input.text ?? ''
    let more = false
    let work: Promise<string[]> = Promise.resolve([])
    if (input.text && !input.step && !direct) add({ id: key(), kind: 'user', text: input.text })
    const seen = latest.current.items.findLast((item) => item.kind === 'card')
    talk.current = { card: seen?.kind === 'card' ? seen.card.id : '', parts: new Map() }
    setLead('')
    setScan(null)
    setFocus({ card: '', part: -1 })
    next.current = ''
    try {
      const { app, form } = latest.current
      const speak = handsFree.current && !direct
      const calling = app.overlay === 'call'
      const frame = calling && !input.step ? await eye.current?.() : null
      if (run.current !== mine) return ''
      // On a call only the camera counts: nothing about the page behind it is sent.
      const around = calling
        ? { screen: 'call', page: 'call', seen: '', controls: '[]', shown: '[]', trail: '[]' }
        : { screen: app.overlay ?? app.place.route, page: app.place.route, form, crop: app.place.crop, seen: pageWords(), controls: JSON.stringify(readControls(app.t)), shown: JSON.stringify(shownParts()), trail: readTrail(), inside: JSON.stringify(whatIsOpen()), points: JSON.stringify(topSheet() ? [] : partsOf(app.place.route, app.t).map((part) => part.body)) }
      const stream = streamTurn({ ...input, language: app.language, speak, frame, ...around }, control.signal)
      for await (const event of stream) {
        if (run.current !== mine) return ''
        if (event.type === 'transcript' && event.text) said = event.text
        if (event.type === 'transcript' && !input.text && event.text) add({ id: key(), kind: 'user', text: event.text })
        if (event.type === 'lead') {
          setLead(event.text)
          if (speak) void player.current.lead(event.audio)
        }
        if (event.type === 'scan') {
          const { t, tr } = latest.current.app
          const found = event.scan
          setScan(found)
          haptic.success()
          changed = true
          next.current = !found.plant ? found.retake || t.notPlant : found.healthy ? t.plantHealthy : [found.care ? tr(found.care.name) : found.problem, ...(found.care?.now ?? []).slice(0, 2).map(tr)].filter(Boolean).join('. ')
        }
        if (event.type === 'card') {
          setFocus({ card: '', part: -1 })
          changed = true
          haptic.success()
          if (DID.has(event.card.kind)) note(`Mitra did: ${event.card.kind} ${event.card.data?.title ?? event.card.data?.text ?? event.card.data?.item ?? event.card.data?.name ?? event.card.data?.who ?? event.card.data?.crop ?? ''}`)
          putCard(event.card)
          const { app } = latest.current
          if (!app.overlay && event.card.undo?.length && DID.has(event.card.kind)) app.toast(app.t.saved, () => decideRef.current(event.card, 'undo'))
        }
        if (event.type === 'ui' && event.action.type === 'point') {
          // Mitra explains the page behind, so it has to be seen.
          if (app.overlay === 'voice') app.show(null)
          if (app.overlay !== 'chat') talk.current.card = 'page'
        } else if (event.type === 'ui') {
          more ||= Boolean(event.action.more)
          work = work.then(async (done) => [...done, await onUi(event.action)])
        }
        if (event.type === 'text') {
          if (!words) setLatency(Math.round(performance.now() - began))
          words = `${words} ${event.text}`.trim()
          const text = words
          if (event.part) {
            talk.current.parts.set(event.index, event.part - 1)
            if (!speak) setFocus({ card: talk.current.card, part: event.part - 1 })
          }
          if (speak) player.current.text(event.index, event.text)
          if (!direct) setItems((list) => list.some((item) => item.id === reply)
            ? list.map((item) => (item.id === reply ? { id: reply, kind: 'mitra', text } : item))
            : [...list, { id: reply, kind: 'mitra', text }])
        }
        if (event.type === 'audio' && speak) {
          voiced = true
          player.current.audio(event.index, event.audio)
        }
        if (event.type === 'done' || event.type === 'error') finished = true
        if (event.type === 'error') {
          if (event.code === 'empty' || (event.code === 'stt_failed' && handsFree.current)) break
          if (direct) break
          add({ id: key(), kind: 'notice', text: event.code === 'stt_failed' ? latest.current.app.t.notHeard : latest.current.app.t.tryAgain })
        }
      }
      if (!finished && !words && !changed) throw new Error('cut off')
      if (abort.current === control) abort.current = null
      const done = await work
      if (changed) { void refresh(); reloadKept() }
      if (more && (input.step ?? 0) < STEPS) {
        await settle()
        if (run.current !== mine) return ''
        window.clearTimeout(late)
        return await turnRef.current({ text: said, step: (input.step ?? 0) + 1, before: [input.before, ...done].filter(Boolean).join('; ') })
      }
      if (direct) {
        const result = [words, next.current].filter(Boolean).join(' ')
        next.current = ''
        // The work left the camera, so the ordinary voice tells how it went.
        if (!live.current && handsFree.current) tellRef.current(result)
        return result
      }
      if (voiced) player.current.finish()
      else after()
      return words
    } catch (error) {
      if (run.current !== mine) return ''
      if (direct && live.current) return ''
      const { t } = latest.current.app
      const text = error instanceof ApiError && error.status === 429 ? t.slowDown : t.noNetwork
      add({ id: key(), kind: 'notice', text })
      handsFree.current = false
      setPhase('idle')
      return ''
    } finally {
      window.clearTimeout(late)
    }
  }, [add, onUi, putCard, refresh])

  turnRef.current = turn

  const after = useCallback(() => {
    if (ending.current) return end()
    if (next.current) { const words = next.current; next.current = ''; return tellRef.current(words) }
    setPhase('idle')
    const mine = run.current
    if (handsFree.current) window.setTimeout(() => handsFree.current && run.current === mine && listenRef.current(), 250)
  }, [end])

  const listen = useCallback(async () => {
    if (held.current) return
    const mine = ++run.current
    player.current.reset()
    player.current.unlock()
    setPhase('listening')
    try {
      const { blob, end, spoke } = await recorder.current.record({ onLevel: setLevel })
      setLevel(0)
      if (run.current !== mine) return
      if (end === 'cancel') return setPhase('idle')
      if (!spoke) {
        quiet.current += 1
        // On a call the farmer is busy looking, so silence is fine for two minutes.
        if (quiet.current > (latest.current.app.overlay === 'call' ? 17 : 1)) {
          handsFree.current = false
          return setPhase('idle')
        }
        return void listenRef.current()
      }
      quiet.current = 0
      await turn({ audio: blob })
    } catch {
      if (run.current !== mine) return
      handsFree.current = false
      setPhase('idle')
      add({ id: key(), kind: 'notice', text: latest.current.app.t.micBlocked })
    }
  }, [add, turn])
  listenRef.current = () => void listen()

  useEffect(() => {
    const now = player.current
    const mic = recorder.current
    now.onStart = () => { setPhase('speaking'); setLead('') }
    now.onSegment = (index) => { const part = talk.current.parts.get(index); if (part !== undefined) setFocus({ card: talk.current.card, part }) }
    now.onIdle = after
    return () => {
      now.reset()
      mic.close()
      abort.current?.abort()
    }
  }, [after])

  useEffect(() => {
    if (phase !== 'speaking' || direct || !handsFree.current) return
    let mine = 0
    return recorder.current.overhear(player.current, () => {
      mine = ++run.current
      abort.current?.abort()
      player.current.reset()
      ending.current = false
      next.current = ''
      quiet.current = 0
      setLead('')
      setFocus({ card: '', part: -1 })
      setPhase('listening')
    }, (blob) => { setLevel(0); if (run.current === mine) void turnRef.current({ audio: blob }) }, setLevel)
  }, [phase, direct])

  const begin = useCallback((seed?: string, hello?: string) => {
    if (active && !seed) return
    setActive(true)
    handsFree.current = true
    quiet.current = 0
    player.current.unlock()
    if (seed) return void turn({ text: seed })
    const mine = ++run.current
    const { app } = latest.current
    const words = hello ?? (app.profile?.name ? app.t.greetName.replace('{name}', app.profile.name.split(' ')[0]) : app.t.greetNew)
    setItems((list) => { const last = list.at(-1); return last?.kind === 'mitra' && last.text === words ? list : [...list, { id: key(), kind: 'mitra', text: words }] })
    setPhase('speaking')
    void recorder.current.open().catch(() => undefined)
    void api.speak(words, app.language)
      .then(async (url) => {
        if (run.current === mine) await player.current.playUrl(url).catch(() => undefined)
        URL.revokeObjectURL(url)
      })
      .catch(() => undefined)
      .finally(() => { if (run.current === mine) listenRef.current() })
  }, [active, add, turn])

  const call = useCallback((hello: string, look: () => Promise<Blob | null>) => {
    stop()
    recorder.current.close()
    const mine = calls.current
    dialing.current = true
    setActive(true)
    handsFree.current = true
    quiet.current = 0
    player.current.unlock()
    setPhase('thinking')
    let [ask, reply] = ['', '']
    const grow = (id: string, kind: 'user' | 'mitra', text: string) => setItems((list) => list.some((item) => item.id === id)
      ? list.map((item) => (item.id === id && 'text' in item ? { ...item, text: `${item.text}${text}` } : item))
      : [...list, { id, kind, text: text.trimStart() } as Item].slice(-80))
    Live.open(latest.current.app.language, {
      heard: (text) => { if (!ask) { ask = key(); reply = ''; if (!working.current) setScan(null) } grow(ask, 'user', text) },
      said: (text) => { ask = ''; reply ||= key(); grow(reply, 'mitra', text) },
      turned: () => { ask = ''; reply = '' },
      state: (phase) => {
        if (phase === 'listening' && ending.current) return end()
        setPhase(phase === 'listening' && working.current ? 'thinking' : phase === 'listening' && live.current?.muted ? 'idle' : phase)
      },
      level: setLevel,
      look,
      work: async ({ kind, words, shows }) => {
        if (kind === 'end') {
          ending.current = true
          window.setTimeout(() => { if (calls.current === mine && ending.current) end() }, 5000)
          return 'Say goodbye in a few words.'
        }
        working.current = true
        try {
          return await turnRef.current({ text: words || shows, sight: kind, shows }) || 'It did not work. Ask the farmer to try once more.'
        } finally { working.current = false }
      },
      lost: () => { live.current = null; setDirect(false); if (handsFree.current) listenRef.current() },
    }, () => calls.current !== mine).then((line) => {
      dialing.current = false
      live.current = line
      setDirect(true)
      setPhase('listening')
      line.say(`Greet the farmer with exactly these words and nothing more: ${hello}`)
    }, () => { if (calls.current !== mine) return; dialing.current = false; tellRef.current(hello) })
  }, [end, stop])

  const leave = useCallback(() => {
    const open = live.current || dialing.current
    hang()
    if (open && handsFree.current && !working.current) listenRef.current()
  }, [hang])

  const tap = useCallback(() => {
    haptic.press()
    quiet.current = 0
    if (live.current) {
      if (phase === 'speaking') return live.current.hush()
      live.current.mute(phase !== 'idle')
      return setPhase(phase === 'idle' ? 'listening' : 'idle')
    }
    if (phase === 'listening') return recorder.current.stop('speech')
    if (phase === 'thinking' || phase === 'speaking') {
      stop()
      if (phase === 'thinking') return
    }
    setActive(true)
    handsFree.current = true
    listenRef.current()
  }, [phase, stop])

  const send = useCallback((text: string) => {
    if (!text.trim()) return
    if (live.current) {
      add({ id: key(), kind: 'user', text: text.trim() })
      setScan(null)
      return live.current.say(text.trim())
    }
    recorder.current.stop('cancel')
    void turn({ text: text.trim() })
  }, [add, turn])

  const tell = useCallback((words: string) => {
    add({ id: key(), kind: 'mitra', text: words })
    if (!handsFree.current) return
    const mine = ++run.current
    abort.current?.abort()
    recorder.current.stop('cancel')
    player.current.reset()
    setPhase('speaking')
    void api.speak(words, latest.current.app.language)
      .then(async (url) => {
        if (run.current === mine) await player.current.playUrl(url).catch(() => undefined)
        URL.revokeObjectURL(url)
      })
      .catch(() => undefined)
      .finally(() => { if (run.current === mine) listenRef.current() })
  }, [add])

  tellRef.current = tell

  const decide = useCallback(async (card: Card, step: 'confirm' | 'undo' | 'dismiss') => {
    haptic.tap()
    try {
      putCard(await api.card(card.id, step))
      void refresh()
      reloadKept()
    } catch {
      toast(latest.current.app.t.tryAgain)
    }
  }, [putCard, refresh, toast])

  decideRef.current = decide

  const cut = useCallback((from: string) => setItems((list) => list.slice(0, list.findIndex((item) => item.id === from) + 1)), [])
  const hold = useCallback(() => {
    const talking = handsFree.current
    stop()
    held.current = true
    return () => { held.current = false; if (talking && handsFree.current) listenRef.current() }
  }, [stop])
  const clearScan = useCallback(() => setScan(null), [])
  const clear = useCallback(() => { stop(); setItems([]) }, [stop])

  const value = useMemo<Voice>(() => ({
    phase, level, items, past: past ?? [], active, form, setForm, begin, end, tap, send, tell, putCard, decide, latency, clear, focus, lead, eye, scan, clearScan, cut, hold, call, leave, direct,
  }), [phase, level, items, past, active, form, begin, end, tap, send, tell, putCard, decide, latency, clear, focus, lead, scan, clearScan, cut, hold, call, leave, direct])
  return <Context.Provider value={value}>{children}</Context.Provider>
}

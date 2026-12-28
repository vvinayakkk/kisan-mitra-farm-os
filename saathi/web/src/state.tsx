import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { closedSheet, holdPages } from './lib/sheetBack'
import { climb, type Step } from './lib/steps'
import { api, forget, setToken, useData } from './lib/api'
import { english, fmt, loadStrings, loadWords, type Strings } from './lib/i18n'
import { signOutPhone } from './lib/phoneAuth'
import { isFriend, usualScarf, type Friend } from './components/friends'
import { read, write } from './lib/storage'
import { clearTrail, note, visit } from './lib/trail'
import type { AppConfig, CropInfo, Home, Profile } from './lib/types'

export type Route =
  | 'home' | 'market' | 'price' | 'land' | 'mark' | 'crops' | 'calendar' | 'diary' | 'money' | 'weather' | 'doctor' | 'schemes' | 'forms'
  | 'exchange' | 'alerts' | 'tools' | 'profile' | 'play'
  | 'claim' | 'bill' | 'label' | 'health' | 'near' | 'truck'
export type Overlay = 'voice' | 'chat' | 'call' | null
export interface Place { route: Route; crop?: string; view?: string }

interface App {
  t: Strings
  tr: (text: string | undefined | null) => string
  language: string
  setLanguage: (code: string) => void
  friend: Friend
  setFriend: (friend: Friend) => void
  scarf: boolean
  setScarf: (scarf: boolean) => void
  /** The second character stays a secret until the farmer finds it. */
  foundFriends: boolean
  config: AppConfig | null
  profile: Profile | null
  setProfile: (profile: Profile) => void
  token: string | null
  signIn: (token: string, user: Profile) => void
  signOut: () => void
  home: Home | null
  refresh: () => Promise<void>
  crops: CropInfo[]
  cropName: (id?: string | null) => string
  place: Place
  go: (route: Route, extra?: Omit<Place, 'route'>) => void
  back: () => void
  overlay: Overlay
  show: (overlay: Overlay) => void
  toast: (text: string, undo?: () => unknown) => void
  takeBack: { run: () => unknown } | null
  message: string
  touring: boolean
  setTouring: (on: boolean) => void
}

const Context = createContext<App | null>(null)

export function useApp(): App {
  const value = useContext(Context)
  if (!value) throw new Error('App state is missing')
  return value
}

const deviceLanguage = () => {
  const code = navigator.language.split('-')[0]
  return ['hi', 'mr', 'bn', 'ta', 'te', 'kn', 'ml', 'gu', 'pa'].includes(code) ? `${code}-IN` : code === 'or' ? 'od-IN' : 'en-IN'
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [token, setTokenState] = useState<string | null>(() => read('km.token', null))
  const [profile, setProfileState] = useState<Profile | null>(() => read('km.profile', null))
  const [language, setLanguageState] = useState<string>(() => read('km.language', null) ?? deviceLanguage())
  const [look, setLook] = useState<Friend>(() => { const kept = read<unknown>('km.friend', null); return isFriend(kept) ? kept : 'mitra' })
  const [t, setStrings] = useState<Strings>(english)
  const [words, setWords] = useState<Record<string, string>>({})
  const [stack, setStack] = useState<Place[]>([{ route: 'home' }])
  const place = stack[stack.length - 1]
  const [overlay, setOverlay] = useState<Overlay>(null)
  const [message, setMessage] = useState('')
  const [touring, setTour] = useState(false)
  const timer = useRef(0)
  const { data: config } = useData<AppConfig>('/config')
  const { data: crops } = useData<CropInfo[]>('/crops')
  const { data: home, reload } = useData<Home>(token ? '/home' : null)

  const setProfile = useCallback((next: Profile) => {
    setProfileState(next)
    write('km.profile', next)
  }, [])

  useEffect(() => {
    if (home?.profile) setProfile(home.profile)
  }, [home?.profile, setProfile])

  useEffect(() => {
    let live = true
    document.documentElement.lang = language
    void loadStrings(language).then((next) => live && setStrings(next)).catch(() => undefined)
    void loadWords(language).then((next) => live && setWords(next)).catch(() => undefined)
    return () => { live = false }
  }, [language])

  const setLanguage = useCallback((code: string) => {
    setLanguageState(code)
    write('km.language', code)
    if (read('km.token', null)) void api.patchMe({ language: code }).then(setProfile).catch(() => undefined)
  }, [setProfile])

  const saved = profile?.friend
  const foundFriends = isFriend(saved)
  const friend = foundFriends ? saved : look
  const scarf = profile?.scarf ?? usualScarf(friend)
  const setScarf = useCallback((next: boolean) => {
    setProfileState((old) => old && { ...old, scarf: next })
    if (read('km.token', null)) void api.patchMe({ scarf: next }).then(setProfile).catch(() => undefined)
  }, [])
  const setFriend = useCallback((next: Friend) => {
    setLook(next)
    write('km.friend', next)
    setProfileState((old) => old && { ...old, friend: next })
    if (read('km.token', null)) void api.patchMe({ friend: next }).then(setProfile).catch(() => undefined)
  }, [setProfile])

  const signOut = useCallback(() => {
    write('km.friend', null)
    setLook('mitra')
    signOutPhone(config?.firebase ?? null)
    setToken(null)
    setTokenState(null)
    setProfileState(null)
    write('km.profile', null)
    forget()
    clearTrail()
    setOverlay(null)
    setStack([{ route: 'home' }])
  }, [config?.firebase])

  useEffect(() => { setToken(read('km.token', null), signOut) }, [signOut])

  const signIn = useCallback((next: string, user: Profile) => {
    setToken(next)
    setTokenState(next)
    setProfile(user)
    if (user.language !== language) void api.patchMe({ language }).then(setProfile).catch(() => undefined)
  }, [language, setProfile])

  const now = useRef<Step>({ stack, overlay })
  now.current = { stack, overlay }
  const move = useCallback((next: Step) => {
    const moved = next.stack[next.stack.length - 1] !== now.current.stack[now.current.stack.length - 1]
    now.current = next
    setStack(next.stack)
    setOverlay(next.overlay)
    if (!moved) return
    setTour(false)
    window.scrollTo(0, 0)
  }, [])
  const go = useCallback((route: Route, extra: Omit<Place, 'route'> = {}) => move({ stack: climb(now.current.stack, { route, ...extra }), overlay: null }), [move])
  const show = useCallback((next: Overlay) => move({ ...now.current, overlay: next }), [move])
  /** One step back: first what is open on top, then the page before. Talks are never a step of their own. */
  const back = useCallback(() => {
    const { stack, overlay } = now.current
    if (overlay) move({ stack, overlay: null })
    else if (stack.length > 1) move({ stack: stack.slice(0, -1), overlay: null })
  }, [move])
  const setTouring = useCallback((on: boolean) => { if (on && now.current.overlay !== 'chat') show(null); setTour(on) }, [show])

  useEffect(() => holdPages(stack.length - 1 + (overlay ? 1 : 0)), [stack, overlay])
  useEffect(() => {
    const pop = () => { if (!closedSheet()) back() }
    window.addEventListener('popstate', pop)
    return () => window.removeEventListener('popstate', pop)
  }, [back])

  useEffect(() => { if (token) visit(place) }, [place, token])

  const [takeBack, setTakeBack] = useState<{ run: () => unknown } | null>(null)
  const toast = useCallback((text: string, undo?: () => unknown) => {
    setMessage(text)
    note(text)
    setTakeBack(undo ? { run: () => { setMessage(''); void undo() } } : null)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setMessage(''), undo ? 7000 : 2600)
  }, [])

  const byId = useMemo(() => new Map((crops ?? []).map((crop) => [crop.id, crop])), [crops])
  const cropName = useCallback((id?: string | null) => {
    const crop = byId.get(id ?? '')
    if (!crop) return id ? id[0].toUpperCase() + id.slice(1) : ''
    return crop.names[language.split('-')[0]]?.[0] ?? crop.name.replace(/ \(.*/, '')
  }, [byId, language])
  const tr = useCallback((text: string | undefined | null) => (text ? words[text] ?? text : ''), [words])

  const value = useMemo<App>(() => ({
    t, tr, language, setLanguage, friend, setFriend, scarf, setScarf, foundFriends, config, profile, setProfile, token, signIn, signOut, home, refresh: reload, crops: crops ?? [], cropName,
    place, go, back, overlay, show, toast, takeBack, message, touring, setTouring,
  }), [t, tr, language, setLanguage, friend, setFriend, scarf, setScarf, foundFriends, config, profile, setProfile, token, signIn, signOut, home, reload, crops, cropName, place, go, back, overlay, show, toast, takeBack, message, touring, setTouring])
  return <Context.Provider value={value}>{children}</Context.Provider>
}

export { fmt }

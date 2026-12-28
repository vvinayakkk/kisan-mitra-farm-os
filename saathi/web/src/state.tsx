import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { closedSheet } from './lib/sheetBack'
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
  | 'claim' | 'bill' | 'haggle' | 'label' | 'health' | 'near' | 'walk' | 'radio' | 'talk' | 'story' | 'truck' | 'family' | 'school'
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
  const [place, setPlace] = useState<Place>({ route: 'home' })
  const [overlay, setOverlay] = useState<Overlay>(null)
  const [message, setMessage] = useState('')
  const [touring, setTouring] = useState(false)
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
    setPlace({ route: 'home' })
  }, [config?.firebase])

  useEffect(() => { setToken(read('km.token', null), signOut) }, [signOut])

  const signIn = useCallback((next: string, user: Profile) => {
    setToken(next)
    setTokenState(next)
    setProfile(user)
    if (user.language !== language) void api.patchMe({ language }).then(setProfile).catch(() => undefined)
  }, [language, setProfile])

  const stateRef = useRef({ place, overlay })
  stateRef.current = { place, overlay }
  const move = useCallback((next: { place: Place; overlay: Overlay }, push = true) => {
    setPlace((now) => (push || JSON.stringify(now) !== JSON.stringify(next.place) ? next.place : now))
    setOverlay(next.overlay)
    if (push) history.state?.sheet ? history.replaceState(next, '') : history.pushState(next, '')
    if (next.place !== stateRef.current.place) window.scrollTo(0, 0)
  }, [])
  const go = useCallback((route: Route, extra: Omit<Place, 'route'> = {}) => move({ place: { route, ...extra }, overlay: null }), [move])
  const show = useCallback((next: Overlay) => {
    if (next === stateRef.current.overlay) return
    move({ place: stateRef.current.place, overlay: next })
  }, [move])
  const back = useCallback(() => {
    if (history.state?.place) history.back()
    else move({ place: { route: 'home' }, overlay: null }, false)
  }, [move])
  useEffect(() => {
    const pop = (event: PopStateEvent) => closedSheet() || move(event.state?.place ? event.state : { place: { route: 'home' }, overlay: null }, false)
    window.addEventListener('popstate', pop)
    return () => window.removeEventListener('popstate', pop)
  }, [move])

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
  }), [t, tr, language, setLanguage, friend, setFriend, scarf, setScarf, foundFriends, config, profile, setProfile, token, signIn, signOut, home, reload, crops, cropName, place, go, back, overlay, show, toast, takeBack, message, touring])
  return <Context.Provider value={value}>{children}</Context.Provider>
}

export { fmt }

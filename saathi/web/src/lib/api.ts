import { useCallback, useEffect, useRef, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { read, write } from './storage'
import type { AppConfig, Card, Json, Profile, TurnEvent } from './types'

const LIVE = 'https://kisanmitra-344920654513.asia-south1.run.app'
export const BASE = Capacitor.isNativePlatform() && !location.host.endsWith('.run.app') ? LIVE : ''

let token: string | null = read<string | null>('km.token', null)
let onExpired: () => void = () => undefined

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message)
  }
}

export function setToken(value: string | null, expired?: () => void) {
  token = value
  if (expired) onExpired = expired
  write('km.token', value)
}

async function request(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers)
  if (token) headers.set('Authorization', `Bearer ${token}`)
  if (typeof init.body === 'string') headers.set('Content-Type', 'application/json')
  const response = await fetch(`${BASE}/v1${path}`, { ...init, headers })
  if (response.ok) return response
  if (response.status === 401 && token && !path.startsWith('/auth')) onExpired()
  const detail = await response.json().catch(() => null)
  throw new ApiError(typeof detail?.detail === 'string' ? detail.detail : response.statusText, response.status)
}

const json = async <T>(path: string, method = 'GET', body?: unknown): Promise<T> =>
  (await request(path, { method, body: body === undefined ? undefined : JSON.stringify(body) })).json()

type Session = { token: string; user: Profile }

export const api = {
  get: <T>(path: string) => json<T>(path),
  post: <T = Json>(path: string, body: unknown = {}) => json<T>(path, 'POST', body),
  put: <T = Json>(path: string, body: unknown) => json<T>(path, 'PUT', body),
  del: <T = Json>(path: string) => json<T>(path, 'DELETE'),
  config: () => json<AppConfig>('/config'),
  appVersion: () => json<{ build: string; apk: Json }>('/app/version'),
  demoLogin: (phone: string, code: string) => json<Session>('/auth/demo', 'POST', { phone, code }),
  firebaseLogin: (id_token: string) => json<Session>('/auth/firebase', 'POST', { id_token }),
  password: (create: boolean, username: string, password: string, language: string) =>
    json<Session>(create ? '/auth/signup' : '/auth/login', 'POST', { username, password, ...(create ? { language } : {}) }),
  patchMe: (body: Partial<Profile>) => json<Profile>('/me', 'PATCH', body),
  tool: (type: string, input: Json = {}) => json<{ card: Card | null; ui: Json | null; fact: string }>('/tools/run', 'POST', { type, input }),
  card: (id: string, step: 'confirm' | 'undo' | 'dismiss') => json<Card>(`/cards/${id}/${step}`, 'POST', {}),
  greetingUrl: (language: string, first = false) => `${BASE}/v1/voice/greeting?language=${language}&first=${first}`,
  speak: async (text: string, language: string) =>
    URL.createObjectURL(await (await request('/voice/speak', { method: 'POST', body: JSON.stringify({ text, language }) })).blob()),
  form: async <T = Json>(path: string, body: FormData): Promise<T> => (await request(path, { method: 'POST', body })).json(),
  photo: async (image: Blob, crop: string, language: string) => {
    const form = new FormData()
    form.append('image', image, 'leaf.jpg')
    form.append('crop', crop)
    form.append('language', language)
    return (await request('/doctor/photo', { method: 'POST', body: form })).json()
  },
}

export async function* streamTurn(
  input: { audio?: Blob; text?: string; language: string; speak: boolean; screen: string; form?: string; crop?: string; seen?: string; page?: string; controls?: string; step?: number; before?: string; shown?: string; trail?: string; frame?: Blob | null; sight?: string; shows?: string; inside?: string; points?: string },
  signal: AbortSignal,
): AsyncGenerator<TurnEvent> {
  const form = new FormData()
  if (input.audio) form.append('audio', input.audio, 'talk')
  else form.append('text', input.text ?? '')
  if (input.frame) form.append('frame', input.frame, 'frame.jpg')
  form.append('language', input.language)
  form.append('speak', String(input.speak))
  form.append('screen', input.screen)
  if (input.form) form.append('form', input.form)
  if (input.crop) form.append('crop', input.crop)
  if (input.seen) form.append('seen', input.seen)
  if (input.page) form.append('page', input.page)
  if (input.controls) form.append('controls', input.controls)
  if (input.step) form.append('step', String(input.step))
  if (input.shown) form.append('shown', input.shown.slice(0, 3900))
  if (input.inside) form.append('inside', input.inside.slice(0, 2900))
  if (input.points) form.append('points', input.points.slice(0, 3900))
  if (input.trail) form.append('trail', input.trail)
  if (input.sight) form.append('sight', input.sight)
  if (input.shows) form.append('shows', input.shows.slice(0, 590))
  if (input.before) form.append('before', input.before.slice(-1400))
  const response = await request('/voice/turn', { method: 'POST', body: form, signal })
  const reader = response.body!.getReader()
  const decoder = new TextDecoder()
  let rest = ''
  for (;;) {
    const { done, value } = await reader.read()
    rest += decoder.decode(value, { stream: !done })
    const lines = rest.split('\n')
    rest = lines.pop() ?? ''
    for (const line of lines) {
      if (!line) continue
      const event = JSON.parse(line) as TurnEvent
      yield event
      if (event.type === 'done') {
        void (async () => { while (!(await reader.read()).done); })().catch(() => undefined)
        return
      }
    }
    if (done) return
  }
}

const memory = new Map<string, unknown>()
const OWN = /^\/(kept|alerts|exchange|forms|life)/
const shown = new Set<() => Promise<void>>()

/** Lists the farmer can change by voice are read again on the open page. */
export const reloadKept = () => shown.forEach((reload) => void reload())

/** Shows the last saved copy at once, then the fresh answer. Works offline with the saved copy. */
export function useData<T>(path: string | null): { data: T | null; error: boolean; reload: () => Promise<void> } {
  const [data, setData] = useState<T | null>(() => (path ? ((memory.get(path) as T) ?? read<T | null>(`km.d.${path}`, null)) : null))
  const [error, setError] = useState(false)
  const latest = useRef(path)
  latest.current = path
  const reload = useCallback(async () => {
    if (!path) return
    try {
      const fresh = await api.get<T>(path)
      memory.set(path, fresh)
      write(`km.d.${path}`, fresh)
      if (latest.current === path) {
        setData(fresh)
        setError(false)
      }
    } catch {
      if (latest.current === path) setError(true)
    }
  }, [path])
  useEffect(() => {
    if (!path) return setData(null)
    setData((memory.get(path) as T) ?? read<T | null>(`km.d.${path}`, null))
    setError(false)
    void reload()
    if (!OWN.test(path)) return
    shown.add(reload)
    return () => { shown.delete(reload) }
  }, [path, reload])
  return { data, error, reload }
}

export function forget() {
  memory.clear()
  Object.keys(localStorage).filter((key) => key.startsWith('km.d.')).forEach((key) => localStorage.removeItem(key))
}

/** Saved copies can have the shape of an older app, so each new build starts with fresh ones. */
export function freshFor(build: string) {
  if (read('km.build', '') === build) return
  forget()
  write('km.build', build)
}
freshFor(__BUILD__)

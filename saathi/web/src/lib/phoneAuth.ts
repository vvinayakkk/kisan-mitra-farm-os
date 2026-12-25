import type { ConfirmationResult, RecaptchaVerifier } from 'firebase/auth'
import { Capacitor, registerPlugin } from '@capacitor/core'
import type { AppConfig } from './types'

interface PhoneSignInPlugin {
  send(options: { phone: string; previous?: string }): Promise<void>
  confirm(options: { code: string }): Promise<{ idToken: string }>
  signOut(): Promise<void>
  addListener(event: 'verified', handler: (data: { idToken: string }) => void): Promise<{ remove: () => Promise<void> }>
}

const PhoneSignIn = registerPlugin<PhoneSignInPlugin>('PhoneSignIn')
const native = Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('PhoneSignIn')
let lastPhone: string | undefined

function nativeError(error: unknown) {
  const code = (error as { code?: string })?.code
  return Object.assign(new Error((error as Error)?.message ?? 'Phone sign in failed'), { code: code ? `auth/${code}` : undefined })
}

export function onAutoVerified(handler: (idToken: string) => void): () => void {
  if (!native) return () => undefined
  const listener = PhoneSignIn.addListener('verified', ({ idToken }) => handler(idToken))
  return () => void listener.then(handle => handle.remove())
}

type FirebaseConfig = NonNullable<AppConfig['firebase']>

let confirmation: ConfirmationResult | null = null
let verifier: RecaptchaVerifier | null = null
let preparing: ReturnType<typeof prepare> | null = null

async function auth(config: FirebaseConfig) {
  const [{ initializeApp, getApps, getApp }, firebaseAuth] = await Promise.all([
    import('firebase/app'),
    import('firebase/auth'),
  ])
  const app = getApps().length ? getApp() : initializeApp(config)
  return { instance: firebaseAuth.getAuth(app), firebaseAuth }
}

function captchaHost(): HTMLElement {
  let host = document.getElementById('phone-captcha')
  if (!host) {
    host = document.createElement('div')
    host.id = 'phone-captcha'
    document.body.appendChild(host)
  }
  return host
}

async function prepare(config: FirebaseConfig) {
  const { instance, firebaseAuth } = await auth(config)
  if (!verifier) {
    verifier = new firebaseAuth.RecaptchaVerifier(instance, captchaHost(), { size: 'invisible' })
    await verifier.render()
  }
  return { instance, firebaseAuth, verifier: verifier as RecaptchaVerifier }
}

function ready(config: FirebaseConfig) {
  preparing ??= prepare(config).catch(error => {
    reset()
    throw error
  })
  return preparing
}

export function prewarm(config: FirebaseConfig): void {
  if (native) return
  void ready(config).catch(() => undefined)
}

export async function sendCode(config: FirebaseConfig, phone: string): Promise<void> {
  if (native) {
    await PhoneSignIn.send({ phone, previous: lastPhone }).catch(error => { throw nativeError(error) })
    lastPhone = phone
    return
  }
  const { instance, firebaseAuth, verifier } = await ready(config)
  try {
    confirmation = await firebaseAuth.signInWithPhoneNumber(instance, phone, verifier)
  } catch (error) {
    reset()
    throw error
  }
}

function reset() {
  preparing = null
  verifier?.clear()
  verifier = null
  document.getElementById('phone-captcha')?.replaceChildren()
}

export async function confirmCode(code: string): Promise<string> {
  if (native) return (await PhoneSignIn.confirm({ code }).catch(error => { throw nativeError(error) })).idToken
  if (!confirmation) throw new Error('Request a new code first')
  const result = await confirmation.confirm(code)
  const token = await result.user.getIdToken()
  confirmation = null
  reset()
  return token
}

export function signOutPhone(config: FirebaseConfig | null): void {
  if (native) {
    void PhoneSignIn.signOut().catch(() => undefined)
    return
  }
  if (!config) return
  auth(config)
    .then(({ instance, firebaseAuth }) => firebaseAuth.signOut(instance))
    .catch(() => undefined)
}

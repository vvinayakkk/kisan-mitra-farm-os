import type { ConfirmationResult, RecaptchaVerifier } from 'firebase/auth'
import type { AppConfig } from './types'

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
  void ready(config).catch(() => undefined)
}

export async function sendCode(config: FirebaseConfig, phone: string): Promise<void> {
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
  if (!confirmation) throw new Error('Request a new code first')
  const result = await confirmation.confirm(code)
  const token = await result.user.getIdToken()
  confirmation = null
  reset()
  return token
}

export function signOutPhone(config: FirebaseConfig | null): void {
  if (!config) return
  auth(config)
    .then(({ instance, firebaseAuth }) => firebaseAuth.signOut(instance))
    .catch(() => undefined)
}

import { Capacitor, registerPlugin } from '@capacitor/core'

interface SmsCodePlugin {
  listen(): Promise<{ code?: string }>
  cancel(): Promise<void>
}

const SmsCode = registerPlugin<SmsCodePlugin>('SmsCode')
const available = () => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('SmsCode')

export function listenForCode(onCode: (code: string) => void): () => void {
  let live = true
  if (available()) {
    SmsCode.listen()
      .then(({ code }) => live && code && onCode(code))
      .catch(() => undefined)
    return () => {
      live = false
      void SmsCode.cancel().catch(() => undefined)
    }
  }
  const OTPCredential = (window as unknown as { OTPCredential?: unknown }).OTPCredential
  if (!OTPCredential || !navigator.credentials) return () => undefined
  const abort = new AbortController()
  navigator.credentials
    .get({ otp: { transport: ['sms'] }, signal: abort.signal } as CredentialRequestOptions)
    .then((credential) => {
      const code = (credential as unknown as { code?: string } | null)?.code
      if (live && code) onCode(code)
    })
    .catch(() => undefined)
  return () => {
    live = false
    abort.abort()
  }
}

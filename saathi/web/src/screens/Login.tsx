import { ArrowLeft } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Orb } from '../components/Orb'
import { api, ApiError } from '../lib/api'
import { haptic } from '../lib/haptics'
import { fmt } from '../lib/i18n'
import { confirmCode, onAutoVerified, prewarm, sendCode } from '../lib/phoneAuth'
import { listenForCode } from '../lib/smsCode'
import { useApp } from '../state'

export function Login({ onBack }: { onBack: () => void }) {
  const { t, config, signIn, language } = useApp()
  const [mode, setMode] = useState<'phone' | 'otp' | 'signin' | 'signup'>('phone')
  const [phone, setPhone] = useState('')
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [secret, setSecret] = useState('')
  const [busy, setBusy] = useState(false)
  const [wait, setWait] = useState(0)
  const [problem, setProblem] = useState('')
  const demo = useRef(false)
  const working = useRef(false)
  const firebase = config?.firebase ?? null
  const full = `+91${phone}`

  useEffect(() => { if (firebase) prewarm(firebase) }, [firebase])
  useEffect(() => {
    if (wait <= 0) return
    const timer = window.setTimeout(() => setWait(wait - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [wait])

  const explain = (error: unknown) => {
    const text = String((error as { code?: string })?.code ?? (error as Error)?.message ?? '')
    if (/invalid-verification-code|Incorrect/i.test(text)) return t.wrongCode
    if (text.includes('too-many-requests')) return t.tooManyTries
    if (text.includes('invalid-phone-number')) return t.invalidPhone
    if (/expired|new code/i.test(text)) return t.codeExpired
    if (error instanceof ApiError && error.status === 401) return mode === 'signin' ? t.wrongPassword : t.wrongCode
    if (error instanceof ApiError && error.status === 409) return t.nameTaken
    return t.noNetwork
  }
  const attempt = async (work: () => Promise<{ token: string; user: Parameters<typeof signIn>[1] } | void>) => {
    if (working.current) return
    working.current = true
    setBusy(true)
    setProblem('')
    try {
      const session = await work()
      if (session) {
        haptic.success()
        signIn(session.token, session.user)
      }
    } catch (error) {
      haptic.warning()
      setCode('')
      setProblem(explain(error))
    } finally {
      working.current = false
      setBusy(false)
    }
  }
  const start = () => attempt(async () => {
    const settings = config ?? (await api.config())
    demo.current = settings.demo_login && (settings.demo_phones.includes(full) || !settings.firebase)
    if (!demo.current) {
      if (!settings.firebase) throw new Error('offline')
      await sendCode(settings.firebase, full)
    }
    setMode('otp')
    setWait(30)
  })
  const verify = (value: string) => attempt(async () => (demo.current ? api.demoLogin(full, value) : api.firebaseLogin(await confirmCode(value))))
  const enter = (value: string) => {
    setCode(value)
    if (value.length === 6) void verify(value)
  }
  const latest = useRef(enter)
  latest.current = enter
  const ready = useRef(attempt)
  ready.current = attempt
  useEffect(() => {
    if (mode !== 'otp' || demo.current) return
    const stops = [onAutoVerified((idToken) => void ready.current(() => api.firebaseLogin(idToken))), listenForCode((found) => latest.current(found.slice(0, 6)))]
    return () => stops.forEach((stop) => stop?.())
  }, [mode])

  const byName = mode === 'signin' || mode === 'signup'
  const goBack = () => {
    setProblem('')
    if (mode === 'phone') return onBack()
    setCode('')
    setMode('phone')
  }
  const title = { phone: t.loginTitle, otp: t.codeTitle, signin: t.signInTitle, signup: t.signUpTitle }[mode]
  return (
    <form className="page fill" onSubmit={(event) => {
      event.preventDefault()
      if (mode === 'phone' && phone.length === 10) void start()
      if (mode === 'otp' && code.length === 6) void verify(code)
      if (byName) void attempt(() => api.password(mode === 'signup', name.trim(), secret, language))
    }}>
      <div className="topbar"><button type="button" className="icon-btn" onClick={goBack} aria-label={t.back}><ArrowLeft size={22} /></button></div>
      <div className="head">
        <div className="orb-hide-desktop"><Orb size={88} move="wave" /></div>
        <h1 className="display">{title}</h1>
        <p className="body">{mode === 'otp' ? fmt(t.codeSent, { phone: `+91 ${phone}` }) : mode === 'phone' ? t.loginBody : t.passwordBody}</p>
      </div>
      {mode === 'phone' && <div className="field"><label htmlFor="phone">{t.mobileNumber}</label><span className="body strong">+91</span>
        <input id="phone" autoFocus inputMode="numeric" autoComplete="tel-national" value={phone} onChange={(event) => setPhone(event.target.value.replace(/\D/g, '').slice(-10))} /></div>}
      {mode === 'otp' && <label className="otp">{Array.from({ length: 6 }, (_, i) => <span key={i}>{code[i] ?? ''}</span>)}
        <input inputMode="numeric" autoComplete="one-time-code" autoFocus aria-label={t.codeTitle} value={code} onChange={(event) => enter(event.target.value.replace(/\D/g, '').slice(0, 6))} /></label>}
      {byName && <div className="stack">
        <div className="field"><label htmlFor="username">{t.username}</label><input id="username" autoComplete="username" autoCapitalize="none" value={name} onChange={(event) => setName(event.target.value)} /></div>
        <div className="field"><label htmlFor="password">{t.password}</label><input id="password" type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={secret} onChange={(event) => setSecret(event.target.value)} /></div>
      </div>}
      {problem && <p className="notice" role="alert" style={{ marginTop: 14 }}>{problem}</p>}
      {mode === 'otp' && <button type="button" className="btn ghost sm" disabled={wait > 0 || busy} onClick={() => void start()} style={{ marginTop: 12 }}>{wait > 0 ? fmt(t.resendIn, { n: wait }) : t.resend}</button>}
      <div className="spacer" />
      <div className="sticky-cta">
        <button className="btn block" disabled={busy || (mode === 'phone' ? phone.length !== 10 : mode === 'otp' ? code.length !== 6 : name.trim().length < 3 || secret.length < 8)}>
          {busy ? <span className="spinner" /> : mode === 'phone' ? t.sendCode : mode === 'otp' ? t.verify : title}
        </button>
        {mode === 'phone' && <button type="button" className="btn ghost block" onClick={() => { setProblem(''); setMode('signin') }}>{t.usePassword}</button>}
        {byName && <button type="button" className="btn ghost block" onClick={() => { setProblem(''); setMode(mode === 'signin' ? 'signup' : 'signin') }}>{mode === 'signin' ? t.newHere : t.haveAccount}</button>}
        <p className="tiny" style={{ textAlign: 'center', marginTop: 8 }}>{t.privacyLine}</p>
      </div>
      <div id="phone-captcha" />
    </form>
  )
}

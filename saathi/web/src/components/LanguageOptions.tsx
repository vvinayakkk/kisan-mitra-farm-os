import { Check, Volume2 } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { api } from '../lib/api'
import { SpeechPlayer } from '../lib/player'
import { useApp } from '../state'

const FALLBACK = [
  { code: 'en-IN', name: 'English', native: 'English' },
  { code: 'hi-IN', name: 'Hindi', native: 'हिन्दी' },
]

export function LanguageOptions({ selected, onSelect }: { selected: string; onSelect: (code: string) => void }) {
  const { config, t } = useApp()
  const player = useRef<SpeechPlayer | null>(null)
  useEffect(() => () => player.current?.reset(), [])

  return <>
    <div className="lang-grid" role="group" aria-label={t.langTitle}>
      {(config?.languages ?? FALLBACK).map(lang => {
        const current = lang.code === selected
        return <button type="button" key={lang.code} className={`lang-tile ${current ? 'on' : ''}`} aria-pressed={current} onClick={() => {
          player.current?.reset()
          onSelect(lang.code)
        }}>
          <span lang={lang.code} className="lang-native">{lang.native}</span>
          <span className="tiny">{lang.name}</span>
          {current && <span className="lang-check"><Check size={13} strokeWidth={3} /></span>}
        </button>
      })}
    </div>
    {config?.voice.tts && <button type="button" className="btn ghost sm lang-hear" onClick={() => {
      player.current ??= new SpeechPlayer()
      player.current.reset()
      void player.current.playUrl(api.greetingUrl(selected)).catch(() => undefined)
    }}><Volume2 size={17} />{t.hearLanguage}</button>}
  </>
}

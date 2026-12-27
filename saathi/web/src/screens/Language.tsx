import { LanguageOptions } from '../components/LanguageOptions'
import { Orb } from '../components/Orb'
import { useApp } from '../state'

export function Language({ onNext }: { onNext: () => void }) {
  const { t, language, setLanguage } = useApp()

  return (
    <div className="page fill">
      <div className="head">
        <div className="orb-hide-desktop"><Orb size={88} move="wave" /></div>
        <h1 className="display">{t.langTitle}</h1>
        <p className="body">{t.langSubtitle}</p>
      </div>
      <LanguageOptions selected={language} onSelect={setLanguage} />
      <div className="spacer" />
      <div className="sticky-cta">
        <button className="btn block" onClick={onNext}>{t.continue}</button>
      </div>
    </div>
  )
}

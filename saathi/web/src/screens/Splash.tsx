import { Orb } from '../components/Orb'
import { Wordmark } from '../components/Brand'
import { Glyph } from '../components/Glyph'
import { useApp } from '../state'

export function Splash() {
  const { t } = useApp()
  return (
    <div className="page fill launch">
      <div className="launch-sun" aria-hidden />
      <div className="spacer" />
      <div className="orb-stage"><Orb size={170} /></div>
      <div className="launch-name"><Wordmark /></div>
      <p className="body">{t.tagline}</p>
      <div className="spacer" />
      <div className="launch-field" aria-hidden>{['house', 'wheat', 'tractor', 'sunflower', 'corn', 'milk'].map((name) => <Glyph key={name} of={name} size={40} />)}</div>
    </div>
  )
}

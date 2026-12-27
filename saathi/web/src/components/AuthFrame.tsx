import { Check } from 'lucide-react'
import type { ReactNode } from 'react'
import { Wordmark } from './Brand'
import { Orb } from './Orb'
import { useApp } from '../state'

export function AuthFrame({ children }: { children: ReactNode }) {
  const { t } = useApp()
  return (
    <div className="auth">
      <aside className="auth-aside">
        <Wordmark />
        <div className="auth-orb">
          <Orb size={220} move="wave" />
        </div>
        <div className="display">{t.tagline}</div>
        <ul className="auth-points">
          {[t.aside1, t.aside2, t.aside3].map((line) => (
            <li key={line}>
              <Check size={18} /> {line}
            </li>
          ))}
        </ul>
      </aside>
      <div className="auth-main">{children}</div>
    </div>
  )
}

import { useApp } from '../../state'
import { STAMPS, type Stamp } from './stamps'

/** One tap writes the work of the chosen day. */
export function StampPad({ ahead, onStamp }: { ahead: boolean; onStamp: (stamp: Stamp) => void }) {
  const { t } = useApp()
  return <div className="dy-pad" role="group" aria-label={t.dy_padLabel}>{STAMPS.map((stamp) => <button type="button" key={stamp.id} disabled={ahead && !stamp.plan} className="dy-stamp" onClick={() => onStamp(stamp)}>
    <i><stamp.icon size={24} strokeWidth={1.8} /></i><span>{t[`dy_s_${stamp.id}` as 'dy_s_water']}</span></button>)}</div>
}

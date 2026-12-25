import { Capacitor } from '@capacitor/core'
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics'

const native = Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('Haptics')

function vibrate(pattern: number | number[]) {
  try {
    navigator.vibrate?.(pattern)
  } catch {
    return
  }
}

export const haptic = {
  tap() {
    if (native) void Haptics.impact({ style: ImpactStyle.Light }).catch(() => vibrate(8))
    else vibrate(8)
  },
  press() {
    if (native) void Haptics.impact({ style: ImpactStyle.Medium }).catch(() => vibrate(14))
    else vibrate(14)
  },
  success() {
    if (native) void Haptics.notification({ type: NotificationType.Success }).catch(() => vibrate([10, 40, 18]))
    else vibrate([10, 40, 18])
  },
  warning() {
    if (native) void Haptics.notification({ type: NotificationType.Warning }).catch(() => vibrate([20, 60, 20]))
    else vibrate([20, 60, 20])
  },
}

const TAPPABLE = 'button:not(:disabled), a[href], .tap, [role="button"], .toggle'

export function installTapHaptics() {
  document.addEventListener(
    'pointerdown',
    (event) => {
      const target = event.target as Element | null
      if (target?.closest?.(TAPPABLE)) haptic.tap()
    },
    { passive: true, capture: true },
  )
}

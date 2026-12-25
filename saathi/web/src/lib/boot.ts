import { Capacitor } from '@capacitor/core'
import { SplashScreen } from '@capacitor/splash-screen'

export function hideNativeSplash() {
  if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable('SplashScreen')) return
  void SplashScreen.hide({ fadeOutDuration: 180 }).catch(() => undefined)
}

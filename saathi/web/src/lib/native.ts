import { Capacitor } from '@capacitor/core'

export const isNative = () => Capacitor.isNativePlatform()

export async function openLink(url: string): Promise<void> {
  if (!url) return
  if (url.startsWith('tel:') || url.startsWith('https://wa.me')) {
    window.location.href = url
    return
  }
  if (isNative()) {
    const { Browser } = await import('@capacitor/browser')
    await Browser.open({ url }).catch(() => window.open(url, '_blank'))
    return
  }
  window.open(url, '_blank', 'noopener')
}

export function whereAmI(): Promise<{ lat: number; lon: number } | null> {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null)
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lon: coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 9000, maximumAge: 60000 },
    )
  })
}

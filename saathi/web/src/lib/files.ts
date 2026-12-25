import { api } from './api'
import { isNative } from './native'
import type { Entry } from './types'

export async function saveFile(file: File): Promise<void> {
  if (isNative() && navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file] })
  const url = URL.createObjectURL(file)
  Object.assign(document.createElement('a'), { href: url, download: file.name }).click()
  window.setTimeout(() => URL.revokeObjectURL(url), 60000)
}

export function saveAccounts(entries: Entry[]): Promise<void> {
  const rows = entries.filter((entry) => entry.amount).map((entry) => [entry.day, entry.kind, entry.category ?? '', entry.crop ?? '', String(entry.amount), (entry.text ?? '').replaceAll('"', "'")])
  const lines = [['Date', 'Type', 'Category', 'Crop', 'Amount', 'Note'], ...rows].map((line) => line.map((cell) => `"${cell}"`).join(','))
  return saveFile(new File([`\ufeff${lines.join('\n')}`], 'farm-accounts.csv', { type: 'text/csv' }))
}

export async function saveRecords(): Promise<void> {
  const data = await api.get('/me/export')
  return saveFile(new File([JSON.stringify(data, null, 2)], 'kisan-mitra.json', { type: 'application/json' }))
}

import en from '../locales/en.json'

export type Strings = typeof en
export type StringKey = keyof Strings

const files = import.meta.glob<Partial<Strings>>(['../locales/*.json', '!../locales/en.json'], { import: 'default' })

export async function loadStrings(language: string): Promise<Strings> {
  const loader = files[`../locales/${language.split('-')[0]}.json`]
  return loader ? { ...en, ...(await loader()) } : en
}

export async function loadWords(language: string): Promise<Record<string, string>> {
  const code = language.split('-')[0]
  if (code === 'en') return {}
  const reply = await fetch(`${import.meta.env.BASE_URL}words/${code}.json`)
  return reply.ok ? reply.json() : {}
}

export function fmt(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, name: string) => String(values[name] ?? match))
}

export const english = en

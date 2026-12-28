export const rupee = (value: number | null | undefined, digits = 0) =>
  value === null || value === undefined ? '—' : `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: digits }).format(value)}`

const LARGE: Record<string, [string, string]> = {
  hi: ['लाख', 'करोड़'], mr: ['लाख', 'कोटी'], bn: ['লাখ', 'কোটি'], gu: ['લાખ', 'કરોડ'], pa: ['ਲੱਖ', 'ਕਰੋੜ'], ta: ['லட்சம்', 'கோடி'],
  te: ['లక్షలు', 'కోట్లు'], kn: ['ಲಕ್ಷ', 'ಕೋಟಿ'], ml: ['ലക്ഷം', 'കോടി'], od: ['ଲକ୍ଷ', 'କୋଟି'],
}

export const short = (value: number) => {
  const size = Math.abs(value)
  const sign = value < 0 ? '-' : ''
  const language = (globalThis.document?.documentElement.lang ?? 'en').split('-')[0]
  const [lakh, crore] = LARGE[language] ?? ['L', 'Cr']
  const round = (part: number) => Number(part.toFixed(1))
  if (size >= 1e7) return `${sign}₹${round(size / 1e7)} ${crore}`
  if (size >= 1e5) return `${sign}₹${round(size / 1e5)} ${lakh}`
  if (size >= 1e4 && !LARGE[language]) return `${sign}₹${(size / 1e3).toFixed(0)}k`
  return `${sign}${rupee(size)}`
}

const date = (day: string) => new Date(day.length === 10 ? `${day}T00:00:00` : day)
const cache = new Map<string, Intl.DateTimeFormat>()
/** Chrome has no Punjabi or Odia dates, so their names are kept here. */
const NAMES: Record<string, { months: string[]; days: string[] }> = {
  pa: { months: 'ਜਨਵਰੀ ਫ਼ਰਵਰੀ ਮਾਰਚ ਅਪ੍ਰੈਲ ਮਈ ਜੂਨ ਜੁਲਾਈ ਅਗਸਤ ਸਤੰਬਰ ਅਕਤੂਬਰ ਨਵੰਬਰ ਦਸੰਬਰ'.split(' '), days: 'ਐਤ ਸੋਮ ਮੰਗਲ ਬੁੱਧ ਵੀਰ ਸ਼ੁੱਕਰ ਸ਼ਨੀ'.split(' ') },
  od: { months: 'ଜାନୁଆରୀ ଫେବୃଆରୀ ମାର୍ଚ୍ଚ ଅପ୍ରେଲ ମଇ ଜୁନ ଜୁଲାଇ ଅଗଷ୍ଟ ସେପ୍ଟେମ୍ବର ଅକ୍ଟୋବର ନଭେମ୍ବର ଡିସେମ୍ବର'.split(' '), days: 'ରବି ସୋମ ମଙ୍ଗଳ ବୁଧ ଗୁରୁ ଶୁକ୍ର ଶନି'.split(' ') },
}
const write = (language: string, options: Intl.DateTimeFormatOptions, value: Date) => {
  const own = NAMES[language.split('-')[0]]
  const key = language + JSON.stringify(options)
  if (!cache.has(key)) cache.set(key, new Intl.DateTimeFormat(own ? 'en-IN' : `${language}-u-nu-latn`, options))
  const format = cache.get(key)!
  if (!own) return format.format(value)
  return format.formatToParts(value).map(({ type, value: text }) => (type === 'month' ? own.months[value.getMonth()] : type === 'weekday' ? own.days[value.getDay()] : text)).join('')
}

export const dayText = (day: string, language: string) => write(language, { day: 'numeric', month: 'short' }, date(day))
export const longDay = (day: string, language: string) => write(language, { day: 'numeric', month: 'short', ...(day.slice(0, 4) === todayIso().slice(0, 4) ? {} : { year: 'numeric' }) }, date(day))
export const dayLong = (day: string, language: string) => write(language, { weekday: 'long', day: 'numeric', month: 'long' }, date(day))
export const weekday = (day: string, language: string) => write(language, { weekday: 'short' }, date(day))
export const weekdayLetter = (day: string, language: string) => {
  const text = write(language, { weekday: 'narrow' }, date(day))
  return [...new Intl.Segmenter(language).segment(text)].slice(0, 1).map((part) => part.segment).join('') || text
}
export const monthText = (day: string, language: string) => write(language, { month: 'long', year: 'numeric' }, date(day.length === 7 ? `${day}-01` : day))
export const monthShort = (month: number, language: string) => write(language, { month: 'short' }, new Date(2026, month - 1, 1))
export const clock = (time: string, language: string) => {
  const [hour, minute] = time.slice(-5).split(':').map(Number)
  return write(language, { hour: 'numeric', minute: minute ? '2-digit' : undefined, hour12: true }, new Date(2026, 0, 1, hour, minute))
}
export const hourOf = (iso: string, language: string) => clock(iso.slice(11, 16), language)
export const iso = (value: Date) => new Date(value.getTime() - value.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
export const todayIso = () => iso(new Date())
export const addDays = (day: string, count: number) => {
  const value = date(day)
  value.setDate(value.getDate() + count)
  return iso(value)
}
export const gap = (from: string, to: string) => Math.round((date(to).getTime() - date(from).getTime()) / 864e5)
export const mandi = (name: string) => name.replace(/Nasik/, 'Nashik').replace(/\bAPMC\b/g, '').replace(/\(/g, ' (').replace(/\s+/g, ' ').trim() || name

const MONTHS_SHORT = ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avg', 'sen', 'okt', 'noy', 'dek']
const MONTHS_FULL = [
  'yanvar',
  'fevral',
  'mart',
  'aprel',
  'may',
  'iyun',
  'iyul',
  'avgust',
  'sentabr',
  'oktabr',
  'noyabr',
  'dekabr',
]
const WEEKDAYS = ['Yakshanba', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba']

export function formatNum(value: number): string {
  const sign = value < 0 ? '-' : ''
  return sign + String(Math.abs(Math.round(value))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
}

/** Parse a YYYY-MM-DD date string as a UTC-noon date (timezone-safe for Tashkent dates). */
export function parseDay(value: string): Date {
  const [y, m, d] = value.split('-').map(Number)
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1, 12))
}

export function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10)
}

export function addDays(value: string, days: number): string {
  const date = parseDay(value)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

export function mondayOf(value: string): string {
  const date = parseDay(value)
  const weekday = (date.getUTCDay() + 6) % 7 // Monday = 0
  date.setUTCDate(date.getUTCDate() - weekday)
  return dayKey(date)
}

export function formatDateShort(value: string): string {
  const date = parseDay(value)
  return `${date.getUTCDate()} ${MONTHS_SHORT[date.getUTCMonth()]}`
}

export function formatDateLong(value: string): string {
  const date = parseDay(value)
  return `${date.getUTCDate()} ${MONTHS_FULL[date.getUTCMonth()]}`
}

export function formatWeekday(value: string): string {
  return WEEKDAYS[parseDay(value).getUTCDay()]
}

export function formatWeekRange(start: string, end: string): string {
  const a = parseDay(start)
  const b = parseDay(end)
  if (a.getUTCMonth() === b.getUTCMonth()) {
    return `${a.getUTCDate()}–${b.getUTCDate()} ${MONTHS_SHORT[a.getUTCMonth()]}`
  }
  return `${a.getUTCDate()} ${MONTHS_SHORT[a.getUTCMonth()]} – ${b.getUTCDate()} ${MONTHS_SHORT[b.getUTCMonth()]}`
}

export function relativeDayLabel(dateStr: string, todayStr: string): string {
  if (dateStr === todayStr) return 'Bugun'
  if (dateStr === addDays(todayStr, -1)) return 'Kecha'
  return `${formatDateShort(dateStr)}, ${formatWeekday(dateStr).toLowerCase()}`
}

export function formatTimeAgo(iso: string): string {
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return ''
  const diff = Math.max(0, Date.now() - then)
  const minutes = Math.floor(diff / 60000)
  if (minutes < 1) return 'hozir'
  if (minutes < 60) return `${minutes} daqiqa oldin`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} soat oldin`
  const days = Math.floor(hours / 24)
  return `${days} kun oldin`
}

const LEVEL_TITLES = [
  'Yangi o‘yinchi',
  'Boshlovchi',
  'Izlanuvchi',
  'Chaqmoq',
  'Ustoz',
  'Chempion',
  'Afsona',
  'DAVRA yulduzi',
]

export function levelTitle(level: number): string {
  return LEVEL_TITLES[Math.min(Math.max(level - 1, 0), LEVEL_TITLES.length - 1)]
}

/** Tashkent is UTC+5 all year (no daylight saving). */
const TASHKENT_OFFSET_MS = 5 * 60 * 60 * 1000

export function timeUntilTashkentMidnight(now: Date = new Date()): string {
  const shifted = new Date(now.getTime() + TASHKENT_OFFSET_MS)
  const midnightUtc =
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate() + 1) -
    TASHKENT_OFFSET_MS
  let diff = Math.max(0, midnightUtc - now.getTime())
  const hours = Math.floor(diff / 3600000)
  diff -= hours * 3600000
  const minutes = Math.floor(diff / 60000)
  diff -= minutes * 60000
  const seconds = Math.floor(diff / 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
}

export function initialsFrom(name: string): string {
  return name.trim().slice(0, 1).toUpperCase() || 'D'
}

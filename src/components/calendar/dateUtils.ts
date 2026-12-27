// Timezone-safe date helpers (avoiding UTC shifting bugs for Asia/Kolkata / local dates)

export const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const

export const WEEKDAYS_SHORT = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as const

export type CalendarCell = {
  dateKey: string // YYYY-MM-DD
  year: number
  month: number // 0-indexed (0..11)
  day: number
  inCurrentMonth: boolean
}

export function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

export function toDateKey(year: number, monthIndex: number, day: number): string {
  return `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`
}

export function parseDateKey(key: string): { year: number; month: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key.trim())
  if (!m) return null
  const year = Number(m[1])
  const month = Number(m[2]) - 1
  const day = Number(m[3])
  if (month < 0 || month > 11 || day < 1 || day > getDaysInMonth(year, month)) return null
  return { year, month, day }
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
}

export function getDaysInMonth(year: number, monthIndex: number): number {
  if (monthIndex === 1) return isLeapYear(year) ? 29 : 28
  if ([3, 5, 8, 10].includes(monthIndex)) return 30
  return 31
}

export function getTodayISTKey(): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const get = (t: string) => parts.find((p) => p.type === t)?.value || ''
  return `${get('year')}-${get('month')}-${get('day')}`
}

export function formatIndianDate(key: string | null | undefined): string {
  if (!key) return ''
  const parsed = parseDateKey(key)
  if (!parsed) return key
  const shortMonth = MONTH_NAMES[parsed.month].slice(0, 3)
  return `${pad2(parsed.day)} ${shortMonth} ${parsed.year}`
}

/**
 * Formats an internal YYYY-MM-DD date key as mandatory DD/MM/YY display format.
 * Examples: 2027-01-05 -> "05/01/27", 2026-12-27 -> "27/12/26".
 * Timezone-safe: parses string digits directly without UTC shifting.
 */
export function formatDDMMYY(key: string | null | undefined): string {
  if (!key) return ''
  const parsed = parseDateKey(key)
  if (!parsed) return ''
  return `${pad2(parsed.day)}/${pad2(parsed.month + 1)}/${pad2(parsed.year % 100)}`
}

/**
 * Parses a DD/MM/YY (or DD/MM/YYYY) string into an internal YYYY-MM-DD key.
 * Returns null if format or calendar date (including leap years) is invalid.
 */
export function parseDDMMYY(text: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{2}|\d{4})$/.exec(text.trim())
  if (!m) return null
  const day = Number(m[1])
  const month = Number(m[2]) - 1
  const rawYear = Number(m[3])
  const year = m[3].length === 2 ? (rawYear >= 70 ? 1900 + rawYear : 2000 + rawYear) : rawYear
  if (month < 0 || month > 11 || day < 1 || day > getDaysInMonth(year, month)) return null
  return toDateKey(year, month, day)
}

export function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const total = year * 12 + month + delta
  const nextYear = Math.floor(total / 12)
  const nextMonth = ((total % 12) + 12) % 12
  return { year: nextYear, month: nextMonth }
}

export function addDaysToKey(key: string, delta: number): string {
  const parsed = parseDateKey(key)
  if (!parsed) return key
  const dt = new Date(Date.UTC(parsed.year, parsed.month, parsed.day + delta))
  return toDateKey(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate())
}

/**
 * Generates a dynamic 42-cell (6 × 7) monthly grid starting on Sunday,
 * correctly including overflow dates from previous and next months.
 */
export function buildMonthGrid(year: number, month: number): CalendarCell[] {
  const firstWeekday = new Date(year, month, 1).getDay() // 0 = SUN .. 6 = SAT
  const daysInCurr = getDaysInMonth(year, month)
  const prev = shiftMonth(year, month, -1)
  const next = shiftMonth(year, month, 1)
  const daysInPrev = getDaysInMonth(prev.year, prev.month)

  const cells: CalendarCell[] = []

  // Leading overflow days from previous month
  for (let i = firstWeekday - 1; i >= 0; i--) {
    const day = daysInPrev - i
    cells.push({
      dateKey: toDateKey(prev.year, prev.month, day),
      year: prev.year,
      month: prev.month,
      day,
      inCurrentMonth: false,
    })
  }

  // Current month days
  for (let day = 1; day <= daysInCurr; day++) {
    cells.push({
      dateKey: toDateKey(year, month, day),
      year,
      month,
      day,
      inCurrentMonth: true,
    })
  }

  // Trailing overflow days from next month to fill 6 rows (42 cells)
  let nextDay = 1
  while (cells.length < 42) {
    cells.push({
      dateKey: toDateKey(next.year, next.month, nextDay),
      year: next.year,
      month: next.month,
      day: nextDay,
      inCurrentMonth: false,
    })
    nextDay += 1
  }

  return cells
}

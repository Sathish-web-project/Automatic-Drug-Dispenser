import { useMemo, useState, type KeyboardEvent } from 'react'
import { ArrowDown, ArrowUp, ChevronDown } from 'lucide-react'
import {
  addDaysToKey,
  buildMonthGrid,
  formatDDMMYY,
  formatIndianDate,
  getTodayISTKey,
  MONTH_NAMES,
  parseDateKey,
  shiftMonth,
  WEEKDAYS_SHORT,
} from './dateUtils'
import './Calendar.css'
import CustomSelect from '../CustomSelect'

export type CalendarEventCategory = 'schedule' | 'dispensed' | 'followup' | 'emergency' | 'appointment'

export const EVENT_CATEGORY_META: Record<
  CalendarEventCategory,
  { label: string; dot: string; badge: string }
> = {
  schedule: { label: 'Medicine Schedule', dot: 'bg-[#2563EB]', badge: 'bg-blue-50 text-blue-800 border-blue-200' },
  dispensed: { label: 'Dispensing', dot: 'bg-emerald-500', badge: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  followup: { label: 'Follow-ups', dot: 'bg-orange-500', badge: 'bg-orange-50 text-orange-800 border-orange-200' },
  emergency: { label: 'Emergency Alerts', dot: 'bg-red-500', badge: 'bg-red-50 text-red-800 border-red-200' },
  appointment: { label: 'Appointments', dot: 'bg-purple-500', badge: 'bg-purple-50 text-purple-800 border-purple-200' },
}

export type CalendarEventItem = {
  id: string
  date: string // YYYY-MM-DD
  time: string
  category: CalendarEventCategory
  title: string
  patientName: string
  patientId: string
  medicineName?: string
  status: string
}

export default function Calendar({
  value,
  defaultValue = '',
  onChange,
  minDate,
  maxDate,
  disabledDates,
  events = [],
  compact = false,
  onSelectComplete,
  onEscape,
}: {
  value?: string
  defaultValue?: string
  onChange?: (dateKey: string) => void
  minDate?: string
  maxDate?: string
  disabledDates?: string[]
  events?: CalendarEventItem[]
  compact?: boolean
  onSelectComplete?: () => void
  onEscape?: () => void
}) {
  const todayKey = useMemo(() => getTodayISTKey(), [])
  const [internalValue, setInternalValue] = useState(defaultValue)
  const selectedKey = value !== undefined ? value : internalValue

  const initialParsed = parseDateKey(selectedKey) ?? parseDateKey(todayKey)!
  const [viewYear, setViewYear] = useState(initialParsed.year)
  const [viewMonth, setViewMonth] = useState(initialParsed.month)
  const [pickerOpen, setPickerOpen] = useState(false)

  const disabledSet = useMemo(() => new Set(disabledDates ?? []), [disabledDates])

  const eventsByDate = useMemo(() => {
    const map = new Map<string, Set<CalendarEventCategory>>()
    for (const ev of events) {
      if (!map.has(ev.date)) map.set(ev.date, new Set())
      map.get(ev.date)!.add(ev.category)
    }
    return map
  }, [events])

  const cells = useMemo(() => buildMonthGrid(viewYear, viewMonth), [viewYear, viewMonth])

  const yearOptions = useMemo(() => {
    const center = parseDateKey(todayKey)!.year
    const arr: number[] = []
    for (let y = center - 5; y <= center + 10; y++) arr.push(y)
    return arr
  }, [todayKey])

  const isDisabled = (dateKey: string) => {
    if (minDate && dateKey < minDate) return true
    if (maxDate && dateKey > maxDate) return true
    return disabledSet.has(dateKey)
  }

  const commitValue = (nextKey: string, closePopup = true) => {
    if (value === undefined) setInternalValue(nextKey)
    onChange?.(nextKey)
    if (closePopup) onSelectComplete?.()
  }

  const goMonth = (delta: number) => {
    const next = shiftMonth(viewYear, viewMonth, delta)
    setViewYear(next.year)
    setViewMonth(next.month)
  }

  const selectDate = (dateKey: string) => {
    if (isDisabled(dateKey)) return
    const parsed = parseDateKey(dateKey)
    if (parsed && (parsed.year !== viewYear || parsed.month !== viewMonth)) {
      setViewYear(parsed.year)
      setViewMonth(parsed.month)
    }
    commitValue(dateKey, true)
  }

  const handleToday = () => {
    const parsed = parseDateKey(todayKey)!
    setViewYear(parsed.year)
    setViewMonth(parsed.month)
    if (!isDisabled(todayKey)) {
      commitValue(todayKey, true)
    }
  }

  const handleClear = () => {
    commitValue('', false)
  }

  const handleGridKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      if (pickerOpen) setPickerOpen(false)
      else onEscape?.()
      return
    }
    const baseKey = selectedKey || todayKey
    let nextKey: string | null = null
    if (e.key === 'ArrowRight') nextKey = addDaysToKey(baseKey, 1)
    else if (e.key === 'ArrowLeft') nextKey = addDaysToKey(baseKey, -1)
    else if (e.key === 'ArrowDown') nextKey = addDaysToKey(baseKey, 7)
    else if (e.key === 'ArrowUp') nextKey = addDaysToKey(baseKey, -7)
    if (nextKey) {
      e.preventDefault()
      if (!isDisabled(nextKey)) {
        const parsed = parseDateKey(nextKey)!
        setViewYear(parsed.year)
        setViewMonth(parsed.month)
        commitValue(nextKey, false)
      }
    }
  }

  return (
    <div
      className={`mm-calendar-card select-none ${compact ? 'w-[310px] p-4' : 'w-full p-5 sm:p-6'}`}
      role="application"
      aria-label="MediMate healthcare calendar"
      onKeyDown={handleGridKeyDown}
    >
      {/* Header: Month/Year dropdown + Prev/Next arrows (inspired by reference) */}
      <div className="mb-4 flex items-center justify-between gap-2">
        <div className="relative">
          <button
            type="button"
            onClick={() => setPickerOpen((v) => !v)}
            aria-expanded={pickerOpen}
            aria-label="Choose month and year"
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-base font-extrabold tracking-tight text-slate-900 transition hover:bg-blue-50 hover:text-[#2563EB]"
          >
            <span>
              {MONTH_NAMES[viewMonth]} {viewYear}
            </span>
            <ChevronDown size={16} className={`text-slate-500 transition-transform ${pickerOpen ? 'rotate-180 text-[#2563EB]' : ''}`} />
          </button>

          {pickerOpen && (
            <div className="mm-calendar-popup absolute top-full left-0 z-30 mt-2 w-60 rounded-xl border border-slate-200 bg-white p-3 shadow-xl">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">Select Month &amp; Year</span>
                <CustomSelect
                  aria-label="Select year"
                  value={viewYear}
                  onChange={(e) => setViewYear(Number(e.target.value))}
                  className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-bold text-slate-800"
                >
                  {yearOptions.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </CustomSelect>
              </div>
              <div className="grid grid-cols-3 gap-1">
                {MONTH_NAMES.map((m, idx) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setViewMonth(idx)
                      setPickerOpen(false)
                    }}
                    className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                      idx === viewMonth
                        ? 'bg-[#2563EB] text-white'
                        : 'text-slate-700 hover:bg-blue-50 hover:text-[#2563EB]'
                    }`}
                  >
                    {m.slice(0, 3)}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => goMonth(-1)}
            title="Previous month"
            aria-label="Previous month"
            className="grid size-9 place-items-center rounded-lg text-slate-600 transition hover:bg-blue-50 hover:text-[#2563EB]"
          >
            <ArrowUp size={17} />
          </button>
          <button
            type="button"
            onClick={() => goMonth(1)}
            title="Next month"
            aria-label="Next month"
            className="grid size-9 place-items-center rounded-lg text-slate-600 transition hover:bg-blue-50 hover:text-[#2563EB]"
          >
            <ArrowDown size={17} />
          </button>
        </div>
      </div>

      {/* Selected & Today Context Bar (Full view only) */}
      {!compact && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-[#F8FAFC] px-3.5 py-2 text-xs">
          <span className="font-medium text-slate-600">
            Selected:{' '}
            <strong className="text-[#2563EB] tabular-nums">{selectedKey ? formatDDMMYY(selectedKey) : 'None'}</strong>
          </span>
          <span className="font-medium text-slate-500">
            Today (IST): <strong className="text-slate-800 tabular-nums">{formatDDMMYY(todayKey)}</strong>
          </span>
        </div>
      )}

      {/* 7-Column Weekday Headers */}
      <div className="mb-1.5 grid grid-cols-7 text-center">
        {WEEKDAYS_SHORT.map((d) => (
          <div key={d} className="py-1 text-[11px] font-bold tracking-wider text-slate-500">
            {compact ? d.slice(0, 1) : d}
          </div>
        ))}
      </div>

      {/* Dynamic 42-Day Grid */}
      <div className="grid grid-cols-7 gap-1" role="grid">
        {cells.map((cell) => {
          const isSelected = cell.dateKey === selectedKey
          const isToday = cell.dateKey === todayKey
          const disabled = isDisabled(cell.dateKey)
          const cats = eventsByDate.get(cell.dateKey)
          const dots = cats ? Array.from(cats).slice(0, 4) : []

          return (
            <button
              key={cell.dateKey}
              type="button"
              role="gridcell"
              disabled={disabled}
              aria-selected={isSelected}
              aria-current={isToday ? 'date' : undefined}
              aria-label={`${formatIndianDate(cell.dateKey)}${isToday ? ' (Today)' : ''}${dots.length ? `, ${dots.length} event category` : ''}`}
              onClick={() => selectDate(cell.dateKey)}
              className={`group relative flex flex-col items-center justify-center rounded-xl transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 ${
                compact ? 'h-10' : 'h-12 sm:h-14'
              } ${
                isSelected
                  ? 'border border-blue-300 bg-blue-50 font-bold text-[#2563EB]'
                  : isToday
                    ? 'border border-slate-200 bg-slate-50 font-bold text-[#2563EB] hover:bg-blue-50'
                    : cell.inCurrentMonth
                      ? 'border border-transparent font-semibold text-slate-900 hover:bg-slate-100'
                      : 'border border-transparent font-medium text-slate-400 hover:bg-slate-50 hover:text-slate-600'
              } ${disabled ? 'cursor-not-allowed opacity-35 hover:bg-transparent hover:text-slate-400' : ''}`}
            >
              <span className={compact ? 'text-sm' : 'text-sm sm:text-[15px]'}>{cell.day}</span>
              {dots.length > 0 && (
                <span className="mt-0.5 flex items-center gap-0.5" aria-hidden="true">
                  {dots.map((cat) => (
                    <span
                      key={cat}
                      className={`size-1.5 rounded-full ${EVENT_CATEGORY_META[cat].dot}`}
                    />
                  ))}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {/* Footer Actions: Clear & Today */}
      <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
        <button
          type="button"
          onClick={handleClear}
          className="rounded-lg px-2.5 py-1.5 text-sm font-semibold text-[#2563EB] transition hover:bg-blue-50"
        >
          Clear
        </button>
        <button
          type="button"
          onClick={handleToday}
          className="rounded-lg px-2.5 py-1.5 text-sm font-semibold text-[#2563EB] transition hover:bg-blue-50"
        >
          Today
        </button>
      </div>
    </div>
  )
}

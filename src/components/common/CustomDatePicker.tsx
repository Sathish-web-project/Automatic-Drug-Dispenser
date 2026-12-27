import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { ArrowDown, ArrowUp, CalendarDays, ChevronDown, X } from 'lucide-react'
import CustomSelect from '../CustomSelect'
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
} from '../calendar/dateUtils'
import '../calendar/Calendar.css'

export type CustomDatePickerProps = {
  id?: string
  name?: string
  value?: string
  defaultValue?: string
  onChange?: (dateKey: string) => void
  placeholder?: string
  minDate?: string
  maxDate?: string
  disabledDates?: string[]
  required?: boolean
  disabled?: boolean
  ariaLabel?: string
  align?: 'left' | 'right'
  className?: string
  /** Optional custom year bounds for the month/year dropdown (e.g. Date of Birth: [1920, 2030]) */
  yearRange?: [number, number]
}

export default function CustomDatePicker({
  id,
  name,
  value,
  defaultValue = '',
  onChange,
  placeholder = 'DD/MM/YY',
  minDate,
  maxDate,
  disabledDates,
  required = false,
  disabled = false,
  ariaLabel = 'Select date',
  align = 'left',
  className = '',
  yearRange,
}: CustomDatePickerProps) {
  const todayKey = useMemo(() => getTodayISTKey(), [])
  const [open, setOpen] = useState(false)
  const [internal, setInternal] = useState(defaultValue)
  const [monthPickerOpen, setMonthPickerOpen] = useState(false)
  const [coords, setCoords] = useState<{ top: number; left: number; width: number }>({ top: 0, left: 0, width: 312 })

  const triggerRef = useRef<HTMLDivElement>(null)
  const popupRef = useRef<HTMLDivElement>(null)

  const selected = value !== undefined ? value : internal
  const parsedSelected = useMemo(() => parseDateKey(selected), [selected])
  const parsedToday = useMemo(() => parseDateKey(todayKey)!, [todayKey])

  const [viewYear, setViewYear] = useState(parsedSelected?.year ?? parsedToday.year)
  const [viewMonth, setViewMonth] = useState(parsedSelected?.month ?? parsedToday.month)
  const [portalHost, setPortalHost] = useState<HTMLElement>(() => document.body)

  // Keep calendar month synced ONLY when opening the popup
  useLayoutEffect(() => {
    if (open) {
      const p = parseDateKey(selected) ?? parsedToday
      setViewYear(p.year)
      setViewMonth(p.month)
      setMonthPickerOpen(false)
      setPortalHost((triggerRef.current?.closest('dialog') as HTMLElement | null) ?? document.body)
    }
    // Intentionally depend only on `open` so month/year navigation never snaps back
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const disabledSet = useMemo(() => new Set(disabledDates ?? []), [disabledDates])
  const cells = useMemo(() => buildMonthGrid(viewYear, viewMonth), [viewYear, viewMonth])

  const yearOptions = useMemo(() => {
    const start = yearRange ? yearRange[0] : parsedToday.year - 5
    const end = yearRange ? yearRange[1] : parsedToday.year + 10
    const arr: number[] = []
    for (let y = end; y >= start; y--) arr.push(y)
    return arr
  }, [yearRange, parsedToday.year])

  const isDateDisabled = useCallback(
    (dateKey: string) => {
      if (minDate && dateKey < minDate) return true
      if (maxDate && dateKey > maxDate) return true
      return disabledSet.has(dateKey)
    },
    [minDate, maxDate, disabledSet],
  )

  const commitValue = useCallback(
    (next: string, closePopup = true) => {
      if (value === undefined) setInternal(next)
      onChange?.(next)
      if (closePopup) setOpen(false)
    },
    [value, onChange],
  )

  const positionPopup = useCallback(() => {
    const el = triggerRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const popupWidth = Math.min(312, window.innerWidth - 16)
    const popupHeight = 368

    let left = align === 'right' ? rect.right - popupWidth : rect.left
    if (left + popupWidth > window.innerWidth - 8) left = window.innerWidth - popupWidth - 8
    if (left < 8) left = 8

    const spaceBelow = window.innerHeight - rect.bottom
    const openAbove = spaceBelow < popupHeight && rect.top > popupHeight
    const top = openAbove ? Math.max(8, rect.top - popupHeight - 6) : rect.bottom + 6

    setCoords({ top, left, width: popupWidth })
  }, [align])

  useLayoutEffect(() => {
    if (!open) return
    positionPopup()
    const handleReflow = () => positionPopup()
    window.addEventListener('resize', handleReflow)
    window.addEventListener('scroll', handleReflow, true)
    return () => {
      window.removeEventListener('resize', handleReflow)
      window.removeEventListener('scroll', handleReflow, true)
    }
  }, [open, positionPopup])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Element | null
      if (target?.closest?.('.mm-select-panel')) return
      if (triggerRef.current?.contains(target as Node) || popupRef.current?.contains(target as Node)) return
      setOpen(false)
    }
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        if (monthPickerOpen) setMonthPickerOpen(false)
        else setOpen(false)
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [open, monthPickerOpen])

  const goMonth = (delta: number) => {
    const next = shiftMonth(viewYear, viewMonth, delta)
    setViewYear(next.year)
    setViewMonth(next.month)
  }

  const selectDate = (dateKey: string) => {
    if (isDateDisabled(dateKey)) return
    const p = parseDateKey(dateKey)
    if (p && (p.year !== viewYear || p.month !== viewMonth)) {
      setViewYear(p.year)
      setViewMonth(p.month)
    }
    commitValue(dateKey, true)
  }

  const handleToday = () => {
    setViewYear(parsedToday.year)
    setViewMonth(parsedToday.month)
    if (!isDateDisabled(todayKey)) {
      commitValue(todayKey, true)
    }
  }

  const handleClear = () => {
    commitValue('', false)
  }

  const handleGridKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      if (monthPickerOpen) setMonthPickerOpen(false)
      else setOpen(false)
      return
    }
    const baseKey = selected || todayKey
    let nextKey: string | null = null
    if (e.key === 'ArrowRight') nextKey = addDaysToKey(baseKey, 1)
    else if (e.key === 'ArrowLeft') nextKey = addDaysToKey(baseKey, -1)
    else if (e.key === 'ArrowDown') nextKey = addDaysToKey(baseKey, 7)
    else if (e.key === 'ArrowUp') nextKey = addDaysToKey(baseKey, -7)
    if (nextKey) {
      e.preventDefault()
      if (!isDateDisabled(nextKey)) {
        const p = parseDateKey(nextKey)!
        setViewYear(p.year)
        setViewMonth(p.month)
        commitValue(nextKey, false)
      }
    }
  }

  const displayValue = selected ? formatDDMMYY(selected) : ''

  return (
    <div ref={triggerRef} className={`relative ${className}`}>
      {name && <input type="hidden" name={name} value={selected} required={required} />}
      <div
        className={`flex min-h-10 w-full items-center rounded-lg border border-line bg-white px-3 text-sm text-ink transition ${
          disabled
            ? 'cursor-not-allowed bg-slate-50 opacity-60'
            : 'hover:border-slate-300 focus-within:border-[#2563EB] focus-within:ring-2 focus-within:ring-[#2563EB]/15'
        }`}
      >
        <button
          id={id}
          type="button"
          disabled={disabled}
          aria-label={ariaLabel}
          aria-expanded={open}
          aria-haspopup="dialog"
          onClick={() => {
            if (disabled) return
            if (!open) {
              setPortalHost((triggerRef.current?.closest('dialog') as HTMLElement | null) ?? document.body)
            }
            setOpen((v) => !v)
          }}
          className="flex min-h-9 flex-1 items-center gap-2 text-left focus-visible:outline-none"
        >
          <CalendarDays size={16} className="shrink-0 text-[#2563EB]" />
          <span className={displayValue ? 'font-medium tracking-wide text-slate-900 tabular-nums' : 'text-muted'}>
            {displayValue || placeholder}
          </span>
        </button>
        {selected && !disabled && (
          <button
            type="button"
            aria-label="Clear selected date"
            onClick={() => commitValue('', false)}
            className="grid size-6 place-items-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X size={14} />
          </button>
        )}
      </div>

      {open &&
        createPortal(
          <div
            ref={popupRef}
            role="dialog"
            aria-label="Choose date"
            onKeyDown={handleGridKeyDown}
            style={{
              position: 'fixed',
              top: coords.top,
              left: coords.left,
              width: coords.width,
              zIndex: 9999,
            }}
            className="mm-calendar-card mm-calendar-popup select-none p-5"
          >
            {/* Header: Month Year + Chevron dropdown on left, Up/Down arrows on right (Image 2) */}
            <div className="mb-4 flex items-center justify-between gap-2">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setMonthPickerOpen((v) => !v)}
                  aria-expanded={monthPickerOpen}
                  aria-label="Choose month and year"
                  className="inline-flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-[17px] font-bold tracking-tight text-slate-900 transition hover:bg-slate-50"
                >
                  <span>
                    {MONTH_NAMES[viewMonth]} {viewYear}
                  </span>
                  <ChevronDown
                    size={16}
                    strokeWidth={2.2}
                    className={`text-slate-500 transition-transform ${monthPickerOpen ? 'rotate-180 text-[#2563EB]' : ''}`}
                  />
                </button>

                {monthPickerOpen && (
                  <div className="mm-calendar-popup absolute top-full left-0 z-20 mt-1.5 w-60 rounded-xl border border-slate-200 bg-white p-3 shadow-lg">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">Month &amp; Year</span>
                      <CustomSelect
                        aria-label="Select year"
                        value={viewYear}
                        onChange={(e) => setViewYear(Number(e.target.value))}
                        className="w-24 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-bold text-slate-800"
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
                            setMonthPickerOpen(false)
                          }}
                          className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                            idx === viewMonth
                              ? 'border border-blue-300 bg-blue-50 text-[#2563EB]'
                              : 'text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {m.slice(0, 3)}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => goMonth(-1)}
                  title="Previous month"
                  aria-label="Previous month"
                  className="grid size-8 place-items-center rounded-lg text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                >
                  <ArrowUp size={16} strokeWidth={1.9} />
                </button>
                <button
                  type="button"
                  onClick={() => goMonth(1)}
                  title="Next month"
                  aria-label="Next month"
                  className="grid size-8 place-items-center rounded-lg text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                >
                  <ArrowDown size={16} strokeWidth={1.9} />
                </button>
              </div>
            </div>

            {/* Weekday Headers: S M T W T F S (Sunday..Saturday) */}
            <div className="mb-2 grid grid-cols-7 text-center">
              {WEEKDAYS_SHORT.map((d) => (
                <div key={d} className="py-1 text-xs font-bold text-slate-500">
                  {d.slice(0, 1)}
                </div>
              ))}
            </div>

            {/* 7-Column × 6-Row Calendar Grid */}
            <div className="grid grid-cols-7 gap-1" role="grid">
              {cells.map((cell) => {
                const isSelected = cell.dateKey === selected
                const isToday = cell.dateKey === todayKey
                const cellDisabled = isDateDisabled(cell.dateKey)

                return (
                  <button
                    key={cell.dateKey}
                    type="button"
                    role="gridcell"
                    disabled={cellDisabled}
                    aria-selected={isSelected}
                    aria-current={isToday ? 'date' : undefined}
                    aria-label={`${formatDDMMYY(cell.dateKey)} (${formatIndianDate(cell.dateKey)})${isToday ? ' - Today' : ''}`}
                    onClick={() => selectDate(cell.dateKey)}
                    className={`flex h-9 w-full items-center justify-center rounded-xl text-[13px] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/35 ${
                      isSelected
                        ? 'border border-blue-300 bg-blue-50 font-bold text-[#2563EB]'
                        : isToday
                          ? 'border border-slate-200 bg-slate-50 font-bold text-[#2563EB] hover:bg-blue-50'
                          : cell.inCurrentMonth
                            ? 'border border-transparent font-semibold text-slate-900 hover:bg-slate-100'
                            : 'border border-transparent font-medium text-slate-400 hover:bg-slate-50 hover:text-slate-600'
                    } ${cellDisabled ? 'cursor-not-allowed opacity-35 hover:bg-transparent' : ''}`}
                  >
                    {cell.day}
                  </button>
                )
              })}
            </div>

            {/* Footer: Clear (left) & Today (right) */}
            <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={handleClear}
                className="rounded-lg px-2 py-1 text-sm font-semibold text-[#2563EB] transition hover:bg-blue-50"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={handleToday}
                className="rounded-lg px-2 py-1 text-sm font-semibold text-[#2563EB] transition hover:bg-blue-50"
              >
                Today
              </button>
            </div>
          </div>,
          portalHost,
        )}
    </div>
  )
}

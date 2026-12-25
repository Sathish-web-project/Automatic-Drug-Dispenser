import { useEffect, useRef, useState } from 'react'
import { CalendarDays, X } from 'lucide-react'
import Calendar from './Calendar'
import { formatIndianDate } from './dateUtils'
import './Calendar.css'

export default function DatePicker({
  name,
  value,
  defaultValue = '',
  onChange,
  placeholder = 'Enter your date',
  minDate,
  maxDate,
  disabledDates,
  required = false,
  ariaLabel = 'Select date',
  align = 'left',
  className = '',
}: {
  name?: string
  value?: string
  defaultValue?: string
  onChange?: (dateKey: string) => void
  placeholder?: string
  minDate?: string
  maxDate?: string
  disabledDates?: string[]
  required?: boolean
  ariaLabel?: string
  align?: 'left' | 'right'
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const [internal, setInternal] = useState(defaultValue)
  const wrapRef = useRef<HTMLDivElement>(null)

  const selected = value !== undefined ? value : internal

  const handleChange = (next: string) => {
    if (value === undefined) setInternal(next)
    onChange?.(next)
  }

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Element | null
      if (target?.closest?.('.mm-select-panel')) return
      if (wrapRef.current && !wrapRef.current.contains(target as Node)) {
        setOpen(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={wrapRef} className={`relative ${className}`}>
      {name && <input type="hidden" name={name} value={selected} required={required} />}
      <div className="flex min-h-10 w-full items-center rounded-lg border border-line bg-white px-3 text-sm text-ink transition focus-within:border-[#2563EB] focus-within:ring-2 focus-within:ring-[#2563EB]/15">
        <button
          type="button"
          aria-label={ariaLabel}
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="flex min-h-9 flex-1 items-center gap-2 text-left focus-visible:outline-none"
        >
          <CalendarDays size={16} className="shrink-0 text-[#2563EB]" />
          <span className={selected ? 'font-medium text-slate-900' : 'text-muted'}>
            {selected ? formatIndianDate(selected) : placeholder}
          </span>
        </button>
        {selected && (
          <button
            type="button"
            aria-label="Clear selected date"
            onClick={() => handleChange('')}
            className="grid size-6 place-items-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X size={14} />
          </button>
        )}
      </div>

      {open && (
        <div className={`mm-calendar-popup absolute top-full z-40 mt-2 max-w-[92vw] ${align === 'right' ? 'right-0' : 'left-0'}`}>
          <Calendar
            compact
            value={selected}
            onChange={handleChange}
            minDate={minDate}
            maxDate={maxDate}
            disabledDates={disabledDates}
            onSelectComplete={() => setOpen(false)}
            onEscape={() => setOpen(false)}
          />
        </div>
      )}
    </div>
  )
}

import { Box, CalendarDays, Clock } from 'lucide-react'
import { Badge, button, card } from '../../ui'
import { EVENT_CATEGORY_META, type CalendarEventCategory, type CalendarEventItem } from './Calendar'
import { formatIndianDate } from './dateUtils'

const FILTER_KEYS: Array<'all' | CalendarEventCategory> = [
  'all',
  'schedule',
  'dispensed',
  'appointment',
  'followup',
  'emergency',
]

export default function CalendarEvents({
  selectedDate,
  events,
  activeCategory,
  onCategoryChange,
  onOpenPatient,
}: {
  selectedDate: string
  events: CalendarEventItem[]
  activeCategory: 'all' | CalendarEventCategory
  onCategoryChange: (cat: 'all' | CalendarEventCategory) => void
  onOpenPatient?: (patientId: string) => void
}) {
  const dayEvents = events.filter(
    (ev) => (!selectedDate || ev.date === selectedDate) && (activeCategory === 'all' || ev.category === activeCategory),
  )

  return (
    <section className={`${card} flex flex-col overflow-hidden`}>
      <div className="border-b border-line p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
              <CalendarDays size={18} className="text-[#2563EB]" />
              {selectedDate ? `Events for ${formatIndianDate(selectedDate)}` : 'All Scheduled Events'}
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              {dayEvents.length} {dayEvents.length === 1 ? 'activity' : 'activities'} matching your filter
            </p>
          </div>
        </div>

        {/* Category Filters */}
        <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Event category filters">
          {FILTER_KEYS.map((key) => {
            const active = activeCategory === key
            const label = key === 'all' ? 'All Events' : EVENT_CATEGORY_META[key].label
            return (
              <button
                key={key}
                type="button"
                onClick={() => onCategoryChange(key)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                  active
                    ? 'border-[#2563EB] bg-[#2563EB] text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-blue-50 hover:text-[#2563EB]'
                }`}
              >
                {key !== 'all' && (
                  <span className={`size-2 rounded-full ${active ? 'bg-white' : EVENT_CATEGORY_META[key].dot}`} />
                )}
                {label}
              </button>
            )
          })}
        </div>
      </div>

      <div className="max-h-[420px] flex-1 divide-y divide-line overflow-y-auto">
        {dayEvents.length === 0 ? (
          <div className="p-10 text-center">
            <CalendarDays size={28} className="mx-auto mb-2 text-slate-300" />
            <p className="text-sm font-semibold text-ink">No healthcare events</p>
            <p className="mt-1 text-xs text-muted">
              {selectedDate
                ? 'Select another date or switch category filters to view activities.'
                : 'Select any highlighted date on the calendar to inspect its events.'}
            </p>
          </div>
        ) : (
          dayEvents.map((ev) => {
            const meta = EVENT_CATEGORY_META[ev.category]
            return (
              <article key={ev.id} className="flex flex-wrap items-start justify-between gap-3 p-4 transition hover:bg-slate-50/70">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-bold ${meta.badge}`}>
                      <span className={`size-1.5 rounded-full ${meta.dot}`} />
                      {meta.label}
                    </span>
                    <Badge text={ev.status} />
                  </div>
                  <h3 className="mt-1.5 text-sm font-bold text-ink">{ev.title}</h3>
                  <p className="mt-0.5 text-xs text-muted">
                    <strong className="text-ink">{ev.patientName}</strong> ({ev.patientId})
                    {ev.medicineName ? ` · ${ev.medicineName}` : ''}
                  </p>
                  <p className="mt-1 flex items-center gap-2 text-[11px] font-medium text-slate-500">
                    <span>{formatIndianDate(ev.date)}</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock size={12} /> {ev.time}
                    </span>
                  </p>
                </div>
                {onOpenPatient && (
                  <button type="button" className={button} onClick={() => onOpenPatient(ev.patientId)}>
                    <Box size={14} /> View Patient
                  </button>
                )}
              </article>
            )
          })
        )}
      </div>
    </section>
  )
}

import { useCallback, useEffect, useMemo, useState } from 'react'
import { CalendarDays, Loader2, RefreshCw } from 'lucide-react'
import { api, type DetailedEmergencyAlert, type DispensingCycle, type ScheduleRecord } from '../api'
import Calendar, {
  EVENT_CATEGORY_META,
  type CalendarEventCategory,
  type CalendarEventItem,
} from '../components/calendar/Calendar'
import CalendarEvents from '../components/calendar/CalendarEvents'
import { addDaysToKey, getTodayISTKey, parseDateKey } from '../components/calendar/dateUtils'
import { button, card } from '../ui'

const WEEKDAY_MAP: Record<string, number> = {
  sun: 0,
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
}

function isoToISTDateKey(iso?: string | null): string | null {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d)
  const get = (t: string) => parts.find((p) => p.type === t)?.value || ''
  return `${get('year')}-${get('month')}-${get('day')}`
}

function isoToISTTime(iso?: string | null): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(d)
}

function scheduleAppliesOnDate(schedule: ScheduleRecord, dateKey: string): boolean {
  if (!schedule.start_date || dateKey < schedule.start_date) return false
  if (schedule.end_date && dateKey > schedule.end_date) return false
  const days = (schedule.schedule_days || 'Daily').trim().toLowerCase()
  if (!days || days === 'daily' || days === 'every day' || days === 'all days') return true
  const parsed = parseDateKey(dateKey)
  if (!parsed) return false
  const dow = new Date(parsed.year, parsed.month, parsed.day).getDay()
  for (const [abbr, num] of Object.entries(WEEKDAY_MAP)) {
    if (days.includes(abbr) && num === dow) return true
  }
  return false
}

export default function CalendarHubPage({
  refreshToken,
  onOpenPatient,
}: {
  refreshToken: number
  onOpenPatient: (patientId: string) => void
}) {
  const todayKey = useMemo(() => getTodayISTKey(), [])
  const [selectedDate, setSelectedDate] = useState(todayKey)
  const [activeCategory, setActiveCategory] = useState<'all' | CalendarEventCategory>('all')

  const [schedules, setSchedules] = useState<ScheduleRecord[]>([])
  const [history, setHistory] = useState<DispensingCycle[]>([])
  const [alerts, setAlerts] = useState<DetailedEmergencyAlert[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [sRes, hRes, aRes] = await Promise.all([
        api.listSchedules(),
        api.listHistory(),
        api.listEmergencyAlerts({ pageSize: 100 }),
      ])
      setSchedules(sRes.schedules)
      setHistory(hRes.history)
      setAlerts(aRes.alerts)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load calendar events.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load, refreshToken])

  const events = useMemo<CalendarEventItem[]>(() => {
    const list: CalendarEventItem[] = []

    // 1. Expand Medicine Schedules across a generous rolling IST window around today & selected date
    const anchor = selectedDate || todayKey
    const windowStart = addDaysToKey(anchor, -45)
    const windowEnd = addDaysToKey(anchor, 45)
    const dateKeys: string[] = []
    let cursor = windowStart
    while (cursor <= windowEnd) {
      dateKeys.push(cursor)
      cursor = addDaysToKey(cursor, 1)
    }

    for (const s of schedules) {
      if (s.status === 'Cancelled') continue
      for (const dk of dateKeys) {
        if (scheduleAppliesOnDate(s, dk)) {
          list.push({
            id: `sch-${s.id}-${dk}`,
            date: dk,
            time: s.scheduled_time,
            category: 'schedule',
            title: `${s.medicine_name || 'Scheduled Medicine'} (${s.prescribed_dosage || 'Dose'})`,
            patientName: s.patient_name || s.patient_id,
            patientId: s.patient_id,
            medicineName: s.medicine_name,
            status: s.status,
          })
        }
      }
    }

    // 2. Dispensing & Collection History events
    for (const h of history) {
      const dk = isoToISTDateKey(h.actual_collection_time || h.dispensing_time || h.scheduled_at) || h.scheduled_date
      if (!dk) continue
      const isEmergency = h.collection_status === 'MISSED' || h.collection_status === 'DEVICE_ERROR'
      list.push({
        id: `his-${h.id}`,
        date: dk,
        time: isoToISTTime(h.actual_collection_time || h.dispensing_time) !== '—'
          ? isoToISTTime(h.actual_collection_time || h.dispensing_time)
          : h.scheduled_time,
        category: isEmergency ? 'emergency' : 'dispensed',
        title: `${h.medicine_name} · ${h.collection_status.replaceAll('_', ' ')}`,
        patientName: h.patient_name || h.patient_id,
        patientId: h.patient_id,
        medicineName: h.medicine_name,
        status: h.collection_status,
      })
    }

    // 3. Emergency Alerts & Patient Follow-Ups
    for (const a of alerts) {
      const trigDate = isoToISTDateKey(a.alert_triggered_at) || todayKey
      list.push({
        id: `em-${a.id}`,
        date: trigDate,
        time: isoToISTTime(a.alert_triggered_at),
        category: 'emergency',
        title: `Missed Dose Alert (${a.id})`,
        patientName: a.patient_name || a.patient_id,
        patientId: a.patient_id,
        medicineName: a.medicine_name,
        status: a.priority || 'CRITICAL',
      })

      const followStatus = a.client_follow_up_status || a.alert_status
      if (
        followStatus === 'ACKNOWLEDGED' ||
        followStatus === 'CONTACTING_PATIENT' ||
        followStatus === 'FOLLOW_UP_IN_PROGRESS' ||
        followStatus === 'RESOLVED' ||
        a.last_contact_at
      ) {
        const fuDate = isoToISTDateKey(a.last_contact_at || a.client_acknowledged_at || a.alert_triggered_at) || trigDate
        list.push({
          id: `fu-${a.id}`,
          date: fuDate,
          time: isoToISTTime(a.last_contact_at || a.client_acknowledged_at || a.alert_triggered_at),
          category: 'followup',
          title: `Follow-up · ${a.last_contact_outcome || followStatus.replaceAll('_', ' ')}`,
          patientName: a.patient_name || a.patient_id,
          patientId: a.patient_id,
          medicineName: a.medicine_name,
          status: followStatus,
        })
      }
    }

    // Sort chronologically inside each date
    return list.sort((a, b) => (a.date === b.date ? a.time.localeCompare(b.time) : a.date.localeCompare(b.date)))
  }, [schedules, history, alerts, selectedDate, todayKey])

  const filteredCalendarEvents = useMemo(
    () => (activeCategory === 'all' ? events : events.filter((e) => e.category === activeCategory)),
    [events, activeCategory],
  )

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-bold tracking-[.12em] text-[#2563EB] uppercase">
            <CalendarDays size={14} /> IST Healthcare Schedule &amp; Event View
          </p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-ink">MediMate Calendar</h1>
          <p className="mt-1 text-sm text-muted">
            Inspect medicine schedules, dispensing events, patient follow-ups, and missed-dose alerts by date.
          </p>
        </div>
        <button type="button" className={button} onClick={() => void load()} disabled={loading}>
          <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      {error && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-semibold text-red-800">
          {error}
        </p>
      )}

      {loading && events.length === 0 ? (
        <div className={`${card} flex items-center justify-center gap-2 p-12 text-sm text-muted`}>
          <Loader2 size={18} className="animate-spin text-[#2563EB]" /> Loading live healthcare events…
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(320px,460px)_1fr]">
          <div className="space-y-4">
            <Calendar
              value={selectedDate}
              onChange={setSelectedDate}
              events={filteredCalendarEvents}
            />

            {/* Event Color Legend */}
            <div className={`${card} p-4`}>
              <p className="mb-2.5 text-xs font-bold tracking-wider text-slate-500 uppercase">Event Indicators</p>
              <div className="grid grid-cols-2 gap-2 text-xs font-semibold text-slate-700 sm:grid-cols-3">
                {(Object.keys(EVENT_CATEGORY_META) as CalendarEventCategory[]).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setActiveCategory(activeCategory === cat ? 'all' : cat)}
                    className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left transition ${
                      activeCategory === cat
                        ? 'border-[#2563EB] bg-blue-50 text-[#2563EB]'
                        : 'border-slate-100 bg-slate-50/70 hover:bg-blue-50/60'
                    }`}
                  >
                    <span className={`size-2.5 shrink-0 rounded-full ${EVENT_CATEGORY_META[cat].dot}`} />
                    <span className="truncate">{EVENT_CATEGORY_META[cat].label}</span>
                  </button>
                ))}
              </div>
              <p className="mt-2.5 text-[11px] text-muted">
                Tip: Use arrow keys to step across dates. Appointments will appear automatically when scheduled.
              </p>
            </div>
          </div>

          <CalendarEvents
            selectedDate={selectedDate}
            events={events}
            activeCategory={activeCategory}
            onCategoryChange={setActiveCategory}
            onOpenPatient={onOpenPatient}
          />
        </div>
      )}
    </div>
  )
}

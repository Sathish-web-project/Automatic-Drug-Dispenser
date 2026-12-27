import { useState, type FormEvent } from 'react'
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Pause,
  Play,
  Plus,
  Search,
  X,
  XCircle,
} from 'lucide-react'
import type { PlatformState } from './Platform'
import { button, card, Field, input, Modal, primary } from './ui'
import CustomSelect from './components/CustomSelect'
import CustomDatePicker from './components/common/CustomDatePicker'

type CalView = 'Day' | 'Week' | 'Month' | 'Agenda'
type Slot = 'Morning' | 'Afternoon' | 'Evening' | 'Night'
const SLOTS: Slot[] = ['Morning', 'Afternoon', 'Evening', 'Night']

function getSlot(timeStr: string): Slot {
  const h = Number(timeStr.split(':')[0] || 0)
  if (h < 12) return 'Morning'
  if (h < 17) return 'Afternoon'
  if (h < 21) return 'Evening'
  return 'Night'
}

function fmtRange(start: Date, end: Date) {
  const sameMonth = start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear()
  const d1 = start.getDate()
  const d2 = end.getDate()
  const m2 = end.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })
  if (sameMonth) return `${d1}–${d2} ${m2}`
  return `${start.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} – ${end.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`
}

export default function SchedulePage({
  s,
  query,
}: {
  s: PlatformState
  query: string
}) {
  const [calView, setCalView] = useState<CalView>(() => (typeof window !== 'undefined' && window.innerWidth < 768 ? 'Agenda' : 'Week'))
  const [anchor, setAnchor] = useState(() => new Date())
  const [patientFilter, setPatientFilter] = useState('All')
  const [statusFilter, setStatusFilter] = useState('All')
  const [ruleSearch, setRuleSearch] = useState('')
  const [selectedDoseId, setSelectedDoseId] = useState<string | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [editRuleId, setEditRuleId] = useState<string | null>(null)
  const [reviewData, setReviewData] = useState<Record<string, string> | null>(null)
  const [cancelRuleId, setCancelRuleId] = useState<string | null>(null)
  const [formError, setFormError] = useState('')
  const [notice, setNotice] = useState('')

  const toKey = (d: Date) => d.toISOString().slice(0, 10)
  const addDays = (d: Date, n: number) => {
    const c = new Date(d)
    c.setDate(c.getDate() + n)
    return c
  }

  const todayKey = toKey(new Date())
  const start = calView === 'Month' ? new Date(anchor.getFullYear(), anchor.getMonth(), 1) : anchor
  const span = calView === 'Day' ? 1 : calView === 'Week' ? 7 : calView === 'Month' ? new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0).getDate() : 14
  const end = addDays(start, span - 1)
  const days = Array.from({ length: span }, (_, i) => addDays(start, i))

  const pName = (id: string) => s.patients.find((p) => p.id === id)?.name ?? 'Patient'
  const mName = (id: string) => s.meds.find((m) => m.id === id)?.name ?? 'Medicine'

  const periodDoses = s.dosesBetween(start, end).filter((d) => {
    const q = (query || '').trim().toLowerCase()
    const matchQ = !q || `${pName(d.patient)} ${mName(d.medicine)}`.toLowerCase().includes(q)
    const matchP = patientFilter === 'All' || d.patient === patientFilter
    const matchS = statusFilter === 'All' || d.status === statusFilter
    return matchQ && matchP && matchS
  })

  const todayDoses = s.doses.filter((d) => d.date === todayKey)
  const nextDoseId = todayDoses.find((d) => d.status === 'Due' || d.status === 'Upcoming')?.id
  const selectedDose = periodDoses.find((d) => d.id === selectedDoseId) ?? s.doses.find((d) => d.id === selectedDoseId)

  const move = (dir: number) => {
    if (calView === 'Month') setAnchor(new Date(anchor.getFullYear(), anchor.getMonth() + dir, 1))
    else setAnchor(addDays(anchor, dir * (calView === 'Day' ? 1 : 7)))
  }

  const statusMeta = (st: string) => {
    if (st === 'Collected' || st === 'Dispensed') return { cls: 'border-l-emerald-500 bg-emerald-50/70 text-emerald-900', Icon: CheckCircle2 }
    if (st === 'Missed' || st === 'Failed') return { cls: 'border-l-red-500 bg-red-50/70 text-red-900', Icon: AlertTriangle }
    if (st === 'Due' || st === 'Dispensing') return { cls: 'border-l-amber-500 bg-amber-50/70 text-amber-900', Icon: Clock }
    return { cls: 'border-l-blue-500 bg-blue-50/60 text-blue-900', Icon: CalendarDays }
  }

  const handleReview = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setFormError('')
    const d = Object.fromEntries([...new FormData(e.currentTarget)].map(([k, v]) => [k, String(v).trim()]))
    if (!d.patient || !d.medicine || !d.dosage || !d.times || !d.start || !d.end) {
      setFormError('Complete all required schedule fields.')
      return
    }
    if (d.end < d.start) {
      setFormError('End date must be on or after start date.')
      return
    }
    const med = s.meds.find((m) => m.id === d.medicine)
    if (med?.expiry && med.expiry < todayKey) {
      setFormError(`Cannot schedule ${med.name}: medicine is expired (${med.expiry}).`)
      return
    }
    if (med && Number(med.quantity) <= 0) {
      setFormError(`Cannot schedule ${med.name}: out of stock.`)
      return
    }
    setReviewData(d)
  }

  const confirmSaveSchedule = () => {
    if (!reviewData) return
    const payload = {
      id: editRuleId ?? `SCH-${Date.now()}`,
      patient: reviewData.patient,
      medicine: reviewData.medicine,
      dosage: reviewData.dosage,
      times: reviewData.times,
      repeat: reviewData.repeat || 'Daily',
      start: reviewData.start,
      end: reviewData.end,
    }
    s.setSchedules((old) =>
      editRuleId ? old.map((r) => (r.id === editRuleId ? { ...r, ...payload } : r)) : [...old, payload]
    )
    setNotice(editRuleId ? 'Updated schedule rule (applies to future doses only).' : 'Created new medication schedule.')
    setReviewData(null)
    setDrawerOpen(false)
    setEditRuleId(null)
  }

  const editRule = s.schedules.find((r) => r.id === editRuleId)

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold tracking-[.12em] text-blue-700 uppercase">Workspace &gt; Medicine Schedule</p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-[#14213d]">Medication Schedule</h1>
          <p className="mt-1 text-sm text-muted">Plan and monitor patient medication timings · Fictional sample records only.</p>
        </div>
        <button type="button" className={primary} onClick={() => { setEditRuleId(null); setReviewData(null); setFormError(''); setDrawerOpen(true) }}>
          <Plus size={16} /> New schedule
        </button>
      </div>

      {notice && <p role="status" className="rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-900">{notice}</p>}

      {/* Today Strip */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {([
          ['Scheduled', todayDoses.length, 'All', 'text-ink'],
          ['Dispensed', todayDoses.filter((d) => d.status === 'Dispensed' || d.status === 'Collected').length, 'Collected', 'text-emerald-700'],
          ['Upcoming', todayDoses.filter((d) => d.status === 'Upcoming' || d.status === 'Due').length, 'Upcoming', 'text-blue-700'],
          ['Missed', todayDoses.filter((d) => d.status === 'Missed').length, 'Missed', 'text-red-600'],
        ] as const).map(([label, val, filterVal, cls]) => (
          <button
            key={label}
            type="button"
            onClick={() => setStatusFilter(statusFilter === filterVal ? 'All' : filterVal)}
            className={`${card} flex items-center justify-between p-3.5 text-left ${statusFilter === filterVal && filterVal !== 'All' ? 'ring-2 ring-brand' : ''}`}
          >
            <div><p className="text-xs font-semibold text-muted">Today · {label}</p><p className={`text-xl font-extrabold ${cls}`}>{val}</p></div>
            <CalendarDays size={18} className="text-muted" />
          </button>
        ))}
      </div>

      {/* Calendar Card */}
      <section className={`${card} overflow-hidden`}>
        {/* Single Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line p-3.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {(['Day', 'Week', 'Month', 'Agenda'] as const).map((v) => (
              <button key={v} type="button" onClick={() => setCalView(v)} className={`rounded-md px-3 py-1.5 text-xs font-bold ${calView === v ? 'bg-brand text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}>
                {v}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={button} aria-label="Previous" onClick={() => move(-1)}><ChevronLeft size={16} /></button>
            <button type="button" className={button} onClick={() => setAnchor(new Date())}>Today</button>
            <button type="button" className={button} aria-label="Next" onClick={() => move(1)}><ChevronRight size={16} /></button>
            <span className="px-1 text-xs font-bold text-ink">{fmtRange(start, end)}</span>
            <CustomDatePicker value={toKey(anchor)} onChange={(val) => val && setAnchor(new Date(`${val}T12:00:00`))} placeholder="DD/MM/YY" ariaLabel="Pick date" className="min-w-[140px]" />
            <CustomSelect value={patientFilter} onChange={(e) => setPatientFilter(e.target.value)} className={`${input} w-auto py-1 text-xs`} aria-label="Filter by patient">
              <option value="All">All patients</option>
              {s.patients.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </CustomSelect>
          </div>
        </div>

        {/* Signature Weekly "Dose Rail" */}
        {calView === 'Week' && (
          <div className="overflow-x-auto">
            <div className="min-w-[780px]">
              <div className="grid grid-cols-[96px_repeat(7,1fr)] border-b border-line bg-slate-50 text-xs font-bold text-muted">
                <div className="p-2.5">Time Slot</div>
                {days.map((d) => {
                  const dk = toKey(d)
                  const isToday = dk === todayKey
                  return (
                    <div key={dk} className={`border-l border-line p-2.5 text-center ${isToday ? 'bg-blue-50 text-blue-800' : ''}`}>
                      {d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' })}
                      {isToday && <span className="ml-1 rounded bg-brand px-1.5 py-0.5 text-[10px] text-white">Today</span>}
                    </div>
                  )
                })}
              </div>
              {SLOTS.map((slot) => (
                <div key={slot} className="grid grid-cols-[96px_repeat(7,1fr)] border-b border-line last:border-b-0">
                  <div className="bg-slate-50/50 p-2.5 text-xs font-bold text-muted">{slot}</div>
                  {days.map((d) => {
                    const dk = toKey(d)
                    const cellDoses = periodDoses.filter((item) => item.date === dk && getSlot(item.time) === slot)
                    return (
                      <div key={dk} className={`min-h-20 space-y-1.5 border-l border-line p-1.5 ${dk === todayKey ? 'bg-blue-50/20' : ''}`}>
                        {cellDoses.map((dose) => {
                          const { cls, Icon } = statusMeta(dose.status)
                          const isNext = dose.id === nextDoseId
                          return (
                            <button
                              key={dose.id}
                              type="button"
                              onClick={() => setSelectedDoseId(dose.id)}
                              className={`block w-full rounded-md border border-line border-l-4 p-1.5 text-left text-[11px] transition hover:shadow-xs ${cls} ${isNext ? 'ring-2 ring-brand' : ''}`}
                            >
                              <div className="flex items-center justify-between font-bold">
                                <span>{dose.time}</span>
                                <Icon size={12} />
                              </div>
                              <p className="truncate font-semibold">{mName(dose.medicine)}</p>
                              <p className="truncate text-[10px] opacity-80">{pName(dose.patient)} · {dose.dosage}</p>
                            </button>
                          )
                        })}
                      </div>
                    )
                  })}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Day / Month / Agenda Views */}
        {calView !== 'Week' && (
          <div className="divide-y divide-line">
            {periodDoses.map((dose) => {
              const { cls, Icon } = statusMeta(dose.status)
              return (
                <button
                  key={dose.id}
                  type="button"
                  onClick={() => setSelectedDoseId(dose.id)}
                  className="flex w-full flex-wrap items-center justify-between gap-2 px-4 py-3 text-left text-sm hover:bg-slate-50"
                >
                  <div className="flex items-center gap-3">
                    <span className={`rounded border-l-4 px-2 py-1 font-mono text-xs font-bold ${cls}`}>{dose.date} {dose.time}</span>
                    <div><p className="font-bold text-ink">{mName(dose.medicine)} · {dose.dosage}</p><p className="text-xs text-muted">{pName(dose.patient)}</p></div>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-bold"><Icon size={13} />{dose.status}</span>
                </button>
              )
            })}
            {periodDoses.length === 0 && (
              <div className="p-8 text-center text-sm text-muted">No medication schedules found for this period.</div>
            )}
          </div>
        )}
      </section>

      {/* Schedule Rules Table */}
      <section className={`${card} overflow-hidden`}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
          <h2 className="font-bold text-ink">Schedule Rules</h2>
          <label className="relative w-60"><Search size={15} className="pointer-events-none absolute top-3.5 left-3 text-muted" /><input value={ruleSearch} onChange={(e) => setRuleSearch(e.target.value)} placeholder="Enter your schedule rule" className={`${input} pl-9`} /></label>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs text-muted uppercase">
              <tr><th className="px-4 py-3">Patient</th><th className="px-4 py-3">Medicine</th><th className="px-4 py-3">Times</th><th className="px-4 py-3">Dates</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Actions</th></tr>
            </thead>
            <tbody>
              {s.schedules
                .filter((r) => `${pName(r.patient)} ${mName(r.medicine)}`.toLowerCase().includes(ruleSearch.toLowerCase()))
                .map((r) => (
                  <tr key={r.id} className="border-t border-line">
                    <td className="px-4 py-3 font-semibold">{pName(r.patient)}</td>
                    <td className="px-4 py-3">{mName(r.medicine)} ({r.dosage})</td>
                    <td className="px-4 py-3 font-mono text-xs">{r.times} · {r.repeat}</td>
                    <td className="px-4 py-3 text-xs text-muted">{r.start} → {r.end}</td>
                    <td className="px-4 py-3"><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${r.cancelled ? 'bg-red-50 text-red-800' : r.paused ? 'bg-amber-50 text-amber-900' : 'bg-emerald-50 text-emerald-800'}`}>{r.cancelled ? 'Cancelled' : r.paused ? 'Paused' : 'Active'}</span></td>
                    <td className="px-4 py-3">
                      <div className="flex gap-1.5">
                        <button type="button" className={button} onClick={() => { setEditRuleId(r.id); setReviewData(null); setDrawerOpen(true) }}>Edit</button>
                        {!r.cancelled && (
                          <button type="button" className={button} onClick={() => s.setSchedules((old) => old.map((x) => (x.id === r.id ? { ...x, paused: x.paused ? '' : 'yes' } : x)))}>
                            {r.paused ? <Play size={13} /> : <Pause size={13} />}
                          </button>
                        )}
                        {!r.cancelled && <button type="button" className={button} onClick={() => setCancelRuleId(r.id)}><XCircle size={13} className="text-red-600" /></button>}
                      </div>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Dose Details Side Panel */}
      {selectedDose && (
        <div className="fixed inset-0 z-40 flex justify-end bg-slate-950/30" onClick={() => setSelectedDoseId(null)}>
          <aside className="flex h-full w-full max-w-md flex-col bg-white p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-line pb-3">
              <h2 className="text-lg font-extrabold text-ink">{mName(selectedDose.medicine)}</h2>
              <button type="button" onClick={() => setSelectedDoseId(null)} className="grid size-9 place-items-center rounded-lg hover:bg-slate-100"><X size={18} /></button>
            </div>
            <dl className="mt-4 space-y-3 text-sm">
              <div className="flex justify-between"><dt className="text-muted">Patient</dt><dd className="font-semibold">{pName(selectedDose.patient)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Scheduled</dt><dd className="font-semibold">{selectedDose.date} at {selectedDose.time}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Dosage</dt><dd className="font-semibold">{selectedDose.dosage}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Status</dt><dd className="font-bold">{selectedDose.status}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Device Mode</dt><dd className="font-semibold">{s.online ? 'Simulated Online' : 'Simulated Standby'}</dd></div>
            </dl>
            <p className="mt-4 rounded-lg bg-slate-50 p-3 text-xs text-muted">
              Note: Status is marked Dispensed only by device/trusted confirmation, never by elapsed clock time. Missed doses are never auto-rescheduled.
            </p>
          </aside>
        </div>
      )}

      {/* New / Edit Schedule Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-40 flex justify-end bg-slate-950/30" onClick={() => setDrawerOpen(false)}>
          <aside className="flex h-full w-full max-w-md flex-col bg-white p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-line pb-3">
              <h2 className="text-lg font-extrabold text-ink">{editRuleId ? 'Edit Schedule (Future Doses)' : 'New Schedule'}</h2>
              <button type="button" onClick={() => setDrawerOpen(false)} className="grid size-9 place-items-center rounded-lg hover:bg-slate-100"><X size={18} /></button>
            </div>
            {reviewData ? (
              <div className="mt-4 space-y-4 text-sm">
                <p className="font-bold text-ink">Review Schedule</p>
                <dl className="space-y-2 rounded-lg border border-line p-3">
                  <div className="flex justify-between"><dt className="text-muted">Patient</dt><dd className="font-semibold">{pName(reviewData.patient)}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted">Medicine</dt><dd className="font-semibold">{mName(reviewData.medicine)}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted">Dosage</dt><dd className="font-semibold">{reviewData.dosage}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted">Times</dt><dd className="font-semibold">{reviewData.times} ({reviewData.repeat})</dd></div>
                  <div className="flex justify-between"><dt className="text-muted">Dates</dt><dd className="font-semibold">{reviewData.start} → {reviewData.end}</dd></div>
                </dl>
                <div className="flex gap-2">
                  <button type="button" className={button} onClick={() => setReviewData(null)}>Back</button>
                  <button type="button" className={primary} onClick={confirmSaveSchedule}>Confirm &amp; Save</button>
                </div>
              </div>
            ) : (
              <form className="mt-4 flex-1 space-y-3 overflow-y-auto" onSubmit={handleReview} noValidate>
                <Field title="Patient"><CustomSelect required name="patient" defaultValue={editRule?.patient ?? ''} className={input}><option value="">Select…</option>{s.patients.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</CustomSelect></Field>
                <Field title="Medicine"><CustomSelect required name="medicine" defaultValue={editRule?.medicine ?? ''} className={input}><option value="">Select…</option>{s.meds.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.strength})</option>)}</CustomSelect></Field>
                <Field title="Prescribed Dosage"><input required name="dosage" defaultValue={editRule?.dosage ?? '1 unit'} className={input} placeholder="Enter your prescribed dosage" /></Field>
                <Field title="Times (24h, comma-separated)"><input required name="times" defaultValue={editRule?.times ?? '08:00, 20:00'} className={input} placeholder="Enter your scheduled time" /></Field>
                <Field title="Repeat"><CustomSelect name="repeat" defaultValue={editRule?.repeat ?? 'Daily'} className={input}><option>Daily</option><option>Weekly</option><option>Once</option></CustomSelect></Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field title="Start Date"><CustomDatePicker required name="start" defaultValue={editRule?.start ?? todayKey} placeholder="DD/MM/YY" ariaLabel="Select start date" /></Field>
                  <Field title="End Date"><CustomDatePicker required name="end" align="right" defaultValue={editRule?.end ?? toKey(addDays(new Date(), 14))} placeholder="DD/MM/YY" ariaLabel="Select end date" /></Field>
                </div>
                {formError && <p role="alert" className="text-xs font-semibold text-red-700">{formError}</p>}
                <div className="flex justify-end gap-2 pt-3">
                  <button type="button" className={button} onClick={() => setDrawerOpen(false)}>Cancel</button>
                  <button type="submit" className={primary}>Review</button>
                </div>
              </form>
            )}
          </aside>
        </div>
      )}

      {/* Confirm Cancel Modal */}
      {cancelRuleId && (
        <Modal title="Confirm Schedule Cancellation" onClose={() => setCancelRuleId(null)}>
          <p className="text-sm text-muted">Future doses for this rule will stop. Past recorded events will remain unchanged.</p>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className={button} onClick={() => setCancelRuleId(null)}>Keep</button>
            <button type="button" className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white" onClick={() => { s.setSchedules((old) => old.map((r) => (r.id === cancelRuleId ? { ...r, cancelled: todayKey } : r))); setCancelRuleId(null) }}>Confirm Cancel</button>
          </div>
        </Modal>
      )}
    </div>
  )
}

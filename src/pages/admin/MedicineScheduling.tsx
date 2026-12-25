import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  CalendarDays,
  Cpu,
  List,
  Loader2,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Zap,
} from 'lucide-react'
import { api, type MedicineRecord, type PatientRecord, type ScheduleRecord } from '../../api'
import Calendar, { type CalendarEventItem } from '../../components/calendar/Calendar'
import DatePicker from '../../components/calendar/DatePicker'
import { addDaysToKey, formatIndianDate, getTodayISTKey, parseDateKey } from '../../components/calendar/dateUtils'
import { Badge, button, card, danger, Field, input, Modal, primary, select } from '../../ui'
import CustomSelect from '../../components/CustomSelect'

const WEEKDAY_MAP: Record<string, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 }

function scheduleAppliesOnDate(s: ScheduleRecord, dateKey: string): boolean {
  if (!s.start_date || dateKey < s.start_date) return false
  if (s.end_date && dateKey > s.end_date) return false
  const days = (s.schedule_days || 'Daily').trim().toLowerCase()
  if (!days || days === 'daily' || days === 'every day' || days === 'all days') return true
  const parsed = parseDateKey(dateKey)
  if (!parsed) return false
  const dow = new Date(parsed.year, parsed.month, parsed.day).getDay()
  return Object.entries(WEEKDAY_MAP).some(([abbr, num]) => days.includes(abbr) && num === dow)
}

export default function MedicineScheduling({ onOpenPatient }: { onOpenPatient: (id: string) => void }) {
  const today = useMemo(() => getTodayISTKey(), [])
  const [viewMode, setViewMode] = useState<'list' | 'daily' | 'weekly' | 'monthly'>('list')
  const [selectedDate, setSelectedDate] = useState(today)

  const [schedules, setSchedules] = useState<ScheduleRecord[]>([])
  const [patients, setPatients] = useState<PatientRecord[]>([])
  const [medicines, setMedicines] = useState<MedicineRecord[]>([])
  const [loading, setLoading] = useState(true)

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')

  const [modal, setModal] = useState<'create' | 'edit' | 'delete' | null>(null)
  const [target, setTarget] = useState<ScheduleRecord | null>(null)
  const [pickedPatient, setPickedPatient] = useState('')
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const [formError, setFormError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [sRes, pRes, mRes] = await Promise.all([api.listSchedules(), api.listPatients(), api.listMedicines()])
      setSchedules(sRes.schedules)
      setPatients(pRes.patients)
      setMedicines(mRes.medicines)
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Unable to load schedules.' })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const patientMeds = medicines.filter((m) => m.patient_id === pickedPatient && m.status === 'Active')
  const pickedPatientObj = patients.find((p) => p.id === pickedPatient)

  const filteredSchedules = useMemo(() => {
    const q = search.trim().toLowerCase()
    return schedules.filter((s) => {
      if (statusFilter !== 'All' && s.status !== statusFilter) return false
      return !q || `${s.patient_name || ''} ${s.patient_id} ${s.medicine_name || ''} ${s.device_id || ''}`.toLowerCase().includes(q)
    })
  }, [schedules, search, statusFilter])

  // Calendar events for Monthly view
  const monthlyEvents = useMemo<CalendarEventItem[]>(() => {
    const list: CalendarEventItem[] = []
    const anchor = selectedDate || today
    const start = addDaysToKey(anchor, -20)
    const end = addDaysToKey(anchor, 25)
    let cur = start
    while (cur <= end) {
      for (const s of filteredSchedules) {
        if (s.status !== 'Cancelled' && scheduleAppliesOnDate(s, cur)) {
          list.push({
            id: `${s.id}-${cur}`,
            date: cur,
            time: s.scheduled_time,
            category: 'schedule',
            title: `${s.medicine_name || 'Medicine'} (${s.prescribed_dosage || 'Dose'})`,
            patientName: s.patient_name || s.patient_id,
            patientId: s.patient_id,
            medicineName: s.medicine_name,
            status: s.status,
          })
        }
      }
      cur = addDaysToKey(cur, 1)
    }
    return list
  }, [filteredSchedules, selectedDate, today])

  const weeklyDays = useMemo(() => {
    const parsed = parseDateKey(selectedDate || today)!
    const dow = new Date(parsed.year, parsed.month, parsed.day).getDay()
    const sunday = addDaysToKey(selectedDate || today, -dow)
    return Array.from({ length: 7 }, (_, i) => addDaysToKey(sunday, i))
  }, [selectedDate, today])

  const handleSave = async (e: FormEvent<HTMLFormElement>, isEdit: boolean) => {
    e.preventDefault()
    setFormError('')
    const d = new FormData(e.currentTarget)
    const startDate = String(d.get('startDate') || '').trim()
    const endDate = String(d.get('endDate') || '').trim()
    if (!startDate) return setFormError('Please select a start date.')
    if (endDate && endDate < startDate) return setFormError('End date cannot be earlier than start date.')

    setSaving(true)
    try {
      if (isEdit && target) {
        const res = await api.updateSchedule(target.id, {
          scheduledTime: String(d.get('scheduledTime') || ''),
          scheduleDays: String(d.get('scheduleDays') || 'Daily'),
          startDate,
          endDate: endDate || null,
          status: String(d.get('status') || target.status),
        })
        setNotice({ type: 'ok', text: res.message })
      } else {
        if (d.get('verified') !== 'on') {
          setSaving(false)
          return setFormError('Confirm prescription verification before activating this schedule.')
        }
        const res = await api.createSchedule({
          patientId: pickedPatient,
          medicineId: String(d.get('medicineId') || ''),
          scheduledTime: String(d.get('scheduledTime') || ''),
          scheduleDays: String(d.get('scheduleDays') || 'Daily'),
          startDate,
          endDate: endDate || null,
          verifiedAgainstPrescription: true,
        })
        setNotice({ type: 'ok', text: res.message })
      }
      setModal(null)
      await load()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save schedule.')
    } finally {
      setSaving(false)
    }
  }

  const triggerNow = async (s: ScheduleRecord) => {
    setNotice(null)
    try {
      await api.triggerDispense(s.patient_id, { medicineId: s.medicine_id, scheduleId: s.id })
      setNotice({ type: 'ok', text: `Dispensing workflow started for ${s.patient_name}. Opening 3D monitoring…` })
      onOpenPatient(s.patient_id)
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Unable to trigger dispensing.' })
    }
  }

  const setStatus = async (id: string, status: 'Active' | 'Paused' | 'Cancelled') => {
    await api.updateScheduleStatus(id, status)
    setNotice({ type: 'ok', text: `Schedule marked ${status}.` })
    await load()
  }

  const handleDelete = async () => {
    if (!target) return
    setSaving(true)
    setFormError('')
    try {
      const res = await api.deleteSchedule(target.id)
      setModal(null)
      setNotice({ type: 'ok', text: res.message })
      await load()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to cancel/delete schedule.')
    } finally {
      setSaving(false)
    }
  }

  const daySchedules = filteredSchedules.filter((s) => s.status !== 'Cancelled' && scheduleAppliesOnDate(s, selectedDate))

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-bold tracking-[.12em] text-blue-700 uppercase"><ShieldCheck size={14} /> Admin Only · Automated IST Scheduler</p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-ink">Medicine Scheduling</h1>
          <p className="mt-1 text-sm text-muted">Active schedules trigger automated dispensing into the assigned patient's dispenser at the exact IST time.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button} onClick={() => void load()}><RefreshCw size={15} /> Refresh</button>
          <button type="button" className={primary} onClick={() => { setTarget(null); setFormError(''); setPickedPatient(patients[0]?.id || ''); setModal('create') }}><Plus size={16} /> Create Schedule</button>
        </div>
      </div>

      {notice && (
        <p role="status" className={`rounded-lg border px-4 py-2.5 text-sm font-semibold ${notice.type === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-red-200 bg-red-50 text-red-800'}`}>
          {notice.text}
        </p>
      )}

      {/* Toolbar: Search, Status Filter, List / Daily / Weekly / Monthly Switcher */}
      <div className={`${card} flex flex-wrap items-center justify-between gap-3 p-4`}>
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <label className="relative min-w-[200px] flex-1">
            <Search size={15} className="pointer-events-none absolute top-3 left-3 text-muted" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Enter your patient or medicine name" className={`${input} pl-9`} />
          </label>
          <CustomSelect value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={select} aria-label="Filter schedule status">
            <option value="All">All statuses</option>
            <option value="Active">Active</option>
            <option value="Paused">Paused</option>
            <option value="Cancelled">Cancelled</option>
          </CustomSelect>
        </div>

        <div className="inline-flex rounded-lg border border-line bg-slate-50 p-0.5 text-xs font-semibold">
          {([
            ['list', 'List', List],
            ['daily', 'Daily', CalendarDays],
            ['weekly', 'Weekly', CalendarDays],
            ['monthly', 'Monthly', CalendarDays],
          ] as const).map(([k, label, Icon]) => (
            <button
              key={k}
              type="button"
              onClick={() => setViewMode(k)}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 transition ${viewMode === k ? 'bg-white text-brand shadow-xs' : 'text-muted hover:text-ink'}`}
            >
              <Icon size={13} /> {label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className={`${card} flex items-center justify-center gap-2 p-10 text-sm text-muted`}><Loader2 size={16} className="animate-spin text-brand" /> Loading schedules…</div>
      ) : viewMode === 'list' ? (
        <section className={`${card} overflow-hidden`}>
          {filteredSchedules.length === 0 ? (
            <div className="p-10 text-center"><CalendarDays size={28} className="mx-auto mb-2 text-muted" /><p className="text-sm font-semibold">No medicine schedules match your filter</p></div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs text-muted uppercase">
                  <tr>
                    <th className="whitespace-nowrap px-4 py-3">Time (IST)</th>
                    <th className="px-4 py-3">Patient / Device</th>
                    <th className="px-4 py-3">Medicine</th>
                    <th className="px-4 py-3">Frequency / Range</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSchedules.map((s) => (
                    <tr key={s.id} className="border-t border-line transition hover:bg-slate-50/60">
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-base font-extrabold text-brand">{s.scheduled_time}</td>
                      <td className="px-4 py-3">
                        <button type="button" className="font-semibold text-ink hover:text-brand" onClick={() => onOpenPatient(s.patient_id)}>{s.patient_name}</button>
                        <p className="font-mono text-xs text-muted">{s.device_id || 'No device paired'}</p>
                      </td>
                      <td className="px-4 py-3"><p className="font-semibold">{s.medicine_name}</p><p className="text-xs text-muted">{s.prescribed_dosage} · Slot {s.compartment}</p></td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs"><p className="font-semibold">{s.schedule_days}</p><p className="text-muted">{formatIndianDate(s.start_date)} → {s.end_date ? formatIndianDate(s.end_date) : 'Ongoing'}</p></td>
                      <td className="whitespace-nowrap px-4 py-3"><Badge text={s.status} /></td>
                      <td className="px-4 py-3">
                        <div className="flex flex-nowrap items-center justify-end gap-1.5">
                          {s.status === 'Active' && (
                            <button type="button" className={`${primary} min-h-8 whitespace-nowrap px-2.5 text-xs`} onClick={() => void triggerNow(s)} title="Start live 2m + 10s dispensing cycle now">
                              <Zap size={13} /> Dispense
                            </button>
                          )}
                          <button type="button" className={`${button} min-h-8 px-2`} title="Edit schedule" onClick={() => { setTarget(s); setPickedPatient(s.patient_id); setFormError(''); setModal('edit') }}><Pencil size={13} /></button>
                          {s.status === 'Active' ? (
                            <button type="button" className={`${button} min-h-8 px-2`} title="Pause schedule" onClick={() => void setStatus(s.id, 'Paused')}><Pause size={13} /></button>
                          ) : s.status === 'Paused' ? (
                            <button type="button" className={`${button} min-h-8 px-2`} title="Resume schedule" onClick={() => void setStatus(s.id, 'Active')}><Play size={13} /></button>
                          ) : null}
                          <button type="button" className={`${button} min-h-8 px-2 hover:bg-red-50`} title="Cancel or delete schedule" onClick={() => { setTarget(s); setFormError(''); setModal('delete') }}><Trash2 size={13} className="text-red-600" /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : viewMode === 'daily' ? (
        <section className={`${card} p-5`}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-ink">Daily Schedule · {formatIndianDate(selectedDate)}</h2>
              <p className="text-xs text-muted">{daySchedules.length} scheduled medicine(s)</p>
            </div>
            <DatePicker value={selectedDate} onChange={(v) => v && setSelectedDate(v)} align="right" placeholder="Enter your date" ariaLabel="Select schedule date" className="min-w-[180px]" />
          </div>
          {daySchedules.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted">No medicines scheduled on this date.</p>
          ) : (
            <div className="space-y-2.5">
              {daySchedules.map((s) => (
                <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-slate-50/70 p-3.5">
                  <div className="flex items-center gap-3.5">
                    <span className="rounded-lg bg-blue-50 px-3 py-2 font-mono text-sm font-extrabold text-brand">{s.scheduled_time}</span>
                    <div>
                      <p className="font-bold text-ink">{s.medicine_name} <span className="font-normal text-muted">({s.prescribed_dosage} · Slot {s.compartment})</span></p>
                      <p className="text-xs text-muted">{s.patient_name} ({s.patient_id}) · Device: {s.device_id || 'Unassigned'}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge text={s.status} />
                    <button type="button" className={`${button} min-h-8 px-2`} onClick={() => { setTarget(s); setPickedPatient(s.patient_id); setFormError(''); setModal('edit') }}><Pencil size={13} /></button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : viewMode === 'weekly' ? (
        <section className={`${card} p-5`}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-extrabold text-ink">Weekly Schedule Grid</h2>
            <DatePicker value={selectedDate} onChange={(v) => v && setSelectedDate(v)} align="right" placeholder="Enter your date" ariaLabel="Select week anchor date" className="min-w-[180px]" />
          </div>
          <div className="grid gap-3 md:grid-cols-7">
            {weeklyDays.map((dk) => {
              const items = filteredSchedules.filter((s) => s.status !== 'Cancelled' && scheduleAppliesOnDate(s, dk))
              const isToday = dk === today
              return (
                <div key={dk} className={`rounded-xl border p-3 ${isToday ? 'border-[#2563EB] bg-blue-50/40' : 'border-line bg-slate-50/50'}`}>
                  <p className={`text-xs font-extrabold ${isToday ? 'text-brand' : 'text-ink'}`}>{formatIndianDate(dk).slice(0, 6)}</p>
                  <div className="mt-2 space-y-1.5">
                    {items.length === 0 ? (
                      <p className="text-[11px] text-muted">No doses</p>
                    ) : items.map((s) => (
                      <button key={s.id} type="button" onClick={() => { setTarget(s); setPickedPatient(s.patient_id); setFormError(''); setModal('edit') }} className="w-full rounded-lg border border-blue-100 bg-white p-2 text-left text-[11px] shadow-2xs hover:border-brand">
                        <p className="font-mono font-bold text-brand">{s.scheduled_time}</p>
                        <p className="truncate font-semibold text-ink">{s.medicine_name}</p>
                        <p className="truncate text-muted">{s.patient_name}</p>
                      </button>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(320px,460px)_1fr]">
          <Calendar value={selectedDate} onChange={(v) => v && setSelectedDate(v)} events={monthlyEvents} />
          <section className={`${card} p-5`}>
            <h2 className="text-base font-extrabold text-ink">Scheduled on {formatIndianDate(selectedDate)}</h2>
            <p className="mt-0.5 text-xs text-muted">{daySchedules.length} medicine schedule(s)</p>
            <div className="mt-4 space-y-2.5">
              {daySchedules.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted">No schedules on this date. Select any highlighted blue dot date.</p>
              ) : daySchedules.map((s) => (
                <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-slate-50/70 p-3.5">
                  <div>
                    <p className="font-mono text-xs font-extrabold text-brand">{s.scheduled_time}</p>
                    <p className="font-bold text-ink">{s.medicine_name} · {s.prescribed_dosage}</p>
                    <p className="text-xs text-muted">{s.patient_name} ({s.patient_id}) · {s.device_id || 'No device'}</p>
                  </div>
                  <div className="flex gap-1.5">
                    <Badge text={s.status} />
                    <button type="button" className={`${button} min-h-8 px-2`} onClick={() => { setTarget(s); setPickedPatient(s.patient_id); setFormError(''); setModal('edit') }}><Pencil size={13} /></button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* Create / Edit Modal */}
      {(modal === 'create' || (modal === 'edit' && target)) && (
        <Modal title={modal === 'edit' && target ? `Edit Schedule · ${target.medicine_name}` : 'Create Verified Medicine Schedule'} onClose={() => setModal(null)}>
          <form className="grid gap-3.5" onSubmit={(e) => void handleSave(e, modal === 'edit')}>
            <Field title="Patient">
              <CustomSelect required name="patientId" disabled={modal === 'edit'} value={pickedPatient} onChange={(e) => setPickedPatient(e.target.value)} className={input}>
                <option value="">Select patient…</option>
                {patients.map((p) => <option key={p.id} value={p.id}>{p.patient_name} ({p.id})</option>)}
              </CustomSelect>
            </Field>

            {pickedPatientObj && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-100 bg-blue-50/50 px-3 py-2 text-xs">
                <span>Client: <strong>{pickedPatientObj.client_name || 'Unassigned'}</strong></span>
                <span className="inline-flex items-center gap-1 font-mono font-semibold text-blue-800"><Cpu size={12} /> {pickedPatientObj.device_id || 'No device paired'}</span>
              </div>
            )}

            <Field title="Medicine">
              <CustomSelect required name="medicineId" disabled={modal === 'edit'} defaultValue={target?.medicine_id ?? ''} className={input}>
                <option value="">{patientMeds.length ? 'Select medicine…' : 'Add a medicine for this patient first'}</option>
                {patientMeds.map((m) => <option key={m.id} value={m.id}>{m.medicine_name} ({m.prescribed_dosage} · Slot {m.compartment})</option>)}
              </CustomSelect>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field title="Scheduled Time (IST 24h)"><input required type="time" name="scheduledTime" defaultValue={target?.scheduled_time ?? '08:00'} className={input} /></Field>
              <Field title="Frequency / Days"><input required name="scheduleDays" defaultValue={target?.schedule_days ?? 'Daily'} className={input} placeholder="Enter your frequency" /></Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field title="Start Date"><DatePicker required name="startDate" defaultValue={target?.start_date ?? today} placeholder="Enter your start date" ariaLabel="Select start date" /></Field>
              <Field title="End Date (optional)"><DatePicker name="endDate" align="right" defaultValue={target?.end_date ?? ''} placeholder="Enter your end date" ariaLabel="Select end date" /></Field>
            </div>
            {modal === 'edit' && target && (
              <Field title="Schedule Status">
                <CustomSelect name="status" defaultValue={target.status} className={input}>
                  <option value="Active">Active</option>
                  <option value="Paused">Paused</option>
                  <option value="Cancelled">Cancelled</option>
                </CustomSelect>
              </Field>
            )}
            {modal === 'create' && (
              <label className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs font-semibold text-blue-900">
                <input required type="checkbox" name="verified" className="mt-0.5" />
                <span>I confirm this timing and dosage are verified against an authorized prescription.</span>
              </label>
            )}
            {formError && <p role="alert" className="text-xs font-semibold text-red-700">{formError}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" className={button} onClick={() => setModal(null)}>Cancel</button>
              <button type="submit" className={primary} disabled={saving}>{saving ? 'Saving…' : modal === 'edit' ? 'Save Changes' : 'Activate Schedule'}</button>
            </div>
          </form>
        </Modal>
      )}

      {/* Cancel / Delete Confirmation */}
      {modal === 'delete' && target && (
        <Modal title="Cancel / Delete Schedule" onClose={() => setModal(null)}>
          <div className="space-y-3 text-sm text-muted">
            <p>Remove schedule <strong className="text-ink">{target.medicine_name} at {target.scheduled_time}</strong> for <strong>{target.patient_name}</strong>?</p>
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-900">
              If historical dispensing records reference this schedule, it will be safely marked <strong>Cancelled</strong> to preserve complete audit history.
            </div>
          </div>
          {formError && <p role="alert" className="mt-2 text-xs font-semibold text-red-700">{formError}</p>}
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className={button} onClick={() => setModal(null)}>Cancel</button>
            <button type="button" className={danger} onClick={() => void handleDelete()} disabled={saving}>{saving ? 'Processing…' : 'Confirm'}</button>
          </div>
        </Modal>
      )}
    </div>
  )
}

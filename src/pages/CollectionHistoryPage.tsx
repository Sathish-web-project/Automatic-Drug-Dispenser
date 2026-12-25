import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Download, Eye, FilePenLine, History, RefreshCw } from 'lucide-react'
import { api, type ClientRecord, type DispensingCycle, type PatientRecord } from '../api'
import DatePicker from '../components/calendar/DatePicker'
import { addDaysToKey, formatIndianDate, getTodayISTKey } from '../components/calendar/dateUtils'
import { Badge, button, card, Field, input, Modal, primary, select } from '../ui'
import CustomSelect from '../components/CustomSelect'

const STATUSES = ['All', 'SCHEDULED', 'DISPENSING', 'DISPENSED', 'WAITING_FOR_COLLECTION', 'PENDING_COLLECTION', 'COLLECTED_ON_TIME', 'COLLECTED_LATE', 'MISSED', 'DEVICE_ERROR', 'CANCELLED_BY_ADMIN']

function fmt(iso?: string | null) {
  if (!iso) return '—'
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? '—'
    : new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
      }).format(d)
}

function dateOffset(days: number) {
  return addDaysToKey(getTodayISTKey(), -days)
}

export default function CollectionHistoryPage({ refreshToken }: { refreshToken: number }) {
  const [rows, setRows] = useState<DispensingCycle[]>([])
  const [patients, setPatients] = useState<PatientRecord[]>([])
  const [clients, setClients] = useState<ClientRecord[]>([])
  const [isAdmin, setIsAdmin] = useState(false)

  const [preset, setPreset] = useState<'all' | 'today' | 'yesterday' | '7d' | '30d' | 'custom'>('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [patientId, setPatientId] = useState('All')
  const [clientId, setClientId] = useState('All')
  const [medicine, setMedicine] = useState('')
  const [status, setStatus] = useState('All')
  const [loading, setLoading] = useState(true)

  const [selected, setSelected] = useState<DispensingCycle | null>(null)
  const [correctOpen, setCorrectOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  const applyPreset = (p: typeof preset) => {
    setPreset(p)
    if (p === 'today') { setFrom(dateOffset(0)); setTo(dateOffset(0)) }
    else if (p === 'yesterday') { setFrom(dateOffset(1)); setTo(dateOffset(1)) }
    else if (p === '7d') { setFrom(dateOffset(6)); setTo(dateOffset(0)) }
    else if (p === '30d') { setFrom(dateOffset(29)); setTo(dateOffset(0)) }
    else if (p === 'all') { setFrom(''); setTo('') }
  }

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const me = await api.me()
      const adminFlag = me.user.role === 'ADMIN'
      setIsAdmin(adminFlag)
      const [hRes, pRes, cRes] = await Promise.all([
        api.listHistory({ patientId, clientId: adminFlag ? clientId : undefined, medicine, status, from, to }),
        api.listPatients(),
        adminFlag ? api.listClients() : Promise.resolve({ clients: [] }),
      ])
      setRows(hRes.history)
      setPatients(pRes.patients)
      setClients(cRes.clients)
    } finally {
      setLoading(false)
    }
  }, [patientId, clientId, medicine, status, from, to])

  useEffect(() => {
    void load()
  }, [load, refreshToken])

  const exportCsv = () => {
    const header = ['Event ID', 'Date', 'Patient', 'Patient ID', 'Client', 'Medicine', 'Device ID', 'Scheduled', 'Dispensed', 'Initial Reminder', 'Collection Deadline', 'Collected', 'Status', 'Alert Status', 'Notes']
    const csv = [
      header,
      ...rows.map((r) => [
        r.id, r.scheduled_date, r.patient_name || '', r.patient_id, r.client_name || '',
        r.medicine_name, r.device_id || '', r.scheduled_time, fmt(r.dispensing_time),
        fmt(r.initial_reminder_time), fmt(r.collection_deadline), fmt(r.actual_collection_time),
        r.collection_status, r.alert_status || '', r.notes || '',
      ]),
    ]
      .map((line) => line.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(','))
      .join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    a.download = 'medimate-collection-history.csv'
    a.click()
  }

  const handleCorrect = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!selected) return
    const d = new FormData(e.currentTarget)
    setSaving(true)
    setNotice(null)
    try {
      const res = await api.correctHistoryRecord(selected.id, String(d.get('reason') || ''), String(d.get('notes') || ''))
      setCorrectOpen(false)
      setSelected(null)
      setNotice({ type: 'ok', text: res.message })
      await load()
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Unable to save audited correction.' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-bold tracking-[.12em] text-blue-700 uppercase"><History size={14} /> Immutable Audit Log</p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-ink">Medicine Collection History</h1>
          <p className="mt-1 text-sm text-muted">Collection events confirm physical pouch removal only and do not prove medical ingestion. Original records are preserved.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" className={button} onClick={() => void load()}><RefreshCw size={15} /> Refresh</button>
          <button type="button" className={button} onClick={exportCsv} disabled={rows.length === 0}><Download size={15} /> Export CSV</button>
        </div>
      </div>

      {notice && (
        <p role="status" className={`rounded-lg border px-4 py-2.5 text-sm font-semibold ${notice.type === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-red-200 bg-red-50 text-red-800'}`}>
          {notice.text}
        </p>
      )}

      <section className={card}>
        <div className="space-y-3 border-b border-line p-4">
          <div className="flex flex-wrap gap-1.5">
            {([['all', 'All'], ['today', 'Today'], ['yesterday', 'Yesterday'], ['7d', 'Last 7 Days'], ['30d', 'Last 30 Days'], ['custom', 'Custom Range']] as const).map(([k, l]) => (
              <button key={k} type="button" onClick={() => applyPreset(k)} className={`min-h-8 rounded-md px-3 text-xs font-semibold ${preset === k ? 'bg-brand text-white' : 'bg-slate-100 text-ink hover:bg-blue-50'}`}>{l}</button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {preset === 'custom' && (
              <>
                <DatePicker value={from} onChange={setFrom} maxDate={to || undefined} placeholder="Enter your from date" ariaLabel="From date" className="min-w-[175px]" />
                <DatePicker value={to} onChange={setTo} minDate={from || undefined} placeholder="Enter your to date" ariaLabel="To date" className="min-w-[175px]" />
              </>
            )}
            {isAdmin && (
              <CustomSelect value={clientId} onChange={(e) => setClientId(e.target.value)} className={select} aria-label="Filter client">
                <option value="All">All clients</option>
                {clients.map((c) => <option key={c.id} value={c.id}>{c.client_name}</option>)}
              </CustomSelect>
            )}
            <CustomSelect value={patientId} onChange={(e) => setPatientId(e.target.value)} className={select} aria-label="Filter patient">
              <option value="All">All patients</option>
              {patients.map((p) => <option key={p.id} value={p.id}>{p.patient_name}</option>)}
            </CustomSelect>
            <input value={medicine} onChange={(e) => setMedicine(e.target.value)} placeholder="Enter your medicine name" className={`${input} max-w-[200px]`} />
            <CustomSelect value={status} onChange={(e) => setStatus(e.target.value)} className={select} aria-label="Filter collection status">
              {STATUSES.map((s) => <option key={s} value={s}>{s === 'All' ? 'All statuses' : s.replaceAll('_', ' ')}</option>)}
            </CustomSelect>
          </div>
        </div>

        <div className="overflow-x-auto">
          {loading ? (
            <p className="p-8 text-center text-sm text-muted">Loading collection history…</p>
          ) : rows.length === 0 ? (
            <p className="p-8 text-center text-sm text-muted">No dispensing records match the current filters.</p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-muted uppercase">
                <tr>
                  <th className="whitespace-nowrap px-3.5 py-3">Event ID</th>
                  <th className="whitespace-nowrap px-3.5 py-3">Date</th>
                  <th className="px-3.5 py-3">Patient</th>
                  <th className="px-3.5 py-3">Client</th>
                  <th className="px-3.5 py-3">Medicine</th>
                  <th className="whitespace-nowrap px-3.5 py-3">Device ID</th>
                  <th className="px-3.5 py-3">Scheduled</th>
                  <th className="px-3.5 py-3">Dispensed</th>
                  <th className="px-3.5 py-3">Collected</th>
                  <th className="px-3.5 py-3">Status</th>
                  <th className="px-3.5 py-3 text-right">View</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-t border-line transition hover:bg-slate-50/60">
                    <td className="whitespace-nowrap px-3.5 py-2.5 font-mono font-bold text-blue-800">{r.id}</td>
                    <td className="whitespace-nowrap px-3.5 py-2.5">{formatIndianDate(r.scheduled_date)}</td>
                    <td className="whitespace-nowrap px-3.5 py-2.5 font-semibold">{r.patient_name}<span className="ml-1 font-mono font-normal text-muted">({r.patient_id})</span></td>
                    <td className="whitespace-nowrap px-3.5 py-2.5 text-muted">{r.client_name || '—'}</td>
                    <td className="px-3.5 py-2.5">{r.medicine_name}</td>
                    <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-muted">{r.device_id || '—'}</td>
                    <td className="px-3.5 py-2.5 font-mono">{r.scheduled_time}</td>
                    <td className="whitespace-nowrap px-3.5 py-2.5">{fmt(r.dispensing_time)}</td>
                    <td className="whitespace-nowrap px-3.5 py-2.5">{fmt(r.actual_collection_time)}</td>
                    <td className="whitespace-nowrap px-3.5 py-2.5"><Badge text={r.collection_status} /></td>
                    <td className="px-3.5 py-2.5 text-right">
                      <button type="button" className={`${button} min-h-8 px-2`} title="Inspect event audit details" onClick={() => { setSelected(r); setCorrectOpen(false) }}>
                        <Eye size={13} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* Event Details Modal (Read-only + Optional Admin Audited Correction Note) */}
      {selected && !correctOpen && (
        <Modal title={`Collection Event · ${selected.id}`} wide onClose={() => setSelected(null)}>
          <div className="space-y-4 text-xs">
            <div className="grid gap-3 rounded-xl border border-line bg-slate-50/70 p-4 sm:grid-cols-3">
              <div>
                <p className="font-bold tracking-wider text-muted uppercase">Patient &amp; Client</p>
                <p className="mt-1 text-sm font-bold text-ink">{selected.patient_name} ({selected.patient_id})</p>
                <p className="text-muted">Client: {selected.client_name || 'Unassigned'}</p>
              </div>
              <div>
                <p className="font-bold tracking-wider text-muted uppercase">Medicine &amp; Device</p>
                <p className="mt-1 text-sm font-bold text-ink">{selected.medicine_name}</p>
                <p className="font-mono text-muted">Device: {selected.device_id || 'Unassigned'}</p>
              </div>
              <div>
                <p className="font-bold tracking-wider text-muted uppercase">Collection Status</p>
                <div className="mt-1"><Badge text={selected.collection_status} /></div>
                {selected.alert_status && <p className="mt-1 text-muted">Alert: <Badge text={selected.alert_status} /></p>}
              </div>
            </div>

            <div className="grid gap-2 rounded-xl border border-line p-4 sm:grid-cols-2">
              <p><span className="text-muted">Scheduled Date / Time:</span> <strong>{formatIndianDate(selected.scheduled_date)} · {selected.scheduled_time}</strong></p>
              <p><span className="text-muted">Actual Dispensing:</span> <strong>{fmt(selected.dispensing_time)}</strong></p>
              <p><span className="text-muted">Initial Reminder:</span> <strong>{fmt(selected.initial_reminder_time)}</strong></p>
              <p><span className="text-muted">2m Collection Deadline:</span> <strong>{fmt(selected.collection_deadline)}</strong></p>
              <p><span className="text-muted">Actual Collection:</span> <strong>{fmt(selected.actual_collection_time)}</strong></p>
              <p><span className="text-muted">Collection Method:</span> <strong>{selected.collection_method || '—'}</strong></p>
            </div>

            <div className="rounded-xl border border-line p-4">
              <p className="font-bold tracking-wider text-muted uppercase">Audit &amp; Correction Notes</p>
              <pre className="mt-1 font-sans text-xs whitespace-pre-wrap text-slate-700">{selected.notes || 'No correction notes logged. Original event preserved intact.'}</pre>
            </div>

            <div className="flex flex-wrap justify-between gap-2">
              {isAdmin ? (
                <button type="button" className={button} onClick={() => setCorrectOpen(true)}>
                  <FilePenLine size={14} /> Add Audited Correction Note
                </button>
              ) : <span />}
              <button type="button" className={primary} onClick={() => setSelected(null)}>Close</button>
            </div>
          </div>
        </Modal>
      )}

      {selected && correctOpen && (
        <Modal title={`Audited Correction · ${selected.id}`} onClose={() => setCorrectOpen(false)}>
          <form className="grid gap-3.5" onSubmit={(e) => void handleCorrect(e)}>
            <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-900">
              Original dispensing &amp; collection timestamps are immutable and preserved. This appends an audited administrator correction note with your user ID and timestamp.
            </p>
            <Field title="Correction Reason"><input required minLength={4} name="reason" className={input} placeholder="Enter your correction reason" /></Field>
            <Field title="Correction Notes"><textarea name="notes" rows={3} className={`${input} py-2`} placeholder="Enter your correction notes" /></Field>
            <div className="flex justify-end gap-2">
              <button type="button" className={button} onClick={() => setCorrectOpen(false)}>Back</button>
              <button type="submit" disabled={saving} className={primary}>{saving ? 'Recording…' : 'Record Correction'}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}

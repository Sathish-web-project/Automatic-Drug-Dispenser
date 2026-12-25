import { useCallback, useEffect, useState, type FormEvent } from 'react'
import {
  AlertTriangle,
  BellRing,
  Box,
  CheckCircle2,
  ClipboardList,
  Clock,
  Loader2,
  Phone,
  RefreshCw,
  Search,
  UserCheck,
} from 'lucide-react'
import {
  api,
  type AlertFollowUpEntry,
  type AlertStatus,
  type AlertSummaryCounts,
  type DetailedEmergencyAlert,
} from '../../api'
import DatePicker from '../../components/calendar/DatePicker'
import { Badge, button, card, Field, input, Modal, primary, select } from '../../ui'
import CustomSelect from '../../components/CustomSelect'

const CONTACT_OUTCOMES = [
  'Contact Successful',
  'No Answer',
  'Phone Switched Off',
  'Invalid Number',
  'Patient Unavailable',
] as const

const STATUS_OPTIONS: AlertStatus[] = [
  'NEW',
  'ACKNOWLEDGED',
  'CONTACTING_PATIENT',
  'FOLLOW_UP_IN_PROGRESS',
  'RESOLVED',
  'ESCALATED',
]

function fmtDateTime(iso?: string | null) {
  if (!iso) return '—'
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? '—'
    : d.toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

export default function ClientMissedAlertsPage({
  refreshToken,
  onOpenPatient,
}: {
  refreshToken: number
  onOpenPatient: (id: string) => void
}) {
  const [alerts, setAlerts] = useState<DetailedEmergencyAlert[]>([])
  const [summary, setSummary] = useState<AlertSummaryCounts>({
    total: 0, newAlerts: 0, unacknowledged: 0, acknowledged: 0, inProgress: 0, resolved: 0, escalated: 0,
  })
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')
  const [priorityFilter, setPriorityFilter] = useState('All')
  const [medicineFilter, setMedicineFilter] = useState('')
  const [dateFilter, setDateFilter] = useState('')
  const [sort, setSort] = useState<'newest' | 'oldest'>('newest')
  const [unackedOnly, setUnackedOnly] = useState(false)

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [detail, setDetail] = useState<{ alert: DetailedEmergencyAlert; timeline: AlertFollowUpEntry[]; contactAttempts: AlertFollowUpEntry[] } | null>(null)
  const [detailTab, setDetailTab] = useState<'contact' | 'notes' | 'resolve' | 'timeline'>('contact')
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const loadList = useCallback(async () => {
    setLoading(true)
    try {
      const res = await api.listEmergencyAlerts({
        search,
        followUpStatus: statusFilter,
        priority: priorityFilter,
        medicine: medicineFilter,
        date: dateFilter,
        sort,
        unacknowledged: unackedOnly,
      })
      setAlerts(res.alerts)
      setSummary(res.summary)
    } finally {
      setLoading(false)
    }
  }, [search, statusFilter, priorityFilter, medicineFilter, dateFilter, sort, unackedOnly])

  const loadDetail = useCallback(async (id: string) => {
    const res = await api.getEmergencyAlert(id)
    setDetail({ alert: res.alert, timeline: res.timeline, contactAttempts: res.contactAttempts })
  }, [])

  useEffect(() => {
    void loadList()
  }, [loadList, refreshToken])

  useEffect(() => {
    if (selectedId) void loadDetail(selectedId)
  }, [selectedId, loadDetail, refreshToken])

  const handleAck = async (alertId: string) => {
    setBusy(true)
    setNotice(null)
    try {
      const res = await api.clientAckAlert(alertId)
      setNotice({ type: 'ok', text: res.message })
      await loadList()
      if (selectedId === alertId) await loadDetail(alertId)
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Unable to acknowledge alert.' })
    } finally {
      setBusy(false)
    }
  }

  const handleContact = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!selectedId) return
    const d = new FormData(e.currentTarget)
    setBusy(true)
    try {
      const res = await api.clientContactPatient(selectedId, {
        outcome: String(d.get('outcome')),
        contactStatus: String(d.get('contactStatus') || 'Attempted'),
        notes: String(d.get('notes') || ''),
      })
      setNotice({ type: 'ok', text: res.message })
      e.currentTarget.reset()
      await Promise.all([loadList(), loadDetail(selectedId)])
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to log contact attempt.' })
    } finally {
      setBusy(false)
    }
  }

  const handleNotes = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!selectedId) return
    const d = new FormData(e.currentTarget)
    setBusy(true)
    try {
      const res = await api.clientAddFollowUp(selectedId, {
        attemptDetails: String(d.get('attemptDetails') || ''),
        patientResponse: String(d.get('patientResponse') || ''),
        observations: String(d.get('observations') || ''),
        actionTaken: String(d.get('actionTaken') || ''),
        additionalNotes: String(d.get('additionalNotes') || ''),
      })
      setNotice({ type: 'ok', text: res.message })
      e.currentTarget.reset()
      await Promise.all([loadList(), loadDetail(selectedId)])
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save follow-up notes.' })
    } finally {
      setBusy(false)
    }
  }

  const handleStatusChange = async (status: AlertStatus) => {
    if (!selectedId) return
    setBusy(true)
    try {
      const res = await api.clientUpdateStatus(selectedId, status)
      setNotice({ type: 'ok', text: res.message })
      await Promise.all([loadList(), loadDetail(selectedId)])
    } finally {
      setBusy(false)
    }
  }

  const handleResolve = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!selectedId) return
    const d = new FormData(e.currentTarget)
    setBusy(true)
    try {
      const res = await api.clientResolveAlert(selectedId, {
        reason: String(d.get('reason') || ''),
        outcome: String(d.get('outcome') || ''),
        notes: String(d.get('notes') || ''),
      })
      setNotice({ type: 'ok', text: res.message })
      await Promise.all([loadList(), loadDetail(selectedId)])
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Unable to resolve follow-up.' })
    } finally {
      setBusy(false)
    }
  }

  const summaryCards = [
    { label: 'Total Alerts', value: summary.total, cls: 'text-slate-900 bg-slate-50', click: () => { setStatusFilter('All'); setUnackedOnly(false) } },
    { label: 'New Alerts', value: summary.newAlerts, cls: 'text-red-700 bg-red-50', click: () => { setStatusFilter('NEW'); setUnackedOnly(false) } },
    { label: 'Unacknowledged', value: summary.unacknowledged, cls: 'text-orange-700 bg-orange-50', click: () => { setStatusFilter('All'); setUnackedOnly(true) } },
    { label: 'Acknowledged', value: summary.acknowledged, cls: 'text-blue-700 bg-blue-50', click: () => { setStatusFilter('ACKNOWLEDGED'); setUnackedOnly(false) } },
    { label: 'Follow-up Active', value: summary.inProgress, cls: 'text-purple-700 bg-purple-50', click: () => { setStatusFilter('IN_PROGRESS'); setUnackedOnly(false) } },
    { label: 'Resolved', value: summary.resolved, cls: 'text-emerald-700 bg-emerald-50', click: () => { setStatusFilter('RESOLVED'); setUnackedOnly(false) } },
    { label: 'Escalated', value: summary.escalated, cls: 'text-red-800 bg-red-100', click: () => { setStatusFilter('ESCALATED'); setUnackedOnly(false) } },
  ]

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-bold tracking-[.12em] text-teal-700 uppercase">
            <BellRing size={14} /> First-Level Patient Follow-Up
          </p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-[#11313a]">Missed Dose Alerts</h1>
          <p className="mt-1 text-sm text-muted">
            Acknowledge alerts, contact assigned patients, and log follow-ups. Resolving follow-up never marks medicine collected or stops the physical alarm.
          </p>
        </div>
        <button type="button" className={button} onClick={() => void loadList()}>
          <RefreshCw size={15} /> Refresh
        </button>
      </div>

      {notice && (
        <p role="status" className={`rounded-lg border px-4 py-2.5 text-sm font-semibold ${notice.type === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-red-200 bg-red-50 text-red-800'}`}>
          {notice.text}
        </p>
      )}

      {/* 7 Summary Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        {summaryCards.map((c) => (
          <button key={c.label} type="button" onClick={c.click} className={`${card} p-3.5 text-left transition hover:border-teal-400`}>
            <p className="truncate text-[11px] font-semibold text-muted">{c.label}</p>
            <p className={`mt-1 inline-block rounded-lg px-2 py-0.5 text-xl font-extrabold ${c.cls}`}>{c.value}</p>
          </button>
        ))}
      </div>

      {/* Filters & Table */}
      <section className={card}>
        <div className="flex flex-wrap items-center gap-2.5 border-b border-line p-4">
          <label className="relative min-w-[200px] flex-1">
            <Search size={15} className="pointer-events-none absolute top-3 left-3 text-muted" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Enter your patient name" className={`${input} pl-9`} />
          </label>
          <CustomSelect value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={select} aria-label="Filter follow-up status">
            <option value="All">All statuses</option>
            <option value="NEW">New</option>
            <option value="ACKNOWLEDGED">Acknowledged</option>
            <option value="CONTACTING_PATIENT">Contacting Patient</option>
            <option value="IN_PROGRESS">Follow-up in Progress</option>
            <option value="RESOLVED">Resolved</option>
            <option value="ESCALATED">Escalated</option>
          </CustomSelect>
          <CustomSelect value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)} className={select} aria-label="Filter priority">
            <option value="All">All priorities</option>
            <option value="CRITICAL">Critical</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
          </CustomSelect>
          <input value={medicineFilter} onChange={(e) => setMedicineFilter(e.target.value)} placeholder="Enter your medicine name" className={`${input} max-w-[190px]`} />
          <DatePicker value={dateFilter} onChange={setDateFilter} placeholder="Enter your date" ariaLabel="Filter date" className="min-w-[170px]" />
          <CustomSelect value={sort} onChange={(e) => setSort(e.target.value as 'newest' | 'oldest')} className={select} aria-label="Sort alerts">
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </CustomSelect>
        </div>

        <div className="overflow-x-auto">
          {loading ? (
            <div className="flex items-center justify-center gap-2 p-10 text-sm text-muted"><Loader2 size={16} className="animate-spin text-teal-700" /> Loading alerts…</div>
          ) : alerts.length === 0 ? (
            <div className="p-10 text-center text-sm text-muted">No missed-dose alerts match your filters.</div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-muted uppercase">
                <tr>
                  <th className="px-3.5 py-3">Alert ID</th>
                  <th className="px-3.5 py-3">Patient</th>
                  <th className="px-3.5 py-3">Medicine</th>
                  <th className="px-3.5 py-3">Scheduled</th>
                  <th className="px-3.5 py-3">Triggered</th>
                  <th className="px-3.5 py-3">Hardware</th>
                  <th className="px-3.5 py-3">Follow-up Status</th>
                  <th className="px-3.5 py-3">Priority</th>
                  <th className="px-3.5 py-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {alerts.map((a) => (
                  <tr key={a.id} className={`border-t border-line ${a.alarm_active ? 'bg-red-50/30' : ''}`}>
                    <td className="px-3.5 py-3 font-mono font-bold text-teal-800">{a.id}</td>
                    <td className="px-3.5 py-3"><p className="font-bold text-ink">{a.patient_name}</p><p className="font-mono text-[11px] text-muted">{a.patient_id}</p></td>
                    <td className="px-3.5 py-3 font-semibold">{a.medicine_name}</td>
                    <td className="px-3.5 py-3 font-mono">{a.scheduled_time}</td>
                    <td className="whitespace-nowrap px-3.5 py-3 text-muted">{fmtDateTime(a.alert_triggered_at)}</td>
                    <td className="px-3.5 py-3">
                      <span className="font-mono font-bold">{a.device_id || '—'}</span>
                      {a.alarm_active ? <span className="ml-1.5 rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">ALARM</span> : null}
                    </td>
                    <td className="px-3.5 py-3"><Badge text={a.client_follow_up_status || a.alert_status} /></td>
                    <td className="px-3.5 py-3"><Badge text={a.priority || 'CRITICAL'} /></td>
                    <td className="px-3.5 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        {!a.client_acknowledged_at && (
                          <button type="button" disabled={busy} onClick={() => void handleAck(a.id)} className="rounded-lg bg-teal-600 px-2.5 py-1.5 font-bold text-white hover:bg-teal-700">
                            Acknowledge
                          </button>
                        )}
                        <button type="button" className={button} onClick={() => { setSelectedId(a.id); setDetailTab('contact') }}>Follow-up</button>
                        <button type="button" className={button} onClick={() => onOpenPatient(a.patient_id)}><Box size={13} /> 3D</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* Client Follow-Up Modal */}
      {selectedId && detail && (
        <Modal title={`Client Follow-Up · ${detail.alert.patient_name} (${detail.alert.id})`} wide onClose={() => { setSelectedId(null); setDetail(null) }}>
          <div className="space-y-4">
            {/* 3 Independent Status Banner */}
            <div className="grid gap-2.5 rounded-xl border border-line bg-slate-50 p-3 sm:grid-cols-3">
              <div><p className="text-[10px] font-bold text-muted uppercase">Medicine Collection</p><div className="mt-1"><Badge text={detail.alert.live_collection_status || detail.alert.medicine_collection_status || 'MISSED'} /></div></div>
              <div><p className="text-[10px] font-bold text-muted uppercase">Client Follow-Up</p><div className="mt-1"><Badge text={detail.alert.client_follow_up_status || detail.alert.alert_status} /></div></div>
              <div><p className="text-[10px] font-bold text-muted uppercase">Admin Supervision</p><div className="mt-1"><Badge text={detail.alert.admin_supervision_status || 'NOT_REVIEWED'} /></div></div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-teal-200 bg-teal-50/50 p-3.5 text-xs">
              <div>
                <p className="font-bold text-ink">Patient Phone: <a href={`tel:${detail.alert.contact_number || ''}`} className="text-teal-800 underline">{detail.alert.contact_number || 'Not recorded'}</a></p>
                <p className="text-muted">Emergency Contact: <strong className="text-red-700">{detail.alert.emergency_contact || '—'}</strong></p>
              </div>
              <div className="flex flex-wrap gap-2">
                {detail.alert.contact_number && (
                  <a href={`tel:${detail.alert.contact_number}`} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-teal-600 px-3 text-xs font-bold text-white hover:bg-teal-700">
                    <Phone size={13} /> Call Patient
                  </a>
                )}
                <button type="button" className={button} onClick={() => onOpenPatient(detail.alert.patient_id)}><Box size={14} /> View 3D Device Monitor</button>
                {!detail.alert.client_acknowledged_at && (
                  <button type="button" className={primary} disabled={busy} onClick={() => void handleAck(detail.alert.id)}>
                    <UserCheck size={14} /> Acknowledge Alert
                  </button>
                )}
              </div>
            </div>

            {/* Update Follow-up Status */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-bold text-muted">Update Follow-up Status:</span>
              <CustomSelect value={detail.alert.client_follow_up_status || detail.alert.alert_status} onChange={(e) => void handleStatusChange(e.target.value as AlertStatus)} className={`${select} min-h-9 py-1 text-xs`}>
                {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{s.replaceAll('_', ' ')}</option>)}
              </CustomSelect>
            </div>

            {/* Tabs */}
            <div className="flex flex-wrap gap-1 border-b border-line">
              {([['contact', 'Contact Patient', Phone], ['notes', 'Follow-up Notes', ClipboardList], ['resolve', 'Mark Resolved', CheckCircle2], ['timeline', `History (${detail.timeline.length})`, Clock]] as const).map(([k, l, Icon]) => (
                <button key={k} type="button" onClick={() => setDetailTab(k)} className={`flex min-h-10 items-center gap-1.5 border-b-2 px-3 text-xs font-bold ${detailTab === k ? 'border-teal-600 text-teal-700' : 'border-transparent text-muted hover:text-ink'}`}>
                  <Icon size={14} /> {l}
                </button>
              ))}
            </div>

            {detailTab === 'contact' && (
              <form className="grid gap-3" onSubmit={(e) => void handleContact(e)}>
                <Field title="Contact Outcome">
                  <CustomSelect required name="outcome" className={select}>{CONTACT_OUTCOMES.map((o) => <option key={o} value={o}>{o}</option>)}</CustomSelect>
                </Field>
                <Field title="Contact Attempt Details"><input name="notes" className={input} placeholder="Enter your contact attempt details" /></Field>
                <button type="submit" disabled={busy} className={primary}>Record Contact Attempt</button>
                {detail.contactAttempts.length > 0 && (
                  <div className="mt-2 space-y-1.5 border-t border-line pt-3">
                    <p className="text-[11px] font-bold text-muted uppercase">Previous Attempts ({detail.contactAttempts.length})</p>
                    {detail.contactAttempts.map((ca) => (
                      <div key={ca.id} className="rounded-lg bg-slate-50 px-3 py-2 text-xs">
                        <strong>{ca.contact_outcome}</strong> · {ca.performed_by_name} · {fmtDateTime(ca.created_at)}
                        <p className="text-muted">{ca.notes}</p>
                      </div>
                    ))}
                  </div>
                )}
              </form>
            )}

            {detailTab === 'notes' && (
              <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => void handleNotes(e)}>
                <Field title="Contact Attempt Details"><input name="attemptDetails" className={input} placeholder="Enter your contact attempt details" /></Field>
                <Field title="Patient Response"><input name="patientResponse" className={input} placeholder="Enter your patient response" /></Field>
                <Field title="Follow-up Observations"><input name="observations" className={input} placeholder="Enter your follow-up observations" /></Field>
                <Field title="Action Taken"><input name="actionTaken" className={input} placeholder="Enter your action taken" /></Field>
                <div className="sm:col-span-2"><Field title="Additional Notes"><textarea name="additionalNotes" rows={2} className={`${input} py-2`} placeholder="Enter your additional notes" /></Field></div>
                <div className="sm:col-span-2"><button type="submit" disabled={busy} className={primary}>Save Follow-up Notes</button></div>
              </form>
            )}

            {detailTab === 'resolve' && (
              <form className="grid gap-3" onSubmit={(e) => void handleResolve(e)}>
                <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-900">
                  <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                  <span>Resolving client follow-up does NOT mean the patient collected or consumed the medicine, and does NOT stop the physical hardware alarm.</span>
                </div>
                <Field title="Resolution Reason"><input required name="reason" className={input} placeholder="Enter your resolution reason" /></Field>
                <Field title="Follow-up Outcome"><input required name="outcome" className={input} placeholder="Enter your follow-up outcome" /></Field>
                <Field title="Resolution Notes"><textarea required name="notes" rows={3} className={`${input} py-2`} placeholder="Enter your resolution notes" /></Field>
                <button type="submit" disabled={busy} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700">
                  <CheckCircle2 size={15} /> Mark Client Follow-Up Resolved
                </button>
              </form>
            )}

            {detailTab === 'timeline' && (
              <div className="max-h-64 space-y-2 overflow-y-auto">
                {detail.timeline.map((t) => (
                  <div key={t.id} className="rounded-lg border border-line bg-slate-50/70 px-3.5 py-2.5 text-xs">
                    <p className="font-bold text-ink">{t.action_type.replaceAll('_', ' ')} <span className="font-normal text-muted">· {t.performed_by_name} ({t.performed_by_role}) · {fmtDateTime(t.created_at)}</span></p>
                    <p className="mt-0.5 text-slate-700">{t.notes}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  )
}

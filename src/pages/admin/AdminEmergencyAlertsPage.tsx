import { useCallback, useEffect, useState, type FormEvent } from 'react'
import {
  ArrowRightLeft,
  BellRing,
  Box,
  ChevronLeft,
  ChevronRight,
  Clock,
  Loader2,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  TrendingUp,
  VolumeX,
} from 'lucide-react'
import {
  api,
  type AdminSupervisionStatus,
  type AlertFollowUpEntry,
  type AlertSummaryCounts,
  type ClientRecord,
  type DetailedEmergencyAlert,
  type EscalationSettings,
} from '../../api'
import DatePicker from '../../components/calendar/DatePicker'
import { Badge, button, card, danger, Field, input, Modal, primary, select } from '../../ui'
import CustomSelect from '../../components/CustomSelect'

function fmt(iso?: string | null) {
  if (!iso) return '—'
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? '—'
    : d.toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

function elapsedSince(iso?: string | null) {
  if (!iso) return '—'
  const mins = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000))
  return mins < 60 ? `${mins}m ago` : `${Math.floor(mins / 60)}h ${mins % 60}m ago`
}

export default function AdminEmergencyAlertsPage({
  refreshToken,
  onOpenPatient,
}: {
  refreshToken: number
  onOpenPatient: (id: string) => void
}) {
  const [alerts, setAlerts] = useState<DetailedEmergencyAlert[]>([])
  const [clients, setClients] = useState<ClientRecord[]>([])
  const [summary, setSummary] = useState<AlertSummaryCounts>({
    total: 0, newAlerts: 0, unacknowledged: 0, acknowledged: 0, inProgress: 0, resolved: 0, escalated: 0,
  })
  const [pagination, setPagination] = useState({ page: 1, pageSize: 15, total: 0, totalPages: 1 })
  const [loading, setLoading] = useState(true)

  const [search, setSearch] = useState('')
  const [clientFilter, setClientFilter] = useState('All')
  const [followUpFilter, setFollowUpFilter] = useState('All')
  const [priorityFilter, setPriorityFilter] = useState('All')
  const [dateFilter, setDateFilter] = useState('')
  const [unackedOnly, setUnackedOnly] = useState(false)
  const [escalatedOnly, setEscalatedOnly] = useState(false)
  const [sort, setSort] = useState<'newest' | 'oldest'>('newest')
  const [page, setPage] = useState(1)

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [detail, setDetail] = useState<{
    alert: DetailedEmergencyAlert
    timeline: AlertFollowUpEntry[]
    escalations: Array<{ id: string; escalation_level: number; escalation_reason: string; created_at: string }>
    reassignments: Array<{ id: string; previous_client_name: string | null; new_client_name: string | null; reason: string; reassigned_by_name: string | null; created_at: string }>
  } | null>(null)

  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settings, setSettings] = useState<EscalationSettings | null>(null)
  const [actionModal, setActionModal] = useState<'ack' | 'notes' | 'intervene' | 'escalate' | 'reassign' | 'close' | 'silence' | null>(null)
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const loadList = useCallback(async () => {
    setLoading(true)
    try {
      const [aRes, cRes] = await Promise.all([
        api.listEmergencyAlerts({
          search,
          clientId: clientFilter,
          followUpStatus: followUpFilter,
          priority: priorityFilter,
          date: dateFilter,
          unacknowledged: unackedOnly,
          escalated: escalatedOnly,
          sort,
          page,
          pageSize: 15,
        }),
        api.listClients(),
      ])
      setAlerts(aRes.alerts)
      setSummary(aRes.summary)
      setPagination(aRes.pagination)
      setClients(cRes.clients)
    } finally {
      setLoading(false)
    }
  }, [search, clientFilter, followUpFilter, priorityFilter, dateFilter, unackedOnly, escalatedOnly, sort, page])

  const loadDetail = useCallback(async (id: string) => {
    const res = await api.getEmergencyAlert(id)
    setDetail({ alert: res.alert, timeline: res.timeline, escalations: res.escalations, reassignments: res.reassignments })
    setSettings(res.settings)
  }, [])

  useEffect(() => {
    void loadList()
  }, [loadList, refreshToken])

  useEffect(() => {
    if (selectedId) void loadDetail(selectedId)
  }, [selectedId, loadDetail, refreshToken])

  const openSettings = async () => {
    const res = await api.getEscalationSettings()
    setSettings(res.settings)
    setSettingsOpen(true)
  }

  const runAction = async (fn: () => Promise<{ message: string }>) => {
    setBusy(true)
    setNotice(null)
    try {
      const res = await fn()
      setNotice({ type: 'ok', text: res.message })
      setActionModal(null)
      await loadList()
      if (selectedId) await loadDetail(selectedId)
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Action failed.' })
    } finally {
      setBusy(false)
    }
  }

  const cards = [
    { label: 'Total Emergency Alerts', value: summary.total, cls: 'text-slate-900 bg-slate-100', onClick: () => { setFollowUpFilter('All'); setUnackedOnly(false); setEscalatedOnly(false); setPage(1) } },
    { label: 'New Alerts', value: summary.newAlerts, cls: 'text-red-700 bg-red-50', onClick: () => { setFollowUpFilter('NEW'); setUnackedOnly(false); setEscalatedOnly(false); setPage(1) } },
    { label: 'Unacknowledged Alerts', value: summary.unacknowledged, cls: 'text-orange-700 bg-orange-50', onClick: () => { setFollowUpFilter('All'); setUnackedOnly(true); setEscalatedOnly(false); setPage(1) } },
    { label: 'Client Acknowledged', value: summary.acknowledged, cls: 'text-blue-700 bg-blue-50', onClick: () => { setFollowUpFilter('ACKNOWLEDGED'); setUnackedOnly(false); setEscalatedOnly(false); setPage(1) } },
    { label: 'Follow-up in Progress', value: summary.inProgress, cls: 'text-purple-700 bg-purple-50', onClick: () => { setFollowUpFilter('IN_PROGRESS'); setUnackedOnly(false); setEscalatedOnly(false); setPage(1) } },
    { label: 'Resolved Alerts', value: summary.resolved, cls: 'text-emerald-700 bg-emerald-50', onClick: () => { setFollowUpFilter('RESOLVED'); setUnackedOnly(false); setEscalatedOnly(false); setPage(1) } },
    { label: 'Escalated Alerts', value: summary.escalated, cls: 'text-white bg-red-600', onClick: () => { setFollowUpFilter('All'); setUnackedOnly(false); setEscalatedOnly(true); setPage(1) } },
  ]

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-bold tracking-[.12em] text-blue-700 uppercase">
            <ShieldCheck size={14} /> Centralized Monitoring &amp; Supervision
          </p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-[#14213d]">Emergency Alert Management</h1>
          <p className="mt-1 text-sm text-muted">
            Three independent statuses: Medicine Collection, Client Follow-Up, and Admin Supervision. Admin acknowledgement never alters client or sensor status.
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" className={button} onClick={() => void openSettings()}><Settings size={15} /> Escalation Rules</button>
          <button type="button" className={button} onClick={() => void loadList()}><RefreshCw size={15} /> Refresh</button>
        </div>
      </div>

      {notice && (
        <p role="status" className={`rounded-lg border px-4 py-2.5 text-sm font-semibold ${notice.type === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-red-200 bg-red-50 text-red-800'}`}>
          {notice.text}
        </p>
      )}

      {/* 7 Clickable Summary Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        {cards.map((c) => (
          <button key={c.label} type="button" onClick={c.onClick} className={`${card} p-3.5 text-left transition hover:border-brand`}>
            <p className="truncate text-[11px] font-semibold text-muted">{c.label}</p>
            <p className={`mt-1 inline-block rounded-lg px-2 py-0.5 text-xl font-extrabold ${c.cls}`}>{c.value}</p>
          </button>
        ))}
      </div>

      {/* Filters & Table */}
      <section className={card}>
        <div className="flex flex-wrap items-center gap-2.5 border-b border-line p-4">
          <label className="relative min-w-[210px] flex-1">
            <Search size={15} className="pointer-events-none absolute top-3 left-3 text-muted" />
            <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }} placeholder="Enter your patient name or alert ID" className={`${input} pl-9`} />
          </label>
          <CustomSelect value={clientFilter} onChange={(e) => { setClientFilter(e.target.value); setPage(1) }} className={select} aria-label="Filter client">
            <option value="All">All clients</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.client_name}</option>)}
          </CustomSelect>
          <CustomSelect value={followUpFilter} onChange={(e) => { setFollowUpFilter(e.target.value); setPage(1) }} className={select} aria-label="Filter status">
            <option value="All">All follow-up statuses</option>
            <option value="NEW">New</option>
            <option value="ACKNOWLEDGED">Acknowledged</option>
            <option value="CONTACTING_PATIENT">Contacting Patient</option>
            <option value="IN_PROGRESS">In Progress</option>
            <option value="RESOLVED">Resolved</option>
            <option value="ESCALATED">Escalated</option>
          </CustomSelect>
          <CustomSelect value={priorityFilter} onChange={(e) => { setPriorityFilter(e.target.value); setPage(1) }} className={select} aria-label="Filter priority">
            <option value="All">All priorities</option>
            <option value="CRITICAL">Critical</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
          </CustomSelect>
          <DatePicker value={dateFilter} onChange={(v) => { setDateFilter(v); setPage(1) }} placeholder="Enter your date" ariaLabel="Filter date" className="min-w-[170px]" />
          <label className="flex items-center gap-1.5 text-xs font-semibold text-muted"><input type="checkbox" checked={unackedOnly} onChange={(e) => setUnackedOnly(e.target.checked)} /> Unacked</label>
          <label className="flex items-center gap-1.5 text-xs font-semibold text-muted"><input type="checkbox" checked={escalatedOnly} onChange={(e) => setEscalatedOnly(e.target.checked)} /> Escalated</label>
          <CustomSelect value={sort} onChange={(e) => setSort(e.target.value as 'newest' | 'oldest')} className={select}>
            <option value="newest">Newest</option>
            <option value="oldest">Oldest</option>
          </CustomSelect>
        </div>

        <div className="overflow-x-auto">
          {loading ? (
            <div className="flex items-center justify-center gap-2 p-10 text-sm text-muted"><Loader2 size={16} className="animate-spin text-brand" /> Loading centralized alerts…</div>
          ) : alerts.length === 0 ? (
            <p className="p-10 text-center text-sm text-muted">No emergency alerts match the current filters.</p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-muted uppercase">
                <tr>
                  <th className="px-3 py-3">Alert / Level</th>
                  <th className="px-3 py-3">Patient</th>
                  <th className="px-3 py-3">Assigned Client</th>
                  <th className="px-3 py-3">Medicine / Time</th>
                  <th className="px-3 py-3">Collection Status</th>
                  <th className="px-3 py-3">Client Ack / Follow-up</th>
                  <th className="px-3 py-3">Admin Supervision</th>
                  <th className="px-3 py-3">Priority</th>
                  <th className="px-3 py-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {alerts.map((a) => (
                  <tr key={a.id} className={`border-t border-line ${a.alarm_active ? 'bg-red-50/40' : ''}`}>
                    <td className="px-3 py-3">
                      <button type="button" className="font-mono font-bold text-brand hover:underline" onClick={() => setSelectedId(a.id)}>{a.id}</button>
                      <p className="text-[10px] font-bold text-muted">Level {a.escalation_level || 1}{a.alarm_active ? ' · ALARM' : ''}</p>
                    </td>
                    <td className="px-3 py-3"><p className="font-bold text-ink">{a.patient_name}</p><p className="font-mono text-[11px] text-muted">{a.patient_id}</p></td>
                    <td className="px-3 py-3">
                      <p className="font-semibold">{a.follow_up_client_name || a.client_name || 'Unassigned'}</p>
                      {!a.client_acknowledged_at && <p className="text-[10px] font-bold text-orange-700">Unacked ({elapsedSince(a.alert_triggered_at)})</p>}
                    </td>
                    <td className="px-3 py-3"><p className="font-semibold">{a.medicine_name}</p><p className="text-muted">Sched {a.scheduled_time} · Trig {fmt(a.alert_triggered_at)}</p></td>
                    <td className="px-3 py-3"><Badge text={a.live_collection_status || a.medicine_collection_status || 'MISSED'} /></td>
                    <td className="px-3 py-3">
                      <p className="mb-1 text-[10px] font-semibold text-muted">{a.client_acknowledged_at ? `Ack: ${fmt(a.client_acknowledged_at)}` : 'NOT ACKNOWLEDGED'}</p>
                      <Badge text={a.client_follow_up_status || a.alert_status} />
                    </td>
                    <td className="px-3 py-3"><Badge text={a.admin_supervision_status || 'NOT_REVIEWED'} /></td>
                    <td className="px-3 py-3"><Badge text={a.priority || 'CRITICAL'} /></td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        <button type="button" className={primary} onClick={() => setSelectedId(a.id)}>Manage</button>
                        <button type="button" className={button} onClick={() => onOpenPatient(a.patient_id)}><Box size={13} /> 3D</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between border-t border-line px-4 py-3 text-xs text-muted">
          <span>Showing {alerts.length} of {pagination.total} alert(s)</span>
          <div className="flex items-center gap-2">
            <button type="button" className={button} disabled={page <= 1} onClick={() => setPage((p) => p - 1)}><ChevronLeft size={14} /></button>
            <span className="font-semibold text-ink">Page {pagination.page} / {pagination.totalPages}</span>
            <button type="button" className={button} disabled={page >= pagination.totalPages} onClick={() => setPage((p) => p + 1)}><ChevronRight size={14} /></button>
          </div>
        </div>
      </section>

      {/* Admin Alert Details Modal */}
      {selectedId && detail && (
        <Modal title={`Admin Alert Management · ${detail.alert.id}`} wide onClose={() => { setSelectedId(null); setDetail(null); setActionModal(null) }}>
          <div className="space-y-4">
            {/* 3 Independent Status Cards */}
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-red-200 bg-red-50/40 p-3">
                <p className="text-[10px] font-bold text-muted uppercase">1. Medicine Collection Status</p>
                <div className="mt-1.5"><Badge text={detail.alert.live_collection_status || detail.alert.medicine_collection_status || 'MISSED'} /></div>
              </div>
              <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-3">
                <p className="text-[10px] font-bold text-muted uppercase">2. Client Follow-Up Status</p>
                <div className="mt-1.5"><Badge text={detail.alert.client_follow_up_status || detail.alert.alert_status} /></div>
              </div>
              <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-3">
                <p className="text-[10px] font-bold text-muted uppercase">3. Admin Supervision Status</p>
                <div className="mt-1.5"><Badge text={detail.alert.admin_supervision_status || 'NOT_REVIEWED'} /></div>
              </div>
            </div>

            {/* 5 Structured Detail Cards */}
            <div className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
              <div className="rounded-lg border border-line p-3">
                <p className="font-bold text-ink uppercase">Patient Information</p>
                <p className="mt-1 font-semibold">{detail.alert.patient_name} ({detail.alert.patient_id})</p>
                <p className="text-muted">Phone: {detail.alert.contact_number || '—'}</p>
                <p className="text-muted">Emergency: {detail.alert.emergency_contact || '—'}</p>
              </div>
              <div className="rounded-lg border border-line p-3">
                <p className="font-bold text-ink uppercase">Medicine Information</p>
                <p className="mt-1 font-semibold">{detail.alert.medicine_name} {detail.alert.prescribed_dosage || ''}</p>
                <p className="text-muted">Scheduled: {detail.alert.scheduled_time}</p>
                <p className="text-muted">Dispensed: {fmt(detail.alert.dispensing_time)}</p>
              </div>
              <div className="rounded-lg border border-line p-3">
                <p className="font-bold text-ink uppercase">Hardware Information</p>
                <p className="mt-1 font-mono font-bold text-blue-800">{detail.alert.device_id || 'Unassigned'}</p>
                <p className="text-muted">Conn: {detail.alert.hardware_connection_status || 'Offline'} · Alarm: {detail.alert.alarm_active ? 'ACTIVE' : 'STOPPED'}</p>
                <p className="text-muted">Triggered: {fmt(detail.alert.alert_triggered_at)}</p>
              </div>
              <div className="rounded-lg border border-line p-3">
                <p className="font-bold text-ink uppercase">Client Accountability</p>
                <p className="mt-1 font-semibold">{detail.alert.follow_up_client_name || detail.alert.client_name || 'Unassigned'}</p>
                <p className="text-muted">Ack: {detail.alert.client_acknowledged_at ? `${fmt(detail.alert.client_acknowledged_at)}` : 'NOT ACKNOWLEDGED'}</p>
                <p className="text-muted">Last Contact: {detail.alert.last_contact_outcome || 'None'}</p>
              </div>
              <div className="rounded-lg border border-line p-3 sm:col-span-2">
                <p className="font-bold text-ink uppercase">Admin Supervision</p>
                <p className="mt-1 text-muted">Admin Ack: <strong className="text-ink">{detail.alert.admin_acknowledged_at ? `${fmt(detail.alert.admin_acknowledged_at)} (${detail.alert.admin_ack_user_name || 'Admin'})` : 'Not reviewed yet'}</strong></p>
                <p className="text-muted">Escalation Level: <strong className="text-red-700">LEVEL {detail.alert.escalation_level || 1}</strong></p>
                {detail.alert.admin_resolution_reason && <p className="mt-1 text-slate-700">Closed: {detail.alert.admin_resolution_reason} — {detail.alert.admin_resolution_notes}</p>}
              </div>
            </div>

            {/* Admin Action Bar */}
            <div className="flex flex-wrap gap-2 border-y border-line py-3">
              {!detail.alert.admin_acknowledged_at && (
                <button type="button" className={primary} onClick={() => setActionModal('ack')}><ShieldCheck size={14} /> Acknowledge Alert (Admin)</button>
              )}
              <button type="button" className={button} onClick={() => setActionModal('notes')}>Add Admin Notes</button>
              <button type="button" className={button} onClick={() => setActionModal('intervene')}>Request Follow-up</button>
              <button type="button" className={button} onClick={() => setActionModal('escalate')}><TrendingUp size={14} /> Escalate</button>
              <button type="button" className={button} onClick={() => setActionModal('reassign')}><ArrowRightLeft size={14} /> Reassign</button>
              <button type="button" className={button} onClick={() => setActionModal('close')}>Close Case</button>
              <button type="button" className={button} onClick={() => onOpenPatient(detail.alert.patient_id)}><Box size={14} /> View 3D Device Monitor</button>
              {detail.alert.alarm_active ? (
                <button type="button" className={danger} onClick={() => setActionModal('silence')}><VolumeX size={14} /> Silence Physical Alarm</button>
              ) : null}
            </div>

            {/* Chronological Follow-up Timeline */}
            <div>
              <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold text-ink uppercase"><Clock size={14} className="text-brand" /> Follow-up &amp; Accountability Timeline ({detail.timeline.length})</h3>
              <div className="max-h-60 space-y-2 overflow-y-auto rounded-lg border border-line bg-slate-50/50 p-3">
                {detail.timeline.length === 0 ? (
                  <p className="text-xs text-muted">No timeline entries recorded yet.</p>
                ) : (
                  detail.timeline.map((t) => (
                    <div key={t.id} className="rounded-lg bg-white px-3 py-2 text-xs shadow-xs">
                      <p className="font-bold text-ink">
                        {t.action_type.replaceAll('_', ' ')}{' '}
                        <span className="font-normal text-muted">· {t.performed_by_name} ({t.performed_by_role}) · {fmt(t.created_at)}</span>
                      </p>
                      <p className="mt-0.5 text-slate-700">{t.notes}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* Sub-action Modals */}
      {actionModal && selectedId && (
        <Modal
          title={
            actionModal === 'ack' ? 'Independent Admin Acknowledgement'
            : actionModal === 'notes' ? 'Add Administrative Notes'
            : actionModal === 'intervene' ? 'Request Additional Client Follow-up'
            : actionModal === 'escalate' ? 'Escalate Emergency Alert'
            : actionModal === 'reassign' ? 'Reassign Follow-Up Responsibility'
            : actionModal === 'close' ? 'Close Administrative Case'
            : 'Silence Physical Alarm (Emergency Policy)'
          }
          onClose={() => setActionModal(null)}
        >
          <form
            className="grid gap-3.5"
            onSubmit={(e) => {
              e.preventDefault()
              const d = new FormData(e.currentTarget)
              if (actionModal === 'ack') void runAction(() => api.adminAckAlert(selectedId, String(d.get('notes') || '')))
              if (actionModal === 'notes') void runAction(() => api.adminAddNotes(selectedId, String(d.get('notes') || ''), String(d.get('supervisionStatus')) as AdminSupervisionStatus))
              if (actionModal === 'intervene') void runAction(() => api.adminIntervene(selectedId, String(d.get('instructions') || '')))
              if (actionModal === 'escalate') void runAction(() => api.adminEscalateAlert(selectedId, Number(d.get('level') || 3), String(d.get('reason') || '')))
              if (actionModal === 'reassign') void runAction(() => api.adminReassignAlert(selectedId, String(d.get('newClientId') || ''), String(d.get('reason') || '')))
              if (actionModal === 'close') void runAction(() => api.adminCloseAlert(selectedId, String(d.get('reason') || ''), String(d.get('notes') || '')))
              if (actionModal === 'silence') void runAction(() => api.silenceAlarm(selectedId, String(d.get('reason') || '')))
            }}
          >
            {actionModal === 'ack' && (
              <>
                <p className="text-xs text-muted">Records your independent Admin review (<code>REVIEWED</code>). Does NOT acknowledge for the client or change medicine collection status.</p>
                <Field title="Administrative Notes"><textarea name="notes" rows={2} className={`${input} py-2`} placeholder="Enter your administrative notes" /></Field>
              </>
            )}
            {actionModal === 'notes' && (
              <>
                <Field title="Supervision Status">
                  <CustomSelect name="supervisionStatus" className={select} defaultValue="MONITORING">
                    <option value="REVIEWED">REVIEWED</option>
                    <option value="MONITORING">MONITORING</option>
                    <option value="INTERVENTION_REQUIRED">INTERVENTION_REQUIRED</option>
                    <option value="ESCALATED">ESCALATED</option>
                  </CustomSelect>
                </Field>
                <Field title="Administrative Notes"><textarea required name="notes" rows={3} className={`${input} py-2`} placeholder="Enter your administrative notes" /></Field>
              </>
            )}
            {actionModal === 'intervene' && (
              <Field title="Follow-up Instructions for Assigned Client"><textarea required name="instructions" rows={3} className={`${input} py-2`} placeholder="Enter your instructions" /></Field>
            )}
            {actionModal === 'escalate' && (
              <>
                <Field title="Escalation Level">
                  <CustomSelect name="level" className={select} defaultValue="3">
                    <option value="2">LEVEL 2 – Client Acknowledgement Overdue</option>
                    <option value="3">LEVEL 3 – Admin Intervention Required</option>
                    <option value="4">LEVEL 4 – Critical Unresolved Alert</option>
                  </CustomSelect>
                </Field>
                <Field title="Escalation Reason"><textarea required name="reason" rows={2} className={`${input} py-2`} placeholder="Enter your escalation reason" /></Field>
              </>
            )}
            {actionModal === 'reassign' && (
              <>
                <Field title="Reassign To Client">
                  <CustomSelect required name="newClientId" className={select}>
                    <option value="">Select client…</option>
                    {clients.map((c) => <option key={c.id} value={c.id}>{c.client_name} ({c.id})</option>)}
                  </CustomSelect>
                </Field>
                <Field title="Reassignment Reason"><textarea required name="reason" rows={2} className={`${input} py-2`} placeholder="Enter your reassignment reason" /></Field>
                <p className="text-xs text-muted">Original patient ownership is preserved; full reassignment history is recorded.</p>
              </>
            )}
            {actionModal === 'close' && (
              <>
                <p className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs font-medium text-amber-900">Administrative closure does NOT mark the medicine collected, consumed, or silence the physical alarm.</p>
                <Field title="Resolution Reason"><input required name="reason" className={input} placeholder="Enter your resolution reason" /></Field>
                <Field title="Resolution Notes"><textarea required name="notes" rows={3} className={`${input} py-2`} placeholder="Enter your resolution notes" /></Field>
              </>
            )}
            {actionModal === 'silence' && (
              <>
                <p className="text-xs text-muted">Stops the physical hardware alarm per emergency policy while keeping Medicine Collection Status as <strong>MISSED</strong>.</p>
                <Field title="Mandatory Reason"><textarea required name="reason" rows={2} className={`${input} py-2`} placeholder="Enter your reason" /></Field>
              </>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" className={button} onClick={() => setActionModal(null)}>Cancel</button>
              <button type="submit" disabled={busy} className={actionModal === 'silence' ? danger : primary}>Confirm</button>
            </div>
          </form>
        </Modal>
      )}

      {/* Configurable Escalation Thresholds Modal */}
      {settingsOpen && settings && (
        <Modal title="Configure Escalation Thresholds" onClose={() => setSettingsOpen(false)}>
          <form
            className="grid gap-3.5"
            onSubmit={(e) => {
              e.preventDefault()
              const d = new FormData(e.currentTarget)
              void runAction(async () => {
                const res = await api.updateEscalationSettings({
                  clientAckMinutes: Number(d.get('clientAckMinutes')),
                  level3Minutes: Number(d.get('level3Minutes')),
                  level4Minutes: Number(d.get('level4Minutes')),
                })
                setSettings(res.settings)
                setSettingsOpen(false)
                return res
              })
            }}
          >
            <Field title="Level 2 – Client Ack Overdue (minutes)"><input required type="number" min={1} name="clientAckMinutes" defaultValue={settings.client_ack_minutes} className={input} placeholder="Enter your minutes" /></Field>
            <Field title="Level 3 – Admin Intervention (minutes)"><input required type="number" min={2} name="level3Minutes" defaultValue={settings.level3_minutes} className={input} placeholder="Enter your minutes" /></Field>
            <Field title="Level 4 – Critical Unresolved (minutes)"><input required type="number" min={3} name="level4Minutes" defaultValue={settings.level4_minutes} className={input} placeholder="Enter your minutes" /></Field>
            <div className="flex justify-end gap-2"><button type="button" className={button} onClick={() => setSettingsOpen(false)}>Cancel</button><button type="submit" className={primary}>Save Thresholds</button></div>
          </form>
        </Modal>
      )}
    </div>
  )
}

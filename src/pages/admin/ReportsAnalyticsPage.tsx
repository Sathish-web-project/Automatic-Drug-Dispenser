import { useCallback, useEffect, useState } from 'react'
import { BarChart3, Download, Loader2, Printer, RefreshCw, ShieldCheck } from 'lucide-react'
import { api, type ClientRecord, type DailyStat, type PatientRecord } from '../../api'
import { Badge, button, card, select } from '../../ui'
import CustomSelect from '../../components/CustomSelect'

function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number | null | undefined>>) {
  const csv = [headers, ...rows]
    .map((line) => line.map((v) => `"${String(v ?? '').replaceAll('"', '""')}"`).join(','))
    .join('\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  a.download = filename
  a.click()
}

export default function ReportsAnalyticsPage({ isAdmin }: { isAdmin: boolean }) {
  const [days, setDays] = useState<7 | 14 | 30>(7)
  const [clientId, setClientId] = useState('All')
  const [patientId, setPatientId] = useState('All')
  const [clients, setClients] = useState<ClientRecord[]>([])
  const [allPatients, setAllPatients] = useState<PatientRecord[]>([])

  const [summary, setSummary] = useState<{
    totalClients: number
    totalPatients: number
    totalScheduledDoses: number
    onTime: number
    late: number
    missed: number
    deviceErrors: number
    activeAlerts: number
    totalDevices: number
    onlineDevices: number
    availabilityPct: number
  } | null>(null)
  const [daily, setDaily] = useState<DailyStat[]>([])
  const [patients, setPatients] = useState<Array<{ patientId: string; patientName: string; onTime: number; late: number; missed: number; deviceError: number; adherenceRate: number }>>([])
  const [clientPerf, setClientPerf] = useState<Array<{ id: string; client_name: string; patients: number; collected: number; missed: number; active_alerts: number }>>([])
  const [devices, setDevices] = useState<Array<{ device_id: string; connection_status: string; hardware_status: string; last_seen: string | null; patient_name: string | null; confirmed_online: boolean }>>([])
  const [audit, setAudit] = useState<Array<{ id: string; patient_id: string; entity_type: string; entity_id: string; action: string; actor: string; details: string; timestamp: string }>>([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [res, pRes, cRes] = await Promise.all([
        api.analytics({ days, clientId: isAdmin ? clientId : undefined, patientId }),
        api.listPatients(),
        isAdmin ? api.listClients() : Promise.resolve({ clients: [] }),
      ])
      setSummary(res.summary ?? null)
      setDaily(res.dailyCollections)
      setPatients(res.patientMetrics)
      setClientPerf(res.clientPerformance ?? [])
      setDevices(res.devices ?? [])
      setAudit(res.prescriptionAudit)
      setAllPatients(pRes.patients)
      setClients(cRes.clients)
    } finally {
      setLoading(false)
    }
  }, [days, clientId, patientId, isAdmin])

  useEffect(() => {
    void load()
  }, [load])

  const maxDaily = Math.max(1, ...daily.map((d) => d.onTime + d.late + d.missed + d.pending))

  const exportHistory = async () => {
    const h = await api.listHistory({ clientId: isAdmin ? clientId : undefined, patientId })
    downloadCsv(
      'medimate-collection-history-report.csv',
      ['Event ID', 'Date', 'Patient', 'Medicine', 'Scheduled', 'Collected', 'Status'],
      h.history.map((r) => [r.id, r.scheduled_date, r.patient_name || r.patient_id, r.medicine_name, r.scheduled_time, r.actual_collection_time || '', r.collection_status]),
    )
  }

  const exportAlerts = async () => {
    const a = await api.listEmergencyAlerts({ clientId: isAdmin ? clientId : undefined, pageSize: 200 })
    downloadCsv(
      'medimate-emergency-alerts-report.csv',
      ['Alert ID', 'Patient', 'Client', 'Medicine', 'Triggered At', 'Collection Status', 'Client Follow-Up', 'Admin Supervision', 'Priority'],
      a.alerts.map((x) => [x.id, x.patient_name || x.patient_id, x.client_name || '', x.medicine_name, x.alert_triggered_at, x.medicine_collection_status || '', x.client_follow_up_status || x.alert_status, x.admin_supervision_status || '', x.priority || '']),
    )
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4 print:hidden">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-bold tracking-[.12em] text-blue-700 uppercase"><BarChart3 size={14} /> MediMate Analytics &amp; Exports</p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-ink">Reports &amp; Analytics</h1>
          <p className="mt-1 text-sm text-muted">Live database reports. Physical pouch removal represents collection, not medically verified ingestion.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button} onClick={() => window.print()}><Printer size={15} /> Save PDF</button>
          <button type="button" className={button} onClick={() => void load()}><RefreshCw size={15} /> Refresh</button>
        </div>
      </div>

      {/* Filters & Report Export Bar */}
      <div className={`${card} flex flex-wrap items-center justify-between gap-3 p-4 print:hidden`}>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex rounded-lg border border-line bg-slate-50 p-0.5 text-xs font-semibold">
            {([7, 14, 30] as const).map((d) => (
              <button key={d} type="button" onClick={() => setDays(d)} className={`rounded-md px-2.5 py-1 transition ${days === d ? 'bg-white text-brand shadow-xs' : 'text-muted hover:text-ink'}`}>{d} Days</button>
            ))}
          </div>
          {isAdmin && (
            <CustomSelect value={clientId} onChange={(e) => setClientId(e.target.value)} className={select} aria-label="Filter client">
              <option value="All">All clients</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.client_name}</option>)}
            </CustomSelect>
          )}
          <CustomSelect value={patientId} onChange={(e) => setPatientId(e.target.value)} className={select} aria-label="Filter patient">
            <option value="All">All patients</option>
            {allPatients.map((p) => <option key={p.id} value={p.id}>{p.patient_name}</option>)}
          </CustomSelect>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className={`${button} min-h-8 px-2.5 text-xs`} onClick={() => downloadCsv('medimate-patient-collection-report.csv', ['Patient ID', 'Patient Name', 'On-Time', 'Late', 'Missed', 'Device Errors', 'Collection Rate %'], patients.map((p) => [p.patientId, p.patientName, p.onTime, p.late, p.missed, p.deviceError, p.adherenceRate]))}><Download size={13} /> Patient CSV</button>
          {isAdmin && <button type="button" className={`${button} min-h-8 px-2.5 text-xs`} onClick={() => downloadCsv('medimate-client-monitoring-report.csv', ['Client ID', 'Client Name', 'Patients', 'Collected', 'Missed', 'Open Alerts'], clientPerf.map((c) => [c.id, c.client_name, c.patients, c.collected, c.missed, c.active_alerts]))}><Download size={13} /> Client CSV</button>}
          <button type="button" className={`${button} min-h-8 px-2.5 text-xs`} onClick={() => void exportHistory()}><Download size={13} /> History CSV</button>
          <button type="button" className={`${button} min-h-8 px-2.5 text-xs`} onClick={() => void exportAlerts()}><Download size={13} /> Alerts CSV</button>
          <button type="button" className={`${button} min-h-8 px-2.5 text-xs`} onClick={() => downloadCsv('medimate-hardware-status-report.csv', ['Device ID', 'Patient', 'Connection', 'Confirmed Online', 'Hardware Status', 'Last Seen'], devices.map((d) => [d.device_id, d.patient_name || 'Unassigned', d.connection_status, d.confirmed_online ? 'Yes' : 'No', d.hardware_status, d.last_seen || '']))}><Download size={13} /> Hardware CSV</button>
        </div>
      </div>

      {loading ? (
        <div className={`${card} flex items-center justify-center gap-2 p-10 text-sm text-muted`}><Loader2 size={16} className="animate-spin text-brand" /> Loading live analytics…</div>
      ) : (
        <>
          {summary && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { label: isAdmin ? 'Total Clients' : 'Your Portal', value: summary.totalClients },
                { label: 'Total Patients', value: summary.totalPatients },
                { label: 'Scheduled Doses', value: summary.totalScheduledDoses },
                { label: 'On-Time Collections', value: summary.onTime },
                { label: 'Late Collections', value: summary.late },
                { label: 'Missed Collections', value: summary.missed },
                { label: 'Active Alerts', value: summary.activeAlerts },
                { label: 'Hardware Availability', value: `${summary.availabilityPct}% (${summary.onlineDevices}/${summary.totalDevices})` },
              ].map((m) => (
                <div key={m.label} className={`${card} p-4`}>
                  <p className="text-xs font-semibold text-muted">{m.label}</p>
                  <p className="mt-1 text-xl font-extrabold text-ink">{m.value}</p>
                </div>
              ))}
            </div>
          )}

          <section className={`${card} p-5`}>
            <h2 className="font-bold text-ink">{days}-Day Dispensing &amp; Collection Breakdown</h2>
            <p className="text-xs text-muted">Note: pouch removal indicates physical collection, not medically verified ingestion.</p>
            <div className="mt-4 overflow-x-auto pb-1">
              <div
                className="grid h-48 min-w-[420px] items-end gap-1.5"
                style={{ gridTemplateColumns: `repeat(${daily.length}, minmax(0, 1fr))` }}
              >
                {daily.map((d, idx) => {
                  const total = d.onTime + d.late + d.missed + d.pending
                  const showLabel = days <= 14 || idx % 3 === 0 || idx === daily.length - 1
                  return (
                    <div key={d.date} title={`${d.date}: On-Time ${d.onTime}, Late ${d.late}, Missed ${d.missed}, Pending ${d.pending}`} className="flex h-full flex-col items-center justify-end gap-1.5">
                      <span className="text-[11px] font-bold">{days <= 14 || total > 0 ? total : ''}</span>
                      <div className="flex h-32 w-full max-w-12 flex-col justify-end overflow-hidden rounded-t bg-slate-100">
                        <div className="bg-sky-400" style={{ height: `${(d.pending / maxDaily) * 100}%` }} />
                        <div className="bg-red-500" style={{ height: `${(d.missed / maxDaily) * 100}%` }} />
                        <div className="bg-amber-400" style={{ height: `${(d.late / maxDaily) * 100}%` }} />
                        <div className="bg-emerald-500" style={{ height: `${(d.onTime / maxDaily) * 100}%` }} />
                      </div>
                      <span className="h-4 whitespace-nowrap text-[10px] font-semibold text-muted">{showLabel ? d.label : ''}</span>
                    </div>
                  )
                })}
              </div>
            </div>
          </section>

          <div className="grid gap-4 lg:grid-cols-2">
            <section className={`${card} overflow-hidden`}>
              <div className="border-b border-line px-5 py-3.5"><h2 className="font-bold">Patient Collection Performance</h2></div>
              {patients.length === 0 ? (
                <p className="p-6 text-sm text-muted">No patient data available.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-muted uppercase">
                      <tr><th className="px-4 py-2.5">Patient</th><th className="px-4 py-2.5">On-Time</th><th className="px-4 py-2.5">Late</th><th className="px-4 py-2.5">Missed</th><th className="px-4 py-2.5">Errors</th><th className="px-4 py-2.5">Rate</th></tr>
                    </thead>
                    <tbody>
                      {patients.map((p) => (
                        <tr key={p.patientId} className="border-t border-line">
                          <td className="px-4 py-2.5 font-semibold">{p.patientName}<span className="ml-1 font-mono text-[10px] text-muted">{p.patientId}</span></td>
                          <td className="px-4 py-2.5 font-semibold text-emerald-700">{p.onTime}</td>
                          <td className="px-4 py-2.5 font-semibold text-amber-700">{p.late}</td>
                          <td className="px-4 py-2.5 font-semibold text-red-700">{p.missed}</td>
                          <td className="px-4 py-2.5 font-semibold text-orange-700">{p.deviceError}</td>
                          <td className="px-4 py-2.5 font-extrabold text-[#14213d]">{p.adherenceRate}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className={`${card} overflow-hidden`}>
              <div className="border-b border-line px-5 py-3.5"><h2 className="font-bold">Hardware Device Status</h2></div>
              {devices.length === 0 ? (
                <p className="p-6 text-sm text-muted">No hardware units matched.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-muted uppercase">
                      <tr><th className="px-4 py-2.5">Device ID</th><th className="px-4 py-2.5">Patient</th><th className="px-4 py-2.5">Status</th><th className="px-4 py-2.5">State</th></tr>
                    </thead>
                    <tbody>
                      {devices.map((d) => (
                        <tr key={d.device_id} className="border-t border-line">
                          <td className="px-4 py-2.5 font-mono font-bold text-blue-800">{d.device_id}</td>
                          <td className="px-4 py-2.5">{d.patient_name || 'Unassigned'}</td>
                          <td className="px-4 py-2.5"><Badge text={d.confirmed_online ? 'Online' : d.connection_status} /></td>
                          <td className="px-4 py-2.5 text-muted">{d.hardware_status}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>

          {isAdmin && clientPerf.length > 0 && (
            <section className={`${card} overflow-hidden`}>
              <div className="border-b border-line px-5 py-3.5"><h2 className="font-bold">Client-wise Collection Performance</h2></div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs text-muted uppercase">
                    <tr><th className="px-4 py-2.5">Client</th><th className="px-4 py-2.5">Patients</th><th className="px-4 py-2.5">Collected</th><th className="px-4 py-2.5">Missed</th><th className="px-4 py-2.5">Open Alerts</th></tr>
                  </thead>
                  <tbody>
                    {clientPerf.map((c) => (
                      <tr key={c.id} className="border-t border-line">
                        <td className="px-4 py-2.5 font-semibold">{c.client_name}<span className="ml-2 font-mono text-xs font-normal text-muted">{c.id}</span></td>
                        <td className="px-4 py-2.5">{c.patients}</td>
                        <td className="px-4 py-2.5 font-semibold text-emerald-700">{c.collected}</td>
                        <td className="px-4 py-2.5 font-semibold text-red-700">{c.missed}</td>
                        <td className="px-4 py-2.5 font-semibold text-orange-700">{c.active_alerts}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {isAdmin && (
            <section className={`${card} overflow-hidden print:hidden`}>
              <div className="flex items-center gap-2 border-b border-line px-5 py-3.5">
                <ShieldCheck size={16} className="text-brand" />
                <h2 className="font-bold">Prescription &amp; Schedule Audit History</h2>
              </div>
              {audit.length === 0 ? (
                <p className="p-6 text-sm text-muted">No prescription audit events recorded yet.</p>
              ) : (
                <div className="max-h-72 divide-y divide-line overflow-y-auto">
                  {audit.map((a) => (
                    <div key={a.id} className="px-5 py-2.5 text-xs">
                      <p className="font-semibold text-ink">{a.patient_id} · {a.entity_type} · <span className="text-brand">{a.action}</span> <span className="font-normal text-muted">by {a.actor}</span></p>
                      <p className="text-muted">{a.details} · {new Date(a.timestamp).toLocaleString('en-IN')}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  )
}

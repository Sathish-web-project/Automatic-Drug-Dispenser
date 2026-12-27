import { useCallback, useEffect, useState } from 'react'
import {
  Activity,
  AlertTriangle,
  BellRing,
  Building2,
  CalendarDays,
  CheckCircle2,
  Clock,
  Cpu,
  Eye,
  Inbox,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react'
import { api, type AdminDashboardData } from '../../api'
import { Badge, button, card, primary } from '../../ui'

function fmtLastSeen(iso?: string | null) {
  if (!iso) return 'No communication yet'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return 'Unknown'
  const mins = Math.floor((Date.now() - d.getTime()) / 60_000)
  if (mins < 1) return 'Just now'
  if (mins < 60) return `${mins}m ago`
  return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
}

export default function AdminDashboard({
  onNavigate,
  onOpenPatient,
  refreshToken,
}: {
  onNavigate: (page: string) => void
  onOpenPatient: (patientId: string) => void
  refreshToken: number
}) {
  const [days, setDays] = useState<7 | 14 | 30>(7)
  const [data, setData] = useState<AdminDashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null)

  const load = useCallback(async (showSpin = false) => {
    setError('')
    if (showSpin) setRefreshing(true)
    try {
      setData(await api.adminDashboard(days))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard analytics.')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [days])

  useEffect(() => {
    void load()
  }, [load, refreshToken])

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center gap-2 p-12 text-sm text-muted">
        <Loader2 size={18} className="animate-spin text-brand" /> Loading centralized MediMate analytics from database…
      </div>
    )
  }
  if (error) {
    return (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-800">
        <span>{error}</span>
        <button type="button" className={button} onClick={() => void load(true)}>Retry</button>
      </div>
    )
  }
  if (!data) return null

  const { kpis, charts, recentAlerts, recentActivity } = data
  const maxDaily = Math.max(1, ...charts.dailyCollections.map((d) => d.onTime + d.late + d.missed + d.pending))
  const totalDist = Math.max(1, kpis.onTimeTotal + kpis.lateTotal + kpis.missedTotal)
  const devicesList = charts.devicesList ?? []

  const kpiCards = [
    { label: 'Total Clients', value: kpis.totalClients, sub: 'Registered accounts', icon: Building2, tone: 'text-blue-700 bg-blue-50', nav: 'Client Management' },
    { label: 'Total Patients', value: kpis.totalPatients, sub: 'Under monitoring', icon: Users, tone: 'text-indigo-700 bg-indigo-50', nav: 'Patient Management' },
    { label: 'Active Hardware Devices', value: kpis.onlineDevices, sub: `${kpis.assignedDevices ?? kpis.activeDevices} assigned to patients`, icon: Cpu, tone: 'text-cyan-700 bg-cyan-50', nav: '3D Hardware Management' },
    { label: "Today's Scheduled Doses", value: kpis.todayScheduledDoses, sub: 'IST active schedule', icon: CalendarDays, tone: 'text-blue-700 bg-blue-50', nav: 'Medicine Scheduling' },
    { label: 'Successfully Collected', value: kpis.collectedTotal, sub: `${kpis.onTimeTotal} on-time · ${kpis.lateTotal} late`, icon: CheckCircle2, tone: 'text-emerald-700 bg-emerald-50', nav: 'Medicine Collection History' },
    { label: 'Missed Medicines', value: kpis.missedTotal, sub: 'Escalated cycles', icon: AlertTriangle, tone: 'text-red-700 bg-red-50', nav: 'Emergency Alerts' },
    { label: 'Pending Collections', value: kpis.pendingCollections, sub: 'Awaiting pouch removal', icon: Clock, tone: 'text-amber-700 bg-amber-50', nav: 'Patient Monitoring' },
    { label: 'Active Emergency Alerts', value: kpis.activeAlerts, sub: kpis.activeAlerts > 0 ? 'Requires supervision' : 'All alerts resolved', icon: BellRing, tone: kpis.activeAlerts > 0 ? 'text-white bg-red-600' : 'text-slate-700 bg-slate-100', nav: 'Emergency Alerts' },
  ]

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-1 flex items-center gap-2 text-xs font-bold tracking-[.12em] text-blue-700 uppercase">
            <ShieldCheck size={14} /> Centralized Main Administrator Control
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-[#14213d]">Admin Dashboard</h1>
          <p className="mt-1 text-sm text-muted">
            Live database metrics across all clients, patients, hardware units, schedules, and emergency alerts.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button} onClick={() => void load(true)} disabled={refreshing}>
            <RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} /> Refresh
          </button>
          <button type="button" className={button} onClick={() => onNavigate('Client Management')}>+ Client</button>
          <button type="button" className={primary} onClick={() => onNavigate('Patient Management')}>+ Patient</button>
        </div>
      </div>

      {/* 8 Summary KPI Cards */}
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        {kpiCards.map((item) => {
          const Icon = item.icon
          return (
            <button
              key={item.label}
              type="button"
              onClick={() => onNavigate(item.nav)}
              className={`${card} flex items-center gap-3.5 p-4 text-left transition hover:-translate-y-0.5 hover:border-blue-200`}
            >
              <span className={`grid size-11 shrink-0 place-items-center rounded-xl ${item.tone}`}>
                <Icon size={20} />
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-muted">{item.label}</p>
                <p className="text-2xl leading-tight font-extrabold text-ink">{item.value}</p>
                <p className="truncate text-[11px] font-medium text-slate-400">{item.sub}</p>
              </div>
            </button>
          )
        })}
      </div>

      {/* Website Inquiries Summary */}
      <section className={`${card} flex flex-wrap items-center justify-between gap-4 px-5 py-4`}>
        <div className="flex items-center gap-3.5">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-blue-50 text-brand">
            <Inbox size={20} />
          </span>
          <div>
            <p className="text-sm font-bold text-ink">Public Website Inquiries</p>
            <p className="text-xs text-muted">
              <strong className="text-ink">{data.inquiries?.total ?? 0}</strong> total ·{' '}
              <strong className="text-blue-700">{data.inquiries?.unreadCount ?? 0}</strong> new/unread ·{' '}
              <strong className="text-amber-700">{data.inquiries?.inProgressCount ?? 0}</strong> in progress ·{' '}
              <strong className="text-emerald-700">{data.inquiries?.resolvedCount ?? 0}</strong> resolved
            </p>
          </div>
        </div>
        <button type="button" className={button} onClick={() => onNavigate('Inquiries')}>
          Open Inquiries
          {(data.inquiries?.unreadCount ?? 0) > 0 && (
            <span className="rounded-full bg-blue-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
              {data.inquiries!.unreadCount}
            </span>
          )}
        </button>
      </section>

      {/* Charts Row 1 */}
      <div className="grid gap-4 lg:grid-cols-3">
        <section className={`${card} p-5 lg:col-span-2`}>
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-bold text-ink">Daily Medicine Collection Statistics</h2>
              <p className="text-xs text-muted">Last {days} days · Real dispensing cycle records (hover bars for breakdown)</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-line bg-slate-50 p-0.5 text-xs font-semibold">
                {([7, 14, 30] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDays(d)}
                    className={`rounded-md px-2.5 py-1 transition ${days === d ? 'bg-white text-brand shadow-xs' : 'text-muted hover:text-ink'}`}
                  >
                    {d}d
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="mb-3 flex flex-wrap gap-3 text-xs font-medium text-muted">
            <span className="flex items-center gap-1.5"><i className="size-2.5 rounded bg-emerald-500" />On-Time</span>
            <span className="flex items-center gap-1.5"><i className="size-2.5 rounded bg-amber-400" />Late</span>
            <span className="flex items-center gap-1.5"><i className="size-2.5 rounded bg-red-500" />Missed</span>
            <span className="flex items-center gap-1.5"><i className="size-2.5 rounded bg-sky-400" />Pending</span>
          </div>

          <div className="overflow-x-auto pb-1">
            <div
              className="grid h-48 min-w-[420px] items-end gap-1.5 border-t border-line pt-4"
              style={{ gridTemplateColumns: `repeat(${charts.dailyCollections.length}, minmax(0, 1fr))` }}
            >
              {charts.dailyCollections.map((day, idx) => {
                const total = day.onTime + day.late + day.missed + day.pending
                const showLabel = days <= 14 || idx % 3 === 0 || idx === charts.dailyCollections.length - 1
                const isHover = hoveredIdx === idx
                return (
                  <div
                    key={day.date}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    className="relative flex h-full flex-col items-center justify-end gap-1.5"
                  >
                    {isHover && (
                      <div className="pointer-events-none absolute -top-2 z-20 w-36 -translate-y-full rounded-lg border border-slate-200 bg-[#0f1f3d] p-2 text-[11px] text-white shadow-lg">
                        <p className="mb-1 font-bold text-blue-200">{day.date}</p>
                        <p className="flex justify-between"><span>On-Time</span><strong>{day.onTime}</strong></p>
                        <p className="flex justify-between"><span>Late</span><strong>{day.late}</strong></p>
                        <p className="flex justify-between"><span>Missed</span><strong>{day.missed}</strong></p>
                        <p className="flex justify-between"><span>Pending</span><strong>{day.pending}</strong></p>
                      </div>
                    )}
                    <span className="text-[11px] font-bold text-ink">{days <= 14 || total > 0 ? total : ''}</span>
                    <div className={`flex h-32 w-full max-w-12 flex-col justify-end overflow-hidden rounded-t bg-slate-100 transition ${isHover ? 'ring-2 ring-brand/40' : ''}`}>
                      <div className="bg-sky-400" style={{ height: `${(day.pending / maxDaily) * 100}%` }} />
                      <div className="bg-red-500" style={{ height: `${(day.missed / maxDaily) * 100}%` }} />
                      <div className="bg-amber-400" style={{ height: `${(day.late / maxDaily) * 100}%` }} />
                      <div className="bg-emerald-500" style={{ height: `${(day.onTime / maxDaily) * 100}%` }} />
                    </div>
                    <span className="h-4 whitespace-nowrap text-[10px] font-semibold text-muted">{showLabel ? day.label : ''}</span>
                  </div>
                )
              })}
            </div>
          </div>
        </section>

        <section className={`${card} p-5`}>
          <h2 className="font-bold text-ink">Patient Adherence &amp; Missed Dose Analysis</h2>
          <p className="text-xs text-muted">Physical pouch collection rate (not verified ingestion)</p>
          <div className="mt-5 flex items-baseline gap-2">
            <span className="text-4xl font-extrabold text-[#14213d]">{kpis.adherenceRate}%</span>
            <span className="text-xs font-semibold text-muted">collection rate</span>
          </div>
          <div className="mt-4 space-y-3">
            {[
              { label: 'Collected On Time', count: kpis.onTimeTotal, color: 'bg-emerald-500' },
              { label: 'Collected Late (Grace Window)', count: kpis.lateTotal, color: 'bg-amber-400' },
              { label: 'Missed (Emergency Alerted)', count: kpis.missedTotal, color: 'bg-red-500' },
            ].map((row) => (
              <div key={row.label}>
                <div className="mb-1 flex justify-between text-xs font-semibold">
                  <span className="text-muted">{row.label}</span>
                  <span className="text-ink">{row.count}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                  <div className={`h-full rounded-full ${row.color}`} style={{ width: `${(row.count / totalDist) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
          <p className="mt-4 rounded-lg bg-slate-50 p-2.5 text-xs text-muted">
            Separate device errors logged: <strong className="text-ink">{kpis.deviceErrors}</strong>
          </p>
        </section>
      </div>

      {/* Charts Row 2 */}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className={`${card} overflow-hidden`}>
          <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
            <div>
              <h2 className="font-bold text-ink">Client-wise Patient Monitoring</h2>
              <p className="text-xs text-muted">Assigned patients, collections, missed doses, and open alerts</p>
            </div>
            <button type="button" className="text-xs font-semibold text-brand hover:underline" onClick={() => onNavigate('Client Management')}>Manage</button>
          </div>
          {charts.clientBreakdown.length === 0 ? (
            <p className="p-6 text-sm text-muted">No clients registered yet. Create a client in Client Management.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs text-muted uppercase">
                  <tr>
                    <th className="px-4 py-2.5">Client</th>
                    <th className="px-4 py-2.5">Patients</th>
                    <th className="px-4 py-2.5">Collected</th>
                    <th className="px-4 py-2.5">Missed</th>
                    <th className="px-4 py-2.5">Alerts</th>
                    <th className="px-4 py-2.5 text-right">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {charts.clientBreakdown.map((c) => (
                    <tr key={c.id} className="border-t border-line hover:bg-slate-50/60">
                      <td className="px-4 py-2.5">
                        <p className="font-semibold text-ink">{c.client_name}</p>
                        <p className="font-mono text-[11px] text-muted">{c.id}</p>
                      </td>
                      <td className="px-4 py-2.5 font-semibold">{c.patients}</td>
                      <td className="px-4 py-2.5 font-semibold text-emerald-700">{c.collected}</td>
                      <td className="px-4 py-2.5 font-semibold text-red-700">{c.missed}</td>
                      <td className="px-4 py-2.5">
                        {c.active_alerts > 0 ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-bold text-red-700">
                            {c.active_alerts} open
                          </span>
                        ) : (
                          <span className="text-xs text-muted">0</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => onNavigate('Client Management')}
                          className="inline-flex items-center gap-1 rounded-lg border border-line bg-white px-2.5 py-1 text-xs font-semibold text-ink hover:bg-blue-50 hover:text-brand"
                          title="View client details"
                        >
                          <Eye size={13} /> View
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className={`${card} overflow-hidden`}>
          <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
            <div>
              <h2 className="font-bold text-ink">Hardware Device Status</h2>
              <p className="text-xs text-muted">
                Confirmed online only after communication within 5 min ({kpis.onlineDevices} online)
              </p>
            </div>
            <button type="button" className="text-xs font-semibold text-brand hover:underline" onClick={() => onNavigate('3D Hardware Management')}>Manage</button>
          </div>
          {devicesList.length === 0 ? (
            <p className="p-6 text-sm text-muted">No hardware devices registered yet. Add units in 3D Hardware Management.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-muted uppercase">
                  <tr>
                    <th className="px-4 py-2.5">Device ID</th>
                    <th className="px-4 py-2.5">Patient</th>
                    <th className="px-4 py-2.5">Connection</th>
                    <th className="px-4 py-2.5">Last Comm</th>
                    <th className="px-4 py-2.5">Alarm</th>
                  </tr>
                </thead>
                <tbody>
                  {devicesList.map((dev) => (
                    <tr
                      key={dev.device_id}
                      onClick={() => dev.patient_id && onOpenPatient(dev.patient_id)}
                      className={`border-t border-line ${dev.patient_id ? 'cursor-pointer hover:bg-blue-50/50' : ''}`}
                    >
                      <td className="whitespace-nowrap px-4 py-2.5 font-mono font-bold text-blue-800">{dev.device_id}</td>
                      <td className="px-4 py-2.5 font-medium text-ink">{dev.patient_name || <span className="text-muted">Unassigned</span>}</td>
                      <td className="px-4 py-2.5"><Badge text={dev.effective_status} /></td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-muted">{fmtLastSeen(dev.last_seen)}</td>
                      <td className="px-4 py-2.5">
                        {dev.alarm_active ? (
                          <span className="rounded bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white">ACTIVE</span>
                        ) : (
                          <span className="text-muted">Normal</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Live Alerts & Activity */}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className={`${card} overflow-hidden`}>
          <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
            <h2 className="flex items-center gap-2 font-bold text-ink"><BellRing size={16} className="text-red-600" /> Recent Emergency Alerts</h2>
            <button type="button" className="text-xs font-semibold text-brand hover:underline" onClick={() => onNavigate('Emergency Alerts')}>View all</button>
          </div>
          {recentAlerts.length === 0 ? (
            <p className="p-6 text-sm text-muted">No emergency alerts triggered.</p>
          ) : (
            <div className="divide-y divide-line">
              {recentAlerts.map((a) => (
                <button key={a.id} type="button" onClick={() => onOpenPatient(a.patient_id)} className="flex w-full items-center justify-between gap-3 px-5 py-3 text-left hover:bg-slate-50">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-ink">{a.patient_name} · {a.medicine_name}</p>
                    <p className="truncate text-xs text-muted">{a.client_name || 'Unassigned'} · Scheduled {a.scheduled_time} · {a.device_id || 'No device'}</p>
                  </div>
                  <Badge text={a.alert_status} />
                </button>
              ))}
            </div>
          )}
        </section>

        <section className={`${card} overflow-hidden`}>
          <div className="border-b border-line px-5 py-3.5">
            <h2 className="flex items-center gap-2 font-bold text-ink"><Activity size={16} className="text-brand" /> Recent System &amp; Patient Activity</h2>
          </div>
          {recentActivity.length === 0 ? (
            <p className="p-6 text-sm text-muted">No activity recorded yet.</p>
          ) : (
            <div className="divide-y divide-line">
              {recentActivity.slice(0, 7).map((act) => (
                <div key={act.id} className="px-5 py-2.5 text-xs">
                  <p className="font-semibold text-ink">{act.patient_name || act.patient_id} · <span className="text-brand">{act.event_type.replaceAll('_', ' ')}</span></p>
                  <p className="mt-0.5 text-muted">{act.event_details}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}

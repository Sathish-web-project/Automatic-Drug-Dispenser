import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, BellRing, Box, CalendarDays, CheckCircle2, Cpu, RefreshCw, Users } from 'lucide-react'
import { api, type ClientDashboardData, type PatientRecord } from '../../api'
import HardwareViewer from '../../HardwareViewer'
import Patient3DViewer from '../../Patient3DViewer'
import type { View } from '../../hardware'
import { Badge, button, card } from '../../ui'

export default function ClientDashboard({
  refreshToken,
  onOpenPatient,
  onNavigate,
}: {
  refreshToken: number
  onOpenPatient: (id: string) => void
  onNavigate: (page: string) => void
}) {
  const [data, setData] = useState<ClientDashboardData | null>(null)
  const [patients, setPatients] = useState<PatientRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [muted, setMuted] = useState(false)
  const [previewView, setPreviewView] = useState<View>('Assembled')
  const [previewPart, setPreviewPart] = useState('HW-015')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [dRes, pRes] = await Promise.all([api.clientDashboard(), api.listPatients()])
      setData(dRes)
      setPatients(pRes.patients)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load, refreshToken])

  if (loading && !data) return <p className="p-8 text-center text-sm text-muted">Loading your assigned monitoring dashboard…</p>
  if (!data) return null

  const { kpis, recentAlerts } = data
  const cards = [
    { label: 'Total Assigned Patients', value: kpis.assignedPatients, icon: Users, tone: 'bg-teal-50 text-teal-700' },
    { label: 'Active Devices', value: kpis.activeDevices, icon: Cpu, tone: 'bg-cyan-50 text-cyan-700' },
    { label: "Today's Scheduled", value: kpis.todayScheduled, icon: CalendarDays, tone: 'bg-blue-50 text-blue-700' },
    { label: 'Collected Medicines', value: kpis.collected, icon: CheckCircle2, tone: 'bg-emerald-50 text-emerald-700' },
    { label: 'Missed Medicines', value: kpis.missed, icon: AlertTriangle, tone: 'bg-red-50 text-red-700' },
    { label: 'Active Emergency Alerts', value: kpis.activeAlerts, icon: BellRing, tone: kpis.activeAlerts > 0 ? 'bg-red-600 text-white' : 'bg-slate-100 text-slate-700' },
  ]

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold tracking-[.12em] text-teal-700 uppercase">Client Care Monitoring Environment</p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-[#11313a]">Welcome, {data.profile.name}</h1>
          <p className="mt-1 text-sm text-muted">Monitor your assigned patients, view live 3D dispenser states, and respond quickly to missed-dose alerts.</p>
        </div>
        <button type="button" className={button} onClick={() => void load()}><RefreshCw size={15} /> Refresh</button>
      </div>

      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((item) => {
          const Icon = item.icon
          return (
            <div key={item.label} className={`${card} flex items-center gap-3.5 p-4`}>
              <span className={`grid size-11 shrink-0 place-items-center rounded-xl ${item.tone}`}><Icon size={20} /></span>
              <div><p className="text-xs font-semibold text-muted">{item.label}</p><p className="text-2xl font-extrabold text-ink">{item.value}</p></div>
            </div>
          )
        })}
      </div>

      <section className={`${card} p-5`}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 font-bold text-ink"><Box size={17} className="text-teal-700" /> 3D Hardware Design</h2>
            <p className="text-xs text-muted">
              {patients[0]
                ? `Live 3D dispenser instance for ${patients[0].patient_name} (${patients[0].device_id || 'Unassigned'})`
                : 'Interactive MediMate 3D automatic dispenser model'}
            </p>
          </div>
          <button type="button" className="text-xs font-semibold text-teal-700 hover:underline" onClick={() => onNavigate('3D Hardware Design')}>
            Open full 3D hardware view →
          </button>
        </div>
        {patients[0] ? (
          <Patient3DViewer
            patientId={patients[0].id}
            patientName={patients[0].patient_name}
            deviceId={patients[0].device_id}
            collectionStatus={patients[0].latestCycle?.collection_status}
            alarmActive={Boolean(patients[0].latestCycle?.alarm_active)}
            countdownSeconds={0}
            overdueSeconds={0}
            muted={muted}
            onToggleMute={() => setMuted((v) => !v)}
          />
        ) : (
          <HardwareViewer compact view={previewView} setView={setPreviewView} selected={previewPart} onSelect={setPreviewPart} hidden={[]} />
        )}
      </section>

      <section className={`${card} p-5`}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-bold text-ink">Assigned Patients Quick Access</h2>
          <button type="button" className="text-xs font-semibold text-teal-700 hover:underline" onClick={() => onNavigate('My Patients')}>View all</button>
        </div>
        {patients.length === 0 ? (
          <p className="text-sm text-muted">No patients have been assigned to your account yet. Contact the MediMate administrator.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {patients.map((p) => (
              <button key={p.id} type="button" onClick={() => onOpenPatient(p.id)} className="rounded-xl border border-line bg-slate-50/70 p-4 text-left transition hover:border-teal-400 hover:bg-teal-50/40">
                <div className="flex items-start justify-between gap-2">
                  <div><p className="font-bold text-ink">{p.patient_name}</p><p className="font-mono text-xs text-muted">{p.id}</p></div>
                  <Badge text={(p.activeAlerts || 0) > 0 ? 'NEW' : p.connection_status || 'Offline'} />
                </div>
                <p className="mt-2 text-xs text-muted">Device: <strong className="font-mono text-ink">{p.device_id || 'Unassigned'}</strong></p>
                <p className="mt-1 text-xs text-muted">Next Dose: <strong className="text-teal-800">{p.nextSchedule ? `${p.nextSchedule.scheduled_time} (${p.nextSchedule.medicine_name})` : 'None scheduled'}</strong></p>
                {p.caregiver_required && p.assigned_caregiver && (
                  <p className="mt-1.5 border-t border-line pt-1.5 text-xs text-teal-800">
                    Caregiver: <strong>{p.assigned_caregiver.fullName}</strong> · {p.assigned_caregiver.mobileNumber}
                  </p>
                )}
              </button>
            ))}
          </div>
        )}
      </section>

      {recentAlerts.length > 0 && (
        <section className={`${card} overflow-hidden`}>
          <div className="flex items-center justify-between border-b border-line px-5 py-3">
            <h2 className="flex items-center gap-2 text-sm font-bold text-red-700"><BellRing size={16} /> Recent Missed Dose Alerts</h2>
            <button type="button" className="text-xs font-semibold text-teal-700 hover:underline" onClick={() => onNavigate('Missed Dose Alerts')}>Respond</button>
          </div>
          <div className="divide-y divide-line">
            {recentAlerts.slice(0, 5).map((a) => (
              <button key={a.id} type="button" onClick={() => onOpenPatient(a.patient_id)} className="flex w-full items-center justify-between gap-3 px-5 py-3 text-left hover:bg-red-50/40">
                <div><p className="text-sm font-bold text-ink">{a.patient_name} · {a.medicine_name}</p><p className="text-xs text-muted">Scheduled {a.scheduled_time} · {new Date(a.alert_triggered_at).toLocaleString('en-IN')}</p></div>
                <Badge text={a.alert_status} />
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

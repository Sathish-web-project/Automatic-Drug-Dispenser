import { useCallback, useEffect, useState } from 'react'
import { Box, Cpu, HeartHandshake, Mail, Phone, RefreshCw, Users } from 'lucide-react'
import { api, type PatientRecord } from '../../api'
import { Badge, button, card } from '../../ui'

export default function MyPatientsPage({
  refreshToken,
  onOpenPatient,
}: {
  refreshToken: number
  onOpenPatient: (id: string) => void
}) {
  const [patients, setPatients] = useState<PatientRecord[]>([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await api.listPatients()
      setPatients(res.patients)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load, refreshToken])

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold tracking-[.12em] text-teal-700 uppercase">Client View · Read-Only Assignments</p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-[#11313a]">My Patients</h1>
          <p className="mt-1 text-sm text-muted">Select any patient card to open their independent 3D hardware monitoring page. Patient and prescription updates are managed by the Admin.</p>
        </div>
        <button type="button" className={button} onClick={() => void load()}><RefreshCw size={15} /> Refresh</button>
      </div>

      {loading ? (
        <p className="p-8 text-center text-sm text-muted">Loading assigned patients…</p>
      ) : patients.length === 0 ? (
        <div className={`${card} p-10 text-center`}>
          <Users size={28} className="mx-auto mb-2 text-muted" />
          <p className="font-semibold">No patients assigned yet</p>
          <p className="mt-1 text-xs text-muted">Contact the MediMate administrator to assign patients to your account.</p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {patients.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onOpenPatient(p.id)}
              className={`${card} flex flex-col gap-3 p-5 text-left hover:border-teal-400`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-lg font-extrabold text-ink">{p.patient_name}</h2>
                  <p className="font-mono text-xs font-bold text-teal-700">{p.id}</p>
                </div>
                {(p.activeAlerts || 0) > 0 ? <Badge text="NEW" /> : <Badge text={p.connection_status || 'Offline'} />}
              </div>

              <dl className="grid gap-1.5 border-t border-line pt-3 text-xs">
                <div className="flex justify-between"><dt className="text-muted">Device ID</dt><dd className="flex items-center gap-1 font-mono font-bold text-ink"><Cpu size={12} />{p.device_id || 'Unassigned'}</dd></div>
                <div className="flex justify-between"><dt className="text-muted">Today's Medicine Status</dt><dd><Badge text={p.latestCycle?.collection_status || 'SCHEDULED'} /></dd></div>
                <div className="flex justify-between"><dt className="text-muted">Next Medicine Time</dt><dd className="font-semibold text-teal-800">{p.nextSchedule ? `${p.nextSchedule.scheduled_time}` : '—'}</dd></div>
                <div className="flex justify-between"><dt className="text-muted">Emergency Alerts</dt><dd className={`font-bold ${(p.activeAlerts || 0) > 0 ? 'text-red-700' : 'text-emerald-700'}`}>{p.activeAlerts || 0} active</dd></div>
              </dl>

              {p.caregiver_required && p.assigned_caregiver && (
                <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-3 text-xs">
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 font-bold tracking-wider text-teal-800 uppercase">
                      <HeartHandshake size={12} /> Assigned Caregiver
                    </span>
                    <span className="rounded-full border border-teal-200 bg-white px-2 py-0.5 text-[10px] font-bold text-teal-800">
                      Assigned
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    {p.assigned_caregiver.profileImage ? (
                      <img
                        src={p.assigned_caregiver.profileImage}
                        alt={p.assigned_caregiver.fullName}
                        className="size-9 shrink-0 rounded-full border border-teal-200 object-cover"
                      />
                    ) : (
                      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-teal-100 text-xs font-bold text-teal-800">
                        {p.assigned_caregiver.fullName.split(/\s+/).slice(0, 2).map((s) => s[0]?.toUpperCase() || '').join('')}
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="truncate font-bold text-ink">{p.assigned_caregiver.fullName}</p>
                      {p.assigned_caregiver.specialization && (
                        <p className="truncate text-[11px] font-medium text-teal-700">{p.assigned_caregiver.specialization}</p>
                      )}
                      <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-muted">
                        <Mail size={10} /> {p.assigned_caregiver.email}
                      </p>
                      <p className="flex items-center gap-1 truncate text-[11px] text-muted">
                        <Phone size={10} /> {p.assigned_caregiver.mobileNumber}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              <span className="mt-1 inline-flex items-center justify-center gap-2 rounded-lg bg-teal-600 px-3 py-2 text-xs font-bold text-white">
                <Box size={14} /> Open 3D Patient Monitoring
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

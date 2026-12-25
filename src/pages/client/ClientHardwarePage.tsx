import { useCallback, useEffect, useState } from 'react'
import { Activity, Box, Cpu, RefreshCw, ShieldCheck } from 'lucide-react'
import { api, type PatientRecord } from '../../api'
import HardwareViewer from '../../HardwareViewer'
import Patient3DViewer from '../../Patient3DViewer'
import type { View } from '../../hardware'
import { Badge, button, card, primary } from '../../ui'

export default function ClientHardwarePage({
  refreshToken,
  onOpenPatient,
}: {
  refreshToken: number
  onOpenPatient: (id: string) => void
}) {
  const [patients, setPatients] = useState<PatientRecord[]>([])
  const [selectedPatientId, setSelectedPatientId] = useState<string>('')
  const [viewMode, setViewMode] = useState<'patient' | 'explorer'>('patient')
  const [archView, setArchView] = useState<View>('Assembled')
  const [archPart, setArchPart] = useState('HW-015')
  const [loading, setLoading] = useState(true)
  const [muted, setMuted] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await api.listPatients()
      setPatients(res.patients)
      if (!selectedPatientId && res.patients[0]) {
        setSelectedPatientId(res.patients[0].id)
      }
    } finally {
      setLoading(false)
    }
  }, [selectedPatientId])

  useEffect(() => {
    void load()
  }, [load, refreshToken])

  const selectedPatient = patients.find((p) => p.id === selectedPatientId) ?? patients[0] ?? null
  const showExplorer = viewMode === 'explorer' || !selectedPatient

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-bold tracking-[.12em] text-teal-700 uppercase">
            <Cpu size={14} /> Client Read-Only · Dedicated 3D Dispenser Units
          </p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-[#11313a]">3D Hardware Design</h1>
          <p className="mt-1 text-sm text-muted">
            Inspect the interactive 3D MediMate automatic dispenser assigned to your patients. Hardware assignments and configurations are managed by the Admin.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {selectedPatient && (
            <>
              <button type="button" className={viewMode === 'patient' ? primary : button} onClick={() => setViewMode('patient')}>
                <Activity size={15} /> Live Patient Unit
              </button>
              <button type="button" className={viewMode === 'explorer' ? primary : button} onClick={() => setViewMode('explorer')}>
                <Box size={15} /> Interactive Showcase
              </button>
            </>
          )}
          <button type="button" className={button} onClick={() => void load()}>
            <RefreshCw size={15} /> Refresh
          </button>
        </div>
      </div>

      {loading ? (
        <div className={`${card} p-10 text-center text-sm text-muted`}>Loading your assigned 3D hardware units…</div>
      ) : (
        <>
          {patients.length > 0 && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {patients.map((p) => {
                const active = selectedPatient?.id === p.id && viewMode === 'patient'
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setSelectedPatientId(p.id)
                      setViewMode('patient')
                    }}
                    className={`${card} flex flex-col gap-2 p-4 text-left transition ${
                      active ? 'border-teal-500 bg-teal-50/40 ring-2 ring-teal-200' : 'hover:border-teal-300'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-bold text-ink">{p.patient_name}</p>
                        <p className="font-mono text-xs text-teal-700">{p.id}</p>
                      </div>
                      <Badge text={p.connection_status || 'Offline'} />
                    </div>
                    <div className="flex items-center justify-between border-t border-line pt-2 text-xs">
                      <span className="font-mono font-bold text-ink">{p.device_id || 'Unassigned'}</span>
                      <span className="font-semibold text-muted">{p.hardware_status || 'Idle'}</span>
                    </div>
                  </button>
                )
              })}
            </div>
          )}

          {!showExplorer && selectedPatient ? (
            <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
              <Patient3DViewer
                patientId={selectedPatient.id}
                patientName={selectedPatient.patient_name}
                deviceId={selectedPatient.device_id}
                collectionStatus={selectedPatient.latestCycle?.collection_status}
                alarmActive={Boolean(selectedPatient.latestCycle?.alarm_active)}
                countdownSeconds={0}
                overdueSeconds={0}
                muted={muted}
                onToggleMute={() => setMuted((v) => !v)}
              />
              <aside className="space-y-4">
                <section className={`${card} p-5`}>
                  <h2 className="text-xs font-bold tracking-wider text-muted uppercase">Assigned Hardware Unit</h2>
                  <p className="mt-2 text-xl font-extrabold text-ink">{selectedPatient.device_id || 'Unassigned'}</p>
                  <p className="text-xs text-muted">Linked to {selectedPatient.patient_name} ({selectedPatient.id})</p>
                  <dl className="mt-4 space-y-2.5 border-t border-line pt-3 text-xs">
                    <div className="flex justify-between"><dt className="text-muted">Connection</dt><dd><Badge text={selectedPatient.connection_status || 'Offline'} /></dd></div>
                    <div className="flex justify-between"><dt className="text-muted">Hardware State</dt><dd className="font-semibold text-ink">{selectedPatient.hardware_status || 'Idle'}</dd></div>
                    <div className="flex justify-between"><dt className="text-muted">Next Dose</dt><dd className="font-semibold text-teal-800">{selectedPatient.nextSchedule ? `${selectedPatient.nextSchedule.scheduled_time}` : '—'}</dd></div>
                    <div className="flex justify-between"><dt className="text-muted">Active Alerts</dt><dd className={`font-bold ${(selectedPatient.activeAlerts || 0) > 0 ? 'text-red-700' : 'text-emerald-700'}`}>{selectedPatient.activeAlerts || 0}</dd></div>
                  </dl>
                  <button type="button" className={`${primary} mt-4 w-full bg-teal-600 hover:bg-teal-700`} onClick={() => onOpenPatient(selectedPatient.id)}>
                    <Activity size={15} /> Open Full Live Monitoring
                  </button>
                </section>
                <section className={`${card} p-4 text-xs leading-relaxed text-muted`}>
                  <p className="flex items-center gap-1.5 font-bold text-ink"><ShieldCheck size={14} className="text-teal-700" /> Independent Unit Isolation</p>
                  <p className="mt-1.5">This 3D hardware instance reflects only <strong>{selectedPatient.patient_name}</strong>&apos;s assigned dispenser. Events on other patients&apos; devices never affect this unit.</p>
                </section>
              </aside>
            </div>
          ) : (
            <div className="space-y-3">
              {!selectedPatient && (
                <p className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-semibold text-blue-900">
                  No patient hardware unit is assigned to your account yet. Showing the interactive MediMate 3D dispenser design preview.
                </p>
              )}
              <HardwareViewer
                view={archView}
                setView={setArchView}
                selected={archPart}
                onSelect={setArchPart}
                hidden={[]}
              />
            </div>
          )}
        </>
      )}
    </div>
  )
}

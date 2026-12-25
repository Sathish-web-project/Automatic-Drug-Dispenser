import { useEffect, useState } from 'react'
import { AlertTriangle, BellRing, CheckCircle2, Clock, Mail, MessageSquare, PackageCheck } from 'lucide-react'
import { Badge, button, card } from './ui'
import { formatISTTime } from './utils/istTime'

type PouchRecord = {
  id: string
  patientName: string
  medicineName: string
  dispensedAt: number
  deadlineAt: number
  status: 'Waiting for Collection' | 'Collected' | 'Overdue' | 'Alert Sent' | 'Manually Reviewed'
  alarmActive: boolean
  smsStatus: string
  emailStatus: string
}

export default function PouchMonitoring() {
  const [limitMinutes, setLimitMinutes] = useState(5)
  const [now, setNow] = useState(() => Date.now())
  const [pouches, setPouches] = useState<PouchRecord[]>(() => {
    const base = Date.now()
    return [
      {
        id: 'PCH-1042',
        patientName: 'Eleanor Vance',
        medicineName: 'Amoxicillin 500mg',
        dispensedAt: base - 65_000,
        deadlineAt: base + 235_000,
        status: 'Waiting for Collection',
        alarmActive: false,
        smsStatus: 'Not Sent',
        emailStatus: 'Not Sent',
      },
      {
        id: 'PCH-1041',
        patientName: 'Arthur Pendelton',
        medicineName: 'Metformin 500mg',
        dispensedAt: base - 420_000,
        deadlineAt: base - 120_000,
        status: 'Alert Sent',
        alarmActive: true,
        smsStatus: 'Sent (Sim)',
        emailStatus: 'Sent (Sim)',
      },
    ]
  })

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  const formatRemaining = (p: PouchRecord) => {
    if (p.status === 'Collected') return '00:00'
    const diff = Math.max(0, Math.floor((p.deadlineAt - now) / 1000))
    const mm = String(Math.floor(diff / 60)).padStart(2, '0')
    const ss = String(diff % 60).padStart(2, '0')
    return `${mm}:${ss}`
  }

  const confirmCollection = (id: string) => {
    setPouches((old) =>
      old.map((p) => (p.id === id ? { ...p, status: 'Collected', alarmActive: false } : p))
    )
  }

  const acknowledgeAlarm = (id: string) => {
    // IMPORTANT: Admin acknowledgement records review but NEVER stops the physical alarm until pouch removal is confirmed
    setPouches((old) =>
      old.map((p) => (p.id === id ? { ...p, status: 'Manually Reviewed', smsStatus: 'Ack (Alarm Active)' } : p))
    )
  }

  return (
    <section className={`${card} mt-4 p-4 sm:p-5`}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-ink">
            <PackageCheck size={18} className="text-brand" />
            Medicine Collection Monitoring
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            Hanging pouch sensor tracking, configurable pickup countdown, and overdue emergency alerts · Current IST: <strong className="text-ink">{formatISTTime(now, true)} IST</strong>
          </p>
        </div>
        <label className="flex items-center gap-2 text-xs font-semibold text-muted">
          Pickup Limit (min):
          <input
            type="number"
            min={1}
            max={60}
            value={limitMinutes}
            onChange={(e) => setLimitMinutes(Math.max(1, Number(e.target.value)))}
            placeholder="Enter your pickup limit"
            className="w-20 rounded-md border border-line px-2 py-1 text-sm font-bold text-ink"
          />
        </label>
      </div>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs text-muted uppercase">
            <tr>
              <th className="px-3 py-2.5">Patient</th>
              <th className="px-3 py-2.5">Medicine</th>
              <th className="px-3 py-2.5">Remaining</th>
              <th className="px-3 py-2.5">Collection Status</th>
              <th className="px-3 py-2.5">Alarm</th>
              <th className="px-3 py-2.5">Notifications</th>
              <th className="px-3 py-2.5">Actions</th>
            </tr>
          </thead>
          <tbody>
            {pouches.map((p) => (
              <tr key={p.id} className="border-t border-line">
                <td className="px-3 py-2.5 font-semibold">{p.patientName}</td>
                <td className="px-3 py-2.5">{p.medicineName}</td>
                <td className="px-3 py-2.5 font-mono font-bold">
                  <span className="inline-flex items-center gap-1">
                    <Clock size={14} className="text-brand" />
                    {formatRemaining(p)}
                  </span>
                </td>
                <td className="px-3 py-2.5">
                  <Badge text={p.status === 'Alert Sent' ? 'Overdue' : p.status === 'Collected' ? 'Collected' : 'Pending'} />
                </td>
                <td className="px-3 py-2.5">
                  {p.alarmActive ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-1 text-xs font-bold text-red-700">
                      <BellRing size={13} /> Active
                    </span>
                  ) : (
                    <span className="text-xs text-muted">Inactive</span>
                  )}
                </td>
                <td className="px-3 py-2.5 text-xs text-muted">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1"><MessageSquare size={12} /> {p.smsStatus}</span>
                    <span className="inline-flex items-center gap-1"><Mail size={12} /> {p.emailStatus}</span>
                  </div>
                </td>
                <td className="px-3 py-2.5">
                  <div className="flex flex-wrap gap-1.5">
                    {p.status !== 'Collected' && (
                      <button type="button" onClick={() => confirmCollection(p.id)} className={button}>
                        <CheckCircle2 size={14} className="text-emerald-600" />
                        Confirm Sensor
                      </button>
                    )}
                    {p.alarmActive && (
                      <button type="button" onClick={() => acknowledgeAlarm(p.id)} className={button}>
                        <AlertTriangle size={14} className="text-amber-600" />
                        Acknowledge
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-muted">
        Safety Notice: Sensor collection confirmation only verifies that the hanging pouch was removed; it does not mark medication as consumed.
      </p>
    </section>
  )
}

import { useState } from 'react'
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Clock,
  Cpu,
  Loader2,
  PackageCheck,
  Radio,
  RotateCcw,
  WifiOff,
  Zap,
} from 'lucide-react'
import type { AutoTriggerStatus, DispensingCycle, NextUpcomingSchedule, PatientRecord } from '../api'
import { button, card, primary } from '../ui'

const TWO_MIN_SEC = 120
const GRACE_SEC = 10

export type LiveStage = 'READY' | 'WAITING' | 'ALERT' | 'EMERGENCY' | 'COLLECTED' | 'CANCELLED'

function fmtHHMMSS(seconds: number) {
  const s = Math.max(0, Math.floor(seconds))
  const hh = Math.floor(s / 3600)
  const mm = Math.floor((s % 3600) / 60)
  const ss = s % 60
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`
}

function fmt12h(hhmm: string) {
  const [hStr, mStr] = hhmm.split(':')
  const h = Number(hStr)
  const m = Number(mStr)
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm
  const period = h >= 12 ? 'PM' : 'AM'
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`
}

function fmtTime(iso?: string | null) {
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

function fmtMMSS(seconds: number) {
  const s = Math.max(0, Math.floor(seconds))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

export default function DispenseCyclePanel({
  patient,
  cycle,
  nextSchedule,
  nextCountdownSeconds,
  overdueTriggerSeconds = 0,
  lastTriggerStatus,
  liveStage,
  isAdmin,
  busy,
  twoMinRemaining,
  graceRemaining,
  overdueSeconds,
  onTriggerDispense,
  onSimulateSensorRemoval,
  onCancelCycle,
  onOpenAlerts,
  openAlertCount,
}: {
  patient: PatientRecord
  cycle: DispensingCycle | null
  nextSchedule?: NextUpcomingSchedule | null
  nextCountdownSeconds?: number | null
  overdueTriggerSeconds?: number
  lastTriggerStatus?: AutoTriggerStatus | null
  liveStage: LiveStage
  isAdmin: boolean
  busy: boolean
  twoMinRemaining: number
  graceRemaining: number
  overdueSeconds: number
  onTriggerDispense: () => void
  onSimulateSensorRemoval: () => void
  onCancelCycle: () => void
  onOpenAlerts: () => void
  openAlertCount: number
}) {
  const [confirmCancel, setConfirmCancel] = useState(false)

  const isWaiting = liveStage === 'WAITING'
  const isAlert = liveStage === 'ALERT'
  const isAlarm = liveStage === 'EMERGENCY'
  const isCollected = liveStage === 'COLLECTED'
  const isCycleActive = isWaiting || isAlert || isAlarm

  const isHardwareOnline = patient.connection_status === 'Online'
  const isSensorOffline = patient.connection_status === 'Offline' || !patient.connection_status
  const allowDevSimulation = !isHardwareOnline

  const hasTriggerFailure =
    liveStage === 'READY' &&
    ((lastTriggerStatus && (lastTriggerStatus.status === 'TRIGGER_FAILED' || lastTriggerStatus.status === 'BLOCKED_BY_ACTIVE_CYCLE')) ||
      (nextSchedule && nextCountdownSeconds === 0 && overdueTriggerSeconds >= 10))
  const isTriggeringNow =
    liveStage === 'READY' && Boolean(nextSchedule) && nextCountdownSeconds === 0 && overdueTriggerSeconds < 10 && !hasTriggerFailure

  const stageMeta = isAlarm
    ? {
        label: 'Emergency Alarm Active',
        pill: 'bg-red-600 text-white',
        ring: 'border-red-400 bg-red-50/30',
      }
    : isAlert
      ? {
          label: 'Patient Alert Active',
          pill: 'bg-orange-500 text-white',
          ring: 'border-orange-300 bg-orange-50/30',
        }
      : isWaiting
        ? {
            label: isHardwareOnline ? 'Waiting for Collection' : 'Simulation · Waiting for Collection',
            pill: 'bg-blue-600 text-white',
            ring: 'border-blue-300 bg-blue-50/20',
          }
        : isCollected
          ? {
              label: 'Medicine Collected Successfully',
              pill: 'bg-emerald-600 text-white',
              ring: 'border-emerald-300 bg-emerald-50/20',
            }
          : hasTriggerFailure
            ? {
                label: 'Trigger Failed',
                pill: 'bg-red-600 text-white',
                ring: 'border-red-300 bg-red-50/20',
              }
            : isTriggeringNow
              ? {
                  label: 'Triggering…',
                  pill: 'bg-blue-600 text-white',
                  ring: 'border-blue-300 bg-blue-50/20',
                }
              : {
                  label: 'Device Ready',
                  pill: 'bg-[#EFF6FF] text-[#2563EB]',
                  ring: 'border-line',
                }

  const twoMinPct = Math.min(100, Math.max(0, (twoMinRemaining / TWO_MIN_SEC) * 100))
  const gracePct = Math.min(100, Math.max(0, (graceRemaining / GRACE_SEC) * 100))

  const steps = [
    { idx: 1, name: '2m Wait', active: isWaiting, done: isAlert || isAlarm || isCollected },
    { idx: 2, name: '10s Alert', active: isAlert, done: isAlarm || isCollected },
    { idx: 3, name: 'Alarm', active: isAlarm, done: false },
    { idx: 4, name: 'Collected', active: isCollected, done: isCollected },
  ]

  return (
    <section className={`${card} p-4 transition-all duration-300 ${stageMeta.ring}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xs font-bold tracking-wider text-muted uppercase">Live Dispensing Status</h2>
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors ${stageMeta.pill}`}>
          <span className={`size-1.5 rounded-full bg-current ${isCycleActive ? 'animate-ping' : ''}`} />
          {stageMeta.label}
        </span>
      </div>

      {/* 4-Stage Visual Progress Indicator */}
      <div className="mt-3 grid grid-cols-4 gap-1.5" aria-label="Dispensing stage progress">
        {steps.map((s) => (
          <div key={s.name} className="text-center">
            <div
              className={`h-1.5 rounded-full transition-all duration-300 ${
                s.active && s.idx === 3
                  ? 'bg-red-600'
                  : s.active && s.idx === 2
                    ? 'bg-orange-500'
                    : s.active && s.idx === 1
                      ? 'bg-blue-600'
                      : s.done
                        ? 'bg-emerald-500'
                        : 'bg-slate-200'
              }`}
            />
            <span
              className={`mt-1 block text-[10px] font-semibold ${
                s.active && s.idx === 3
                  ? 'text-red-700'
                  : s.active && s.idx === 2
                    ? 'text-orange-700'
                    : s.active && s.idx === 1
                      ? 'text-blue-700'
                      : s.done
                        ? 'text-emerald-700'
                        : 'text-muted'
              }`}
            >
              {s.name}
            </span>
          </div>
        ))}
      </div>

      {/* Hardware Sensor Status */}
      <div
        className={`mt-3 flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
          isHardwareOnline
            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
            : 'border-amber-200 bg-amber-50 text-amber-900'
        }`}
      >
        <span className="flex items-center gap-1.5">
          {isHardwareOnline ? <Radio size={13} className="text-emerald-600" /> : <Cpu size={13} className="text-amber-700" />}
          {isHardwareOnline ? 'Connected · Physical Sensor' : patient.connection_status === 'Offline' ? 'Disconnected' : 'Simulated · Dev Mode'}
        </span>
        <span className="font-mono text-[10px]">{patient.device_id || 'No Unit'}</span>
      </div>

      {/* Sensor Disconnection Warning during active or emergency stage */}
      {isCycleActive && isSensorOffline && (
        <div role="alert" className="mt-2.5 flex items-start gap-2 rounded-lg border border-orange-300 bg-orange-50 px-2.5 py-2 text-[11px] font-semibold text-orange-900">
          <WifiOff size={14} className="mt-0.5 shrink-0 text-orange-700" />
          <span>Sensor disconnected. Pouch removal cannot be confirmed automatically — alarm stays active until verified.</span>
        </div>
      )}

      {/* Active Cycle Details */}
      <div className="mt-3 space-y-3">
        {liveStage === 'READY' || !cycle ? (
          <div className="space-y-2.5">
            {lastTriggerStatus && (lastTriggerStatus.status === 'TRIGGER_FAILED' || lastTriggerStatus.status === 'BLOCKED_BY_ACTIVE_CYCLE') && (
              <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-left text-xs text-red-900">
                <p className="flex items-center gap-1.5 font-extrabold text-red-800">
                  <AlertTriangle size={14} className="shrink-0" /> AUTOMATIC TRIGGER FAILED
                </p>
                <p className="mt-1 font-medium">
                  {lastTriggerStatus.medicineName} ({fmt12h(lastTriggerStatus.scheduledTime)} IST): {lastTriggerStatus.reason}
                </p>
              </div>
            )}

            <div className="rounded-xl border border-blue-100 bg-[#EFF6FF]/60 p-4 text-center">
              {nextSchedule ? (
                <>
                  <p className="text-[10px] font-extrabold tracking-[.14em] text-[#2563EB] uppercase">
                    {nextCountdownSeconds !== null && nextCountdownSeconds !== undefined && nextCountdownSeconds <= 0
                      ? overdueTriggerSeconds >= 10
                        ? 'Automatic Trigger Timed Out'
                        : 'Automatic Trigger Initiated'
                      : 'Next Scheduled Dose'}
                  </p>
                  <p className="mt-1.5 text-base font-extrabold text-[#1E293B]">{nextSchedule.medicine_name}</p>
                  <p className="text-xs font-medium text-[#64748B]">
                    Scheduled Time: <strong className="text-[#1E293B]">{fmt12h(nextSchedule.scheduled_time)} IST</strong>
                  </p>
                  {nextSchedule.prescribed_dosage && (
                    <p className="mt-0.5 text-[11px] text-[#64748B]">
                      {nextSchedule.prescribed_dosage} · Slot {nextSchedule.compartment}
                    </p>
                  )}
                  {nextCountdownSeconds !== null && nextCountdownSeconds !== undefined && (
                    <div className="mt-3 rounded-xl border border-blue-200/80 bg-white px-3 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                      <p className="text-[10px] font-bold tracking-wider text-[#64748B] uppercase">
                        {nextCountdownSeconds <= 0
                          ? overdueTriggerSeconds >= 10
                            ? 'Action Required'
                            : 'Starting Simulation…'
                          : 'Countdown'}
                      </p>
                      <p className="mt-0.5 font-mono text-3xl font-extrabold tracking-tight text-[#2563EB]">
                        {nextCountdownSeconds <= 0 ? (
                          overdueTriggerSeconds >= 10 ? (
                            <span className="inline-flex items-center gap-1.5 text-sm font-bold text-red-700">
                              <AlertTriangle size={16} /> Not started — check active alarm
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-2 text-lg"><Loader2 size={18} className="animate-spin" /> Starting…</span>
                          )
                        ) : (
                          fmtHHMMSS(nextCountdownSeconds)
                        )}
                      </p>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <Clock size={22} className="mx-auto mb-1.5 text-[#2563EB]" />
                  <p className="text-sm font-extrabold text-[#1E293B]">Device Ready</p>
                  <p className="mt-1 text-xs text-[#64748B]">No upcoming medicines scheduled.</p>
                </>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs">
              <p className="font-bold text-ink">{cycle.medicine_name}</p>
              <p className="mt-0.5 text-muted">
                Scheduled: <strong className="text-ink">{cycle.scheduled_time}</strong> · Dispensed:{' '}
                <strong className="text-ink">{fmtTime(cycle.dispensing_time)}</strong>
              </p>
            </div>

            {/* STAGE 1: 2-Minute Waiting Window */}
            {isWaiting && (
              <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-center transition-all">
                <p className="text-[11px] font-extrabold tracking-wider text-blue-800 uppercase">
                  WAITING FOR PATIENT TO COLLECT MEDICINE
                </p>
                <p className="mt-1 font-mono text-4xl font-extrabold text-blue-700">{fmtMMSS(twoMinRemaining)}</p>
                <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-blue-100">
                  <div className="h-full rounded-full bg-blue-600 transition-all duration-700" style={{ width: `${twoMinPct}%` }} />
                </div>
                <p className="mt-2.5 rounded-lg bg-white/90 px-2.5 py-1.5 text-xs font-semibold text-blue-900">
                  Your medicine pouch is ready. Please collect it.
                </p>
              </div>
            )}

            {/* STAGE 2: 10-Second Patient Alert */}
            {isAlert && (
              <div className="rounded-xl border border-orange-300 bg-orange-50 p-4 text-center transition-all">
                <p className="flex items-center justify-center gap-1.5 text-[11px] font-extrabold tracking-wider text-orange-800 uppercase">
                  <AlertTriangle size={14} className="text-orange-600" /> Patient Alert Active
                </p>
                <p className="mt-1 font-mono text-4xl font-extrabold text-orange-600">{fmtMMSS(graceRemaining)}</p>
                <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-orange-100">
                  <div className="h-full rounded-full bg-orange-500 transition-all duration-500" style={{ width: `${gracePct}%` }} />
                </div>
                <p className="mt-2.5 rounded-lg bg-white/90 px-2.5 py-1.5 text-xs font-bold text-orange-900">
                  REMINDER! Your medicine pouch is still waiting. Please collect it immediately.
                </p>
              </div>
            )}

            {/* STAGE 3: Continuous Emergency Alarm */}
            {isAlarm && (
              <div className="rounded-xl border border-red-500 bg-red-600 p-4 text-center text-white shadow-md">
                <p className="flex items-center justify-center gap-1.5 text-xs font-extrabold tracking-wider uppercase">
                  <BellRing size={15} className="animate-bounce" /> Emergency Alarm Active
                </p>
                <p className="mt-1 font-mono text-3xl font-extrabold">+{fmtMMSS(overdueSeconds)}</p>
                <p className="mt-2 rounded-lg bg-red-700/80 px-2.5 py-1.5 text-xs font-bold text-white">
                  EMERGENCY ALERT! Patient has not collected the medicine pouch.
                </p>
                <p className="mt-1.5 text-[10px] text-red-100">
                  Alarm plays continuously until physical pouch removal is detected.
                </p>
              </div>
            )}

            {/* STAGE 4: Medicine Collected Successfully */}
            {isCollected && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-emerald-900">
                <p className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-800">
                  <CheckCircle2 size={16} className="text-emerald-600" />
                  SUCCESS! Patient has collected the medicine pouch.
                </p>
                <p className="mt-1 text-[11px] font-semibold">
                  Collected at {fmtTime(cycle.actual_collection_time)} IST ({cycle.collection_status === 'COLLECTED_ON_TIME' ? 'On Time' : 'Late'})
                </p>
                <p className="mt-1 text-[10px] opacity-85">
                  Saved permanently to Collection History. Resetting to Device Ready automatically…
                </p>
              </div>
            )}

            {liveStage === 'CANCELLED' && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                Previous dispensing cycle cancelled by administrator. Dispenser is ready.
              </div>
            )}

            {/* Sensor Listening vs Development Simulation */}
            {isCycleActive && (
              allowDevSimulation ? (
                <div className="space-y-1.5 rounded-lg border border-dashed border-amber-300 bg-amber-50/60 p-2.5">
                  <p className="text-[10px] font-bold tracking-wider text-amber-800 uppercase">
                    Dev Simulation (No Physical Hardware)
                  </p>
                  <button
                    type="button"
                    className={`${primary} w-full bg-emerald-600 hover:bg-emerald-700`}
                    disabled={busy}
                    onClick={onSimulateSensorRemoval}
                  >
                    <PackageCheck size={16} /> Simulate Sensor: Pouch Removed
                  </button>
                </div>
              ) : (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2.5 text-center text-xs font-semibold text-emerald-800">
                  <span className="inline-flex items-center gap-1.5">
                    <Loader2 size={13} className="animate-spin" />
                    Listening for physical pouch detection sensor…
                  </span>
                </div>
              )
            )}
          </>
        )}
      </div>

      {/* Admin Workflow Controls */}
      {isAdmin && (
        <div className="mt-4 space-y-2 border-t border-line pt-4">
          <p className="text-[11px] font-bold tracking-wider text-muted uppercase">Admin Workflow Controls</p>
          <button
            type="button"
            className={`${primary} w-full`}
            disabled={busy || isCycleActive}
            onClick={onTriggerDispense}
            title={isCycleActive ? 'Complete or cancel the active dispensing cycle first' : 'Start live 2m + 10s dispensing sequence'}
          >
            {busy ? <Loader2 size={15} className="animate-spin" /> : <Zap size={15} />}
            Trigger Dispense (Live 2m + 10s)
          </button>

          {isCycleActive && !confirmCancel && (
            <button
              type="button"
              className={`${button} w-full text-slate-700`}
              disabled={busy}
              onClick={() => setConfirmCancel(true)}
            >
              <RotateCcw size={14} /> Cancel &amp; Reset Active Cycle
            </button>
          )}

          {isCycleActive && confirmCancel && (
            <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs">
              <p className="font-semibold text-amber-900">Confirm authorized reset of active dispensing cycle?</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  className={`${button} flex-1 py-1 text-xs`}
                  onClick={() => setConfirmCancel(false)}
                >
                  Keep Active
                </button>
                <button
                  type="button"
                  className="flex-1 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-700"
                  onClick={() => {
                    setConfirmCancel(false)
                    onCancelCycle()
                  }}
                >
                  Confirm Reset
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {openAlertCount > 0 && (
        <div className="mt-4 border-t border-line pt-3">
          <button
            type="button"
            className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-red-600 px-4 text-sm font-semibold text-white shadow-xs hover:bg-red-700"
            onClick={onOpenAlerts}
          >
            <BellRing size={15} /> Open {openAlertCount} Active Alert{openAlertCount > 1 ? 's' : ''}
          </button>
        </div>
      )}
    </section>
  )
}

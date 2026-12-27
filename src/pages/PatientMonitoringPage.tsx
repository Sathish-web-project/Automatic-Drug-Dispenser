import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Clock,
  Cpu,
  HeartHandshake,
  History,
  Loader2,
  Mail,
  Pencil,
  Phone,
  Pill,
  Plus,
  RefreshCw,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { api, type PatientCaregiverResponse, type PatientMonitoringData, type PatientRecord, type ScheduleRecord } from '../api'
import DatePicker from '../components/calendar/DatePicker'
import { getTodayISTKey } from '../components/calendar/dateUtils'
import DispenseCyclePanel, { type LiveStage } from '../components/DispenseCyclePanel'
import Patient3DViewer from '../Patient3DViewer'
import { Badge, button, card, danger, Field, input, Modal, primary } from '../ui'
import { speakMediMate, stopMediMateVoice, VOICE_PROMPTS } from '../voiceAssistant'
import CustomSelect from '../components/CustomSelect'

// Temporary display duration for "Medicine Collected Successfully" before auto-resetting to READY / IDLE
const SUCCESS_DISPLAY_MS = 12_000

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

export default function PatientMonitoringPage({
  patientId,
  isAdmin,
  refreshToken,
  onSelectPatient,
  onBack,
  onOpenAlerts,
}: {
  patientId: string | null
  isAdmin: boolean
  refreshToken: number
  onSelectPatient: (id: string) => void
  onBack: () => void
  onOpenAlerts: () => void
}) {
  const [patients, setPatients] = useState<PatientRecord[]>([])
  const [data, setData] = useState<PatientMonitoringData | null>(null)
  const [caregiverInfo, setCaregiverInfo] = useState<PatientCaregiverResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const [bottomTab, setBottomTab] = useState<'history' | 'missed' | 'activity' | 'adherence'>('history')
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [muted, setMuted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [noteInput, setNoteInput] = useState('')
  const [savingNote, setSavingNote] = useState(false)
  const [serverOffsetMs, setServerOffsetMs] = useState(0)
  const [schedModal, setSchedModal] = useState<'create' | 'edit' | 'delete' | null>(null)
  const [schedTarget, setSchedTarget] = useState<ScheduleRecord | null>(null)
  const [schedError, setSchedError] = useState('')
  const [patientEditOpen, setPatientEditOpen] = useState(false)
  const [patientEditError, setPatientEditError] = useState('')
  const alarmAudioRef = useRef<HTMLAudioElement | null>(null)

  const loadList = useCallback(async () => {
    try {
      const res = await api.listPatients()
      setPatients(res.patients)
      if (!patientId && res.patients[0]) {
        onSelectPatient(res.patients[0].id)
      }
    } catch {
      // handled below
    }
  }, [patientId, onSelectPatient])

  const loadPatient = useCallback(async () => {
    if (!patientId) {
      setLoading(false)
      return
    }
    setError('')
    try {
      const [res, cgRes] = await Promise.all([
        api.patientMonitoring(patientId),
        api.clientPatientCaregiver(patientId).catch(() => null),
      ])
      setData(res)
      setCaregiverInfo(cgRes)
      if (res.serverTime) {
        setServerOffsetMs(new Date(res.serverTime).getTime() - Date.now())
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load patient monitoring data.')
    } finally {
      setLoading(false)
    }
  }, [patientId])

  useEffect(() => {
    void loadList()
  }, [loadList, refreshToken])

  useEffect(() => {
    setLoading(true)
    void loadPatient()
  }, [loadPatient, refreshToken])

  // Live 1-second timer tick for smooth 02:00 -> 00:00 and 00:10 -> 00:00 countdowns
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  const cycle = data?.activeCycle ?? null
  const dbStatus = cycle?.collection_status
  const syncedNowMs = nowMs + serverOffsetMs
  const deadlineMs = cycle?.collection_deadline ? new Date(cycle.collection_deadline).getTime() : null
  const graceMs = cycle?.grace_deadline ? new Date(cycle.grace_deadline).getTime() : null

  // Timestamp-derived live stage prevents ANY visual freeze at 00:00.
  // CRITICAL: Check `alarm_active === 1` BEFORE `dbStatus === 'MISSED'` so an active emergency alarm
  // is NEVER masked as READY (which previously blocked subsequent scheduled auto-triggers invisibly!).
  const collectedMs = cycle?.actual_collection_time ? new Date(cycle.actual_collection_time).getTime() : null
  let liveStage: LiveStage = 'READY'
  if (cycle) {
    if (cycle.alarm_active === 1) {
      liveStage = 'EMERGENCY'
    } else if (dbStatus === 'COLLECTED_ON_TIME' || dbStatus === 'COLLECTED_LATE') {
      const withinSuccessWindow = collectedMs !== null && !Number.isNaN(collectedMs) && syncedNowMs - collectedMs < SUCCESS_DISPLAY_MS
      liveStage = withinSuccessWindow ? 'COLLECTED' : 'READY'
    } else if (dbStatus === 'CANCELLED_BY_ADMIN' || dbStatus === 'MISSED') {
      liveStage = 'READY'
    } else if (dbStatus === 'WAITING_FOR_COLLECTION' || dbStatus === 'PENDING_COLLECTION') {
      if (graceMs && syncedNowMs >= graceMs) {
        liveStage = 'EMERGENCY'
      } else if (deadlineMs && syncedNowMs >= deadlineMs) {
        liveStage = 'ALERT'
      } else {
        liveStage = 'WAITING'
      }
    }
  }

  const isWaiting = liveStage === 'WAITING'
  const isGrace = liveStage === 'ALERT'
  const isAlarm = liveStage === 'EMERGENCY'
  const isCycleActive = isWaiting || isGrace || isAlarm

  const twoMinRemaining = isWaiting && deadlineMs ? Math.max(0, Math.ceil((deadlineMs - syncedNowMs) / 1000)) : 0
  const graceRemaining = isGrace && graceMs ? Math.max(0, Math.ceil((graceMs - syncedNowMs) / 1000)) : 0
  const overdueOriginMs = cycle?.alarm_triggered_at
    ? new Date(cycle.alarm_triggered_at).getTime()
    : graceMs ?? syncedNowMs
  const overdueSeconds = isAlarm ? Math.max(0, Math.floor((syncedNowMs - overdueOriginMs) / 1000)) : 0
  const displayCountdown = isWaiting ? twoMinRemaining : isGrace ? graceRemaining : 0

  const nextUpcoming = data?.nextUpcomingSchedule ?? null
  const lastTriggerStatus = data?.lastTriggerStatus ?? null
  const nextTriggerMs = nextUpcoming?.nextTriggerAt ? new Date(nextUpcoming.nextTriggerAt).getTime() : null
  const nextCountdownSeconds =
    liveStage === 'READY' && nextTriggerMs !== null && !Number.isNaN(nextTriggerMs)
      ? Math.max(0, Math.ceil((nextTriggerMs - syncedNowMs) / 1000))
      : null
  const overdueTriggerSeconds =
    liveStage === 'READY' && nextTriggerMs !== null && !Number.isNaN(nextTriggerMs) && syncedNowMs > nextTriggerMs
      ? Math.floor((syncedNowMs - nextTriggerMs) / 1000)
      : 0

  const isTriggerDue =
    liveStage === 'READY' &&
    nextCountdownSeconds !== null &&
    nextCountdownSeconds === 0 &&
    overdueTriggerSeconds <= 20

  // Poll cleanly when countdown reaches 00:00:00 (boolean dep prevents tearing down setInterval every tick!)
  useEffect(() => {
    if (!isTriggerDue || !patientId) return
    void loadPatient()
    const id = setInterval(() => {
      void loadPatient()
    }, 1000)
    return () => clearInterval(id)
  }, [isTriggerDue, patientId, loadPatient])

  // Also ensure SSE or background schedule triggers are picked up even if browser tab was idle
  useEffect(() => {
    if (liveStage !== 'READY' || !patientId) return
    const id = setInterval(() => {
      void loadPatient()
    }, 10_000)
    return () => clearInterval(id)
  }, [liveStage, patientId, loadPatient])

  // Auto-sync with backend whenever live timestamp stage transitions (never stuck at 00:00!)
  const prevStageRef = useRef<LiveStage>(liveStage)
  useEffect(() => {
    if (prevStageRef.current !== liveStage) {
      prevStageRef.current = liveStage
      if (patientId) void loadPatient()
    }
  }, [liveStage, patientId, loadPatient])

  // Lightweight fallback sync poll while a cycle is active/alarming (in case SSE drops)
  useEffect(() => {
    if (!isCycleActive || !patientId) return
    const id = setInterval(() => {
      void loadPatient()
    }, 2000)
    return () => clearInterval(id)
  }, [isCycleActive, patientId, loadPatient])

  // Exact Voice Assistant Prompts per stage
  useEffect(() => {
    if (!cycle) return
    if (liveStage === 'WAITING') {
      speakMediMate(VOICE_PROMPTS.READY, `${cycle.id}:READY`, muted)
    } else if (liveStage === 'ALERT') {
      speakMediMate(VOICE_PROMPTS.REMINDER_EXPIRED, `${cycle.id}:REMINDER_EXPIRED`, muted)
    } else if (liveStage === 'EMERGENCY') {
      speakMediMate(VOICE_PROMPTS.EMERGENCY, `${cycle.id}:EMERGENCY`, muted)
    } else if (liveStage === 'COLLECTED') {
      speakMediMate(VOICE_PROMPTS.SUCCESS, `${cycle.id}:SUCCESS`, muted)
    } else if (liveStage === 'READY') {
      stopMediMateVoice()
    }
  }, [cycle?.id, liveStage, muted])

  // Repeat emergency voice reminder every 20s while continuous alarm stays active indefinitely
  useEffect(() => {
    if (!isAlarm || !cycle || muted) return
    const id = setInterval(() => {
      speakMediMate(VOICE_PROMPTS.EMERGENCY, undefined, muted)
    }, 20_000)
    return () => clearInterval(id)
  }, [isAlarm, cycle?.id, muted])

  // Continuous alarm MP3 audio — plays INDEFINITELY until pouch removal or admin cancel
  useEffect(() => {
    if (!isAlarm || muted) {
      if (alarmAudioRef.current) {
        alarmAudioRef.current.pause()
        alarmAudioRef.current.currentTime = 0
        alarmAudioRef.current = null
      }
      return
    }
    if (!alarmAudioRef.current) {
      const audio = new Audio('/emergency-alarm.mp3')
      audio.loop = true
      alarmAudioRef.current = audio
      void audio.play().catch(() => {
        // Browser autoplay policy may require one user interaction; audio toggle unlocks playback
      })
    }
    return () => {
      if (alarmAudioRef.current) {
        alarmAudioRef.current.pause()
        alarmAudioRef.current.currentTime = 0
        alarmAudioRef.current = null
      }
    }
  }, [isAlarm, muted, patientId])

  if (!patientId) {
    return (
      <div className={`${card} p-10 text-center`}>
        <Cpu size={32} className="mx-auto mb-3 text-brand" />
        <h2 className="text-lg font-bold text-ink">Select a Patient to Open Their 3D Monitoring Unit</h2>
        <p className="mt-1 text-sm text-muted">Each patient has an isolated 3D dispenser instance, live countdown, and alert channel.</p>
        {patients.length === 0 ? (
          <p className="mt-4 text-xs font-medium text-muted">No patients registered yet.</p>
        ) : (
          <div className="mx-auto mt-5 grid max-w-2xl gap-2.5 sm:grid-cols-2">
            {patients.map((p) => (
              <button key={p.id} type="button" onClick={() => onSelectPatient(p.id)} className="flex items-center justify-between rounded-lg border border-line bg-slate-50 px-4 py-3 text-left hover:border-brand hover:bg-blue-50">
                <div><p className="font-bold text-ink">{p.patient_name}</p><p className="font-mono text-xs text-muted">{p.id} · {p.device_id || 'No device'}</p></div>
                <Badge text={p.hardware_status || 'Idle'} />
              </button>
            ))}
          </div>
        )}
      </div>
    )
  }

  if (loading && !data) {
    return <div className="flex items-center justify-center gap-2 p-12 text-sm text-muted"><Loader2 size={18} className="animate-spin text-brand" /> Loading independent 3D patient monitoring…</div>
  }
  if (error || !data) {
    return <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-5 text-sm font-semibold text-red-800">{error || 'Patient not found.'}</div>
  }

  const { patient, medicines, schedules, history, activity, alerts, stats } = data
  const activeMeds = medicines.filter((m) => m.status === 'Active')

  const handleSaveSchedule = async (e: FormEvent<HTMLFormElement>, isEdit: boolean) => {
    e.preventDefault()
    setSchedError('')
    const d = new FormData(e.currentTarget)
    const startDate = String(d.get('startDate') || '').trim()
    const endDate = String(d.get('endDate') || '').trim()
    if (!startDate) return setSchedError('Please select a start date.')
    if (endDate && endDate < startDate) return setSchedError('End date cannot be earlier than start date.')
    setBusy(true)
    try {
      if (isEdit && schedTarget) {
        const res = await api.updateSchedule(schedTarget.id, {
          scheduledTime: String(d.get('scheduledTime') || ''),
          scheduleDays: String(d.get('scheduleDays') || 'Daily'),
          startDate,
          endDate: endDate || null,
          status: String(d.get('status') || schedTarget.status),
        })
        setNotice({ type: 'ok', text: res.message })
      } else {
        if (d.get('verified') !== 'on') {
          setBusy(false)
          return setSchedError('Confirm prescription verification before activating this schedule.')
        }
        const res = await api.createSchedule({
          patientId: patient.id,
          medicineId: String(d.get('medicineId') || ''),
          scheduledTime: String(d.get('scheduledTime') || ''),
          scheduleDays: String(d.get('scheduleDays') || 'Daily'),
          startDate,
          endDate: endDate || null,
          verifiedAgainstPrescription: true,
        })
        setNotice({ type: 'ok', text: res.message })
      }
      setSchedModal(null)
      await loadPatient()
    } catch (err) {
      setSchedError(err instanceof Error ? err.message : 'Unable to save schedule.')
    } finally {
      setBusy(false)
    }
  }

  const handleDeleteSchedule = async () => {
    if (!schedTarget) return
    setBusy(true)
    setSchedError('')
    try {
      const res = await api.deleteSchedule(schedTarget.id)
      setSchedModal(null)
      setNotice({ type: 'ok', text: res.message })
      await loadPatient()
    } catch (err) {
      setSchedError(err instanceof Error ? err.message : 'Unable to remove schedule.')
    } finally {
      setBusy(false)
    }
  }

  const handleUpdatePatient = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setPatientEditError('')
    const d = new FormData(e.currentTarget)
    setBusy(true)
    try {
      const res = await api.updatePatient(patient.id, {
        patientName: String(d.get('patientName') || '').trim(),
        age: Number(d.get('age') || patient.age),
        gender: String(d.get('gender') || patient.gender),
        contactNumber: String(d.get('contactNumber') || '').trim(),
        emergencyContact: String(d.get('emergencyContact') || '').trim(),
        status: String(d.get('status') || patient.status),
      })
      setPatientEditOpen(false)
      setNotice({ type: 'ok', text: res.message })
      await Promise.all([loadPatient(), loadList()])
    } catch (err) {
      setPatientEditError(err instanceof Error ? err.message : 'Unable to update patient.')
    } finally {
      setBusy(false)
    }
  }

  const handleDispense = async () => {
    setBusy(true)
    setNotice(null)
    try {
      await api.triggerDispense(patient.id)
      setNotice({ type: 'ok', text: 'Your medicine pouch is ready. Please collect it. (02:00 countdown started)' })
      await loadPatient()
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Unable to dispense.' })
    } finally {
      setBusy(false)
    }
  }

  const handleCancelCycle = async () => {
    setBusy(true)
    setNotice(null)
    stopMediMateVoice()
    try {
      const res = await api.cancelDispenseCycle(patient.id, 'Authorized reset by administrator from Patient Monitoring.')
      setNotice({ type: 'ok', text: res.message })
      await loadPatient()
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Unable to cancel active cycle.' })
    } finally {
      setBusy(false)
    }
  }

  const handleCollect = async () => {
    setBusy(true)
    setNotice(null)
    stopMediMateVoice()
    try {
      await api.collectPouch(patient.id)
      setNotice({ type: 'ok', text: 'SUCCESS! Patient has collected the medicine pouch.' })
      await loadPatient()
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'No active pouch awaiting collection.' })
    } finally {
      setBusy(false)
    }
  }

  const missedHistory = history.filter((h) => h.collection_status === 'MISSED')
  const openAlerts = alerts.filter((a) => a.alert_status !== 'RESOLVED')

  return (
    <div className="space-y-4">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={button} onClick={onBack}><ArrowLeft size={15} /> Back</button>
          <div>
            <p className="text-xs font-bold tracking-[.12em] text-blue-700 uppercase">Individual 3D Patient Monitoring · Isolated Channel</p>
            <h1 className="text-2xl font-extrabold tracking-tight text-[#14213d]">{patient.patient_name} <span className="font-mono text-sm font-semibold text-muted">({patient.id})</span></h1>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {patients.length > 1 && (
            <CustomSelect
              value={patient.id}
              onChange={(e) => onSelectPatient(e.target.value)}
              aria-label="Switch monitored patient"
              className="min-h-10 rounded-lg border border-line bg-white px-3 text-sm font-semibold"
            >
              {patients.map((p) => <option key={p.id} value={p.id}>{p.patient_name} ({p.device_id || 'No unit'})</option>)}
            </CustomSelect>
          )}
          <button type="button" className={button} onClick={() => setMuted((v) => !v)}>{muted ? <VolumeX size={15} /> : <Volume2 size={15} />}{muted ? 'Unmute' : 'Audio On'}</button>
          <button type="button" className={button} onClick={() => void loadPatient()}><RefreshCw size={15} /></button>
        </div>
      </div>

      {notice && (
        <p role="status" className={`rounded-lg border px-4 py-2.5 text-sm font-semibold ${notice.type === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-red-200 bg-red-50 text-red-800'}`}>
          {notice.text}
        </p>
      )}

      {/* 3-COLUMN CENTERPIECE: LEFT / CENTER (3D) / RIGHT */}
      <div className="grid gap-4 xl:grid-cols-[270px_minmax(0,1fr)_320px]">
        {/* LEFT SECTION */}
        <aside className="space-y-4">
          <section className={`${card} p-4`}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-bold tracking-wider text-muted uppercase">Patient Profile</h2>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => { setPatientEditError(''); setPatientEditOpen(true) }}
                  title="Edit patient details"
                  className="inline-flex size-7 items-center justify-center rounded-lg border border-line bg-white text-slate-600 transition hover:bg-blue-50 hover:text-[#2563EB]"
                >
                  <Pencil size={12} />
                </button>
              )}
            </div>
            <p className="mt-2 text-lg font-extrabold text-ink">{patient.patient_name}</p>
            <p className="font-mono text-xs font-bold text-blue-700">{patient.id}</p>
            <dl className="mt-3 space-y-2 border-t border-line pt-3 text-xs">
              <div className="flex justify-between"><dt className="text-muted">Assigned Client</dt><dd className="font-semibold text-ink">{patient.client_name || 'Unassigned'}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Age / Gender</dt><dd className="font-semibold">{patient.age}y {patient.gender}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Device ID</dt><dd className="font-mono font-bold text-blue-800">{patient.device_id || 'Unassigned'}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Connection</dt><dd><Badge text={patient.connection_status || 'Offline'} /></dd></div>
              <div className="flex justify-between"><dt className="text-muted">Contact</dt><dd className="flex items-center gap-1 font-semibold"><Phone size={12} />{patient.contact_number || '—'}</dd></div>
              <div><dt className="text-muted">Emergency Contact</dt><dd className="mt-0.5 font-semibold text-red-700">{patient.emergency_contact || '—'}</dd></div>
            </dl>
          </section>

          {caregiverInfo?.caregiverRequired && caregiverInfo.caregiver && (
            <section className={`${card} p-4`}>
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-teal-800 uppercase">
                  <HeartHandshake size={14} /> Assigned Caregiver
                </h2>
                <span className="rounded-full border border-teal-200 bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-teal-800">
                  Assigned
                </span>
              </div>
              <div className="flex items-center gap-3">
                {caregiverInfo.caregiver.profileImage ? (
                  <img
                    src={caregiverInfo.caregiver.profileImage}
                    alt={caregiverInfo.caregiver.fullName}
                    className="size-11 shrink-0 rounded-full border border-line object-cover"
                  />
                ) : (
                  <span className="grid size-11 shrink-0 place-items-center rounded-full bg-teal-100 text-xs font-bold text-teal-800">
                    {caregiverInfo.caregiver.fullName.split(/\s+/).slice(0, 2).map((s) => s[0]?.toUpperCase() || '').join('')}
                  </span>
                )}
                <div className="min-w-0 text-xs">
                  <p className="truncate font-bold text-ink">{caregiverInfo.caregiver.fullName}</p>
                  {caregiverInfo.caregiver.specialization && (
                    <p className="truncate text-[11px] font-medium text-teal-700">{caregiverInfo.caregiver.specialization}</p>
                  )}
                  <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-muted">
                    <Mail size={11} /> {caregiverInfo.caregiver.email}
                  </p>
                  <p className="flex items-center gap-1 truncate text-[11px] text-muted">
                    <Phone size={11} /> {caregiverInfo.caregiver.mobileNumber}
                  </p>
                </div>
              </div>
            </section>
          )}

          <section className={`${card} p-4`}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-muted uppercase"><Pill size={14} className="text-brand" /> Active Schedule</h2>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => { setSchedTarget(null); setSchedError(''); setSchedModal('create') }}
                  className="inline-flex min-h-7 items-center gap-1 rounded-lg bg-[#EFF6FF] px-2 text-[11px] font-bold text-[#2563EB] transition hover:bg-[#2563EB] hover:text-white"
                >
                  <Plus size={12} /> Add
                </button>
              )}
            </div>
            {schedules.length === 0 ? (
              <p className="mt-2 text-xs text-muted">No schedules assigned yet.</p>
            ) : (
              <div className="mt-3 space-y-2">
                {schedules.map((s) => (
                  <div key={s.id} className="rounded-lg border border-line bg-slate-50 p-2.5 text-xs">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-mono text-sm font-extrabold text-brand">{s.scheduled_time}</span>
                      <div className="flex items-center gap-1">
                        <Badge text={s.status} />
                        {isAdmin && (
                          <>
                            <button type="button" title="Edit schedule" onClick={() => { setSchedTarget(s); setSchedError(''); setSchedModal('edit') }} className="grid size-6 place-items-center rounded text-slate-500 hover:bg-blue-50 hover:text-[#2563EB]"><Pencil size={11} /></button>
                            <button type="button" title="Remove schedule" onClick={() => { setSchedTarget(s); setSchedError(''); setSchedModal('delete') }} className="grid size-6 place-items-center rounded text-slate-500 hover:bg-red-50 hover:text-red-600"><Trash2 size={11} /></button>
                          </>
                        )}
                      </div>
                    </div>
                    <p className="mt-1 font-bold text-ink">{s.medicine_name}</p>
                    <p className="text-muted">{s.prescribed_dosage} · Slot {s.compartment}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </aside>

        {/* CENTER SECTION: LARGE INDEPENDENT 3D MEDIMATE HARDWARE */}
        <Patient3DViewer
          patientId={patient.id}
          patientName={patient.patient_name}
          deviceId={patient.device_id}
          collectionStatus={
            liveStage === 'EMERGENCY'
              ? 'MISSED'
              : liveStage === 'ALERT'
                ? 'PENDING_COLLECTION'
                : liveStage === 'WAITING'
                  ? 'WAITING_FOR_COLLECTION'
                  : liveStage === 'COLLECTED'
                    ? dbStatus
                    : undefined
          }
          alarmActive={isAlarm}
          countdownSeconds={displayCountdown}
          overdueSeconds={overdueSeconds}
          muted={muted}
          onToggleMute={() => setMuted((v) => !v)}
          onPouchClick={isWaiting || isGrace || isAlarm ? () => void handleCollect() : undefined}
        />

        {/* RIGHT SECTION: LIVE WORKFLOW, COUNTDOWN, EMERGENCY & CONTROLS */}
        <aside className="space-y-4">
          <DispenseCyclePanel
            patient={patient}
            cycle={liveStage === 'READY' ? null : cycle}
            nextSchedule={nextUpcoming}
            nextCountdownSeconds={nextCountdownSeconds}
            overdueTriggerSeconds={overdueTriggerSeconds}
            lastTriggerStatus={lastTriggerStatus}
            liveStage={liveStage}
            isAdmin={isAdmin}
            busy={busy}
            twoMinRemaining={twoMinRemaining}
            graceRemaining={graceRemaining}
            overdueSeconds={overdueSeconds}
            onTriggerDispense={() => void handleDispense()}
            onSimulateSensorRemoval={() => void handleCollect()}
            onCancelCycle={() => void handleCancelCycle()}
            onOpenAlerts={onOpenAlerts}
            openAlertCount={openAlerts.length}
          />

          <section className={`${card} p-4`}>
            <h2 className="text-xs font-bold tracking-wider text-muted uppercase">Voice Assistant Prompts</h2>
            <ul className="mt-2.5 space-y-2 text-[11px] text-muted">
              <li><strong className="text-ink">Ready:</strong> “{VOICE_PROMPTS.READY}”</li>
              <li><strong className="text-ink">10s Alert:</strong> “{VOICE_PROMPTS.REMINDER_EXPIRED}”</li>
              <li><strong className="text-ink">Emergency:</strong> “{VOICE_PROMPTS.EMERGENCY}”</li>
              <li><strong className="text-ink">Success:</strong> “{VOICE_PROMPTS.SUCCESS}”</li>
            </ul>
          </section>
        </aside>
      </div>

      {/* BOTTOM SECTION: HISTORY, MISSED, ACTIVITY, ADHERENCE */}
      <section className={`${card} overflow-hidden`}>
        <div className="flex flex-wrap gap-1 border-b border-line px-4 pt-2">
          {([
            ['history', 'Medicine Collection History', History],
            ['missed', `Missed Records (${missedHistory.length})`, AlertTriangle],
            ['activity', 'Device Activity Logs', Activity],
            ['adherence', 'Adherence Summary', Clock],
          ] as const).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              onClick={() => setBottomTab(key)}
              className={`flex min-h-11 items-center gap-1.5 border-b-2 px-3 text-xs font-bold ${
                bottomTab === key ? 'border-brand text-brand' : 'border-transparent text-muted hover:text-ink'
              }`}
            >
              <Icon size={14} /> {label}
            </button>
          ))}
        </div>

        <div className="overflow-x-auto">
          {bottomTab === 'history' && (
            history.length === 0 ? <p className="p-6 text-sm text-muted">No dispensing history for this patient yet.</p> : (
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-muted uppercase"><tr><th className="px-4 py-2.5">Date</th><th className="px-4 py-2.5">Medicine</th><th className="px-4 py-2.5">Scheduled</th><th className="px-4 py-2.5">Dispensed</th><th className="px-4 py-2.5">Deadline</th><th className="px-4 py-2.5">Collected</th><th className="px-4 py-2.5">Status</th><th className="px-4 py-2.5">Alert</th></tr></thead>
                <tbody>
                  {history.map((h) => (
                    <tr key={h.id} className="border-t border-line">
                      <td className="px-4 py-2.5 font-medium">{h.scheduled_date}</td>
                      <td className="px-4 py-2.5 font-semibold">{h.medicine_name}</td>
                      <td className="px-4 py-2.5 font-mono">{h.scheduled_time}</td>
                      <td className="px-4 py-2.5">{fmtTime(h.dispensing_time)}</td>
                      <td className="px-4 py-2.5">{fmtTime(h.collection_deadline)}</td>
                      <td className="px-4 py-2.5">{fmtTime(h.actual_collection_time)}</td>
                      <td className="px-4 py-2.5"><Badge text={h.collection_status} /></td>
                      <td className="px-4 py-2.5">{h.alert_status ? <Badge text={h.alert_status} /> : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          )}

          {bottomTab === 'missed' && (
            missedHistory.length === 0 ? <p className="p-6 text-sm text-muted">No missed doses recorded for this patient.</p> : (
              <div className="divide-y divide-line">
                {missedHistory.map((m) => (
                  <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-xs">
                    <div><p className="font-bold text-red-800">{m.medicine_name} · {m.scheduled_date} {m.scheduled_time}</p><p className="text-muted">Alarm triggered at {fmtTime(m.alarm_triggered_at)} IST</p></div>
                    <Badge text={m.alert_status || 'NEW'} />
                  </div>
                ))}
              </div>
            )
          )}

          {bottomTab === 'activity' && (
            <div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault()
                  if (!patientId || !noteInput.trim()) return
                  setSavingNote(true)
                  setNotice(null)
                  try {
                    const res = await api.addMonitoringNote(patientId, noteInput.trim())
                    setNoteInput('')
                    setNotice({ type: 'ok', text: res.message })
                    await loadPatient()
                  } catch (err) {
                    setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Unable to save monitoring note.' })
                  } finally {
                    setSavingNote(false)
                  }
                }}
                className="flex flex-wrap items-center gap-2 border-b border-line bg-slate-50/70 px-5 py-3"
              >
                <input
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="Enter your monitoring notes"
                  className="min-h-9 min-w-[220px] flex-1 rounded-lg border border-line bg-white px-3 text-xs text-ink placeholder:text-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
                />
                <button type="submit" disabled={savingNote || !noteInput.trim()} className="inline-flex min-h-9 items-center justify-center rounded-lg bg-brand px-3.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
                  {savingNote ? 'Saving…' : 'Add Monitoring Note'}
                </button>
              </form>
              {activity.length === 0 ? <p className="p-6 text-sm text-muted">No device activity logged yet.</p> : (
                <div className="max-h-64 divide-y divide-line overflow-y-auto">
                  {activity.map((a) => (
                    <div key={a.id} className="px-5 py-2.5 text-xs">
                      <p className="font-semibold text-ink"><span className="text-brand">{a.event_type.replaceAll('_', ' ')}</span> · {a.device_id || 'System'} · {fmtTime(a.event_timestamp)} IST</p>
                      <p className="text-muted">{a.event_details}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {bottomTab === 'adherence' && (
            <div className="grid gap-3 p-5 sm:grid-cols-4">
              <div className="rounded-lg border border-line bg-slate-50 p-4"><p className="text-xs text-muted">Collection Rate</p><p className="text-2xl font-extrabold text-[#14213d]">{stats.adherenceRate}%</p></div>
              <div className="rounded-lg border border-line bg-emerald-50 p-4"><p className="text-xs text-emerald-800">Collected On Time</p><p className="text-2xl font-extrabold text-emerald-800">{stats.onTime}</p></div>
              <div className="rounded-lg border border-line bg-amber-50 p-4"><p className="text-xs text-amber-900">Collected Late</p><p className="text-2xl font-extrabold text-amber-900">{stats.late}</p></div>
              <div className="rounded-lg border border-line bg-red-50 p-4"><p className="text-xs text-red-800">Missed</p><p className="text-2xl font-extrabold text-red-800">{stats.missed}</p></div>
            </div>
          )}
        </div>
      </section>

      {/* Inline Admin Schedule Create / Edit / Delete Modals */}
      {(schedModal === 'create' || (schedModal === 'edit' && schedTarget)) && (
        <Modal title={schedModal === 'edit' && schedTarget ? `Edit Schedule · ${schedTarget.medicine_name}` : `Add Schedule · ${patient.patient_name}`} onClose={() => setSchedModal(null)}>
          <form className="grid gap-3.5" onSubmit={(e) => void handleSaveSchedule(e, schedModal === 'edit')}>
            <Field title="Medicine">
              <CustomSelect required name="medicineId" disabled={schedModal === 'edit'} defaultValue={schedTarget?.medicine_id ?? (activeMeds[0]?.id || '')} className={input}>
                <option value="">{activeMeds.length ? 'Select medicine…' : 'Add a medicine for this patient first'}</option>
                {activeMeds.map((m) => <option key={m.id} value={m.id}>{m.medicine_name} ({m.prescribed_dosage} · Slot {m.compartment})</option>)}
              </CustomSelect>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field title="Scheduled Time (IST 24h)"><input required type="time" name="scheduledTime" defaultValue={schedTarget?.scheduled_time ?? '08:00'} className={input} /></Field>
              <Field title="Frequency"><input required name="scheduleDays" defaultValue={schedTarget?.schedule_days ?? 'Daily'} className={input} placeholder="Enter your frequency" /></Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field title="Start Date"><DatePicker required name="startDate" defaultValue={schedTarget?.start_date ?? getTodayISTKey()} placeholder="Enter your start date" ariaLabel="Select start date" /></Field>
              <Field title="End Date (optional)"><DatePicker name="endDate" align="right" defaultValue={schedTarget?.end_date ?? ''} placeholder="Enter your end date" ariaLabel="Select end date" /></Field>
            </div>
            {schedModal === 'edit' && schedTarget && (
              <Field title="Status">
                <CustomSelect name="status" defaultValue={schedTarget.status} className={input}>
                  <option value="Active">Active</option>
                  <option value="Paused">Paused</option>
                  <option value="Cancelled">Cancelled</option>
                </CustomSelect>
              </Field>
            )}
            {schedModal === 'create' && (
              <label className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs font-semibold text-blue-900">
                <input required type="checkbox" name="verified" className="mt-0.5" />
                <span>I confirm this timing and dosage are verified against an authorized prescription.</span>
              </label>
            )}
            {schedError && <p role="alert" className="text-xs font-semibold text-red-700">{schedError}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" className={button} onClick={() => setSchedModal(null)}>Cancel</button>
              <button type="submit" className={primary} disabled={busy}>{busy ? 'Saving…' : schedModal === 'edit' ? 'Save Changes' : 'Activate Schedule'}</button>
            </div>
          </form>
        </Modal>
      )}

      {schedModal === 'delete' && schedTarget && (
        <Modal title="Remove Medicine Schedule" onClose={() => setSchedModal(null)}>
          <p className="text-sm text-muted">
            Remove schedule <strong className="text-ink">{schedTarget.medicine_name} at {schedTarget.scheduled_time}</strong>? If historical collection logs exist, it will be marked <strong>Cancelled</strong> to preserve history.
          </p>
          {schedError && <p role="alert" className="mt-2 text-xs font-semibold text-red-700">{schedError}</p>}
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className={button} onClick={() => setSchedModal(null)}>Cancel</button>
            <button type="button" className={danger} disabled={busy} onClick={() => void handleDeleteSchedule()}>Confirm</button>
          </div>
        </Modal>
      )}

      {patientEditOpen && (
        <Modal title={`Edit Patient Profile · ${patient.id}`} onClose={() => setPatientEditOpen(false)}>
          <form className="grid gap-3.5 sm:grid-cols-2" onSubmit={(e) => void handleUpdatePatient(e)}>
            <Field title="Patient Name"><input required name="patientName" defaultValue={patient.patient_name} className={input} placeholder="Enter your patient name" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field title="Age"><input required type="number" min={0} max={130} name="age" defaultValue={patient.age} className={input} placeholder="Enter your age" /></Field>
              <Field title="Gender">
                <CustomSelect name="gender" defaultValue={patient.gender} className={input}>
                  <option value="Female">Female</option>
                  <option value="Male">Male</option>
                  <option value="Other">Other</option>
                </CustomSelect>
              </Field>
            </div>
            <Field title="Contact Number"><input name="contactNumber" defaultValue={patient.contact_number} className={input} placeholder="Enter your contact number" /></Field>
            <Field title="Emergency Contact"><input name="emergencyContact" defaultValue={patient.emergency_contact} className={input} placeholder="Enter your emergency contact" /></Field>
            <div className="sm:col-span-2">
              <Field title="Status">
                <CustomSelect name="status" defaultValue={patient.status} className={input}>
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </CustomSelect>
              </Field>
            </div>
            {patientEditError && <p role="alert" className="text-xs font-semibold text-red-700 sm:col-span-2">{patientEditError}</p>}
            <div className="flex justify-end gap-2 sm:col-span-2">
              <button type="button" className={button} onClick={() => setPatientEditOpen(false)}>Cancel</button>
              <button type="submit" className={primary} disabled={busy}>{busy ? 'Saving…' : 'Save Patient'}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}

import crypto from 'node:crypto'
import type { Server as SocketIOServer } from 'socket.io'
import type { Response } from 'express'
import {
  createNotification,
  db,
  getEscalationSettings,
  getPrimaryAdminUser,
  recordAlertFollowUp,
  recordPatientActivity,
  shortId,
  type DispensingCycleRow,
  type EmergencyAlertRow,
  type HardwareDeviceRow,
  type MedicineRow,
  type PatientRow,
  type ScheduleRow,
} from './db.js'
import type { MqttService } from './mqtt/mqttService.js'

export const COLLECTION_WINDOW_MS = 120_000 // 2 minutes
export const GRACE_WINDOW_MS = 10_000 // additional 10 seconds

export const VOICE_MESSAGES = {
  READY: 'Your medicine is ready to take. Please collect your medicine pouch.',
  COLLECTED_ON_TIME: 'Thank you! Your medicine pouch has been collected successfully.',
  REMINDER_EXPIRED: 'Attention! Your medicine pouch is still waiting. Please collect it immediately.',
  EMERGENCY: 'Emergency alert! The medicine pouch has not been collected. Please collect it immediately.',
  COLLECTED_LATE: 'Thank you! Your medicine pouch has been collected successfully.',
} as const

type SseSubscriber = {
  id: string
  userId: string
  role: 'ADMIN' | 'CLIENT'
  clientId: string | null
  res: Response
}

const sseSubscribers = new Map<string, SseSubscriber>()

export function registerSseSubscriber(sub: Omit<SseSubscriber, 'id'>): string {
  const id = crypto.randomUUID()
  sseSubscribers.set(id, { ...sub, id })
  return id
}

export function unregisterSseSubscriber(id: string) {
  sseSubscribers.delete(id)
}

export function emitScopedEvent(
  eventName: string,
  payload: Record<string, unknown>,
  scope: { clientId?: string | null; userId?: string | null; patientId?: string | null },
) {
  const wire = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`
  for (const sub of sseSubscribers.values()) {
    const allowed =
      sub.role === 'ADMIN' ||
      (scope.userId && sub.userId === scope.userId) ||
      (scope.clientId && sub.clientId === scope.clientId)
    if (!allowed) continue
    try {
      sub.res.write(wire)
    } catch {
      sseSubscribers.delete(sub.id)
    }
  }
}

export function formatISTTime(isoOrDate: string | Date): string {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate
  if (Number.isNaN(d.getTime())) return String(isoOrDate)
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(d)
}

export function getISTDateAndTime(now = new Date()): { date: string; timeHHMM: string; dayShort: string } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hour12: false,
  }).formatToParts(now)
  const get = (t: string) => parts.find((p) => p.type === t)?.value || ''
  const rawHour = get('hour')
  const safeHour = rawHour === '24' ? '00' : rawHour
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    timeHHMM: `${safeHour}:${get('minute')}`,
    dayShort: get('weekday'),
  }
}

export function computeNextUpcomingSchedule(
  schedules: Array<ScheduleRow & { medicine_name?: string; prescribed_dosage?: string; compartment?: string }>,
  patientId: string,
  now = new Date(),
): {
  scheduleId: string
  medicineId: string
  medicine_name: string
  prescribed_dosage: string
  compartment: string
  scheduled_time: string
  scheduled_date: string
  nextTriggerAt: string
} | null {
  const active = schedules.filter((s) => s.status === 'Active')
  if (active.length === 0) return null

  const weekdayMap: Record<string, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 }
  const istToday = getISTDateAndTime(now).date
  const processedRows = db
    .prepare('SELECT schedule_id, scheduled_date, scheduled_time FROM dispensing_cycles WHERE patient_id = ? AND schedule_id IS NOT NULL AND scheduled_date >= ?')
    .all(patientId, istToday) as Array<{ schedule_id: string; scheduled_date: string; scheduled_time: string }>
  const processedSet = new Set(processedRows.map((r) => `${r.schedule_id}:${r.scheduled_date}:${r.scheduled_time}`))

  let best: {
    scheduleId: string
    medicineId: string
    medicine_name: string
    prescribed_dosage: string
    compartment: string
    scheduled_time: string
    scheduled_date: string
    nextTriggerAt: string
    ts: number
  } | null = null

  const nowMs = now.getTime()

  for (let dayOffset = 0; dayOffset <= 14; dayOffset++) {
    const checkDate = new Date(nowMs + dayOffset * 86_400_000)
    const { date: dateKey, dayShort } = getISTDateAndTime(checkDate)
    const dow = weekdayMap[dayShort.toLowerCase().slice(0, 3)] ?? 0

    for (const s of active) {
      if (s.start_date && dateKey < s.start_date) continue
      if (s.end_date && dateKey > s.end_date) continue
      const days = (s.schedule_days || 'Daily').trim().toLowerCase()
      if (days && days !== 'daily' && days !== 'every day' && days !== 'all days') {
        const matchesDay = Object.entries(weekdayMap).some(([abbr, num]) => days.includes(abbr) && num === dow)
        if (!matchesDay) continue
      }

      const [hh, mm] = s.scheduled_time.split(':').map(Number)
      if (!Number.isFinite(hh) || !Number.isFinite(mm)) continue
      // Build exact IST (+05:30) timestamp so countdown never shifts with server/browser locale
      const isoIST = `${dateKey}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00+05:30`
      const triggerMs = new Date(isoIST).getTime()
      if (Number.isNaN(triggerMs)) continue
      // Skip past times (allow up to 55s grace for currently-firing minute if not yet processed)
      if (triggerMs < nowMs - 55_000) continue
      if (processedSet.has(`${s.id}:${dateKey}:${s.scheduled_time}`)) continue

      if (!best || triggerMs < best.ts) {
        best = {
          scheduleId: s.id,
          medicineId: s.medicine_id,
          medicine_name: s.medicine_name || 'Scheduled Medicine',
          prescribed_dosage: s.prescribed_dosage || '',
          compartment: s.compartment || 'A1',
          scheduled_time: s.scheduled_time,
          scheduled_date: dateKey,
          nextTriggerAt: new Date(triggerMs).toISOString(),
          ts: triggerMs,
        }
      }
    }
    if (best) break
  }

  if (!best) return null
  const { ts: _ts, ...out } = best
  return out
}

function getClientUserId(clientId: string | null): string | null {
  if (!clientId) return null
  const row = db.prepare('SELECT user_id FROM clients WHERE id = ? LIMIT 1').get(clientId) as { user_id: string } | undefined
  return row?.user_id ?? null
}

function getClientName(clientId: string | null): string {
  if (!clientId) return 'Unassigned'
  const row = db.prepare('SELECT client_name FROM clients WHERE id = ? LIMIT 1').get(clientId) as
    | { client_name: string }
    | undefined
  return row?.client_name ?? 'Unassigned'
}

export function startDispenseCycle(
  params: {
    patientId: string
    medicineId?: string | null
    scheduleId?: string | null
    actor: string
    scheduledDate?: string
    scheduledTime?: string
    source?: 'AUTO_SCHEDULE' | 'ADMIN_TRIGGER'
    customIdempotencySuffix?: string
  },
  io: SocketIOServer,
  mqttService: MqttService,
): { cycle: DispensingCycleRow; duplicate: boolean } {
  const patient = db.prepare('SELECT * FROM patients WHERE id = ? LIMIT 1').get(params.patientId) as PatientRow | undefined
  if (!patient) throw new Error('Patient not found.')

  const device = db
    .prepare('SELECT * FROM hardware_devices WHERE patient_id = ? LIMIT 1')
    .get(patient.id) as HardwareDeviceRow | undefined

  const medicine = params.medicineId
    ? (db.prepare('SELECT * FROM medicines WHERE id = ? LIMIT 1').get(params.medicineId) as MedicineRow | undefined)
    : (db
        .prepare("SELECT * FROM medicines WHERE patient_id = ? AND status = 'Active' ORDER BY created_at DESC LIMIT 1")
        .get(patient.id) as MedicineRow | undefined)

  if (!medicine) throw new Error('No active prescribed medicine is configured for this patient.')

  const now = new Date()
  const ist = getISTDateAndTime(now)
  const scheduledDate = params.scheduledDate || ist.date
  const scheduledTime = params.scheduledTime || ist.timeHHMM
  const baseKey = params.scheduleId
    ? `${params.scheduleId}:${scheduledDate}:${scheduledTime}`
    : `manual:${patient.id}:${medicine.id}:${scheduledDate}:${scheduledTime}`
  const idempotencyKey = params.customIdempotencySuffix ? `${baseKey}:${params.customIdempotencySuffix}` : baseKey

  const existing = db
    .prepare('SELECT * FROM dispensing_cycles WHERE idempotency_key = ? LIMIT 1')
    .get(idempotencyKey) as DispensingCycleRow | undefined
  if (existing) {
    return { cycle: existing, duplicate: true }
  }

  // Also prevent starting a new cycle while another uncollected/alarming cycle is active on this same patient device
  const activeBlocking = db
    .prepare(
      "SELECT * FROM dispensing_cycles WHERE patient_id = ? AND (collection_status IN ('WAITING_FOR_COLLECTION', 'PENDING_COLLECTION') OR alarm_active = 1) LIMIT 1",
    )
    .get(patient.id) as DispensingCycleRow | undefined
  if (activeBlocking) {
    throw new Error('A dispensing cycle is already active for this patient. Collect the pouch or cancel the active cycle before dispensing again.')
  }

  const nowIso = now.toISOString()
  const deadlineIso = new Date(now.getTime() + COLLECTION_WINDOW_MS).toISOString()
  const graceIso = new Date(now.getTime() + COLLECTION_WINDOW_MS + GRACE_WINDOW_MS).toISOString()
  const cycleId = shortId('CYC')
  const deviceId = device?.device_id ?? null

  db.prepare(
    `INSERT INTO dispensing_cycles (
      id, idempotency_key, patient_id, client_id, device_id, medicine_id, schedule_id,
      medicine_name, prescribed_dosage, scheduled_date, scheduled_time, scheduled_at,
      dispensing_time, initial_reminder_time, collection_deadline, grace_deadline,
      actual_collection_time, collection_status, collection_method, voice_stage,
      alarm_active, notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'WAITING_FOR_COLLECTION', NULL, 'READY', 0, ?, ?, ?)`,
  ).run(
    cycleId,
    idempotencyKey,
    patient.id,
    patient.assigned_client_id,
    deviceId,
    medicine.id,
    params.scheduleId ?? null,
    medicine.medicine_name,
    medicine.prescribed_dosage,
    scheduledDate,
    scheduledTime,
    nowIso,
    nowIso,
    nowIso,
    deadlineIso,
    graceIso,
    params.source === 'AUTO_SCHEDULE' ? 'Triggered automatically from active prescription schedule.' : `Initiated by ${params.actor}.`,
    nowIso,
    nowIso,
  )

  db.prepare(
    `INSERT INTO dispensing_events (id, cycle_id, patient_id, device_id, medicine_id, scheduled_time, dispensing_time, dispensing_status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'DISPENSED', ?)`,
  ).run(shortId('DSP'), cycleId, patient.id, deviceId, medicine.id, scheduledTime, nowIso, nowIso)

  if (device) {
    db.prepare("UPDATE hardware_devices SET hardware_status = 'Waiting for Collection', last_seen = ?, updated_at = ? WHERE id = ?").run(
      nowIso,
      nowIso,
      device.id,
    )
    try {
      mqttService.publishDispenseCommand(device.device_id, {
        scheduleId: 0,
        compartment: 1,
        doseId: cycleId,
      })
    } catch {
      // Hardware offline; local workflow & UI monitoring still remain synchronized
    }
  }

  recordPatientActivity(
    patient.id,
    deviceId,
    'MEDICINE_DISPENSED',
    params.actor,
    `${medicine.medicine_name} (${medicine.prescribed_dosage}) dispensed into pouch. 2-minute collection countdown started.`,
  )

  const cycle = db.prepare('SELECT * FROM dispensing_cycles WHERE id = ?').get(cycleId) as DispensingCycleRow
  const eventPayload = {
    patientId: patient.id,
    clientId: patient.assigned_client_id,
    deviceId,
    cycle,
    voiceMessage: VOICE_MESSAGES.READY,
    voiceKey: `${cycle.id}:READY`,
    displayMessage: 'Please collect your medicine.',
  }
  emitScopedEvent('patient:state', eventPayload, { clientId: patient.assigned_client_id, patientId: patient.id })
  io.emit('patient:state', eventPayload)
  return { cycle, duplicate: false }
}

export function confirmPouchCollection(
  params: {
    patientId?: string
    deviceId?: string
    cycleId?: string
    method: 'SENSOR_REMOVAL' | 'ADMIN_OVERRIDE'
    actor: string
  },
  io: SocketIOServer,
  mqttService?: MqttService,
): DispensingCycleRow {
  let cycle: DispensingCycleRow | undefined
  if (params.cycleId) {
    cycle = db.prepare('SELECT * FROM dispensing_cycles WHERE id = ? LIMIT 1').get(params.cycleId) as DispensingCycleRow | undefined
  } else if (params.patientId) {
    cycle = db
      .prepare(
        "SELECT * FROM dispensing_cycles WHERE patient_id = ? AND (collection_status IN ('WAITING_FOR_COLLECTION', 'PENDING_COLLECTION') OR alarm_active = 1) ORDER BY created_at DESC LIMIT 1",
      )
      .get(params.patientId) as DispensingCycleRow | undefined
  } else if (params.deviceId) {
    cycle = db
      .prepare(
        "SELECT * FROM dispensing_cycles WHERE LOWER(device_id) = LOWER(?) AND (collection_status IN ('WAITING_FOR_COLLECTION', 'PENDING_COLLECTION') OR alarm_active = 1) ORDER BY created_at DESC LIMIT 1",
      )
      .get(params.deviceId) as DispensingCycleRow | undefined
  }

  if (!cycle) {
    throw new Error('No active pouch awaiting collection was found for this patient/device.')
  }

  const now = new Date()
  const nowIso = now.toISOString()
  const deadlineMs = cycle.collection_deadline ? new Date(cycle.collection_deadline).getTime() : now.getTime()
  const graceMs = cycle.grace_deadline ? new Date(cycle.grace_deadline).getTime() : deadlineMs + GRACE_WINDOW_MS

  let nextStatus: 'COLLECTED_ON_TIME' | 'COLLECTED_LATE' = 'COLLECTED_ON_TIME'
  let voiceMsg: string = VOICE_MESSAGES.COLLECTED_ON_TIME
  let voiceKey = `${cycle.id}:COLLECTED_ON_TIME`

  if (now.getTime() > deadlineMs) {
    nextStatus = 'COLLECTED_LATE'
    voiceMsg = VOICE_MESSAGES.COLLECTED_LATE
    voiceKey = `${cycle.id}:COLLECTED_LATE`
  }

  const wasAlarm = cycle.alarm_active === 1 || now.getTime() > graceMs

  db.prepare(
    `UPDATE dispensing_cycles
     SET actual_collection_time = ?, collection_status = ?, collection_method = ?,
         voice_stage = ?, alarm_active = 0, alarm_stopped_at = CASE WHEN alarm_active = 1 THEN ? ELSE alarm_stopped_at END,
         updated_at = ?
     WHERE id = ?`,
  ).run(nowIso, nextStatus, params.method, nextStatus, nowIso, nowIso, cycle.id)

  db.prepare(
    `INSERT INTO collection_events (id, cycle_id, patient_id, device_id, medicine_id, collection_time, collection_status, collection_method, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    shortId('COL'),
    cycle.id,
    cycle.patient_id,
    cycle.device_id,
    cycle.medicine_id,
    nowIso,
    nextStatus,
    params.method,
    'Pouch removal detected. Confirms pouch collection only, not medically verified ingestion.',
  )

  // Decrement medicine stock safely (never negative)
  if (cycle.medicine_id) {
    db.prepare('UPDATE medicines SET stock_quantity = MAX(0, stock_quantity - 1), updated_at = ? WHERE id = ?').run(
      nowIso,
      cycle.medicine_id,
    )
  }

  if (cycle.device_id) {
    db.prepare("UPDATE hardware_devices SET hardware_status = 'Idle', last_seen = ?, updated_at = ? WHERE LOWER(device_id) = LOWER(?)").run(
      nowIso,
      nowIso,
      cycle.device_id,
    )
    if (wasAlarm) {
      mqttService?.publishAlarmCommand(cycle.device_id, 'ALARM_OFF', cycle.id)
    }
  }

  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(cycle.patient_id) as PatientRow
  recordPatientActivity(
    cycle.patient_id,
    cycle.device_id,
    nextStatus,
    params.actor,
    `${cycle.medicine_name} pouch removed (${nextStatus.replaceAll('_', ' ')}). Confirms collection only, not verified ingestion.${wasAlarm ? ' Continuous emergency alarm stopped by verified pouch removal.' : ''}`,
  )

  // Notify admin & assigned client on late collection (or alarm clearance)
  if (nextStatus === 'COLLECTED_LATE' || wasAlarm) {
    const admin = getPrimaryAdminUser()
    const clientUserId = getClientUserId(cycle.client_id)
    const recipients = [...new Set([admin?.id, clientUserId].filter(Boolean) as string[])]
    const title = wasAlarm ? `Alarm Cleared – Pouch Collected (${patient.patient_name})` : `Late Collection – ${patient.patient_name}`
    const message = `${patient.patient_name} (${patient.id}) collected ${cycle.medicine_name} at ${formatISTTime(nowIso)} IST (${nextStatus === 'COLLECTED_LATE' ? 'after the 2-minute window' : 'on time'}). Note: pouch removal confirms collection, not ingestion.`
    for (const recipientUserId of recipients) {
      const notif = createNotification({
        recipientUserId,
        patientId: patient.id,
        alertId: cycle.emergency_alert_id,
        title,
        message,
        notificationType: 'COLLECTION_LATE',
        severity: wasAlarm ? 'Warning' : 'Info',
      })
      emitScopedEvent('notification:created', { notification: notif }, { userId: recipientUserId })
    }
  }

  const updated = db.prepare('SELECT * FROM dispensing_cycles WHERE id = ?').get(cycle.id) as DispensingCycleRow
  lastTriggerByPatient.delete(updated.patient_id)
  const eventPayload = {
    patientId: updated.patient_id,
    clientId: updated.client_id,
    deviceId: updated.device_id,
    cycle: updated,
    voiceMessage: voiceMsg,
    voiceKey,
    displayMessage:
      nextStatus === 'COLLECTED_ON_TIME' ? 'Medicine pouch collected on time.' : 'Medicine pouch collected late.',
  }
  emitScopedEvent('patient:state', eventPayload, { clientId: updated.client_id, patientId: updated.patient_id })
  io.emit('patient:state', eventPayload)
  return updated
}

export function cancelDispenseCycle(
  patientId: string,
  actor: string,
  reason: string,
  io: SocketIOServer,
  mqttService?: MqttService,
): DispensingCycleRow {
  const cycle = db
    .prepare(
      "SELECT * FROM dispensing_cycles WHERE patient_id = ? AND (collection_status IN ('WAITING_FOR_COLLECTION', 'PENDING_COLLECTION') OR alarm_active = 1) ORDER BY created_at DESC LIMIT 1",
    )
    .get(patientId) as DispensingCycleRow | undefined
  if (!cycle) {
    throw new Error('No active dispensing cycle to cancel for this patient.')
  }

  const nowIso = new Date().toISOString()
  db.prepare(
    `UPDATE dispensing_cycles
     SET collection_status = 'CANCELLED_BY_ADMIN', alarm_active = 0,
         alarm_stopped_at = CASE WHEN alarm_active = 1 THEN ? ELSE alarm_stopped_at END,
         notes = ?, updated_at = ?
     WHERE id = ?`,
  ).run(nowIso, `Cancelled by ${actor}: ${reason}`, nowIso, cycle.id)

  if (cycle.device_id) {
    db.prepare("UPDATE hardware_devices SET hardware_status = 'Idle', updated_at = ? WHERE LOWER(device_id) = LOWER(?)").run(
      nowIso,
      cycle.device_id,
    )
    mqttService?.publishAlarmCommand(cycle.device_id, 'CANCEL', cycle.id)
  }

  recordPatientActivity(
    cycle.patient_id,
    cycle.device_id,
    'CYCLE_CANCELLED_BY_ADMIN',
    actor,
    `Authorized cancellation of dispensing cycle ${cycle.id} for ${cycle.medicine_name}. Reason: ${reason}`,
  )

  const updated = db.prepare('SELECT * FROM dispensing_cycles WHERE id = ?').get(cycle.id) as DispensingCycleRow
  emitScopedEvent(
    'patient:state',
    { patientId: updated.patient_id, clientId: updated.client_id, deviceId: updated.device_id, cycle: updated, displayMessage: 'Dispensing cycle cancelled by administrator.' },
    { clientId: updated.client_id, patientId: updated.patient_id },
  )
  io.emit('patient:state', { patientId: updated.patient_id, deviceId: updated.device_id, cycle: updated })
  return updated
}

export function recordDeviceError(patientId: string, actor: string, reason: string, io: SocketIOServer) {
  const patient = db.prepare('SELECT * FROM patients WHERE id = ? LIMIT 1').get(patientId) as PatientRow | undefined
  if (!patient) throw new Error('Patient not found.')
  const device = db.prepare('SELECT * FROM hardware_devices WHERE patient_id = ? LIMIT 1').get(patient.id) as
    | HardwareDeviceRow
    | undefined
  const now = new Date()
  const nowIso = now.toISOString()
  const ist = getISTDateAndTime(now)
  const cycleId = shortId('CYC')
  const deviceId = device?.device_id ?? null

  db.prepare(
    `INSERT INTO dispensing_cycles (
      id, idempotency_key, patient_id, client_id, device_id, medicine_id, schedule_id,
      medicine_name, prescribed_dosage, scheduled_date, scheduled_time, scheduled_at,
      dispensing_time, collection_status, voice_stage, alarm_active, notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, NULL, NULL, 'Device Diagnostics', '', ?, ?, ?, ?, 'DEVICE_ERROR', 'NONE', 0, ?, ?, ?)`,
  ).run(cycleId, `err:${cycleId}`, patient.id, patient.assigned_client_id, deviceId, ist.date, ist.timeHHMM, nowIso, nowIso, reason, nowIso, nowIso)

  if (device) {
    db.prepare("UPDATE hardware_devices SET hardware_status = 'Error', updated_at = ? WHERE id = ?").run(nowIso, device.id)
  }

  recordPatientActivity(patient.id, deviceId, 'DEVICE_ERROR', actor, `Hardware error recorded separately from missed collection: ${reason}`)

  const admin = getPrimaryAdminUser()
  const clientUserId = getClientUserId(patient.assigned_client_id)
  for (const recipientUserId of [...new Set([admin?.id, clientUserId].filter(Boolean) as string[])]) {
    const notif = createNotification({
      recipientUserId,
      patientId: patient.id,
      title: `Device Error – ${patient.patient_name}`,
      message: `Hardware device ${deviceId || 'Unassigned'} for ${patient.patient_name} (${patient.id}) reported an error: ${reason}. This is logged separately from missed medicine collection.`,
      notificationType: 'DEVICE_ERROR',
      severity: 'Warning',
    })
    emitScopedEvent('notification:created', { notification: notif }, { userId: recipientUserId })
  }

  const cycle = db.prepare('SELECT * FROM dispensing_cycles WHERE id = ?').get(cycleId) as DispensingCycleRow
  emitScopedEvent('patient:state', { patientId: patient.id, clientId: patient.assigned_client_id, deviceId, cycle }, {
    clientId: patient.assigned_client_id,
    patientId: patient.id,
  })
  io.emit('patient:state', { patientId: patient.id, deviceId, cycle })
  return cycle
}

function triggerEmergencyForCycle(cycle: DispensingCycleRow, nowIso: string, io: SocketIOServer, mqttService?: MqttService) {
  if (cycle.emergency_alert_id) return

  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(cycle.patient_id) as PatientRow | undefined
  if (!patient) return
  const device = cycle.device_id
    ? (db.prepare('SELECT * FROM hardware_devices WHERE LOWER(device_id) = LOWER(?)').get(cycle.device_id) as
        | HardwareDeviceRow
        | undefined)
    : undefined
  const clientName = getClientName(cycle.client_id)
  const alertId = shortId('ALT')

  const settings = getEscalationSettings()
  const ackDeadlineIso = new Date(Date.now() + settings.client_ack_minutes * 60_000).toISOString()

  const insertInfo = db
    .prepare(
      `INSERT OR IGNORE INTO emergency_alerts (
        id, cycle_id, patient_id, client_id, follow_up_client_id, device_id, medicine_id, medicine_name,
        scheduled_time, initial_reminder_time, window_expired_time, alert_triggered_at,
        alert_status, medicine_collection_status, client_follow_up_status, admin_supervision_status,
        priority, escalation_level, ack_deadline_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'NEW', 'MISSED', 'NEW', 'NOT_REVIEWED', 'CRITICAL', 1, ?, ?)`,
    )
    .run(
      alertId,
      cycle.id,
      patient.id,
      cycle.client_id,
      cycle.client_id,
      cycle.device_id,
      cycle.medicine_id,
      cycle.medicine_name,
      cycle.scheduled_time,
      cycle.initial_reminder_time,
      cycle.collection_deadline,
      nowIso,
      ackDeadlineIso,
      nowIso,
    )

  if (Number(insertInfo.changes) === 0) return

  recordAlertFollowUp({
    alertId,
    userName: 'MediMate System',
    userRole: 'SYSTEM',
    actionType: 'EMERGENCY_GENERATED',
    notes: `Missed-dose emergency generated after 2m waiting window + 10s alert for ${cycle.medicine_name}. Physical alarm active on ${cycle.device_id || 'Unassigned'}.`,
  })

  db.prepare(
    `UPDATE dispensing_cycles
     SET collection_status = 'MISSED', alarm_active = 1, alarm_triggered_at = ?,
         emergency_alert_id = ?, voice_stage = 'ALARM', updated_at = ?
     WHERE id = ?`,
  ).run(nowIso, alertId, nowIso, cycle.id)

  if (device) {
    db.prepare("UPDATE hardware_devices SET hardware_status = 'Emergency Alarm', updated_at = ? WHERE id = ?").run(
      nowIso,
      device.id,
    )
    mqttService?.publishAlarmCommand(device.device_id, 'ALARM_ON', cycle.id)
  }

  const schedDisplay = cycle.scheduled_at ? `${formatISTTime(cycle.scheduled_at)} IST` : cycle.scheduled_time
  const deadlineDisplay = cycle.collection_deadline ? `${formatISTTime(cycle.collection_deadline)} IST` : '—'
  const alarmDisplay = `${formatISTTime(nowIso)} IST`

  const message = [
    `${patient.patient_name} (${patient.id}) has not collected the scheduled medicine.`,
    `Assigned Client: ${clientName}`,
    `Medicine: ${cycle.medicine_name}${cycle.prescribed_dosage ? ` (${cycle.prescribed_dosage})` : ''}`,
    `Scheduled Time: ${schedDisplay}`,
    `Two-Minute Collection Deadline: ${deadlineDisplay}`,
    `Final Reminder Completed: ${alarmDisplay}`,
    `Emergency Alert Time: ${alarmDisplay}`,
    `Device ID: ${cycle.device_id || 'Unassigned'} (${device?.connection_status || 'Offline'})`,
    `Collection Status: MISSED`,
    '',
    'Please contact the patient and check their condition.',
  ].join('\n')

  const admin = getPrimaryAdminUser()
  const clientUserId = getClientUserId(cycle.client_id)
  const recipients = [...new Set([admin?.id, clientUserId].filter(Boolean) as string[])]

  for (const recipientUserId of recipients) {
    const notif = createNotification({
      recipientUserId,
      patientId: patient.id,
      alertId,
      title: 'URGENT – PATIENT MISSED MEDICINE COLLECTION',
      message,
      notificationType: 'EMERGENCY_ALERT',
      severity: 'Critical',
      deliveryStatus: 'Delivered',
    })
    emitScopedEvent('notification:created', { notification: notif }, { userId: recipientUserId })
    recordAlertFollowUp({
      alertId,
      userName: 'MediMate System',
      userRole: 'SYSTEM',
      actionType: recipientUserId === admin?.id ? 'ADMIN_NOTIFICATION_SENT' : 'CLIENT_NOTIFICATION_SENT',
      notes: `Emergency notification delivered to ${recipientUserId === admin?.id ? 'Main Administrator' : clientName}.`,
    })
  }

  recordPatientActivity(
    patient.id,
    cycle.device_id,
    'EMERGENCY_ALARM_TRIGGERED',
    'system',
    `Continuous emergency alarm activated for ${cycle.medicine_name} after 2m 10s without pouch removal. Notifications sent to Admin and assigned Client.`,
  )

  const updatedCycle = db.prepare('SELECT * FROM dispensing_cycles WHERE id = ?').get(cycle.id) as DispensingCycleRow
  const alert = db.prepare('SELECT * FROM emergency_alerts WHERE id = ?').get(alertId) as EmergencyAlertRow

  const payload = {
    patientId: patient.id,
    clientId: cycle.client_id,
    deviceId: cycle.device_id,
    cycle: updatedCycle,
    alert,
    displayMessage: 'EMERGENCY: Medicine collection overdue.',
  }
  emitScopedEvent('patient:state', payload, { clientId: cycle.client_id, patientId: patient.id })
  emitScopedEvent('alert:created', { alert }, { clientId: cycle.client_id, patientId: patient.id })
  io.emit('alert:created', { alert })
  io.emit('patient:state', payload)
}

export type AutoTriggerStatus = {
  scheduleId: string
  medicineName: string
  scheduledDate: string
  scheduledTime: string
  status: 'TRIGGER_FAILED' | 'BLOCKED_BY_ACTIVE_CYCLE' | 'DISPENSED_SIMULATION'
  reason: string
  at: string
}

const lastTriggerByPatient = new Map<string, AutoTriggerStatus>()
const loggedFailureKeys = new Set<string>()

export function getLastAutoTriggerStatus(patientId: string): AutoTriggerStatus | null {
  return lastTriggerByPatient.get(patientId) ?? null
}

export function clearLastAutoTriggerStatus(patientId: string) {
  lastTriggerByPatient.delete(patientId)
}

export function startWorkflowEngine(io: SocketIOServer, mqttService: MqttService) {
  let running = false
  const tick = () => {
    if (running) return
    running = true
    try {
      const now = new Date()
      const nowMs = now.getTime()
      const nowIso = now.toISOString()
      const ist = getISTDateAndTime(now)

      // 1. Check active schedules matching current IST date & HH:MM
      const activeSchedules = db
        .prepare(
          `SELECT s.*, p.status AS patient_status, m.status AS medicine_status, m.medicine_name
           FROM medicine_schedules s
           JOIN patients p ON p.id = s.patient_id
           JOIN medicines m ON m.id = s.medicine_id
           WHERE s.status = 'Active' AND s.verified_against_prescription = 1
             AND p.status = 'Active' AND m.status = 'Active'
             AND s.scheduled_time = ?
             AND s.start_date <= ?
             AND (s.end_date IS NULL OR s.end_date = '' OR s.end_date >= ?)`,
        )
        .all(ist.timeHHMM, ist.date, ist.date) as Array<ScheduleRow & { patient_status: string; medicine_status: string; medicine_name: string }>

      for (const sched of activeSchedules) {
        const days = sched.schedule_days || 'Daily'
        if (days !== 'Daily' && !days.toLowerCase().includes(ist.dayShort.toLowerCase().slice(0, 3))) {
          continue
        }
        try {
          const result = startDispenseCycle(
            {
              patientId: sched.patient_id,
              medicineId: sched.medicine_id,
              scheduleId: sched.id,
              scheduledDate: ist.date,
              scheduledTime: sched.scheduled_time,
              actor: 'scheduler',
              source: 'AUTO_SCHEDULE',
            },
            io,
            mqttService,
          )
          if (!result.duplicate) {
            const dev = db.prepare('SELECT connection_status FROM hardware_devices WHERE patient_id = ? LIMIT 1').get(sched.patient_id) as { connection_status: string } | undefined
            lastTriggerByPatient.set(sched.patient_id, {
              scheduleId: sched.id,
              medicineName: sched.medicine_name,
              scheduledDate: ist.date,
              scheduledTime: sched.scheduled_time,
              status: 'DISPENSED_SIMULATION',
              reason: dev?.connection_status === 'Online'
                ? 'Dispensing command dispatched to online hardware unit.'
                : 'Simulation mode dispensing cycle started and waiting for pouch collection.',
              at: nowIso,
            })
          }
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : 'Automatic schedule trigger failed.'
          const failKey = `${sched.id}:${ist.date}:${sched.scheduled_time}`
          const isBlocked = errMsg.toLowerCase().includes('already active')
          const statusObj: AutoTriggerStatus = {
            scheduleId: sched.id,
            medicineName: sched.medicine_name,
            scheduledDate: ist.date,
            scheduledTime: sched.scheduled_time,
            status: isBlocked ? 'BLOCKED_BY_ACTIVE_CYCLE' : 'TRIGGER_FAILED',
            reason: errMsg,
            at: nowIso,
          }
          lastTriggerByPatient.set(sched.patient_id, statusObj)
          if (!loggedFailureKeys.has(failKey)) {
            loggedFailureKeys.add(failKey)
            recordPatientActivity(
              sched.patient_id,
              null,
              isBlocked ? 'AUTO_TRIGGER_BLOCKED' : 'AUTO_TRIGGER_FAILED',
              'scheduler',
              `Auto-trigger for ${sched.medicine_name} (${sched.scheduled_time} IST) could not run: ${errMsg}`,
            )
            emitScopedEvent(
              'patient:state',
              { patientId: sched.patient_id, triggerStatus: statusObj },
              { patientId: sched.patient_id },
            )
          }
        }
      }

      // 2. Step 2 -> Step 3 (2-minute window expired -> 10-second grace period + voice reminder)
      const expiredTwoMin = db
        .prepare(
          "SELECT * FROM dispensing_cycles WHERE collection_status = 'WAITING_FOR_COLLECTION' AND collection_deadline IS NOT NULL",
        )
        .all() as DispensingCycleRow[]

      for (const cycle of expiredTwoMin) {
        if (nowMs < new Date(cycle.collection_deadline!).getTime()) continue

        db.prepare(
          "UPDATE dispensing_cycles SET collection_status = 'PENDING_COLLECTION', voice_stage = 'REMINDER_EXPIRED', updated_at = ? WHERE id = ?",
        ).run(nowIso, cycle.id)

        if (cycle.device_id) {
          db.prepare("UPDATE hardware_devices SET hardware_status = 'Grace Period', updated_at = ? WHERE LOWER(device_id) = LOWER(?)").run(
            nowIso,
            cycle.device_id,
          )
        }

        recordPatientActivity(
          cycle.patient_id,
          cycle.device_id,
          'PATIENT_ALERT_NOTIFICATION',
          'system',
          `Two-minute collection window expired for ${cycle.medicine_name}. Patient alert notification sent and 10-second countdown started.`,
        )

        const admin = getPrimaryAdminUser()
        const clientUserId = getClientUserId(cycle.client_id)
        const patient = db.prepare('SELECT patient_name FROM patients WHERE id = ?').get(cycle.patient_id) as { patient_name: string } | undefined
        for (const recipientUserId of [...new Set([admin?.id, clientUserId].filter(Boolean) as string[])]) {
          const notif = createNotification({
            recipientUserId,
            patientId: cycle.patient_id,
            title: `Patient Alert Active – ${patient?.patient_name || cycle.patient_id}`,
            message: `REMINDER! Your medicine pouch is still waiting. Please collect it immediately. (${cycle.medicine_name} · 10-second alert countdown active)`,
            notificationType: 'PATIENT_ALERT_NOTIFICATION',
            severity: 'Warning',
          })
          emitScopedEvent('notification:created', { notification: notif }, { userId: recipientUserId })
        }

        const updated = db.prepare('SELECT * FROM dispensing_cycles WHERE id = ?').get(cycle.id) as DispensingCycleRow
        emitScopedEvent(
          'patient:state',
          {
            patientId: updated.patient_id,
            clientId: updated.client_id,
            deviceId: updated.device_id,
            cycle: updated,
            voiceMessage: VOICE_MESSAGES.REMINDER_EXPIRED,
            voiceKey: `${updated.id}:REMINDER_EXPIRED`,
            displayMessage: 'Final collection reminder.',
          },
          { clientId: updated.client_id, patientId: updated.patient_id },
        )
      }

      // 3. Step 4 -> Step 5 (2m + 10s grace expired -> continuous emergency alarm)
      const expiredGrace = db
        .prepare(
          "SELECT * FROM dispensing_cycles WHERE collection_status = 'PENDING_COLLECTION' AND grace_deadline IS NOT NULL",
        )
        .all() as DispensingCycleRow[]

      for (const cycle of expiredGrace) {
        if (nowMs < new Date(cycle.grace_deadline!).getTime()) continue
        triggerEmergencyForCycle(cycle, nowIso, io, mqttService)
      }

      // 4. Auto-escalation check: Client failed to acknowledge within configurable deadline
      const unackedOverdue = db
        .prepare(
          `SELECT ea.*, p.patient_name, c.client_name
           FROM emergency_alerts ea
           JOIN patients p ON p.id = ea.patient_id
           LEFT JOIN clients c ON c.id = COALESCE(ea.follow_up_client_id, ea.client_id)
           WHERE ea.escalation_notified_at IS NULL
             AND ea.ack_deadline_at IS NOT NULL
             AND ea.client_follow_up_status = 'NEW'
             AND NOT EXISTS (SELECT 1 FROM client_acknowledgements ca WHERE ca.alert_id = ea.id)`,
        )
        .all() as Array<EmergencyAlertRow & { patient_name: string; client_name: string | null }>

      for (const alert of unackedOverdue) {
        if (nowMs < new Date((alert as unknown as { ack_deadline_at: string }).ack_deadline_at).getTime()) continue
        db.prepare(
          `UPDATE emergency_alerts
           SET escalation_level = CASE WHEN escalation_level < 2 THEN 2 ELSE escalation_level END,
               client_follow_up_status = CASE WHEN client_follow_up_status = 'NEW' THEN 'ESCALATED' ELSE client_follow_up_status END,
               admin_supervision_status = CASE WHEN admin_supervision_status = 'NOT_REVIEWED' THEN 'INTERVENTION_REQUIRED' ELSE admin_supervision_status END,
               escalation_notified_at = ?, updated_at = ?
           WHERE id = ?`,
        ).run(nowIso, nowIso, alert.id)

        db.prepare(
          `INSERT INTO alert_escalations (id, alert_id, escalation_level, escalated_by_user_id, escalation_reason, escalation_status, created_at)
           VALUES (?, ?, 2, NULL, ?, 'ACTIVE', ?)`,
        ).run(shortId('ESC'), alert.id, 'Client acknowledgement overdue past configured deadline.', nowIso)

        recordAlertFollowUp({
          alertId: alert.id,
          userName: 'MediMate Escalation Engine',
          userRole: 'SYSTEM',
          actionType: 'ESCALATION_GENERATED',
          notes: `LEVEL 2 escalation: Client (${alert.client_name || 'Unassigned'}) failed to acknowledge within the configured deadline.`,
        })

        const admin = getPrimaryAdminUser()
        if (admin) {
          const notif = createNotification({
            recipientUserId: admin.id,
            patientId: alert.patient_id,
            alertId: alert.id,
            title: `ESCALATION (Level 2) – Client Unacknowledged (${alert.patient_name})`,
            message: `${alert.client_name || 'Assigned client'} has not acknowledged missed-dose emergency ${alert.id} for ${alert.patient_name} within the configured threshold.`,
            notificationType: 'CLIENT_ACK_OVERDUE',
            severity: 'Critical',
          })
          emitScopedEvent('notification:created', { notification: notif }, { userId: admin.id })
        }
        emitScopedEvent('alert:updated', { alertId: alert.id }, { clientId: alert.client_id, patientId: alert.patient_id })
      }
    } catch (err) {
      console.error('[WorkflowEngine] Tick error:', err)
    } finally {
      running = false
    }
  }

  return setInterval(tick, 1000)
}

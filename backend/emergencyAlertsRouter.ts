import { Router, type Request, type Response, type NextFunction } from 'express'
import { z } from 'zod'
import {
  createNotification,
  db,
  getClientById,
  getEscalationSettings,
  getPrimaryAdminUser,
  recordAlertFollowUp,
  recordAudit,
  recordPatientActivity,
  shortId,
  type AdminSupervisionStatus,
  type AlertStatus,
  type PublicUser,
} from './db.js'
import { emitScopedEvent } from './workflowEngine.js'

type AuthedRequest = Request & { user?: PublicUser }

const CONTACT_OUTCOMES = [
  'Contact Successful',
  'No Answer',
  'Phone Switched Off',
  'Invalid Number',
  'Patient Unavailable',
] as const

const CLIENT_STATUSES: AlertStatus[] = [
  'NEW',
  'ACKNOWLEDGED',
  'CONTACTING_PATIENT',
  'FOLLOW_UP_IN_PROGRESS',
  'RESOLVED',
  'ESCALATED',
]

const ADMIN_SUPERVISION_STATUSES: AdminSupervisionStatus[] = [
  'NOT_REVIEWED',
  'REVIEWED',
  'MONITORING',
  'INTERVENTION_REQUIRED',
  'ESCALATED',
  'ADMINISTRATIVELY_CLOSED',
]

function getClientUserId(clientId: string | null): string | null {
  if (!clientId) return null
  const row = db.prepare('SELECT user_id FROM clients WHERE id = ? LIMIT 1').get(clientId) as { user_id: string } | undefined
  return row?.user_id ?? null
}

function getAlertEnrichedById(alertId: string) {
  return db
    .prepare(
      `SELECT ea.*,
              p.patient_name, p.contact_number, p.emergency_contact, p.age, p.gender,
              c.client_name, c.phone AS client_phone,
              fc.client_name AS follow_up_client_name, fc.phone AS follow_up_client_phone,
              hd.device_name, hd.connection_status AS hardware_connection_status, hd.hardware_status,
              dc.dispensing_time, dc.actual_collection_time, dc.collection_status AS live_collection_status,
              dc.alarm_active, dc.alarm_triggered_at, dc.prescribed_dosage,
              ca.id AS client_ack_id, ca.client_user_id AS client_ack_user_id, ca.acknowledged_at AS client_acknowledged_at, ca.acknowledgement_notes AS client_ack_notes,
              cau.name AS client_ack_user_name,
              aa.id AS admin_ack_id, aa.admin_user_id AS admin_ack_user_id, aa.acknowledged_at AS admin_acknowledged_at, aa.admin_notes AS admin_ack_notes,
              aau.name AS admin_ack_user_name,
              (SELECT af.created_at FROM alert_follow_ups af WHERE af.alert_id = ea.id AND af.action_type = 'PATIENT_CONTACT_ATTEMPT' ORDER BY af.created_at DESC LIMIT 1) AS last_contact_at,
              (SELECT af.contact_outcome FROM alert_follow_ups af WHERE af.alert_id = ea.id AND af.action_type = 'PATIENT_CONTACT_ATTEMPT' ORDER BY af.created_at DESC LIMIT 1) AS last_contact_outcome
       FROM emergency_alerts ea
       JOIN patients p ON p.id = ea.patient_id
       LEFT JOIN clients c ON c.id = ea.client_id
       LEFT JOIN clients fc ON fc.id = COALESCE(ea.follow_up_client_id, ea.client_id)
       LEFT JOIN hardware_devices hd ON LOWER(hd.device_id) = LOWER(ea.device_id)
       LEFT JOIN dispensing_cycles dc ON dc.id = ea.cycle_id
       LEFT JOIN client_acknowledgements ca ON ca.alert_id = ea.id
       LEFT JOIN users cau ON cau.id = ca.client_user_id
       LEFT JOIN admin_acknowledgements aa ON aa.alert_id = ea.id
       LEFT JOIN users aau ON aau.id = aa.admin_user_id
       WHERE ea.id = ? LIMIT 1`,
    )
    .get(alertId) as Record<string, unknown> | undefined
}

function getEffectiveClientId(alert: Record<string, unknown>): string | null {
  return (alert.follow_up_client_id as string | null) || (alert.client_id as string | null) || null
}

function canClientAccessAlert(user: PublicUser, alert: Record<string, unknown>): boolean {
  if (user.role === 'ADMIN') return true
  if (!user.client_id) return false
  return alert.client_id === user.client_id || alert.follow_up_client_id === user.client_id
}

export function createEmergencyAlertsRouter(
  requireAuth: (req: AuthedRequest, res: Response, next: NextFunction) => void,
  requireAdmin: (req: AuthedRequest, res: Response, next: NextFunction) => void,
) {
  const router = Router()

  // Escalation Settings (Admin)
  router.get('/admin/escalation-settings', requireAuth, requireAdmin, (_req, res) => {
    res.json({ settings: getEscalationSettings() })
  })

  router.put('/admin/escalation-settings', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const parsed = z
      .object({
        clientAckMinutes: z.coerce.number().int().min(1).max(240),
        level3Minutes: z.coerce.number().int().min(2).max(480),
        level4Minutes: z.coerce.number().int().min(3).max(720),
      })
      .safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid settings.' })
    db.prepare(
      'UPDATE escalation_settings SET client_ack_minutes = ?, level3_minutes = ?, level4_minutes = ?, updated_by = ?, updated_at = ? WHERE id = 1',
    ).run(parsed.data.clientAckMinutes, parsed.data.level3Minutes, parsed.data.level4Minutes, req.user!.email, new Date().toISOString())
    recordAudit(req.user!.email, 'UPDATE_ESCALATION_SETTINGS', 'escalation_settings', '1', `Thresholds: ${parsed.data.clientAckMinutes}/${parsed.data.level3Minutes}/${parsed.data.level4Minutes} min.`)
    res.json({ settings: getEscalationSettings(), message: 'Escalation thresholds updated.' })
  })

  // GET /api/emergency-alerts — summary counts + search + multi-filters + pagination
  router.get('/emergency-alerts', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!
    const baseClauses: string[] = []
    const baseParams: string[] = []

    if (user.role === 'CLIENT') {
      baseClauses.push('(ea.client_id = ? OR ea.follow_up_client_id = ?)')
      baseParams.push(user.client_id || '__none__', user.client_id || '__none__')
    }

    const baseWhere = baseClauses.length ? `WHERE ${baseClauses.join(' AND ')}` : ''
    const allForCounts = db
      .prepare(
        `SELECT ea.client_follow_up_status, ea.admin_supervision_status, ea.escalation_level,
                (SELECT COUNT(*) FROM client_acknowledgements ca WHERE ca.alert_id = ea.id) AS is_client_acked
         FROM emergency_alerts ea ${baseWhere}`,
      )
      .all(...baseParams) as Array<{
      client_follow_up_status: string
      admin_supervision_status: string
      escalation_level: number
      is_client_acked: number
    }>

    const summary = {
      total: allForCounts.length,
      newAlerts: allForCounts.filter((a) => a.client_follow_up_status === 'NEW').length,
      unacknowledged: allForCounts.filter((a) => a.is_client_acked === 0).length,
      acknowledged: allForCounts.filter((a) => a.is_client_acked > 0).length,
      inProgress: allForCounts.filter((a) => ['CONTACTING_PATIENT', 'FOLLOW_UP_IN_PROGRESS'].includes(a.client_follow_up_status)).length,
      resolved: allForCounts.filter((a) => a.client_follow_up_status === 'RESOLVED').length,
      escalated: allForCounts.filter((a) => a.client_follow_up_status === 'ESCALATED' || a.admin_supervision_status === 'ESCALATED' || a.escalation_level >= 2).length,
    }

    // Filter clauses
    const clauses = [...baseClauses]
    const params = [...baseParams]
    const q = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : ''
    if (q) {
      clauses.push('(LOWER(ea.id) LIKE ? OR LOWER(p.patient_name) LIKE ? OR LOWER(ea.patient_id) LIKE ? OR LOWER(ea.medicine_name) LIKE ? OR LOWER(COALESCE(c.client_name, "")) LIKE ?)')
      const like = `%${q}%`
      params.push(like, like, like, like, like)
    }
    if (typeof req.query.clientId === 'string' && req.query.clientId && req.query.clientId !== 'All' && user.role === 'ADMIN') {
      clauses.push('(ea.client_id = ? OR ea.follow_up_client_id = ?)')
      params.push(req.query.clientId, req.query.clientId)
    }
    if (typeof req.query.followUpStatus === 'string' && req.query.followUpStatus && req.query.followUpStatus !== 'All') {
      if (req.query.followUpStatus === 'IN_PROGRESS') {
        clauses.push("ea.client_follow_up_status IN ('CONTACTING_PATIENT', 'FOLLOW_UP_IN_PROGRESS')")
      } else {
        clauses.push('ea.client_follow_up_status = ?')
        params.push(req.query.followUpStatus)
      }
    }
    if (typeof req.query.supervisionStatus === 'string' && req.query.supervisionStatus && req.query.supervisionStatus !== 'All') {
      clauses.push('ea.admin_supervision_status = ?')
      params.push(req.query.supervisionStatus)
    }
    if (typeof req.query.priority === 'string' && req.query.priority && req.query.priority !== 'All') {
      clauses.push('ea.priority = ?')
      params.push(req.query.priority)
    }
    if (typeof req.query.medicine === 'string' && req.query.medicine.trim()) {
      clauses.push('LOWER(ea.medicine_name) LIKE ?')
      params.push(`%${req.query.medicine.trim().toLowerCase()}%`)
    }
    if (typeof req.query.date === 'string' && req.query.date) {
      clauses.push('SUBSTR(ea.alert_triggered_at, 1, 10) = ?')
      params.push(req.query.date)
    }
    if (req.query.unacknowledged === 'true') {
      clauses.push('NOT EXISTS (SELECT 1 FROM client_acknowledgements ca WHERE ca.alert_id = ea.id)')
    }
    if (req.query.escalated === 'true') {
      clauses.push("(ea.client_follow_up_status = 'ESCALATED' OR ea.admin_supervision_status = 'ESCALATED' OR ea.escalation_level >= 2)")
    }

    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''
    const sortDir = req.query.sort === 'oldest' ? 'ASC' : 'DESC'
    const page = Math.max(1, Number(req.query.page || 1))
    const pageSize = Math.min(100, Math.max(5, Number(req.query.pageSize || 20)))
    const offset = (page - 1) * pageSize

    const totalFiltered = Number(
      (
        db
          .prepare(
            `SELECT COUNT(*) AS cnt FROM emergency_alerts ea
             JOIN patients p ON p.id = ea.patient_id
             LEFT JOIN clients c ON c.id = ea.client_id
             ${where}`,
          )
          .get(...params) as { cnt: number }
      ).cnt,
    )

    const alerts = db
      .prepare(
        `SELECT ea.*,
                p.patient_name, p.contact_number, p.emergency_contact,
                c.client_name, c.phone AS client_phone,
                fc.client_name AS follow_up_client_name,
                hd.device_name, hd.connection_status AS hardware_connection_status, hd.hardware_status,
                dc.dispensing_time, dc.actual_collection_time, dc.collection_status AS live_collection_status,
                dc.alarm_active, dc.prescribed_dosage,
                ca.acknowledged_at AS client_acknowledged_at, ca.acknowledgement_notes AS client_ack_notes,
                aa.acknowledged_at AS admin_acknowledged_at, aa.admin_notes AS admin_ack_notes,
                (SELECT af.created_at FROM alert_follow_ups af WHERE af.alert_id = ea.id AND af.action_type = 'PATIENT_CONTACT_ATTEMPT' ORDER BY af.created_at DESC LIMIT 1) AS last_contact_at,
                (SELECT af.contact_outcome FROM alert_follow_ups af WHERE af.alert_id = ea.id AND af.action_type = 'PATIENT_CONTACT_ATTEMPT' ORDER BY af.created_at DESC LIMIT 1) AS last_contact_outcome
         FROM emergency_alerts ea
         JOIN patients p ON p.id = ea.patient_id
         LEFT JOIN clients c ON c.id = ea.client_id
         LEFT JOIN clients fc ON fc.id = COALESCE(ea.follow_up_client_id, ea.client_id)
         LEFT JOIN hardware_devices hd ON LOWER(hd.device_id) = LOWER(ea.device_id)
         LEFT JOIN dispensing_cycles dc ON dc.id = ea.cycle_id
         LEFT JOIN client_acknowledgements ca ON ca.alert_id = ea.id
         LEFT JOIN admin_acknowledgements aa ON aa.alert_id = ea.id
         ${where}
         ORDER BY ea.alert_triggered_at ${sortDir}
         LIMIT ? OFFSET ?`,
      )
      .all(...params, pageSize, offset)

    res.json({ alerts, summary, pagination: { page, pageSize, total: totalFiltered, totalPages: Math.max(1, Math.ceil(totalFiltered / pageSize)) } })
  })

  // GET /api/emergency-alerts/:id — full detail + chronological timeline
  router.get('/emergency-alerts/:id', requireAuth, (req: AuthedRequest, res) => {
    const alert = getAlertEnrichedById(String(req.params.id))
    if (!alert) return res.status(404).json({ error: 'Emergency alert not found.' })
    if (!canClientAccessAlert(req.user!, alert)) {
      return res.status(403).json({ error: 'You are not authorized to view this emergency alert.' })
    }
    const timeline = db
      .prepare('SELECT * FROM alert_follow_ups WHERE alert_id = ? ORDER BY created_at ASC')
      .all(String(req.params.id))
    const escalations = db
      .prepare('SELECT * FROM alert_escalations WHERE alert_id = ? ORDER BY created_at DESC')
      .all(String(req.params.id))
    const reassignments = db
      .prepare(
        `SELECT r.*, pc.client_name AS previous_client_name, nc.client_name AS new_client_name, u.name AS reassigned_by_name
         FROM alert_reassignments r
         LEFT JOIN clients pc ON pc.id = r.previous_client_id
         LEFT JOIN clients nc ON nc.id = r.new_client_id
         LEFT JOIN users u ON u.id = r.reassigned_by_user_id
         WHERE r.alert_id = ? ORDER BY r.created_at DESC`,
      )
      .all(String(req.params.id))
    const contactAttempts = db
      .prepare("SELECT * FROM alert_follow_ups WHERE alert_id = ? AND action_type = 'PATIENT_CONTACT_ATTEMPT' ORDER BY created_at DESC")
      .all(String(req.params.id))

    res.json({
      alert,
      timeline,
      escalations,
      reassignments,
      contactAttempts,
      settings: getEscalationSettings(),
    })
  })

  // ---------- CLIENT ACTIONS (strictly isolated from Admin ack, collection status, & physical alarm!) ----------

  router.post('/emergency-alerts/:id/client/acknowledge', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!
    if (user.role !== 'CLIENT') return res.status(403).json({ error: 'Use the Admin Acknowledgement endpoint for administrator reviews.' })
    const alert = getAlertEnrichedById(String(req.params.id))
    if (!alert) return res.status(404).json({ error: 'Emergency alert not found.' })
    if (!canClientAccessAlert(user, alert)) return res.status(403).json({ error: 'Unauthorized access to this alert.' })

    const existingAck = db.prepare('SELECT id FROM client_acknowledgements WHERE alert_id = ?').get(String(req.params.id))
    if (existingAck) return res.status(409).json({ error: 'This alert has already been acknowledged by the client.' })

    const notes = String(req.body?.notes || '').trim()
    const now = new Date().toISOString()

    db.prepare(
      'INSERT INTO client_acknowledgements (id, alert_id, client_user_id, acknowledged_at, acknowledgement_notes) VALUES (?, ?, ?, ?, ?)',
    ).run(shortId('CACK'), String(req.params.id), user.id, now, notes)

    // ONLY update client_follow_up_status — NEVER admin_supervision_status, medicine_collection_status, or alarm_active!
    db.prepare(
      `UPDATE emergency_alerts
       SET client_follow_up_status = CASE WHEN client_follow_up_status IN ('NEW', 'ESCALATED') THEN 'ACKNOWLEDGED' ELSE client_follow_up_status END,
           alert_status = CASE WHEN alert_status IN ('NEW', 'ESCALATED') THEN 'ACKNOWLEDGED' ELSE alert_status END,
           acknowledged_at = COALESCE(acknowledged_at, ?),
           acknowledged_by = COALESCE(acknowledged_by, ?),
           updated_at = ?
       WHERE id = ?`,
    ).run(now, user.email, now, String(req.params.id))

    recordAlertFollowUp({
      alertId: String(req.params.id),
      userId: user.id,
      userName: user.name,
      userRole: 'CLIENT',
      actionType: 'CLIENT_ACKNOWLEDGED',
      notes: notes || 'Client acknowledged the missed-dose emergency alert. (Does NOT mark medicine collected or stop alarm.)',
    })
    recordPatientActivity(String(alert.patient_id), (alert.device_id as string) || null, 'CLIENT_ACKNOWLEDGED_ALERT', user.email, `Client acknowledged ${alert.id}.`)

    const admin = getPrimaryAdminUser()
    if (admin) {
      const notif = createNotification({
        recipientUserId: admin.id,
        patientId: String(alert.patient_id),
        alertId: String(req.params.id),
        title: `Client Acknowledged Alert – ${alert.patient_name}`,
        message: `${user.name} acknowledged missed-dose emergency ${alert.id} for ${alert.patient_name} (${alert.medicine_name}). Note: medicine collection status remains unchanged.`,
        notificationType: 'CLIENT_ACKNOWLEDGED',
        severity: 'Info',
      })
      emitScopedEvent('notification:created', { notification: notif }, { userId: admin.id })
    }

    const updated = getAlertEnrichedById(String(req.params.id))
    emitScopedEvent('alert:updated', { alert: updated }, { clientId: getEffectiveClientId(alert), patientId: String(alert.patient_id) })
    res.json({ alert: updated, message: 'Alert acknowledged. Admin has been notified. Note: physical alarm and medicine collection status remain unchanged.' })
  })

  router.post('/emergency-alerts/:id/client/contact', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!
    const alert = getAlertEnrichedById(String(req.params.id))
    if (!alert) return res.status(404).json({ error: 'Emergency alert not found.' })
    if (!canClientAccessAlert(user, alert)) return res.status(403).json({ error: 'Unauthorized access to this alert.' })

    const parsed = z
      .object({
        outcome: z.enum(CONTACT_OUTCOMES),
        contactStatus: z.string().trim().max(60).optional().default('Attempted'),
        notes: z.string().trim().max(500).optional().default(''),
      })
      .safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid contact attempt.' })

    const now = new Date().toISOString()
    recordAlertFollowUp({
      alertId: String(req.params.id),
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      actionType: 'PATIENT_CONTACT_ATTEMPT',
      contactOutcome: parsed.data.outcome,
      contactStatus: parsed.data.contactStatus,
      notes: parsed.data.notes || `Contact outcome: ${parsed.data.outcome}`,
    })

    if (user.role === 'CLIENT') {
      db.prepare(
        `UPDATE emergency_alerts
         SET client_follow_up_status = CASE WHEN client_follow_up_status IN ('NEW', 'ACKNOWLEDGED') THEN 'CONTACTING_PATIENT' ELSE client_follow_up_status END,
             updated_at = ?
         WHERE id = ?`,
      ).run(now, String(req.params.id))
    }

    const admin = getPrimaryAdminUser()
    if (admin && user.role === 'CLIENT') {
      const notif = createNotification({
        recipientUserId: admin.id,
        patientId: String(alert.patient_id),
        alertId: String(req.params.id),
        title: `Patient Contact Update – ${alert.patient_name}`,
        message: `${user.name} attempted to contact ${alert.patient_name}. Outcome: ${parsed.data.outcome}.${parsed.data.notes ? ` Notes: ${parsed.data.notes}` : ''}`,
        notificationType: 'PATIENT_CONTACT_UPDATE',
        severity: parsed.data.outcome === 'Contact Successful' ? 'Info' : 'Warning',
      })
      emitScopedEvent('notification:created', { notification: notif }, { userId: admin.id })
    }

    const updated = getAlertEnrichedById(String(req.params.id))
    emitScopedEvent('alert:updated', { alert: updated }, { clientId: getEffectiveClientId(alert), patientId: String(alert.patient_id) })
    res.status(201).json({ alert: updated, message: `Contact attempt recorded (${parsed.data.outcome}).` })
  })

  router.post('/emergency-alerts/:id/client/follow-up', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!
    const alert = getAlertEnrichedById(String(req.params.id))
    if (!alert) return res.status(404).json({ error: 'Emergency alert not found.' })
    if (!canClientAccessAlert(user, alert)) return res.status(403).json({ error: 'Unauthorized access to this alert.' })

    const parsed = z
      .object({
        attemptDetails: z.string().trim().max(300).optional().default(''),
        patientResponse: z.string().trim().max(300).optional().default(''),
        observations: z.string().trim().max(400).optional().default(''),
        actionTaken: z.string().trim().max(300).optional().default(''),
        additionalNotes: z.string().trim().max(500).optional().default(''),
      })
      .safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: 'Invalid follow-up notes.' })

    const combined = [
      parsed.data.attemptDetails && `Attempt: ${parsed.data.attemptDetails}`,
      parsed.data.patientResponse && `Response: ${parsed.data.patientResponse}`,
      parsed.data.observations && `Observations: ${parsed.data.observations}`,
      parsed.data.actionTaken && `Action: ${parsed.data.actionTaken}`,
      parsed.data.additionalNotes && `Notes: ${parsed.data.additionalNotes}`,
    ]
      .filter(Boolean)
      .join(' | ')

    if (!combined) return res.status(400).json({ error: 'Enter at least one follow-up note field.' })

    recordAlertFollowUp({
      alertId: String(req.params.id),
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      actionType: 'FOLLOW_UP_NOTES_ADDED',
      notes: combined,
      metadata: JSON.stringify(parsed.data),
    })

    if (user.role === 'CLIENT') {
      db.prepare(
        `UPDATE emergency_alerts
         SET client_follow_up_status = CASE WHEN client_follow_up_status IN ('NEW', 'ACKNOWLEDGED', 'CONTACTING_PATIENT') THEN 'FOLLOW_UP_IN_PROGRESS' ELSE client_follow_up_status END,
             action_taken = CASE WHEN ? != '' THEN ? ELSE action_taken END,
             updated_at = ?
         WHERE id = ?`,
      ).run(parsed.data.actionTaken, parsed.data.actionTaken, new Date().toISOString(), String(req.params.id))
    }

    const admin = getPrimaryAdminUser()
    if (admin && user.role === 'CLIENT') {
      const notif = createNotification({
        recipientUserId: admin.id,
        patientId: String(alert.patient_id),
        alertId: String(req.params.id),
        title: `Follow-up Notes Added – ${alert.patient_name}`,
        message: `${user.name} added follow-up notes on ${alert.id}: ${combined}`,
        notificationType: 'FOLLOW_UP_NOTES_ADDED',
        severity: 'Info',
      })
      emitScopedEvent('notification:created', { notification: notif }, { userId: admin.id })
    }

    const updated = getAlertEnrichedById(String(req.params.id))
    emitScopedEvent('alert:updated', { alert: updated }, { clientId: getEffectiveClientId(alert), patientId: String(alert.patient_id) })
    res.status(201).json({ alert: updated, message: 'Follow-up notes saved.' })
  })

  router.patch('/emergency-alerts/:id/client/status', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!
    const alert = getAlertEnrichedById(String(req.params.id))
    if (!alert) return res.status(404).json({ error: 'Emergency alert not found.' })
    if (!canClientAccessAlert(user, alert)) return res.status(403).json({ error: 'Unauthorized access to this alert.' })
    const status = req.body?.status as AlertStatus
    if (!CLIENT_STATUSES.includes(status)) return res.status(400).json({ error: 'Invalid client follow-up status.' })

    const now = new Date().toISOString()
    // Keep legacy alert_status compatible with older CHECK constraints while storing exact status in client_follow_up_status
    const legacyAlertStatus = status === 'FOLLOW_UP_IN_PROGRESS' ? 'CONTACTING_PATIENT' : status
    db.prepare('UPDATE emergency_alerts SET client_follow_up_status = ?, alert_status = ?, updated_at = ? WHERE id = ?').run(
      status,
      legacyAlertStatus,
      now,
      String(req.params.id),
    )
    recordAlertFollowUp({
      alertId: String(req.params.id),
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      actionType: 'STATUS_UPDATED',
      notes: `Client follow-up status updated to ${status}. (Medicine collection & admin supervision statuses unchanged.)`,
    })
    const updated = getAlertEnrichedById(String(req.params.id))
    emitScopedEvent('alert:updated', { alert: updated }, { clientId: getEffectiveClientId(alert), patientId: String(alert.patient_id) })
    res.json({ alert: updated, message: `Client follow-up status updated to ${status}.` })
  })

  router.post('/emergency-alerts/:id/client/resolve', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!
    const alert = getAlertEnrichedById(String(req.params.id))
    if (!alert) return res.status(404).json({ error: 'Emergency alert not found.' })
    if (!canClientAccessAlert(user, alert)) return res.status(403).json({ error: 'Unauthorized access to this alert.' })

    const parsed = z
      .object({
        reason: z.string().trim().min(2, 'Resolution reason is required.').max(200),
        outcome: z.string().trim().min(2, 'Follow-up outcome is required.').max(200),
        notes: z.string().trim().min(2, 'Resolution notes are required.').max(500),
      })
      .safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Complete all resolution fields.' })

    const now = new Date().toISOString()
    // CRITICAL: Does NOT alter medicine_collection_status, admin_supervision_status, or physical alarm!
    db.prepare(
      `UPDATE emergency_alerts
       SET client_follow_up_status = 'RESOLVED', alert_status = 'RESOLVED',
           client_resolution_reason = ?, client_resolution_outcome = ?, client_resolution_notes = ?,
           client_resolved_by = ?, client_resolved_at = ?, resolution_notes = ?, resolved_at = ?, updated_at = ?
       WHERE id = ?`,
    ).run(parsed.data.reason, parsed.data.outcome, parsed.data.notes, user.id, now, parsed.data.notes, now, now, String(req.params.id))

    recordAlertFollowUp({
      alertId: String(req.params.id),
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      actionType: 'CLIENT_RESOLVED',
      contactOutcome: parsed.data.outcome,
      notes: `Reason: ${parsed.data.reason} | Outcome: ${parsed.data.outcome} | Notes: ${parsed.data.notes} (Does NOT mark medicine collected or stop alarm.)`,
    })

    const admin = getPrimaryAdminUser()
    if (admin) {
      const notif = createNotification({
        recipientUserId: admin.id,
        patientId: String(alert.patient_id),
        alertId: String(req.params.id),
        title: `Client Resolved Follow-up – ${alert.patient_name}`,
        message: `${user.name} resolved follow-up for ${alert.id} (${alert.patient_name}). Reason: ${parsed.data.reason}. Outcome: ${parsed.data.outcome}. Medicine collection status remains independent (${alert.medicine_collection_status}).`,
        notificationType: 'CLIENT_RESOLVED_ALERT',
        severity: 'Info',
      })
      emitScopedEvent('notification:created', { notification: notif }, { userId: admin.id })
    }

    const updated = getAlertEnrichedById(String(req.params.id))
    emitScopedEvent('alert:updated', { alert: updated }, { clientId: getEffectiveClientId(alert), patientId: String(alert.patient_id) })
    res.json({
      alert: updated,
      message: 'Client follow-up marked RESOLVED. Reminder: this does NOT mark the medicine as collected or consumed.',
    })
  })

  // ---------- ADMIN ACTIONS (independent from Client ack, collection status, & physical alarm!) ----------

  router.post('/emergency-alerts/:id/admin/acknowledge', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const user = req.user!
    const alert = getAlertEnrichedById(String(req.params.id))
    if (!alert) return res.status(404).json({ error: 'Emergency alert not found.' })

    const existingAck = db.prepare('SELECT id FROM admin_acknowledgements WHERE alert_id = ?').get(String(req.params.id))
    if (existingAck) return res.status(409).json({ error: 'This alert has already been acknowledged by an administrator.' })

    const notes = String(req.body?.notes || '').trim()
    const now = new Date().toISOString()

    db.prepare('INSERT INTO admin_acknowledgements (id, alert_id, admin_user_id, acknowledged_at, admin_notes) VALUES (?, ?, ?, ?, ?)').run(
      shortId('AACK'),
      String(req.params.id),
      user.id,
      now,
      notes,
    )

    // ONLY update admin_supervision_status — NEVER client_follow_up_status, medicine_collection_status, or alarm_active!
    db.prepare(
      `UPDATE emergency_alerts
       SET admin_supervision_status = 'REVIEWED', updated_at = ?
       WHERE id = ?`,
    ).run(now, String(req.params.id))

    recordAlertFollowUp({
      alertId: String(req.params.id),
      userId: user.id,
      userName: user.name,
      userRole: 'ADMIN',
      actionType: 'ADMIN_ACKNOWLEDGED',
      notes: notes || 'Administrator independently reviewed & acknowledged alert. (Client status & medicine collection status unchanged.)',
    })
    recordAudit(user.email, 'ADMIN_ACK_ALERT', 'emergency_alerts', String(req.params.id), notes || 'Independent admin acknowledgement.')

    const updated = getAlertEnrichedById(String(req.params.id))
    emitScopedEvent('alert:updated', { alert: updated }, { clientId: getEffectiveClientId(alert), patientId: String(alert.patient_id) })
    res.json({ alert: updated, message: 'Admin acknowledgement recorded (REVIEWED). Client acknowledgement remains independent.' })
  })

  router.post('/emergency-alerts/:id/admin/notes', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const user = req.user!
    const alert = getAlertEnrichedById(String(req.params.id))
    if (!alert) return res.status(404).json({ error: 'Emergency alert not found.' })
    const notes = String(req.body?.notes || '').trim()
    if (!notes) return res.status(400).json({ error: 'Administrative note cannot be empty.' })
    const nextSupervision = ADMIN_SUPERVISION_STATUSES.includes(req.body?.supervisionStatus)
      ? (req.body.supervisionStatus as AdminSupervisionStatus)
      : (alert.admin_supervision_status as AdminSupervisionStatus)

    recordAlertFollowUp({
      alertId: String(req.params.id),
      userId: user.id,
      userName: user.name,
      userRole: 'ADMIN',
      actionType: 'ADMIN_NOTES_ADDED',
      notes,
    })
    db.prepare('UPDATE emergency_alerts SET admin_supervision_status = ?, updated_at = ? WHERE id = ?').run(
      nextSupervision,
      new Date().toISOString(),
      String(req.params.id),
    )
    const updated = getAlertEnrichedById(String(req.params.id))
    emitScopedEvent('alert:updated', { alert: updated }, { clientId: getEffectiveClientId(alert), patientId: String(alert.patient_id) })
    res.status(201).json({ alert: updated, message: 'Administrative note saved.' })
  })

  router.post('/emergency-alerts/:id/admin/intervene', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const user = req.user!
    const alert = getAlertEnrichedById(String(req.params.id))
    if (!alert) return res.status(404).json({ error: 'Emergency alert not found.' })
    const instructions = String(req.body?.instructions || '').trim()
    if (!instructions) return res.status(400).json({ error: 'Follow-up instructions are required.' })

    const supervision: AdminSupervisionStatus = ADMIN_SUPERVISION_STATUSES.includes(req.body?.supervisionStatus)
      ? req.body.supervisionStatus
      : 'INTERVENTION_REQUIRED'

    db.prepare('UPDATE emergency_alerts SET admin_supervision_status = ?, updated_at = ? WHERE id = ?').run(
      supervision,
      new Date().toISOString(),
      String(req.params.id),
    )
    recordAlertFollowUp({
      alertId: String(req.params.id),
      userId: user.id,
      userName: user.name,
      userRole: 'ADMIN',
      actionType: 'ADMIN_INTERVENTION',
      notes: `Additional follow-up requested: ${instructions}`,
    })

    const clientUserId = getClientUserId(getEffectiveClientId(alert))
    if (clientUserId) {
      const notif = createNotification({
        recipientUserId: clientUserId,
        patientId: String(alert.patient_id),
        alertId: String(req.params.id),
        title: `Admin Follow-up Requested – ${alert.patient_name}`,
        message: `Administrator requested follow-up on ${alert.id} (${alert.patient_name}): ${instructions}`,
        notificationType: 'ADMIN_FOLLOW_UP_INSTRUCTIONS',
        severity: 'Warning',
      })
      emitScopedEvent('notification:created', { notification: notif }, { userId: clientUserId })
    }

    const updated = getAlertEnrichedById(String(req.params.id))
    emitScopedEvent('alert:updated', { alert: updated }, { clientId: getEffectiveClientId(alert), patientId: String(alert.patient_id) })
    res.json({ alert: updated, message: 'Intervention logged and instructions sent to the assigned client.' })
  })

  router.post('/emergency-alerts/:id/admin/escalate', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const user = req.user!
    const alert = getAlertEnrichedById(String(req.params.id))
    if (!alert) return res.status(404).json({ error: 'Emergency alert not found.' })
    const level = Math.min(4, Math.max(2, Number(req.body?.level || 3)))
    const reason = String(req.body?.reason || '').trim()
    if (!reason) return res.status(400).json({ error: 'Escalation reason is required.' })

    const now = new Date().toISOString()
    db.prepare(
      'INSERT INTO alert_escalations (id, alert_id, escalation_level, escalated_by_user_id, escalation_reason, escalation_status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ).run(shortId('ESC'), String(req.params.id), level, user.id, reason, 'ACTIVE', now)

    db.prepare(
      `UPDATE emergency_alerts
       SET escalation_level = ?, admin_supervision_status = 'ESCALATED', priority = 'CRITICAL', updated_at = ?
       WHERE id = ?`,
    ).run(level, now, String(req.params.id))

    recordAlertFollowUp({
      alertId: String(req.params.id),
      userId: user.id,
      userName: user.name,
      userRole: 'ADMIN',
      actionType: 'ESCALATION_GENERATED',
      notes: `Escalated to LEVEL ${level}. Reason: ${reason}`,
    })

    const clientUserId = getClientUserId(getEffectiveClientId(alert))
    if (clientUserId) {
      const notif = createNotification({
        recipientUserId: clientUserId,
        patientId: String(alert.patient_id),
        alertId: String(req.params.id),
        title: `ALERT ESCALATED (Level ${level}) – ${alert.patient_name}`,
        message: `Emergency alert ${alert.id} escalated to Level ${level}. Reason: ${reason}`,
        notificationType: 'ALERT_ESCALATION',
        severity: 'Critical',
      })
      emitScopedEvent('notification:created', { notification: notif }, { userId: clientUserId })
    }

    const updated = getAlertEnrichedById(String(req.params.id))
    emitScopedEvent('alert:updated', { alert: updated }, { clientId: getEffectiveClientId(alert), patientId: String(alert.patient_id) })
    res.json({ alert: updated, message: `Alert escalated to Level ${level}.` })
  })

  router.post('/emergency-alerts/:id/admin/reassign', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const user = req.user!
    const alert = getAlertEnrichedById(String(req.params.id))
    if (!alert) return res.status(404).json({ error: 'Emergency alert not found.' })
    const newClientId = String(req.body?.newClientId || '').trim()
    const reason = String(req.body?.reason || '').trim()
    if (!newClientId || !reason) return res.status(400).json({ error: 'Select a client and provide a reassignment reason.' })
    const newClient = getClientById(newClientId)
    if (!newClient) return res.status(404).json({ error: 'Target client not found.' })

    const prevClientId = getEffectiveClientId(alert)
    const now = new Date().toISOString()

    // Preserves original patient.assigned_client_id; ONLY reassigns follow-up responsibility on this alert!
    db.prepare(
      'INSERT INTO alert_reassignments (id, alert_id, previous_client_id, new_client_id, reason, reassigned_by_user_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ).run(shortId('REA'), String(req.params.id), prevClientId, newClientId, reason, user.id, now)

    db.prepare('UPDATE emergency_alerts SET follow_up_client_id = ?, updated_at = ? WHERE id = ?').run(
      newClientId,
      now,
      String(req.params.id),
    )

    recordAlertFollowUp({
      alertId: String(req.params.id),
      userId: user.id,
      userName: user.name,
      userRole: 'ADMIN',
      actionType: 'REASSIGNED',
      notes: `Follow-up reassigned to ${newClient.client_name} (${newClientId}). Reason: ${reason}. Original patient ownership preserved.`,
    })
    recordAudit(user.email, 'REASSIGN_ALERT', 'emergency_alerts', String(req.params.id), `Reassigned to ${newClientId}: ${reason}`)

    const notif = createNotification({
      recipientUserId: newClient.user_id,
      patientId: String(alert.patient_id),
      alertId: String(req.params.id),
      title: `Reassigned Emergency Alert – ${alert.patient_name}`,
      message: `Administrator assigned follow-up responsibility for ${alert.id} (${alert.patient_name}, ${alert.medicine_name}) to your account. Reason: ${reason}`,
      notificationType: 'REASSIGNMENT',
      severity: 'Critical',
    })
    emitScopedEvent('notification:created', { notification: notif }, { userId: newClient.user_id })

    const updated = getAlertEnrichedById(String(req.params.id))
    emitScopedEvent('alert:updated', { alert: updated }, { clientId: newClientId, patientId: String(alert.patient_id) })
    if (prevClientId) emitScopedEvent('alert:updated', { alert: updated }, { clientId: prevClientId, patientId: String(alert.patient_id) })
    res.json({ alert: updated, message: `Follow-up reassigned to ${newClient.client_name}.` })
  })

  router.post('/emergency-alerts/:id/admin/close', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const user = req.user!
    const alert = getAlertEnrichedById(String(req.params.id))
    if (!alert) return res.status(404).json({ error: 'Emergency alert not found.' })
    const reason = String(req.body?.reason || '').trim()
    const notes = String(req.body?.notes || '').trim()
    if (!reason || !notes) return res.status(400).json({ error: 'Closure reason and resolution notes are required.' })

    const now = new Date().toISOString()
    // CRITICAL: Does NOT alter medicine_collection_status, client_follow_up_status, or physical alarm!
    db.prepare(
      `UPDATE emergency_alerts
       SET admin_supervision_status = 'ADMINISTRATIVELY_CLOSED',
           admin_resolution_reason = ?, admin_resolution_notes = ?, admin_closed_by = ?, admin_closed_at = ?, updated_at = ?
       WHERE id = ?`,
    ).run(reason, notes, user.id, now, now, String(req.params.id))

    recordAlertFollowUp({
      alertId: String(req.params.id),
      userId: user.id,
      userName: user.name,
      userRole: 'ADMIN',
      actionType: 'ADMINISTRATIVELY_CLOSED',
      notes: `Case closed by Admin. Reason: ${reason} | Notes: ${notes} (Does NOT mean medicine collected or consumed.)`,
    })
    recordAudit(user.email, 'CLOSE_ALERT_CASE', 'emergency_alerts', String(req.params.id), reason)

    const updated = getAlertEnrichedById(String(req.params.id))
    emitScopedEvent('alert:updated', { alert: updated }, { clientId: getEffectiveClientId(alert), patientId: String(alert.patient_id) })
    res.json({
      alert: updated,
      message: 'Administrative case closed (ADMINISTRATIVELY_CLOSED). Medicine collection status remains independent.',
    })
  })

  return router
}

import 'dotenv/config'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import express from 'express'
import http from 'node:http'
import cors from 'cors'
import helmetImport from 'helmet'
import rateLimitImport from 'express-rate-limit'
import { Server as SocketIOServer } from 'socket.io'
import jwt from 'jsonwebtoken'
import bcrypt from 'bcryptjs'
import { z } from 'zod'
import {
  assignCaregiverToPatientTx,
  createCaregiver,
  createClientAccount,
  createInquiry,
  createNotification,
  createResetRequest,
  db,
  deleteCaregiverTx,
  deleteInquiryById,
  deleteUserById,
  findCaregiverDuplicate,
  findRecentDuplicateInquiry,
  getCaregiverById,
  getCaregiverStats,
  getClientById,
  getClientByUserId,
  getDbFilePath,
  getInquiryById,
  getInquiryCounts,
  getPatientCaregiverInfo,
  getPrimaryAdminUser,
  getUserByEmail,
  getUserById,
  initDatabase,
  listAuditLogs,
  listCaregivers,
  listClients,
  listInquiries,
  listPrescriptionAuditLogs,
  listResetRequests,
  listUsers,
  recordAudit,
  recordPatientActivity,
  recordPrescriptionAudit,
  removeCaregiverAssignmentTx,
  resolveResetRequestsForUser,
  sanitizeUser,
  setCaregiverStatusTx,
  shortId,
  syncPatientAssignmentClient,
  updateCaregiver,
  updateClientUser,
  updateInquiry,
  updateLastLogin,
  updateUserPasswordHash,
  UPLOADS_DIR,
  type AlertStatus,
  type DispensingCycleRow,
  type EmergencyAlertRow,
  type HardwareDeviceRow,
  type InquiryStatus,
  type MedicalReportRow,
  type MedicineRow,
  type PatientRow,
  type PublicUser,
  type ScheduleRow,
  type UserRole,
} from './db.js'
import {
  cancelDispenseCycle,
  clearLastAutoTriggerStatus,
  computeNextUpcomingSchedule,
  confirmPouchCollection,
  emitScopedEvent,
  getISTDateAndTime,
  getLastAutoTriggerStatus,
  recordDeviceError,
  registerSseSubscriber,
  startDispenseCycle,
  startWorkflowEngine,
  unregisterSseSubscriber,
} from './workflowEngine.js'
import { MqttService } from './mqtt/mqttService.js'
import { createEmergencyAlertsRouter } from './emergencyAlertsRouter.js'

initDatabase()

const app = express()
const server = http.createServer(app)

// Normalize default exports for both ESM NodeNext and Vercel's CJS TypeScript wrapper
const helmet = ((helmetImport as unknown as { default?: (...args: unknown[]) => express.RequestHandler }).default ??
  helmetImport) as (...args: unknown[]) => express.RequestHandler
const rateLimit = ((rateLimitImport as unknown as { default?: (...args: unknown[]) => express.RequestHandler }).default ??
  rateLimitImport) as (...args: unknown[]) => express.RequestHandler

const isVercel = Boolean(process.env.VERCEL)
if (isVercel) {
  // Behind Vercel's edge proxy so express-rate-limit sees real client IPs via X-Forwarded-For
  app.set('trust proxy', 1)
}
const defaultOrigins = [
  ...(process.env.FRONTEND_URL || 'http://localhost:8443,http://localhost:5174,http://localhost:5173').split(','),
  process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '',
  process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '',
]
const allowedOrigins = Array.from(new Set(defaultOrigins.map((o) => o.trim()).filter(Boolean)))

const corsOriginCheck = (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
  if (!origin || allowedOrigins.includes(origin)) return callback(null, true)
  const err = new Error('Origin not allowed by CORS policy') as Error & { status?: number }
  err.status = 403
  return callback(err)
}

const io = new SocketIOServer(server, {
  cors: { origin: corsOriginCheck, credentials: true },
})

if (isVercel && !process.env.JWT_SECRET) {
  console.warn('[MediMate API] JWT_SECRET is not set on Vercel. Sessions will be invalidated across cold starts. Configure JWT_SECRET in Vercel Environment Variables.')
}
const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(48).toString('hex')
const PORT = Number(process.env.PORT || 4000)
const COOKIE_NAME = 'mm_token'

app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-origin' } }))
app.use(cors({ origin: corsOriginCheck, credentials: true }))
app.use(express.json({ limit: '15mb' })) // Allows base64 PDF/image medical report uploads up to ~10MB binary
app.use(rateLimit({ windowMs: 15 * 60 * 1000, max: 1000, standardHeaders: true, legacyHeaders: false }))

const mqttService = new MqttService(io)
if (!isVercel) {
  mqttService.connect()
  startWorkflowEngine(io, mqttService)
}

const failedAttempts = new Map<string, { count: number; lockedUntil: number }>()
type AuthedRequest = express.Request & { user?: PublicUser }

function parseCookieToken(cookieHeader: string, name: string): string | undefined {
  return cookieHeader
    .split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${name}=`))
    ?.slice(name.length + 1)
}

function setSessionCookie(res: express.Response, user: PublicUser) {
  const token = jwt.sign({ sub: user.id, role: user.role }, JWT_SECRET, { expiresIn: '8h', issuer: 'medimate-api' })
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 8 * 3600 * 1000,
  })
}

function clearSessionCookie(res: express.Response) {
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
  })
}

function requireAuth(req: AuthedRequest, res: express.Response, next: express.NextFunction) {
  const cookieToken = parseCookieToken(req.headers.cookie || '', COOKIE_NAME)
  const bearer = req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : undefined
  const token = cookieToken || bearer
  if (!token) return res.status(401).json({ error: 'Authentication required. Please sign in.' })
  try {
    const payload = jwt.verify(token, JWT_SECRET, { issuer: 'medimate-api' }) as { sub?: string; role?: UserRole }
    if (!payload.sub) {
      clearSessionCookie(res)
      return res.status(401).json({ error: 'Invalid session token.' })
    }
    const dbUser = getUserById(payload.sub)
    if (!dbUser || dbUser.status !== 'Active') {
      clearSessionCookie(res)
      return res.status(401).json({ error: 'Your session is invalid or your account has been deactivated.' })
    }
    req.user = sanitizeUser(dbUser)
    next()
  } catch {
    clearSessionCookie(res)
    return res.status(401).json({ error: 'Session expired. Please sign in again.' })
  }
}

function requireAdmin(req: AuthedRequest, res: express.Response, next: express.NextFunction) {
  if (!req.user || req.user.role !== 'ADMIN') {
    return res.status(403).json({ error: 'Administrator privileges are required for this action.' })
  }
  next()
}

function canAccessPatient(user: PublicUser, patient: PatientRow | undefined): boolean {
  if (!patient) return false
  if (user.role === 'ADMIN') return true
  return Boolean(user.client_id && patient.assigned_client_id === user.client_id)
}

function formatZodError(err: z.ZodError) {
  return err.issues[0]?.message || 'Invalid input.'
}

// ---------- Health & Real-time SSE ----------

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'medimate-api',
    product: 'MediMate – Smart Automatic Medicine Dispensing System',
    timestamp: new Date().toISOString(),
  })
})

app.get('/api/events/stream', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!
  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache, no-transform')
  res.setHeader('Connection', 'keep-alive')
  res.setHeader('X-Accel-Buffering', 'no')
  res.flushHeaders()
  res.write(`event: connected\ndata: ${JSON.stringify({ userId: user.id, role: user.role })}\n\n`)

  const subId = registerSseSubscriber({
    userId: user.id,
    role: user.role,
    clientId: user.client_id ?? null,
    res,
  })
  const keepAlive = setInterval(() => {
    try {
      res.write(': ping\n\n')
    } catch {
      clearInterval(keepAlive)
    }
  }, 25_000)

  req.on('close', () => {
    clearInterval(keepAlive)
    unregisterSseSubscriber(subId)
  })
})

// ---------- Authentication ----------

app.post('/api/auth/register', (_req, res) => {
  res.status(403).json({
    error: 'Public registration is disabled. Client accounts can only be created by the MediMate administrator.',
  })
})

const loginSchema = z.object({
  email: z.string().trim().email('Please provide a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
})

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 40, message: { error: 'Too many login attempts.' } })

app.post('/api/auth/login', loginLimiter, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) })

  const email = parsed.data.email.toLowerCase()
  const lock = failedAttempts.get(email)
  if (lock && lock.lockedUntil > Date.now()) {
    return res.status(429).json({ error: 'Account temporarily locked due to repeated failed attempts.' })
  }

  const user = getUserByEmail(email)
  if (!user) {
    const nextCount = (lock?.count || 0) + 1
    failedAttempts.set(email, { count: nextCount, lockedUntil: nextCount >= 5 ? Date.now() + 5 * 60_000 : 0 })
    return res.status(401).json({ error: 'Invalid email or password.' })
  }
  if (user.status !== 'Active') {
    return res.status(403).json({ error: 'This account is deactivated. Contact the MediMate administrator.' })
  }
  const ok = await bcrypt.compare(parsed.data.password, user.password_hash)
  if (!ok) {
    const nextCount = (lock?.count || 0) + 1
    failedAttempts.set(email, { count: nextCount, lockedUntil: nextCount >= 5 ? Date.now() + 5 * 60_000 : 0 })
    return res.status(401).json({ error: 'Invalid email or password.' })
  }

  failedAttempts.delete(email)
  updateLastLogin(user.id)
  const freshUser = sanitizeUser(getUserById(user.id)!)
  setSessionCookie(res, freshUser)
  recordAudit(freshUser.email, 'LOGIN', 'auth', freshUser.id, `${freshUser.role} signed in.`)
  res.json({ user: freshUser })
})

app.post('/api/auth/logout', (req, res) => {
  const token = parseCookieToken(req.headers.cookie || '', COOKIE_NAME)
  if (token) {
    try {
      const payload = jwt.verify(token, JWT_SECRET, { issuer: 'medimate-api' }) as { sub?: string }
      const user = payload.sub ? getUserById(payload.sub) : undefined
      if (user) recordAudit(user.email, 'LOGOUT', 'auth', user.id, 'User signed out.')
    } catch {
      // ignore
    }
  }
  clearSessionCookie(res)
  res.json({ status: 'logged_out', message: 'You have been signed out of MediMate.' })
})

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  res.json({ user: req.user })
})

const forgotLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 15, message: { error: 'Too many reset requests.' } })
app.post('/api/auth/forgot-password', forgotLimiter, (req, res) => {
  const parsed = z
    .object({ email: z.string().trim().email('Please enter a valid email address.'), note: z.string().trim().max(300).optional().default('') })
    .safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) })
  const reqId = createResetRequest(parsed.data.email, parsed.data.note)
  recordAudit(parsed.data.email.toLowerCase(), 'PASSWORD_RESET_REQUESTED', 'password_reset_requests', reqId)
  res.json({
    status: 'submitted',
    message: 'If an account matches this email, a password reset request has been logged for the MediMate administrator.',
  })
})

// ---------- Analytics Helpers ----------

function getDateNDaysAgo(daysAgo: number): string {
  const d = new Date(Date.now() - daysAgo * 86_400_000)
  return getISTDateAndTime(d).date
}

function buildDailyStats(clientId: string | null, rangeDays = 7) {
  const safeDays = rangeDays === 30 ? 30 : rangeDays === 14 ? 14 : 7
  const days: Array<{ date: string; label: string; onTime: number; late: number; missed: number; pending: number }> = []
  for (let i = safeDays - 1; i >= 0; i--) {
    const date = getDateNDaysAgo(i)
    const label = safeDays > 14
      ? new Date(`${date}T12:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
      : new Date(`${date}T12:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric' })
    const params: string[] = [date]
    const filter = clientId ? 'AND client_id = ?' : ''
    if (clientId) params.push(clientId)
    const rows = db
      .prepare(`SELECT collection_status, COUNT(*) AS cnt FROM dispensing_cycles WHERE scheduled_date = ? ${filter} GROUP BY collection_status`)
      .all(...params) as Array<{ collection_status: string; cnt: number }>
    const map = new Map(rows.map((r) => [r.collection_status, Number(r.cnt)]))
    days.push({
      date,
      label,
      onTime: map.get('COLLECTED_ON_TIME') || 0,
      late: map.get('COLLECTED_LATE') || 0,
      missed: map.get('MISSED') || 0,
      pending: (map.get('WAITING_FOR_COLLECTION') || 0) + (map.get('PENDING_COLLECTION') || 0),
    })
  }
  return days
}

function isDeviceConfirmedOnline(connectionStatus?: string | null, lastSeen?: string | null): boolean {
  if (connectionStatus !== 'Online' || !lastSeen) return false
  const ms = new Date(lastSeen).getTime()
  if (Number.isNaN(ms)) return false
  return Date.now() - ms <= 5 * 60_000
}

app.get('/api/admin/dashboard', requireAuth, requireAdmin, (req, res) => {
  const rawDays = Number(req.query.days)
  const days = rawDays === 30 ? 30 : rawDays === 14 ? 14 : 7
  const today = getISTDateAndTime().date
  const totalClients = Number((db.prepare('SELECT COUNT(*) AS c FROM clients').get() as { c: number }).c)
  const totalPatients = Number((db.prepare('SELECT COUNT(*) AS c FROM patients').get() as { c: number }).c)
  const assignedDevices = Number(
    (db.prepare('SELECT COUNT(*) AS c FROM hardware_devices WHERE patient_id IS NOT NULL').get() as { c: number }).c,
  )
  const rawDevices = db
    .prepare(
      `SELECT hd.device_id, hd.device_name, hd.patient_id, hd.connection_status, hd.hardware_status, hd.last_seen,
              p.patient_name,
              (SELECT COUNT(*) FROM dispensing_cycles dc WHERE dc.patient_id = hd.patient_id AND dc.alarm_active = 1) AS alarm_active
       FROM hardware_devices hd
       LEFT JOIN patients p ON p.id = hd.patient_id
       ORDER BY hd.device_id ASC`,
    )
    .all() as Array<{
      device_id: string
      device_name: string
      patient_id: string | null
      connection_status: string
      hardware_status: string
      last_seen: string | null
      patient_name: string | null
      alarm_active: number
    }>
  const devicesList = rawDevices.map((d) => {
    const confirmed = isDeviceConfirmedOnline(d.connection_status, d.last_seen)
    return {
      ...d,
      confirmed_online: confirmed,
      effective_status: confirmed ? 'Online' : d.connection_status === 'Simulated' ? 'Simulated' : 'Offline',
      alarm_active: Number(d.alarm_active) > 0,
    }
  })
  const onlineDevices = devicesList.filter((d) => d.confirmed_online).length
  const activeDevices = assignedDevices
  const todaySchedules = Number(
    (db.prepare("SELECT COUNT(*) AS c FROM medicine_schedules WHERE status = 'Active' AND start_date <= ? AND (end_date IS NULL OR end_date = '' OR end_date >= ?)").get(today, today) as { c: number }).c,
  )
  const todayCycles = Number(
    (db.prepare('SELECT COUNT(*) AS c FROM dispensing_cycles WHERE scheduled_date = ?').get(today) as { c: number }).c,
  )
  const collectedTotal = Number(
    (db.prepare("SELECT COUNT(*) AS c FROM dispensing_cycles WHERE collection_status IN ('COLLECTED_ON_TIME', 'COLLECTED_LATE')").get() as { c: number }).c,
  )
  const onTimeTotal = Number(
    (db.prepare("SELECT COUNT(*) AS c FROM dispensing_cycles WHERE collection_status = 'COLLECTED_ON_TIME'").get() as { c: number }).c,
  )
  const lateTotal = Number(
    (db.prepare("SELECT COUNT(*) AS c FROM dispensing_cycles WHERE collection_status = 'COLLECTED_LATE'").get() as { c: number }).c,
  )
  const missedTotal = Number(
    (db.prepare("SELECT COUNT(*) AS c FROM dispensing_cycles WHERE collection_status = 'MISSED'").get() as { c: number }).c,
  )
  const pendingCollections = Number(
    (db.prepare("SELECT COUNT(*) AS c FROM dispensing_cycles WHERE collection_status IN ('WAITING_FOR_COLLECTION', 'PENDING_COLLECTION')").get() as { c: number }).c,
  )
  const activeAlerts = Number(
    (db.prepare("SELECT COUNT(*) AS c FROM emergency_alerts WHERE alert_status != 'RESOLVED'").get() as { c: number }).c,
  )
  const deviceErrors = Number(
    (db.prepare("SELECT COUNT(*) AS c FROM dispensing_cycles WHERE collection_status = 'DEVICE_ERROR'").get() as { c: number }).c,
  )

  const clientBreakdown = db
    .prepare(
      `SELECT c.id, c.client_name, c.status,
              (SELECT COUNT(*) FROM patients p WHERE p.assigned_client_id = c.id) AS patients,
              (SELECT COUNT(*) FROM dispensing_cycles dc WHERE dc.client_id = c.id AND dc.collection_status IN ('COLLECTED_ON_TIME', 'COLLECTED_LATE')) AS collected,
              (SELECT COUNT(*) FROM dispensing_cycles dc WHERE dc.client_id = c.id AND dc.collection_status = 'MISSED') AS missed,
              (SELECT COUNT(*) FROM emergency_alerts ea WHERE ea.client_id = c.id AND ea.alert_status != 'RESOLVED') AS active_alerts
       FROM clients c ORDER BY patients DESC, c.client_name ASC`,
    )
    .all()

  const deviceStatusBreakdown = db
    .prepare('SELECT hardware_status AS status, COUNT(*) AS count FROM hardware_devices GROUP BY hardware_status')
    .all()

  const recentAlerts = db
    .prepare(
      `SELECT ea.*, p.patient_name, c.client_name, p.contact_number, p.emergency_contact
       FROM emergency_alerts ea
       JOIN patients p ON p.id = ea.patient_id
       LEFT JOIN clients c ON c.id = ea.client_id
       ORDER BY ea.alert_triggered_at DESC LIMIT 6`,
    )
    .all()

  const recentActivity = db
    .prepare(
      `SELECT a.*, p.patient_name FROM patient_activity_logs a
       LEFT JOIN patients p ON p.id = a.patient_id
       ORDER BY a.event_timestamp DESC LIMIT 10`,
    )
    .all()

  const eligible = collectedTotal + missedTotal
  const adherenceRate = eligible > 0 ? Math.round((collectedTotal / eligible) * 100) : 0

  res.json({
    kpis: {
      totalClients,
      totalPatients,
      activeDevices,
      assignedDevices,
      onlineDevices,
      todayScheduledDoses: Math.max(todaySchedules, todayCycles),
      collectedTotal,
      onTimeTotal,
      lateTotal,
      missedTotal,
      pendingCollections,
      activeAlerts,
      deviceErrors,
      adherenceRate,
    },
    inquiries: getInquiryCounts(),
    charts: {
      days,
      dailyCollections: buildDailyStats(null, days),
      clientBreakdown,
      deviceStatusBreakdown,
      devicesList,
    },
    recentAlerts,
    recentActivity,
  })
})

app.get('/api/client/dashboard', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!
  if (user.role === 'ADMIN') {
    return res.json({ profile: user, role: 'ADMIN', kpis: null, patients: [], recentAlerts: [] })
  }
  const client = getClientByUserId(user.id)
  if (!client) {
    return res.json({ profile: user, role: 'CLIENT', kpis: { assignedPatients: 0, activeDevices: 0, todayScheduled: 0, collected: 0, missed: 0, activeAlerts: 0 }, patients: [], recentAlerts: [] })
  }
  const today = getISTDateAndTime().date
  const assignedPatients = Number(
    (db.prepare('SELECT COUNT(*) AS c FROM patients WHERE assigned_client_id = ?').get(client.id) as { c: number }).c,
  )
  const activeDevices = Number(
    (db.prepare('SELECT COUNT(*) AS c FROM hardware_devices hd JOIN patients p ON p.id = hd.patient_id WHERE p.assigned_client_id = ?').get(client.id) as { c: number }).c,
  )
  const todayScheduled = Number(
    (db.prepare("SELECT COUNT(*) AS c FROM medicine_schedules s JOIN patients p ON p.id = s.patient_id WHERE p.assigned_client_id = ? AND s.status = 'Active' AND s.start_date <= ? AND (s.end_date IS NULL OR s.end_date = '' OR s.end_date >= ?)").get(client.id, today, today) as { c: number }).c,
  )
  const collected = Number(
    (db.prepare("SELECT COUNT(*) AS c FROM dispensing_cycles WHERE client_id = ? AND collection_status IN ('COLLECTED_ON_TIME', 'COLLECTED_LATE')").get(client.id) as { c: number }).c,
  )
  const missed = Number(
    (db.prepare("SELECT COUNT(*) AS c FROM dispensing_cycles WHERE client_id = ? AND collection_status = 'MISSED'").get(client.id) as { c: number }).c,
  )
  const activeAlerts = Number(
    (db.prepare("SELECT COUNT(*) AS c FROM emergency_alerts WHERE client_id = ? AND alert_status != 'RESOLVED'").get(client.id) as { c: number }).c,
  )

  const recentAlerts = db
    .prepare(
      `SELECT ea.*, p.patient_name, p.contact_number, p.emergency_contact
       FROM emergency_alerts ea JOIN patients p ON p.id = ea.patient_id
       WHERE ea.client_id = ? ORDER BY ea.alert_triggered_at DESC LIMIT 8`,
    )
    .all(client.id)

  res.json({
    profile: user,
    client,
    role: 'CLIENT',
    kpis: { assignedPatients, activeDevices, todayScheduled, collected, missed, activeAlerts },
    dailyCollections: buildDailyStats(client.id),
    recentAlerts,
  })
})

app.get('/api/reports/analytics', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!
  const rawDays = Number(req.query.days)
  const days = rawDays === 30 ? 30 : rawDays === 14 ? 14 : 7
  const requestedClient = user.role === 'ADMIN' && typeof req.query.clientId === 'string' && req.query.clientId !== 'All' ? req.query.clientId : null
  const requestedPatient = typeof req.query.patientId === 'string' && req.query.patientId !== 'All' ? req.query.patientId : null
  const scopedClientId = user.role === 'CLIENT' ? user.client_id ?? '__none__' : requestedClient

  const clauses: string[] = []
  const params: string[] = []
  if (scopedClientId) {
    clauses.push('assigned_client_id = ?')
    params.push(scopedClientId)
  }
  if (requestedPatient) {
    clauses.push('id = ?')
    params.push(requestedPatient)
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''
  const patientRows = db
    .prepare(`SELECT id, patient_name, assigned_client_id FROM patients ${where} ORDER BY patient_name ASC`)
    .all(...params) as PatientRow[]

  let totalOnTime = 0
  let totalLate = 0
  let totalMissed = 0
  let totalDeviceError = 0
  const patientMetrics = patientRows.map((p) => {
    const counts = db
      .prepare('SELECT collection_status, COUNT(*) AS cnt FROM dispensing_cycles WHERE patient_id = ? GROUP BY collection_status')
      .all(p.id) as Array<{ collection_status: string; cnt: number }>
    const map = new Map(counts.map((r) => [r.collection_status, Number(r.cnt)]))
    const onTime = map.get('COLLECTED_ON_TIME') || 0
    const late = map.get('COLLECTED_LATE') || 0
    const missed = map.get('MISSED') || 0
    const deviceError = map.get('DEVICE_ERROR') || 0
    totalOnTime += onTime
    totalLate += late
    totalMissed += missed
    totalDeviceError += deviceError
    const eligible = onTime + late + missed
    return {
      patientId: p.id,
      patientName: p.patient_name,
      onTime,
      late,
      missed,
      deviceError,
      adherenceRate: eligible > 0 ? Math.round(((onTime + late) / eligible) * 100) : 0,
    }
  })

  const totalClients = user.role === 'ADMIN'
    ? Number((db.prepare('SELECT COUNT(*) AS c FROM clients').get() as { c: number }).c)
    : 1
  const totalScheduledDoses = Number(
    (db.prepare(`SELECT COUNT(*) AS c FROM medicine_schedules s JOIN patients p ON p.id = s.patient_id ${scopedClientId ? 'WHERE p.assigned_client_id = ?' : ''}`)
      .get(...(scopedClientId ? [scopedClientId] : [])) as { c: number }).c,
  )
  const activeAlerts = Number(
    (db.prepare(`SELECT COUNT(*) AS c FROM emergency_alerts WHERE alert_status != 'RESOLVED' ${scopedClientId ? 'AND client_id = ?' : ''}`)
      .get(...(scopedClientId ? [scopedClientId] : [])) as { c: number }).c,
  )
  const deviceRows = (scopedClientId
    ? db.prepare('SELECT hd.device_id, hd.connection_status, hd.hardware_status, hd.last_seen, p.patient_name FROM hardware_devices hd JOIN patients p ON p.id = hd.patient_id WHERE p.assigned_client_id = ?').all(scopedClientId)
    : db.prepare('SELECT hd.device_id, hd.connection_status, hd.hardware_status, hd.last_seen, p.patient_name FROM hardware_devices hd LEFT JOIN patients p ON p.id = hd.patient_id').all()) as Array<{
    device_id: string; connection_status: string; hardware_status: string; last_seen: string | null; patient_name: string | null
  }>
  const onlineCount = deviceRows.filter((d) => isDeviceConfirmedOnline(d.connection_status, d.last_seen)).length

  const clientPerformance = user.role === 'ADMIN'
    ? db
        .prepare(
          `SELECT c.id, c.client_name,
                  (SELECT COUNT(*) FROM patients p WHERE p.assigned_client_id = c.id) AS patients,
                  (SELECT COUNT(*) FROM dispensing_cycles dc WHERE dc.client_id = c.id AND dc.collection_status IN ('COLLECTED_ON_TIME', 'COLLECTED_LATE')) AS collected,
                  (SELECT COUNT(*) FROM dispensing_cycles dc WHERE dc.client_id = c.id AND dc.collection_status = 'MISSED') AS missed,
                  (SELECT COUNT(*) FROM emergency_alerts ea WHERE ea.client_id = c.id AND ea.alert_status != 'RESOLVED') AS active_alerts
           FROM clients c ORDER BY c.client_name ASC`,
        )
        .all()
    : []

  res.json({
    days,
    summary: {
      totalClients,
      totalPatients: patientRows.length,
      totalScheduledDoses,
      onTime: totalOnTime,
      late: totalLate,
      missed: totalMissed,
      deviceErrors: totalDeviceError,
      activeAlerts,
      totalDevices: deviceRows.length,
      onlineDevices: onlineCount,
      availabilityPct: deviceRows.length > 0 ? Math.round((onlineCount / deviceRows.length) * 100) : 0,
    },
    dailyCollections: buildDailyStats(scopedClientId, days),
    patientMetrics,
    clientPerformance,
    devices: deviceRows.map((d) => ({
      ...d,
      confirmed_online: isDeviceConfirmedOnline(d.connection_status, d.last_seen),
    })),
    prescriptionAudit: user.role === 'ADMIN' ? listPrescriptionAuditLogs(undefined, 80) : [],
  })
})

// ---------- Client Management (ADMIN ONLY) ----------

const createClientSchema = z
  .object({
    name: z.string().trim().min(2, 'Client name must be at least 2 characters.').max(120),
    email: z.string().trim().email('Please enter a valid email address.').max(160),
    phone: z.string().trim().max(32).optional().default(''),
    address: z.string().trim().max(280).optional().default(''),
    password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
    confirmPassword: z.string().min(1, 'Please confirm the password.'),
    status: z.enum(['Active', 'Inactive']).optional().default('Active'),
    role: z.string().optional(),
  })
  .refine((v) => v.password === v.confirmPassword, { message: 'Passwords do not match.', path: ['confirmPassword'] })

app.get('/api/admin/clients', requireAuth, requireAdmin, (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search : undefined
  const status = typeof req.query.status === 'string' ? req.query.status : undefined
  res.json({ clients: listClients(search, status) })
})

app.post('/api/admin/clients', requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
  const parsed = createClientSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) })
  if (parsed.data.role && parsed.data.role.toUpperCase() !== 'CLIENT') {
    return res.status(403).json({ error: 'Only CLIENT accounts can be created. The ADMIN role is restricted to the owner.' })
  }
  const email = parsed.data.email.toLowerCase()
  if (getUserByEmail(email)) return res.status(409).json({ error: 'An account with this email address already exists.' })

  const passwordHash = await bcrypt.hash(parsed.data.password, 12)
  const { user, client } = createClientAccount({
    name: parsed.data.name,
    email,
    phone: parsed.data.phone,
    address: parsed.data.address,
    passwordHash,
    status: parsed.data.status,
  })
  recordAudit(req.user!.email, 'CREATE_CLIENT', 'clients', client.id, `Created client ${client.client_name} (${email}).`)
  res.status(201).json({ client, user, message: `Client ${client.client_name} (${client.id}) created successfully.` })
})

app.put('/api/admin/clients/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const client = getClientById(String(req.params.id))
  if (!client) return res.status(404).json({ error: 'Client not found.' })
  const parsed = z
    .object({
      name: z.string().trim().min(2).max(120).optional(),
      email: z.string().trim().email().max(160).optional(),
      phone: z.string().trim().max(32).optional(),
      address: z.string().trim().max(280).optional(),
      status: z.enum(['Active', 'Inactive']).optional(),
    })
    .safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) })

  if (parsed.data.email) {
    const conflict = getUserByEmail(parsed.data.email)
    if (conflict && conflict.id !== client.user_id) {
      return res.status(409).json({ error: 'Another account already uses this email address.' })
    }
  }
  updateClientUser(client.user_id, parsed.data)
  recordAudit(req.user!.email, 'UPDATE_CLIENT', 'clients', client.id, `Updated client ${client.id}.`)
  res.json({ client: getClientById(client.id), message: 'Client updated successfully.' })
})

app.patch('/api/admin/clients/:id/status', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const client = getClientById(String(req.params.id))
  if (!client) return res.status(404).json({ error: 'Client not found.' })
  const status = req.body?.status === 'Inactive' ? 'Inactive' : req.body?.status === 'Active' ? 'Active' : null
  if (!status) return res.status(400).json({ error: 'Status must be Active or Inactive.' })
  updateClientUser(client.user_id, { status })
  recordAudit(req.user!.email, 'UPDATE_CLIENT_STATUS', 'clients', client.id, `Status set to ${status}.`)
  res.json({ client: getClientById(client.id), message: `${client.client_name} is now ${status}.` })
})

app.patch('/api/admin/clients/:id/reset-password', requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
  const client = getClientById(String(req.params.id))
  if (!client) return res.status(404).json({ error: 'Client not found.' })
  const parsed = z
    .object({ password: z.string().min(8).max(128), confirmPassword: z.string().optional() })
    .refine((v) => v.confirmPassword === undefined || v.password === v.confirmPassword, { message: 'Passwords do not match.' })
    .safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) })
  const hash = await bcrypt.hash(parsed.data.password, 12)
  updateUserPasswordHash(client.user_id, hash)
  resolveResetRequestsForUser(client.user_id, client.email || '', req.user!.email)
  recordAudit(req.user!.email, 'RESET_CLIENT_PASSWORD', 'clients', client.id, `Password reset for ${client.email}.`)
  res.json({ message: `Password reset for ${client.client_name}.` })
})

app.delete('/api/admin/clients/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const client = getClientById(String(req.params.id))
  if (!client) return res.status(404).json({ error: 'Client not found.' })
  const patientCount = Number((db.prepare('SELECT COUNT(*) AS c FROM patients WHERE assigned_client_id = ?').get(client.id) as { c: number }).c)
  const alertCount = Number((db.prepare('SELECT COUNT(*) AS c FROM emergency_alerts WHERE client_id = ?').get(client.id) as { c: number }).c)
  const historyCount = Number((db.prepare('SELECT COUNT(*) AS c FROM dispensing_cycles WHERE client_id = ?').get(client.id) as { c: number }).c)
  if (patientCount > 0 || alertCount > 0 || historyCount > 0) {
    updateClientUser(client.user_id, { status: 'Inactive' })
    recordAudit(req.user!.email, 'ARCHIVE_CLIENT', 'clients', client.id, `Deactivated client ${client.client_name} to preserve ${patientCount} patient(s) and historical records.`)
    return res.json({
      archived: true,
      message: `${client.client_name} has linked patients or historical records, so the account was safely deactivated (archived) to preserve medical and alert history.`,
    })
  }
  deleteUserById(client.user_id)
  recordAudit(req.user!.email, 'DELETE_CLIENT', 'clients', client.id, `Deleted client ${client.client_name}.`)
  res.json({ archived: false, message: `Deleted client ${client.client_name}.` })
})

app.get('/api/admin/clients/:id/details', requireAuth, requireAdmin, (req, res) => {
  const client = getClientById(String(req.params.id))
  if (!client) return res.status(404).json({ error: 'Client not found.' })
  const patients = db
    .prepare(
      `SELECT p.*, hd.device_id, hd.connection_status, hd.hardware_status
       FROM patients p LEFT JOIN hardware_devices hd ON hd.patient_id = p.id
       WHERE p.assigned_client_id = ? ORDER BY p.patient_name ASC`,
    )
    .all(client.id)
  const activity = db
    .prepare(
      `SELECT a.*, p.patient_name FROM patient_activity_logs a
       JOIN patients p ON p.id = a.patient_id
       WHERE p.assigned_client_id = ? ORDER BY a.event_timestamp DESC LIMIT 30`,
    )
    .all(client.id)
  res.json({ client, patients, activity })
})

// Preserve /api/admin/users endpoints for compatibility
app.get('/api/admin/users', requireAuth, requireAdmin, (req, res) => {
  res.json({
    users: listUsers({
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      role: typeof req.query.role === 'string' ? req.query.role : undefined,
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
    }),
  })
})

app.post('/api/admin/users', requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
  const parsed = createClientSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) })
  if (parsed.data.role && parsed.data.role.toUpperCase() !== 'CLIENT') {
    return res.status(403).json({ error: 'Only CLIENT accounts can be created.' })
  }
  const email = parsed.data.email.toLowerCase()
  if (getUserByEmail(email)) return res.status(409).json({ error: 'An account with this email already exists.' })
  const passwordHash = await bcrypt.hash(parsed.data.password, 12)
  const { user, client } = createClientAccount({
    name: parsed.data.name,
    email,
    phone: parsed.data.phone,
    address: parsed.data.address,
    passwordHash,
    status: parsed.data.status,
  })
  recordAudit(req.user!.email, 'CREATE_CLIENT', 'users', user.id, `Created CLIENT ${email} (${client.id}).`)
  res.status(201).json({ user, client, message: `Client account created for ${user.name}.` })
})

app.put('/api/admin/users/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const target = getUserById(String(req.params.id))
  if (!target) return res.status(404).json({ error: 'User not found.' })
  if (req.body?.role && String(req.body.role).toUpperCase() !== target.role) {
    return res.status(403).json({ error: 'Changing account roles is not permitted.' })
  }
  if (target.is_primary_admin === 1 && req.body?.status === 'Inactive') {
    return res.status(400).json({ error: 'The primary administrator account cannot be deactivated.' })
  }
  const updated = updateClientUser(target.id, {
    name: req.body?.name,
    email: req.body?.email,
    phone: req.body?.phone,
    address: req.body?.address,
    status: req.body?.status,
  })
  res.json({ user: updated, message: 'Account updated.' })
})

app.patch('/api/admin/users/:id/status', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const target = getUserById(String(req.params.id))
  if (!target) return res.status(404).json({ error: 'User not found.' })
  if (target.is_primary_admin === 1 && req.body?.status === 'Inactive') {
    return res.status(400).json({ error: 'The primary administrator account cannot be deactivated.' })
  }
  const status = req.body?.status === 'Inactive' ? 'Inactive' : 'Active'
  const updated = updateClientUser(target.id, { status })
  res.json({ user: updated, message: `${target.name} is now ${status}.` })
})

app.patch('/api/admin/users/:id/reset-password', requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
  const target = getUserById(String(req.params.id))
  if (!target) return res.status(404).json({ error: 'User not found.' })
  const password = String(req.body?.password || '')
  if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' })
  updateUserPasswordHash(target.id, await bcrypt.hash(password, 12))
  resolveResetRequestsForUser(target.id, target.email, req.user!.email)
  res.json({ message: `Password reset for ${target.email}.` })
})

app.delete('/api/admin/users/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const target = getUserById(String(req.params.id))
  if (!target) return res.status(404).json({ error: 'User not found.' })
  if (target.is_primary_admin === 1) return res.status(400).json({ error: 'Primary admin cannot be deleted.' })
  deleteUserById(target.id)
  res.json({ message: `Deleted ${target.email}.` })
})

app.get('/api/admin/reset-requests', requireAuth, requireAdmin, (_req, res) => {
  res.json({ requests: listResetRequests() })
})

// ---------- Patient Management (ADMIN write; RBAC read) ----------

app.get('/api/patients', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!
  const today = getISTDateAndTime().date
  const params: string[] = []
  let where = ''
  if (user.role === 'CLIENT') {
    where = 'WHERE p.assigned_client_id = ?'
    params.push(user.client_id || '__none__')
  } else if (typeof req.query.clientId === 'string' && req.query.clientId !== 'All') {
    where = 'WHERE p.assigned_client_id = ?'
    params.push(req.query.clientId)
  }

  const patients = db
    .prepare(
      `SELECT p.*, c.client_name, hd.device_id, hd.connection_status, hd.hardware_status
       FROM patients p
       LEFT JOIN clients c ON c.id = p.assigned_client_id
       LEFT JOIN hardware_devices hd ON hd.patient_id = p.id
       ${where}
       ORDER BY p.created_at DESC`,
    )
    .all(...params) as PatientRow[]

  const enriched = patients.map((p) => {
    const nextSchedule = db
      .prepare(
        `SELECT s.scheduled_time, m.medicine_name FROM medicine_schedules s
         JOIN medicines m ON m.id = s.medicine_id
         WHERE s.patient_id = ? AND s.status = 'Active'
         ORDER BY s.scheduled_time ASC LIMIT 1`,
      )
      .get(p.id) as { scheduled_time: string; medicine_name: string } | undefined
    const latestCycle = db
      .prepare('SELECT collection_status, alarm_active, scheduled_time, medicine_name, collection_deadline, grace_deadline FROM dispensing_cycles WHERE patient_id = ? ORDER BY created_at DESC LIMIT 1')
      .get(p.id) as Partial<DispensingCycleRow> | undefined
    const activeAlerts = Number(
      (db.prepare("SELECT COUNT(*) AS c FROM emergency_alerts WHERE patient_id = ? AND alert_status != 'RESOLVED'").get(p.id) as { c: number }).c,
    )
    const todayDoses = Number(
      (db.prepare('SELECT COUNT(*) AS c FROM dispensing_cycles WHERE patient_id = ? AND scheduled_date = ?').get(p.id, today) as { c: number }).c,
    )
    const reportCount = Number(
      (db.prepare('SELECT COUNT(*) AS c FROM medical_reports WHERE patient_id = ?').get(p.id) as { c: number }).c,
    )
    const medicineCount = Number(
      (db.prepare("SELECT COUNT(*) AS c FROM medicines WHERE patient_id = ? AND status = 'Active'").get(p.id) as { c: number }).c,
    )
    const cgInfo = getPatientCaregiverInfo(p.id, false)
    return {
      ...p,
      caregiver_required: Boolean(cgInfo?.caregiverRequired),
      assigned_caregiver: cgInfo?.caregiver ?? null,
      caregiver_assignment_status: cgInfo?.assignmentStatus ?? 'No Caregiver Required',
      nextSchedule: nextSchedule ?? null,
      latestCycle: latestCycle ?? null,
      activeAlerts,
      todayDoses,
      reportCount,
      medicineCount,
    }
  })

  res.json({ patients: enriched })
})

app.post('/api/admin/patients', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const parsed = z
    .object({
      patientName: z.string().trim().min(2, 'Patient name is required.').max(120),
      age: z.coerce.number().int().min(0).max(130),
      gender: z.string().trim().max(32).optional().default(''),
      assignedClientId: z.string().trim().optional().nullable(),
      contactNumber: z.string().trim().max(32).optional().default(''),
      emergencyContact: z.string().trim().max(160).optional().default(''),
      medicalConditions: z.string().trim().max(500).optional().default(''),
      prescriptionNotes: z.string().trim().max(800).optional().default(''),
      deviceId: z.string().trim().optional().nullable(),
      caregiverRequired: z.boolean().optional().default(false),
      status: z.enum(['Active', 'Inactive']).optional().default('Active'),
    })
    .safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) })

  if (parsed.data.assignedClientId && !getClientById(parsed.data.assignedClientId)) {
    return res.status(400).json({ error: 'Selected client does not exist.' })
  }

  if (parsed.data.deviceId) {
    const taken = db
      .prepare('SELECT patient_id FROM hardware_devices WHERE LOWER(device_id) = LOWER(?) AND patient_id IS NOT NULL')
      .get(parsed.data.deviceId) as { patient_id: string } | undefined
    if (taken) {
      return res.status(409).json({ error: `Device ${parsed.data.deviceId} is already assigned to patient ${taken.patient_id}. Choose a different device ID.` })
    }
  }

  const id = shortId('PT')
  const now = new Date().toISOString()
  db.prepare(
    `INSERT INTO patients (id, patient_name, age, gender, assigned_client_id, contact_number, emergency_contact, medical_conditions, prescription_notes, caregiver_required, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    parsed.data.patientName,
    parsed.data.age,
    parsed.data.gender,
    parsed.data.assignedClientId || null,
    parsed.data.contactNumber,
    parsed.data.emergencyContact,
    parsed.data.medicalConditions,
    parsed.data.prescriptionNotes,
    parsed.data.caregiverRequired ? 1 : 0,
    parsed.data.status,
    now,
    now,
  )

  if (parsed.data.deviceId) {
    const dev = db.prepare('SELECT * FROM hardware_devices WHERE LOWER(device_id) = LOWER(?)').get(parsed.data.deviceId) as HardwareDeviceRow | undefined
    if (dev) {
      db.prepare('UPDATE hardware_devices SET patient_id = NULL WHERE patient_id = ?').run(id)
      db.prepare('UPDATE hardware_devices SET patient_id = ?, updated_at = ? WHERE id = ?').run(id, now, dev.id)
    } else {
      const tokenHash = bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), 10)
      db.prepare(
        `INSERT INTO hardware_devices (id, device_id, device_name, patient_id, device_token_hash, connection_status, hardware_status, firmware_version, last_seen, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'Simulated', 'Idle', '1.0.0', ?, ?, ?)`,
      ).run(shortId('DEV'), parsed.data.deviceId, `MediMate Unit (${parsed.data.deviceId})`, id, tokenHash, now, now, now)
    }
  }

  recordPatientActivity(id, parsed.data.deviceId || null, 'PATIENT_CREATED', req.user!.email, `Patient ${parsed.data.patientName} (${id}) registered by Admin.`)
  recordPrescriptionAudit(id, 'PATIENT', id, 'CREATE', req.user!.email, `Registered patient ${parsed.data.patientName}.`)
  recordAudit(req.user!.email, 'CREATE_PATIENT', 'patients', id, `Created patient ${parsed.data.patientName}.`)

  const created = db
    .prepare('SELECT p.*, c.client_name, hd.device_id, hd.connection_status, hd.hardware_status FROM patients p LEFT JOIN clients c ON c.id = p.assigned_client_id LEFT JOIN hardware_devices hd ON hd.patient_id = p.id WHERE p.id = ?')
    .get(id)
  res.status(201).json({ patient: created, message: `Patient ${parsed.data.patientName} (${id}) created.` })
})

app.put('/api/admin/patients/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const existing = db.prepare('SELECT * FROM patients WHERE id = ?').get(String(req.params.id)) as PatientRow | undefined
  if (!existing) return res.status(404).json({ error: 'Patient not found.' })
  const d = req.body ?? {}
  const now = new Date().toISOString()

  if (d.deviceId) {
    const taken = db
      .prepare('SELECT patient_id FROM hardware_devices WHERE LOWER(device_id) = LOWER(?) AND patient_id IS NOT NULL AND patient_id != ?')
      .get(String(d.deviceId).trim(), existing.id) as { patient_id: string } | undefined
    if (taken) {
      return res.status(409).json({ error: `Device ${d.deviceId} is already assigned to patient ${taken.patient_id}. Unassign it first.` })
    }
  }

  const nextClientId =
    d.assignedClientId === '' || d.assignedClientId === null
      ? null
      : String(d.assignedClientId ?? existing.assigned_client_id ?? '') || null
  const nextCaregiverReq =
    typeof d.caregiverRequired === 'boolean' ? d.caregiverRequired : Boolean(existing.caregiver_required)

  db.prepare(
    `UPDATE patients SET patient_name = ?, age = ?, gender = ?, assigned_client_id = ?, contact_number = ?, emergency_contact = ?, medical_conditions = ?, prescription_notes = ?, caregiver_required = ?, status = ?, updated_at = ? WHERE id = ?`,
  ).run(
    String(d.patientName ?? existing.patient_name).trim(),
    Number(d.age ?? existing.age),
    String(d.gender ?? existing.gender).trim(),
    nextClientId,
    String(d.contactNumber ?? existing.contact_number).trim(),
    String(d.emergencyContact ?? existing.emergency_contact).trim(),
    String(d.medicalConditions ?? existing.medical_conditions).trim(),
    String(d.prescriptionNotes ?? existing.prescription_notes).trim(),
    nextCaregiverReq ? 1 : 0,
    d.status === 'Inactive' ? 'Inactive' : d.status === 'Active' ? 'Active' : existing.status,
    now,
    existing.id,
  )

  if (!nextCaregiverReq && Boolean(existing.caregiver_required)) {
    removeCaregiverAssignmentTx(existing.id, true)
  } else {
    syncPatientAssignmentClient(existing.id, nextClientId)
  }
  emitScopedEvent('caregiver:updated', { patientId: existing.id }, { clientId: nextClientId })

  if (d.deviceId !== undefined) {
    db.prepare('UPDATE hardware_devices SET patient_id = NULL WHERE patient_id = ?').run(existing.id)
    const nextDevId = String(d.deviceId || '').trim()
    if (nextDevId) {
      const dev = db.prepare('SELECT * FROM hardware_devices WHERE LOWER(device_id) = LOWER(?)').get(nextDevId) as HardwareDeviceRow | undefined
      if (dev) {
        db.prepare('UPDATE hardware_devices SET patient_id = ?, updated_at = ? WHERE id = ?').run(existing.id, now, dev.id)
      } else {
        const tokenHash = bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), 10)
        db.prepare(
          `INSERT INTO hardware_devices (id, device_id, device_name, patient_id, device_token_hash, connection_status, hardware_status, firmware_version, last_seen, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 'Simulated', 'Idle', '1.0.0', ?, ?, ?)`,
        ).run(shortId('DEV'), nextDevId, `MediMate Unit (${nextDevId})`, existing.id, tokenHash, now, now, now)
      }
    }
  }

  recordPrescriptionAudit(existing.id, 'PATIENT', existing.id, 'UPDATE', req.user!.email, 'Updated patient profile / assignment.')
  recordAudit(req.user!.email, 'UPDATE_PATIENT', 'patients', existing.id, 'Updated patient record.')
  const updated = db
    .prepare('SELECT p.*, c.client_name, hd.device_id, hd.connection_status, hd.hardware_status FROM patients p LEFT JOIN clients c ON c.id = p.assigned_client_id LEFT JOIN hardware_devices hd ON hd.patient_id = p.id WHERE p.id = ?')
    .get(existing.id)
  res.json({ patient: updated, message: 'Patient record updated.' })
})

app.delete('/api/admin/patients/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const existing = db.prepare('SELECT * FROM patients WHERE id = ?').get(String(req.params.id)) as PatientRow | undefined
  if (!existing) return res.status(404).json({ error: 'Patient not found.' })

  const activeEmergencies = Number(
    (db.prepare("SELECT COUNT(*) AS c FROM emergency_alerts WHERE patient_id = ? AND alert_status != 'RESOLVED'").get(existing.id) as { c: number }).c,
  )
  const activeAlarm = Number(
    (db.prepare('SELECT COUNT(*) AS c FROM dispensing_cycles WHERE patient_id = ? AND alarm_active = 1').get(existing.id) as { c: number }).c,
  )
  if (activeEmergencies > 0 || activeAlarm > 0) {
    return res.status(409).json({
      error: `Cannot delete or archive ${existing.patient_name} while ${activeEmergencies} unresolved emergency alert(s) or an active alarm remain. Resolve them first.`,
    })
  }

  const historyCount = Number((db.prepare('SELECT COUNT(*) AS c FROM dispensing_cycles WHERE patient_id = ?').get(existing.id) as { c: number }).c)
  const alertCount = Number((db.prepare('SELECT COUNT(*) AS c FROM emergency_alerts WHERE patient_id = ?').get(existing.id) as { c: number }).c)
  const now = new Date().toISOString()

  if (historyCount > 0 || alertCount > 0) {
    db.prepare("UPDATE patients SET status = 'Inactive', updated_at = ? WHERE id = ?").run(now, existing.id)
    db.prepare('UPDATE hardware_devices SET patient_id = NULL, updated_at = ? WHERE patient_id = ?').run(now, existing.id)
    db.prepare("UPDATE medicine_schedules SET status = 'Paused' WHERE patient_id = ? AND status = 'Active'").run(existing.id)
    recordPatientActivity(existing.id, null, 'PATIENT_ARCHIVED', req.user!.email, `Archived patient ${existing.patient_name}; historical collection records preserved.`)
    recordAudit(req.user!.email, 'ARCHIVE_PATIENT', 'patients', existing.id, `Archived patient ${existing.patient_name}; preserved ${historyCount} collection record(s).`)
    return res.json({
      archived: true,
      message: `${existing.patient_name} was archived (set Inactive), schedules paused, and hardware unassigned to preserve ${historyCount} historical collection record(s).`,
    })
  }

  db.prepare('UPDATE hardware_devices SET patient_id = NULL WHERE patient_id = ?').run(existing.id)
  db.prepare('DELETE FROM patients WHERE id = ?').run(existing.id)
  recordAudit(req.user!.email, 'DELETE_PATIENT', 'patients', existing.id, `Deleted patient ${existing.patient_name}.`)
  res.json({ archived: false, message: `Deleted patient ${existing.patient_name}.` })
})

// Individual 3D Patient Monitoring payload (RBAC isolated!)
app.get('/api/patients/:id/monitoring', requireAuth, (req: AuthedRequest, res) => {
  const patient = db
    .prepare(
      `SELECT p.*, c.client_name, c.phone AS client_phone, hd.device_id, hd.device_name, hd.connection_status, hd.hardware_status, hd.last_seen, hd.firmware_version
       FROM patients p
       LEFT JOIN clients c ON c.id = p.assigned_client_id
       LEFT JOIN hardware_devices hd ON hd.patient_id = p.id
       WHERE p.id = ? LIMIT 1`,
    )
    .get(String(req.params.id)) as PatientRow | undefined

  if (!patient) return res.status(404).json({ error: 'Patient not found.' })
  if (!canAccessPatient(req.user!, patient)) {
    return res.status(403).json({ error: 'You are not authorized to monitor this patient.' })
  }

  const medicines = db.prepare('SELECT * FROM medicines WHERE patient_id = ? ORDER BY created_at DESC').all(patient.id) as MedicineRow[]
  const schedules = db
    .prepare(
      `SELECT s.*, m.medicine_name, m.prescribed_dosage, m.compartment
       FROM medicine_schedules s JOIN medicines m ON m.id = s.medicine_id
       WHERE s.patient_id = ? ORDER BY s.scheduled_time ASC`,
    )
    .all(patient.id) as ScheduleRow[]
  const activeCycle = db
    .prepare(
      `SELECT * FROM dispensing_cycles
       WHERE patient_id = ? AND (collection_status IN ('WAITING_FOR_COLLECTION', 'PENDING_COLLECTION') OR alarm_active = 1)
       ORDER BY created_at DESC LIMIT 1`,
    )
    .get(patient.id) as DispensingCycleRow | undefined
  const history = db
    .prepare(
      `SELECT dc.*, ea.alert_status
       FROM dispensing_cycles dc
       LEFT JOIN emergency_alerts ea ON ea.id = dc.emergency_alert_id
       WHERE dc.patient_id = ? ORDER BY dc.created_at DESC LIMIT 50`,
    )
    .all(patient.id) as DispensingCycleRow[]
  const alerts = db
    .prepare('SELECT * FROM emergency_alerts WHERE patient_id = ? ORDER BY alert_triggered_at DESC LIMIT 20')
    .all(patient.id) as EmergencyAlertRow[]
  const activity = db
    .prepare('SELECT * FROM patient_activity_logs WHERE patient_id = ? ORDER BY event_timestamp DESC LIMIT 40')
    .all(patient.id)
  const reports = db
    .prepare('SELECT * FROM medical_reports WHERE patient_id = ? ORDER BY uploaded_at DESC')
    .all(patient.id)

  const collected = history.filter((h) => h.collection_status === 'COLLECTED_ON_TIME' || h.collection_status === 'COLLECTED_LATE').length
  const missed = history.filter((h) => h.collection_status === 'MISSED').length
  const eligible = collected + missed

  const serverNow = new Date()
  const nextUpcomingSchedule = computeNextUpcomingSchedule(schedules, patient.id, serverNow)
  const lastTriggerStatus = getLastAutoTriggerStatus(patient.id)

  res.json({
    patient,
    medicines,
    schedules,
    nextUpcomingSchedule,
    lastTriggerStatus,
    activeCycle: activeCycle ?? history[0] ?? null,
    history,
    alerts,
    activity,
    reports,
    stats: {
      collected,
      onTime: history.filter((h) => h.collection_status === 'COLLECTED_ON_TIME').length,
      late: history.filter((h) => h.collection_status === 'COLLECTED_LATE').length,
      missed,
      adherenceRate: eligible > 0 ? Math.round((collected / eligible) * 100) : 0,
    },
    serverTime: serverNow.toISOString(),
  })
})

// ---------- Medical Reports (Secure PDF/Image Upload & RBAC Streaming) ----------

const ALLOWED_MIMES: Record<string, string> = {
  'application/pdf': '.pdf',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
}

app.get('/api/medical-reports', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!
  if (user.role === 'CLIENT') {
    const rows = db
      .prepare(
        `SELECT r.*, p.patient_name FROM medical_reports r
         JOIN patients p ON p.id = r.patient_id
         WHERE p.assigned_client_id = ? ORDER BY r.uploaded_at DESC`,
      )
      .all(user.client_id || '__none__')
    return res.json({ reports: rows })
  }
  const rows = db
    .prepare(
      `SELECT r.*, p.patient_name FROM medical_reports r
       JOIN patients p ON p.id = r.patient_id ORDER BY r.uploaded_at DESC`,
    )
    .all()
  res.json({ reports: rows })
})

app.post('/api/admin/patients/:id/reports', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(String(req.params.id)) as PatientRow | undefined
  if (!patient) return res.status(404).json({ error: 'Patient not found.' })

  const { originalName, mimeType, base64Data, prescriptionReference = '', notes = '' } = req.body ?? {}
  if (!originalName || !mimeType || !base64Data) {
    return res.status(400).json({ error: 'File name, type, and content are required.' })
  }
  const ext = ALLOWED_MIMES[String(mimeType)]
  if (!ext) {
    return res.status(400).json({ error: 'Only PDF, DOC, DOCX, JPG, JPEG, and PNG medical report files are allowed.' })
  }
  const cleanB64 = String(base64Data).includes(',') ? String(base64Data).split(',')[1] : String(base64Data)
  const buf = Buffer.from(cleanB64, 'base64')
  if (buf.length === 0 || buf.length > 10 * 1024 * 1024) {
    return res.status(400).json({ error: 'File size must be between 1 byte and 10 MB.' })
  }

  const reportId = shortId('MR')
  const storedFilename = `${reportId}_${crypto.randomBytes(6).toString('hex')}${ext}`
  const targetPath = path.join(UPLOADS_DIR, storedFilename)
  fs.writeFileSync(targetPath, buf)

  const now = new Date().toISOString()
  db.prepare(
    `INSERT INTO medical_reports (id, patient_id, original_name, stored_filename, mime_type, file_size, file_location, prescription_reference, notes, verification_status, uploaded_by, uploaded_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending Review', ?, ?)`,
  ).run(
    reportId,
    patient.id,
    path.basename(String(originalName)),
    storedFilename,
    String(mimeType),
    buf.length,
    targetPath,
    String(prescriptionReference).trim(),
    String(notes).trim(),
    req.user!.email,
    now,
  )
  db.prepare('UPDATE patients SET medical_report_id = ?, updated_at = ? WHERE id = ?').run(reportId, now, patient.id)
  recordPatientActivity(patient.id, null, 'REPORT_UPLOADED', req.user!.email, `Uploaded medical report: ${path.basename(String(originalName))}`)
  recordPrescriptionAudit(patient.id, 'MEDICAL_REPORT', reportId, 'UPLOAD', req.user!.email, `Uploaded ${path.basename(String(originalName))} (Ref: ${prescriptionReference || '—'}).`)
  res.status(201).json({
    report: db.prepare('SELECT r.*, p.patient_name FROM medical_reports r JOIN patients p ON p.id = r.patient_id WHERE r.id = ?').get(reportId),
    message: 'Medical report uploaded securely.',
  })
})

app.patch('/api/admin/reports/:id/verify', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const report = db.prepare('SELECT * FROM medical_reports WHERE id = ?').get(String(req.params.id)) as MedicalReportRow | undefined
  if (!report) return res.status(404).json({ error: 'Medical report not found.' })
  const status = ['Pending Review', 'Verified', 'Rejected'].includes(req.body?.status) ? req.body.status : null
  if (!status) return res.status(400).json({ error: 'Invalid verification status.' })
  db.prepare('UPDATE medical_reports SET verification_status = ? WHERE id = ?').run(status, report.id)
  recordPrescriptionAudit(report.patient_id, 'MEDICAL_REPORT', report.id, 'VERIFY', req.user!.email, `Status set to ${status}.`)
  res.json({ report: db.prepare('SELECT r.*, p.patient_name FROM medical_reports r JOIN patients p ON p.id = r.patient_id WHERE r.id = ?').get(report.id) })
})

app.delete('/api/admin/reports/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const report = db.prepare('SELECT * FROM medical_reports WHERE id = ?').get(String(req.params.id)) as MedicalReportRow | undefined
  if (!report) return res.status(404).json({ error: 'Medical report not found.' })
  const safePath = path.resolve(UPLOADS_DIR, path.basename(report.stored_filename))
  if (safePath.startsWith(UPLOADS_DIR) && fs.existsSync(safePath)) fs.unlinkSync(safePath)
  db.prepare('DELETE FROM medical_reports WHERE id = ?').run(report.id)
  recordPrescriptionAudit(report.patient_id, 'MEDICAL_REPORT', report.id, 'DELETE', req.user!.email, `Deleted report ${report.original_name}.`)
  res.json({ message: 'Medical report deleted.' })
})

app.get('/api/medical-reports/:id/file', requireAuth, (req: AuthedRequest, res) => {
  const report = db.prepare('SELECT * FROM medical_reports WHERE id = ?').get(String(req.params.id)) as MedicalReportRow | undefined
  if (!report) return res.status(404).json({ error: 'Report not found.' })
  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(report.patient_id) as PatientRow | undefined
  if (!canAccessPatient(req.user!, patient)) return res.status(403).json({ error: 'Access denied to this medical report.' })
  const safePath = path.resolve(UPLOADS_DIR, path.basename(report.stored_filename))
  if (!safePath.startsWith(UPLOADS_DIR) || !fs.existsSync(safePath)) {
    return res.status(404).json({ error: 'Report file not found on server.' })
  }
  res.setHeader('Content-Type', report.mime_type)
  res.setHeader('Content-Disposition', `inline; filename="${report.original_name.replace(/"/g, '')}"`)
  fs.createReadStream(safePath).pipe(res)
})

// ---------- Medicines (ADMIN ONLY WRITE; RBAC READ) ----------

app.get('/api/medicines', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!
  const selectSql = `SELECT m.*, p.patient_name,
    (SELECT COUNT(*) FROM medicine_schedules s WHERE s.medicine_id = m.id AND s.status = 'Active') AS active_schedules
    FROM medicines m
    JOIN patients p ON p.id = m.patient_id`
  if (user.role === 'CLIENT') {
    const rows = db
      .prepare(`${selectSql} WHERE p.assigned_client_id = ? ORDER BY m.created_at DESC`)
      .all(user.client_id || '__none__')
    return res.json({ medicines: rows })
  }
  const rows = db.prepare(`${selectSql} ORDER BY m.created_at DESC`).all()
  res.json({ medicines: rows })
})

app.post('/api/admin/medicines', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const parsed = z
    .object({
      patientId: z.string().trim().min(1),
      medicineName: z.string().trim().min(2).max(120),
      strength: z.string().trim().max(60).optional().default(''),
      prescribedDosage: z.string().trim().min(1).max(100),
      compartment: z.string().trim().min(1).max(16).optional().default('A1'),
      instructions: z.string().trim().max(400).optional().default(''),
      prescriptionReference: z.string().trim().min(2, 'Authorized prescription reference is required.').max(120),
      stockQuantity: z.coerce.number().int().min(0).optional().default(0),
      verifiedByAdmin: z.boolean().refine((v) => v === true, { message: 'Confirm that this medicine is verified against an authorized prescription.' }),
      status: z.enum(['Active', 'Paused', 'Discontinued']).optional().default('Active'),
    })
    .safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) })
  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(parsed.data.patientId) as PatientRow | undefined
  if (!patient) return res.status(404).json({ error: 'Patient not found.' })

  const id = shortId('MD')
  const now = new Date().toISOString()
  db.prepare(
    `INSERT INTO medicines (id, patient_id, medicine_name, strength, prescribed_dosage, compartment, instructions, prescription_reference, stock_quantity, verified_by_admin, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
  ).run(
    id,
    patient.id,
    parsed.data.medicineName,
    parsed.data.strength,
    parsed.data.prescribedDosage,
    parsed.data.compartment.toUpperCase(),
    parsed.data.instructions,
    parsed.data.prescriptionReference,
    parsed.data.stockQuantity,
    parsed.data.status,
    now,
    now,
  )
  recordPrescriptionAudit(patient.id, 'MEDICINE', id, 'CREATE', req.user!.email, `Added ${parsed.data.medicineName} (${parsed.data.prescribedDosage}), Rx Ref: ${parsed.data.prescriptionReference}.`)
  recordPatientActivity(patient.id, null, 'MEDICINE_ADDED', req.user!.email, `Admin added verified medicine: ${parsed.data.medicineName} (${parsed.data.prescribedDosage}).`)
  res.status(201).json({ medicine: db.prepare('SELECT m.*, p.patient_name FROM medicines m JOIN patients p ON p.id = m.patient_id WHERE m.id = ?').get(id), message: 'Medicine added and audited.' })
})

app.put('/api/admin/medicines/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const existing = db.prepare('SELECT * FROM medicines WHERE id = ?').get(String(req.params.id)) as MedicineRow | undefined
  if (!existing) return res.status(404).json({ error: 'Medicine not found.' })
  const d = req.body ?? {}
  const nextStock = Number(d.stockQuantity ?? existing.stock_quantity)
  if (!Number.isFinite(nextStock) || nextStock < 0 || !Number.isInteger(nextStock)) {
    return res.status(400).json({ error: 'Stock quantity must be a whole number of 0 or greater.' })
  }
  const nextName = String(d.medicineName ?? existing.medicine_name).trim()
  const nextStrength = String(d.strength ?? existing.strength).trim()
  const nextDosage = String(d.prescribedDosage ?? existing.prescribed_dosage).trim()
  const nextComp = String(d.compartment ?? existing.compartment).trim().toUpperCase()
  const nextInstr = String(d.instructions ?? existing.instructions).trim()
  const nextRef = String(d.prescriptionReference ?? existing.prescription_reference).trim()
  const nextStatus = ['Active', 'Paused', 'Discontinued'].includes(d.status) ? d.status : existing.status
  if (!nextName || !nextDosage || !nextRef) {
    return res.status(400).json({ error: 'Medicine name, prescribed dosage, and prescription reference are required.' })
  }

  const changed: string[] = []
  if (nextName !== existing.medicine_name) changed.push('name')
  if (nextStrength !== existing.strength) changed.push('strength')
  if (nextDosage !== existing.prescribed_dosage) changed.push('dosage')
  if (nextComp !== existing.compartment) changed.push('slot')
  if (nextInstr !== existing.instructions) changed.push('instructions')
  if (nextRef !== existing.prescription_reference) changed.push('prescription ref')
  if (nextStock !== existing.stock_quantity) changed.push(`stock (${existing.stock_quantity}→${nextStock})`)
  if (nextStatus !== existing.status) changed.push(`status (${nextStatus})`)

  const now = new Date().toISOString()
  db.prepare(
    `UPDATE medicines SET medicine_name = ?, strength = ?, prescribed_dosage = ?, compartment = ?, instructions = ?, prescription_reference = ?, stock_quantity = ?, status = ?, updated_at = ? WHERE id = ?`,
  ).run(nextName, nextStrength, nextDosage, nextComp, nextInstr, nextRef, nextStock, nextStatus, now, existing.id)

  const affectedSchedules = Number(
    (db.prepare("SELECT COUNT(*) AS c FROM medicine_schedules WHERE medicine_id = ? AND status = 'Active'").get(existing.id) as { c: number }).c,
  )
  recordPrescriptionAudit(
    existing.patient_id,
    'MEDICINE',
    existing.id,
    'UPDATE',
    req.user!.email,
    `Updated ${nextName}. Changes: ${changed.join(', ') || 'none'}.${affectedSchedules > 0 ? ` Review ${affectedSchedules} active schedule(s).` : ''}`,
  )
  res.json({
    medicine: db
      .prepare(
        `SELECT m.*, p.patient_name, (SELECT COUNT(*) FROM medicine_schedules s WHERE s.medicine_id = m.id AND s.status = 'Active') AS active_schedules
         FROM medicines m JOIN patients p ON p.id = m.patient_id WHERE m.id = ?`,
      )
      .get(existing.id),
    affectedSchedules,
    message: affectedSchedules > 0 && changed.some((c) => c !== 'stock' && !c.startsWith('stock'))
      ? `Medicine updated and audited. Please review ${affectedSchedules} linked active schedule(s).`
      : 'Medicine updated and audited.',
  })
})

app.delete('/api/admin/medicines/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const existing = db.prepare('SELECT * FROM medicines WHERE id = ?').get(String(req.params.id)) as MedicineRow | undefined
  if (!existing) return res.status(404).json({ error: 'Medicine not found.' })

  const activeDispensing = Number(
    (db.prepare(
      "SELECT COUNT(*) AS c FROM dispensing_cycles WHERE medicine_id = ? AND (collection_status IN ('WAITING_FOR_COLLECTION', 'PENDING_COLLECTION') OR alarm_active = 1)",
    ).get(existing.id) as { c: number }).c,
  )
  if (activeDispensing > 0) {
    return res.status(409).json({
      error: `Cannot delete ${existing.medicine_name} while an active dispensing cycle or emergency alarm depends on it.`,
    })
  }

  const linkedSchedules = Number((db.prepare('SELECT COUNT(*) AS c FROM medicine_schedules WHERE medicine_id = ?').get(existing.id) as { c: number }).c)
  const linkedHistory = Number((db.prepare('SELECT COUNT(*) AS c FROM dispensing_cycles WHERE medicine_id = ?').get(existing.id) as { c: number }).c)
  const now = new Date().toISOString()

  if (linkedSchedules > 0 || linkedHistory > 0) {
    db.prepare("UPDATE medicines SET status = 'Discontinued', updated_at = ? WHERE id = ?").run(now, existing.id)
    db.prepare("UPDATE medicine_schedules SET status = 'Paused' WHERE medicine_id = ? AND status = 'Active'").run(existing.id)
    recordPrescriptionAudit(existing.patient_id, 'MEDICINE', existing.id, 'DEACTIVATE', req.user!.email, `Discontinued ${existing.medicine_name}; preserved ${linkedHistory} historical record(s) and paused linked schedule(s).`)
    return res.json({
      archived: true,
      message: `${existing.medicine_name} has linked schedules or collection history, so it was marked Discontinued and active schedules were paused to preserve historical records.`,
    })
  }

  db.prepare('DELETE FROM medicines WHERE id = ?').run(existing.id)
  recordPrescriptionAudit(existing.patient_id, 'MEDICINE', existing.id, 'DELETE', req.user!.email, `Deleted medicine ${existing.medicine_name}.`)
  res.json({ archived: false, message: `Deleted medicine ${existing.medicine_name}.` })
})

// ---------- Medicine Schedules (ADMIN ONLY WRITE; RBAC READ) ----------

app.get('/api/schedules', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!
  if (user.role === 'CLIENT') {
    const rows = db
      .prepare(
        `SELECT s.*, p.patient_name, m.medicine_name, m.prescribed_dosage, m.compartment, hd.device_id
         FROM medicine_schedules s
         JOIN patients p ON p.id = s.patient_id
         JOIN medicines m ON m.id = s.medicine_id
         LEFT JOIN hardware_devices hd ON hd.patient_id = p.id
         WHERE p.assigned_client_id = ? ORDER BY s.scheduled_time ASC`,
      )
      .all(user.client_id || '__none__')
    return res.json({ schedules: rows })
  }
  const rows = db
    .prepare(
      `SELECT s.*, p.patient_name, m.medicine_name, m.prescribed_dosage, m.compartment, hd.device_id
       FROM medicine_schedules s
       JOIN patients p ON p.id = s.patient_id
       JOIN medicines m ON m.id = s.medicine_id
       LEFT JOIN hardware_devices hd ON hd.patient_id = p.id
       ORDER BY s.scheduled_time ASC`,
    )
    .all()
  res.json({ schedules: rows })
})

app.post('/api/admin/schedules', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const parsed = z
    .object({
      patientId: z.string().trim().min(1),
      medicineId: z.string().trim().min(1),
      scheduledTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Scheduled time must use HH:MM 24-hour format.'),
      scheduleDays: z.string().trim().min(1).optional().default('Daily'),
      startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Start date must be YYYY-MM-DD.'),
      endDate: z.string().optional().nullable(),
      verifiedAgainstPrescription: z.boolean().refine((v) => v === true, {
        message: 'Confirm verification against an authorized prescription before activating a schedule.',
      }),
    })
    .safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) })

  const med = db.prepare('SELECT * FROM medicines WHERE id = ? AND patient_id = ?').get(parsed.data.medicineId, parsed.data.patientId) as MedicineRow | undefined
  if (!med) return res.status(400).json({ error: 'Selected medicine does not belong to this patient.' })

  const dup = db
    .prepare(
      "SELECT id FROM medicine_schedules WHERE patient_id = ? AND medicine_id = ? AND scheduled_time = ? AND start_date = ? AND status != 'Cancelled'",
    )
    .get(parsed.data.patientId, parsed.data.medicineId, parsed.data.scheduledTime, parsed.data.startDate)
  if (dup) {
    return res.status(409).json({ error: 'A schedule already exists for this patient, medicine, date, and time.' })
  }

  const id = shortId('SC')
  const now = new Date().toISOString()
  db.prepare(
    `INSERT INTO medicine_schedules (id, patient_id, medicine_id, scheduled_time, schedule_days, start_date, end_date, status, verified_against_prescription, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'Active', 1, ?, ?, ?)`,
  ).run(
    id,
    parsed.data.patientId,
    parsed.data.medicineId,
    parsed.data.scheduledTime,
    parsed.data.scheduleDays,
    parsed.data.startDate,
    parsed.data.endDate || null,
    req.user!.email,
    now,
    now,
  )
  recordPrescriptionAudit(parsed.data.patientId, 'SCHEDULE', id, 'CREATE', req.user!.email, `Scheduled ${med.medicine_name} at ${parsed.data.scheduledTime} (${parsed.data.scheduleDays}).`)
  recordPatientActivity(parsed.data.patientId, null, 'SCHEDULE_CREATED', req.user!.email, `Verified schedule created for ${med.medicine_name} at ${parsed.data.scheduledTime}.`)
  res.status(201).json({
    schedule: db.prepare('SELECT s.*, p.patient_name, m.medicine_name, m.prescribed_dosage, m.compartment, hd.device_id FROM medicine_schedules s JOIN patients p ON p.id = s.patient_id JOIN medicines m ON m.id = s.medicine_id LEFT JOIN hardware_devices hd ON hd.patient_id = p.id WHERE s.id = ?').get(id),
    message: 'Medicine schedule created and queued for device sync.',
  })
})

app.put('/api/admin/schedules/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const existing = db.prepare('SELECT * FROM medicine_schedules WHERE id = ?').get(String(req.params.id)) as ScheduleRow | undefined
  if (!existing) return res.status(404).json({ error: 'Schedule not found.' })
  const parsed = z
    .object({
      scheduledTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Scheduled time must use HH:MM 24-hour format.').optional(),
      scheduleDays: z.string().trim().min(1).optional(),
      startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Start date must be YYYY-MM-DD.').optional(),
      endDate: z.string().optional().nullable(),
      status: z.enum(['Active', 'Paused', 'Cancelled']).optional(),
    })
    .safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) })

  const nextTime = parsed.data.scheduledTime ?? existing.scheduled_time
  const nextDays = parsed.data.scheduleDays ?? existing.schedule_days
  const nextStart = parsed.data.startDate ?? existing.start_date
  const nextEnd = parsed.data.endDate === undefined ? existing.end_date : (parsed.data.endDate || null)
  const nextStatus = parsed.data.status ?? existing.status

  if (nextEnd && nextEnd < nextStart) {
    return res.status(400).json({ error: 'End date cannot be earlier than start date.' })
  }

  const conflict = db
    .prepare(
      "SELECT id FROM medicine_schedules WHERE id != ? AND patient_id = ? AND medicine_id = ? AND scheduled_time = ? AND start_date = ? AND status != 'Cancelled'",
    )
    .get(existing.id, existing.patient_id, existing.medicine_id, nextTime, nextStart)
  if (conflict) {
    return res.status(409).json({ error: 'Another active schedule already uses this medicine, date, and time.' })
  }

  db.prepare(
    'UPDATE medicine_schedules SET scheduled_time = ?, schedule_days = ?, start_date = ?, end_date = ?, status = ?, updated_at = ? WHERE id = ?',
  ).run(nextTime, nextDays, nextStart, nextEnd, nextStatus, new Date().toISOString(), existing.id)
  recordPrescriptionAudit(existing.patient_id, 'SCHEDULE', existing.id, 'UPDATE', req.user!.email, `Updated schedule: ${nextTime} (${nextDays}), ${nextStart}→${nextEnd || 'Ongoing'}, status ${nextStatus}.`)
  recordPatientActivity(existing.patient_id, null, 'SCHEDULE_UPDATED', req.user!.email, `Updated schedule ${existing.id} to ${nextTime} (${nextDays}).`)
  res.json({
    schedule: db.prepare('SELECT s.*, p.patient_name, m.medicine_name, m.prescribed_dosage, m.compartment, hd.device_id FROM medicine_schedules s JOIN patients p ON p.id = s.patient_id JOIN medicines m ON m.id = s.medicine_id LEFT JOIN hardware_devices hd ON hd.patient_id = p.id WHERE s.id = ?').get(existing.id),
    message: 'Schedule updated and synchronized.',
  })
})

app.patch('/api/admin/schedules/:id/status', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const existing = db.prepare('SELECT * FROM medicine_schedules WHERE id = ?').get(String(req.params.id)) as ScheduleRow | undefined
  if (!existing) return res.status(404).json({ error: 'Schedule not found.' })
  const status = ['Active', 'Paused', 'Cancelled'].includes(req.body?.status) ? req.body.status : null
  if (!status) return res.status(400).json({ error: 'Invalid schedule status.' })
  db.prepare('UPDATE medicine_schedules SET status = ?, updated_at = ? WHERE id = ?').run(status, new Date().toISOString(), existing.id)
  recordPrescriptionAudit(existing.patient_id, 'SCHEDULE', existing.id, 'STATUS_CHANGE', req.user!.email, `Schedule status set to ${status}.`)
  res.json({ message: `Schedule ${status.toLowerCase()}.` })
})

app.delete('/api/admin/schedules/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const existing = db.prepare('SELECT * FROM medicine_schedules WHERE id = ?').get(String(req.params.id)) as ScheduleRow | undefined
  if (!existing) return res.status(404).json({ error: 'Schedule not found.' })
  const historyCount = Number(
    (db.prepare('SELECT COUNT(*) AS c FROM dispensing_cycles WHERE schedule_id = ?').get(existing.id) as { c: number }).c,
  )
  if (historyCount > 0) {
    db.prepare("UPDATE medicine_schedules SET status = 'Cancelled', updated_at = ? WHERE id = ?").run(new Date().toISOString(), existing.id)
    recordPrescriptionAudit(existing.patient_id, 'SCHEDULE', existing.id, 'CANCEL', req.user!.email, `Cancelled schedule ${existing.id}; preserved ${historyCount} historical dispensing record(s).`)
    return res.json({
      archived: true,
      message: `Schedule cancelled to preserve ${historyCount} historical dispensing record(s).`,
    })
  }
  db.prepare('DELETE FROM medicine_schedules WHERE id = ?').run(existing.id)
  recordPrescriptionAudit(existing.patient_id, 'SCHEDULE', existing.id, 'DELETE', req.user!.email, `Deleted schedule ${existing.id}.`)
  res.json({ archived: false, message: 'Schedule deleted.' })
})

// ---------- Hardware Devices (ADMIN write; RBAC read; secure device token) ----------

app.get('/api/devices', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!
  if (user.role === 'CLIENT') {
    const rows = db
      .prepare(
        `SELECT hd.id, hd.device_id, hd.device_name, hd.patient_id, hd.connection_status, hd.hardware_status, hd.firmware_version, hd.last_seen, hd.created_at,
                p.patient_name, c.client_name
         FROM hardware_devices hd
         JOIN patients p ON p.id = hd.patient_id
         LEFT JOIN clients c ON c.id = p.assigned_client_id
         WHERE p.assigned_client_id = ?
         ORDER BY hd.device_id ASC`,
      )
      .all(user.client_id || '__none__')
    return res.json({ devices: rows })
  }
  const rows = db
    .prepare(
      `SELECT hd.id, hd.device_id, hd.device_name, hd.patient_id, hd.connection_status, hd.hardware_status, hd.firmware_version, hd.last_seen, hd.created_at,
              p.patient_name, c.client_name
       FROM hardware_devices hd
       LEFT JOIN patients p ON p.id = hd.patient_id
       LEFT JOIN clients c ON c.id = p.assigned_client_id
       ORDER BY hd.created_at DESC`,
    )
    .all()
  res.json({ devices: rows })
})

app.post('/api/admin/devices', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const parsed = z
    .object({
      deviceId: z.string().trim().min(3).max(64),
      deviceName: z.string().trim().min(2).max(120),
      patientId: z.string().trim().optional().nullable(),
      firmwareVersion: z.string().trim().max(32).optional().default('1.0.0'),
    })
    .safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) })

  const dup = db.prepare('SELECT id FROM hardware_devices WHERE LOWER(device_id) = LOWER(?)').get(parsed.data.deviceId)
  if (dup) return res.status(409).json({ error: 'A hardware device with this Device ID already exists.' })

  const rawToken = `mmdev_${crypto.randomBytes(18).toString('hex')}`
  const tokenHash = bcrypt.hashSync(rawToken, 10)
  const id = shortId('DEV')
  const now = new Date().toISOString()

  if (parsed.data.patientId) {
    db.prepare('UPDATE hardware_devices SET patient_id = NULL WHERE patient_id = ?').run(parsed.data.patientId)
  }

  db.prepare(
    `INSERT INTO hardware_devices (id, device_id, device_name, patient_id, device_token_hash, connection_status, hardware_status, firmware_version, last_seen, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'Simulated', 'Idle', ?, ?, ?, ?)`,
  ).run(id, parsed.data.deviceId.toUpperCase(), parsed.data.deviceName, parsed.data.patientId || null, tokenHash, parsed.data.firmwareVersion, now, now, now)

  if (parsed.data.patientId) {
    recordPatientActivity(parsed.data.patientId, parsed.data.deviceId.toUpperCase(), 'DEVICE_ASSIGNED', req.user!.email, `Assigned hardware unit ${parsed.data.deviceId.toUpperCase()} to patient.`)
  }
  recordAudit(req.user!.email, 'CREATE_DEVICE', 'hardware_devices', parsed.data.deviceId.toUpperCase(), `Registered device ${parsed.data.deviceName}.`)

  res.status(201).json({
    device: db
      .prepare('SELECT id, device_id, device_name, patient_id, connection_status, hardware_status, firmware_version, last_seen, created_at FROM hardware_devices WHERE id = ?')
      .get(id),
    deviceToken: rawToken, // Shown once on creation for ESP32 device authentication
    message: 'Hardware device registered successfully.',
  })
})

app.put('/api/admin/devices/:deviceId', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const dev = db.prepare('SELECT * FROM hardware_devices WHERE LOWER(device_id) = LOWER(?)').get(String(req.params.deviceId)) as HardwareDeviceRow | undefined
  if (!dev) return res.status(404).json({ error: 'Device not found.' })
  const { patientId, deviceName, connectionStatus, firmwareVersion } = req.body ?? {}
  const now = new Date().toISOString()

  if (patientId !== undefined && patientId) {
    const other = db
      .prepare('SELECT device_id FROM hardware_devices WHERE patient_id = ? AND id != ?')
      .get(String(patientId), dev.id) as { device_id: string } | undefined
    if (other) {
      return res.status(409).json({ error: `That patient is already paired with device ${other.device_id}. Unassign it first.` })
    }
  }
  db.prepare('UPDATE hardware_devices SET device_name = ?, patient_id = ?, connection_status = ?, firmware_version = ?, updated_at = ? WHERE id = ?').run(
    String(deviceName ?? dev.device_name).trim(),
    patientId === '' || patientId === null ? null : String(patientId ?? dev.patient_id ?? '') || null,
    ['Online', 'Offline', 'Simulated'].includes(connectionStatus) ? connectionStatus : dev.connection_status,
    String(firmwareVersion ?? dev.firmware_version).trim() || dev.firmware_version,
    now,
    dev.id,
  )
  recordAudit(req.user!.email, 'UPDATE_DEVICE', 'hardware_devices', dev.device_id, `Updated configuration/assignment for ${dev.device_id}.`)
  res.json({ message: `Hardware device ${dev.device_id} updated.` })
})

app.delete('/api/admin/devices/:deviceId', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const dev = db.prepare('SELECT * FROM hardware_devices WHERE LOWER(device_id) = LOWER(?)').get(String(req.params.deviceId)) as HardwareDeviceRow | undefined
  if (!dev) return res.status(404).json({ error: 'Device not found.' })
  const activeCycle = Number(
    (db.prepare(
      "SELECT COUNT(*) AS c FROM dispensing_cycles WHERE LOWER(device_id) = LOWER(?) AND (collection_status IN ('WAITING_FOR_COLLECTION', 'PENDING_COLLECTION') OR alarm_active = 1)",
    ).get(dev.device_id) as { c: number }).c,
  )
  if (activeCycle > 0) {
    return res.status(409).json({ error: `Cannot remove ${dev.device_id} while an active dispensing cycle or emergency alarm is running.` })
  }
  const histCount = Number(
    (db.prepare('SELECT COUNT(*) AS c FROM dispensing_cycles WHERE LOWER(device_id) = LOWER(?)').get(dev.device_id) as { c: number }).c,
  )
  if (histCount > 0) {
    db.prepare("UPDATE hardware_devices SET patient_id = NULL, connection_status = 'Offline', hardware_status = 'Deactivated', updated_at = ? WHERE id = ?").run(new Date().toISOString(), dev.id)
    recordAudit(req.user!.email, 'DEACTIVATE_DEVICE', 'hardware_devices', dev.device_id, `Deactivated device ${dev.device_id}; preserved ${histCount} historical event(s).`)
    return res.json({
      archived: true,
      message: `${dev.device_id} has historical dispensing logs, so it was unassigned and marked Offline/Deactivated to preserve history.`,
    })
  }
  db.prepare('DELETE FROM hardware_devices WHERE id = ?').run(dev.id)
  recordAudit(req.user!.email, 'DELETE_DEVICE', 'hardware_devices', dev.device_id, `Deleted device ${dev.device_id}.`)
  res.json({ archived: false, message: `Hardware device ${dev.device_id} removed.` })
})

// Device heartbeat & status (preserved + persisted)
app.post('/api/devices/:id/heartbeat', (req, res) => {
  const deviceId = String(req.params.id)
  const token = String(req.headers['x-device-token'] || '')
  if (!token) return res.status(401).json({ error: 'Device credential token required.' })
  const dev = db.prepare('SELECT * FROM hardware_devices WHERE LOWER(device_id) = LOWER(?)').get(deviceId) as HardwareDeviceRow | undefined
  const now = new Date().toISOString()
  if (dev) {
    db.prepare("UPDATE hardware_devices SET connection_status = 'Online', last_seen = ?, updated_at = ? WHERE id = ?").run(now, now, dev.id)
  }
  io.emit('device:status', { deviceId, status: 'Online', lastSeen: now })
  res.json({ deviceId, status: 'Online', lastSeen: now })
})

app.get('/api/devices/:id/status', (req, res) => {
  const deviceId = String(req.params.id)
  const dev = db.prepare('SELECT device_id, connection_status, hardware_status, last_seen FROM hardware_devices WHERE LOWER(device_id) = LOWER(?)').get(deviceId) as
    | { device_id: string; connection_status: string; hardware_status: string; last_seen: string | null }
    | undefined
  res.json({
    deviceId,
    status: dev?.connection_status ?? 'Offline',
    hardwareStatus: dev?.hardware_status ?? 'Idle',
    lastSeen: dev?.last_seen ?? null,
  })
})

// Offline event queue sync endpoint (idempotent!)
app.post('/api/devices/:deviceId/events', (req, res) => {
  const deviceId = String(req.params.deviceId)
  const token = String(req.headers['x-device-token'] || '')
  if (!token) return res.status(401).json({ error: 'Device credential token required.' })
  const events = Array.isArray(req.body?.events) ? req.body.events : []
  const synced: string[] = []
  const duplicates: string[] = []

  for (const ev of events) {
    const key = String(ev.eventKey || `${deviceId}:${ev.eventType}:${ev.timestamp}`)
    const existing = db.prepare('SELECT id FROM device_event_queue WHERE event_key = ?').get(key)
    if (existing) {
      duplicates.push(key)
      continue
    }
    db.prepare('INSERT INTO device_event_queue (id, device_id, event_key, event_type, payload, synced_at) VALUES (?, ?, ?, ?, ?, ?)').run(
      shortId('EVQ'),
      deviceId,
      key,
      String(ev.eventType || 'UNKNOWN'),
      JSON.stringify(ev),
      new Date().toISOString(),
    )
    if (ev.eventType === 'POUCH_REMOVED') {
      try {
        confirmPouchCollection({ deviceId, method: 'SENSOR_REMOVAL', actor: `device:${deviceId}` }, io)
      } catch {
        // already processed
      }
    }
    synced.push(key)
  }
  res.json({ synced, duplicates })
})

// ---------- Live Dispensing Workflow Endpoints ----------

app.post('/api/admin/patients/:id/trigger-dispense', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  try {
    const { medicineId, scheduleId } = req.body ?? {}
    const result = startDispenseCycle(
      {
        patientId: String(req.params.id),
        medicineId: medicineId || null,
        scheduleId: scheduleId || null,
        actor: req.user!.email,
        source: 'ADMIN_TRIGGER',
        customIdempotencySuffix: `t${Date.now()}`,
      },
      io,
      mqttService,
    )
    clearLastAutoTriggerStatus(String(req.params.id))
    res.status(201).json(result)
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to start dispensing workflow.' })
  }
})

app.post('/api/patients/:id/collect', requireAuth, (req: AuthedRequest, res) => {
  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(String(req.params.id)) as PatientRow | undefined
  if (!patient) return res.status(404).json({ error: 'Patient not found.' })
  if (!canAccessPatient(req.user!, patient)) {
    return res.status(403).json({ error: 'You are not authorized to confirm collection for this patient.' })
  }
  try {
    const cycle = confirmPouchCollection(
      {
        patientId: patient.id,
        method: 'SENSOR_REMOVAL',
        actor: req.user!.email,
      },
      io,
      mqttService,
    )
    res.json({
      cycle,
      message: 'Medicine pouch collected successfully!',
    })
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'No active pouch awaiting collection.' })
  }
})

app.post('/api/devices/:deviceId/pouch-removed', (req, res) => {
  const token = String(req.headers['x-device-token'] || '')
  if (!token) return res.status(401).json({ error: 'Device credential token required.' })
  try {
    const cycle = confirmPouchCollection(
      {
        deviceId: String(req.params.deviceId),
        method: 'SENSOR_REMOVAL',
        actor: `device:${req.params.deviceId}`,
      },
      io,
      mqttService,
    )
    res.json({ cycle })
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'No active pouch found.' })
  }
})

app.post('/api/admin/patients/:id/cancel-cycle', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  try {
    const reason = String(req.body?.reason || 'Cancelled and reset by administrator').trim()
    const cycle = cancelDispenseCycle(String(req.params.id), req.user!.email, reason, io, mqttService)
    clearLastAutoTriggerStatus(String(req.params.id))
    res.json({ cycle, message: 'Dispensing cycle cancelled and reset. Dispenser is ready.' })
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to cancel dispensing cycle.' })
  }
})

app.post('/api/admin/patients/:id/device-error', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  try {
    const reason = String(req.body?.reason || 'Motor jam / sensor fault reported during dispensing.').trim()
    const cycle = recordDeviceError(String(req.params.id), req.user!.email, reason, io)
    res.status(201).json({ cycle, message: 'Device error logged separately from missed collection.' })
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to record device error.' })
  }
})

// ---------- Collection History ----------

app.get('/api/history', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!
  const clauses: string[] = []
  const params: string[] = []

  if (user.role === 'CLIENT') {
    clauses.push('dc.client_id = ?')
    params.push(user.client_id || '__none__')
  } else if (typeof req.query.clientId === 'string' && req.query.clientId && req.query.clientId !== 'All') {
    clauses.push('dc.client_id = ?')
    params.push(req.query.clientId)
  }
  if (typeof req.query.patientId === 'string' && req.query.patientId && req.query.patientId !== 'All') {
    clauses.push('dc.patient_id = ?')
    params.push(req.query.patientId)
  }
  if (typeof req.query.medicine === 'string' && req.query.medicine.trim()) {
    clauses.push('LOWER(dc.medicine_name) LIKE ?')
    params.push(`%${req.query.medicine.trim().toLowerCase()}%`)
  }
  if (typeof req.query.status === 'string' && req.query.status && req.query.status !== 'All') {
    clauses.push('dc.collection_status = ?')
    params.push(req.query.status)
  }
  if (typeof req.query.from === 'string' && req.query.from) {
    clauses.push('dc.scheduled_date >= ?')
    params.push(req.query.from)
  }
  if (typeof req.query.to === 'string' && req.query.to) {
    clauses.push('dc.scheduled_date <= ?')
    params.push(req.query.to)
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''
  const rows = db
    .prepare(
      `SELECT dc.*, p.patient_name, c.client_name, ea.alert_status
       FROM dispensing_cycles dc
       JOIN patients p ON p.id = dc.patient_id
       LEFT JOIN clients c ON c.id = dc.client_id
       LEFT JOIN emergency_alerts ea ON ea.id = dc.emergency_alert_id
       ${where}
       ORDER BY dc.created_at DESC LIMIT 300`,
    )
    .all(...params)

  res.json({ history: rows })
})

// Authorized monitoring notes (RBAC-isolated: Admin or assigned Client)
app.post('/api/patients/:id/monitoring-notes', requireAuth, (req: AuthedRequest, res) => {
  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(String(req.params.id)) as PatientRow | undefined
  if (!patient) return res.status(404).json({ error: 'Patient not found.' })
  if (!canAccessPatient(req.user!, patient)) {
    return res.status(403).json({ error: 'You are not authorized to add notes for this patient.' })
  }
  const note = String(req.body?.note || '').trim()
  if (note.length < 2 || note.length > 600) {
    return res.status(400).json({ error: 'Monitoring note must be between 2 and 600 characters.' })
  }
  const dev = db.prepare('SELECT device_id FROM hardware_devices WHERE patient_id = ?').get(patient.id) as { device_id: string } | undefined
  recordPatientActivity(patient.id, dev?.device_id || null, 'MONITORING_NOTE', req.user!.email, note)
  recordAudit(req.user!.email, 'MONITORING_NOTE', 'patients', patient.id, note)
  emitScopedEvent('patient:state', { patientId: patient.id, clientId: patient.assigned_client_id }, { clientId: patient.assigned_client_id, patientId: patient.id })
  res.status(201).json({ message: 'Monitoring note saved and audited.' })
})

// Audited correction workflow for collection history (preserves original values!)
app.post('/api/admin/history/:id/correct', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const row = db.prepare('SELECT * FROM dispensing_cycles WHERE id = ?').get(String(req.params.id)) as DispensingCycleRow | undefined
  if (!row) return res.status(404).json({ error: 'Collection record not found.' })
  const reason = String(req.body?.reason || '').trim()
  const correctedNote = String(req.body?.notes || '').trim()
  if (reason.length < 4) {
    return res.status(400).json({ error: 'A detailed correction reason (min 4 characters) is required for audit compliance.' })
  }
  const stamp = new Date().toISOString()
  const auditLine = `[CORRECTION ${stamp} by ${req.user!.email} · Reason: ${reason}]${correctedNote ? ` ${correctedNote}` : ''} (Original status preserved: ${row.collection_status})`
  const nextNotes = row.notes ? `${row.notes}\n${auditLine}` : auditLine
  db.prepare('UPDATE dispensing_cycles SET notes = ?, updated_at = ? WHERE id = ?').run(nextNotes, stamp, row.id)
  recordPatientActivity(row.patient_id, row.device_id, 'HISTORY_CORRECTION_NOTE', req.user!.email, auditLine)
  recordAudit(req.user!.email, 'HISTORY_CORRECTION', 'dispensing_cycles', row.id, auditLine)
  res.json({ message: 'Audited correction note recorded. Original collection event remains preserved.' })
})

// Mount comprehensive Admin + Client Missed Dose Emergency Alert Management router
app.use('/api', createEmergencyAlertsRouter(requireAuth, requireAdmin))

// ---------- Emergency Alerts (legacy route preserved) ----------

app.get('/api/alerts', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!
  const filter = user.role === 'CLIENT' ? 'WHERE ea.client_id = ?' : ''
  const params = user.role === 'CLIENT' ? [user.client_id || '__none__'] : []
  const rows = db
    .prepare(
      `SELECT ea.*, p.patient_name, p.contact_number, p.emergency_contact, c.client_name, dc.alarm_active, dc.collection_status
       FROM emergency_alerts ea
       JOIN patients p ON p.id = ea.patient_id
       LEFT JOIN clients c ON c.id = ea.client_id
       LEFT JOIN dispensing_cycles dc ON dc.id = ea.cycle_id
       ${filter}
       ORDER BY CASE WHEN ea.alert_status = 'NEW' THEN 0 WHEN ea.alert_status = 'ESCALATED' THEN 1 WHEN ea.alert_status = 'CONTACTING_PATIENT' THEN 2 WHEN ea.alert_status = 'ACKNOWLEDGED' THEN 3 ELSE 4 END, ea.alert_triggered_at DESC`,
    )
    .all(...params)
  res.json({ alerts: rows })
})

app.patch('/api/alerts/:id', requireAuth, (req: AuthedRequest, res) => {
  const alert = db.prepare('SELECT * FROM emergency_alerts WHERE id = ?').get(String(req.params.id)) as EmergencyAlertRow | undefined
  if (!alert) return res.status(404).json({ error: 'Emergency alert not found.' })
  if (req.user!.role === 'CLIENT' && alert.client_id !== req.user!.client_id) {
    return res.status(403).json({ error: 'You are not authorized to manage this alert.' })
  }
  const allowed: AlertStatus[] = ['NEW', 'ACKNOWLEDGED', 'CONTACTING_PATIENT', 'RESOLVED', 'ESCALATED']
  const nextStatus = allowed.includes(req.body?.status) ? (req.body.status as AlertStatus) : alert.alert_status
  const actionTaken = String(req.body?.actionTaken ?? alert.action_taken).trim()
  const resolutionNotes = String(req.body?.resolutionNotes ?? alert.resolution_notes).trim()
  const now = new Date().toISOString()

  // IMPORTANT: Updating/acknowledging alert NEVER stops the physical alarm or marks medicine as collected!
  db.prepare(
    `UPDATE emergency_alerts
     SET alert_status = ?, action_taken = ?, resolution_notes = ?,
         acknowledged_at = CASE WHEN acknowledged_at IS NULL AND ? != 'NEW' THEN ? ELSE acknowledged_at END,
         acknowledged_by = CASE WHEN acknowledged_by IS NULL AND ? != 'NEW' THEN ? ELSE acknowledged_by END,
         resolved_at = CASE WHEN ? = 'RESOLVED' THEN ? ELSE resolved_at END,
         updated_at = ?
     WHERE id = ?`,
  ).run(nextStatus, actionTaken, resolutionNotes, nextStatus, now, nextStatus, req.user!.email, nextStatus, now, now, alert.id)

  recordPatientActivity(
    alert.patient_id,
    alert.device_id,
    `ALERT_${nextStatus}`,
    req.user!.email,
    `Alert ${alert.id} updated to ${nextStatus}.${actionTaken ? ` Action: ${actionTaken}` : ''}${resolutionNotes ? ` Notes: ${resolutionNotes}` : ''} (Does NOT mark medicine collected or silence physical alarm.)`,
  )

  const updated = db
    .prepare(
      `SELECT ea.*, p.patient_name, p.contact_number, p.emergency_contact, c.client_name, dc.alarm_active
       FROM emergency_alerts ea JOIN patients p ON p.id = ea.patient_id
       LEFT JOIN clients c ON c.id = ea.client_id LEFT JOIN dispensing_cycles dc ON dc.id = ea.cycle_id
       WHERE ea.id = ?`,
    )
    .get(alert.id)
  emitScopedEvent('alert:updated', { alert: updated }, { clientId: alert.client_id, patientId: alert.patient_id })
  res.json({
    alert: updated,
    message: 'Alert status updated. Reminder: acknowledging an alert does not mark the medicine collected or stop the physical alarm.',
  })
})

app.post('/api/admin/alerts/:id/silence-alarm', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const alert = db.prepare('SELECT * FROM emergency_alerts WHERE id = ?').get(String(req.params.id)) as EmergencyAlertRow | undefined
  if (!alert) return res.status(404).json({ error: 'Emergency alert not found.' })
  const reason = String(req.body?.reason || '').trim()
  if (!reason) return res.status(400).json({ error: 'An administrator reason is required to silence an active alarm.' })
  const now = new Date().toISOString()

  // Silences alarm per emergency policy, NEVER marks medicine collected!
  db.prepare('UPDATE dispensing_cycles SET alarm_active = 0, alarm_stopped_at = ?, updated_at = ? WHERE id = ?').run(now, now, alert.cycle_id)
  if (alert.device_id) {
    db.prepare("UPDATE hardware_devices SET hardware_status = 'Idle', updated_at = ? WHERE LOWER(device_id) = LOWER(?)").run(now, alert.device_id)
    mqttService.publishAlarmCommand(alert.device_id, 'ALARM_OFF', alert.cycle_id)
  }
  recordPatientActivity(alert.patient_id, alert.device_id, 'ALARM_SILENCED_BY_ADMIN', req.user!.email, `Alarm silenced by admin policy. Reason: ${reason}. Collection status remains MISSED.`)
  recordAudit(req.user!.email, 'SILENCE_ALARM', 'emergency_alerts', alert.id, reason)
  const updatedCycle = db.prepare('SELECT * FROM dispensing_cycles WHERE id = ?').get(alert.cycle_id)
  emitScopedEvent('patient:state', { patientId: alert.patient_id, clientId: alert.client_id, deviceId: alert.device_id, cycle: updatedCycle }, { clientId: alert.client_id, patientId: alert.patient_id })
  res.json({ message: 'Emergency alarm silenced by administrator policy. Medicine remains marked as MISSED.', cycle: updatedCycle })
})

// ---------- Notifications (strictly recipient-scoped, safe archive) ----------

try {
  db.exec('ALTER TABLE notifications ADD COLUMN archived_at TEXT')
} catch {
  // column already exists
}

app.get('/api/notifications', requireAuth, (req: AuthedRequest, res) => {
  const includeArchived = req.query.archived === 'true'
  const rows = db
    .prepare(
      `SELECT n.*, p.patient_name FROM notifications n
       LEFT JOIN patients p ON p.id = n.patient_id
       WHERE n.recipient_user_id = ? ${includeArchived ? '' : 'AND n.archived_at IS NULL'}
       ORDER BY n.created_at DESC LIMIT 150`,
    )
    .all(req.user!.id)
  res.json({ notifications: rows })
})

app.patch('/api/notifications/:id/read', requireAuth, (req: AuthedRequest, res) => {
  const isRead = req.body?.isRead === false ? 0 : 1
  db.prepare('UPDATE notifications SET is_read = ? WHERE id = ? AND recipient_user_id = ?').run(isRead, String(req.params.id), req.user!.id)
  res.json({ ok: true })
})

app.patch('/api/notifications/:id/archive', requireAuth, (req: AuthedRequest, res) => {
  const archive = req.body?.archived !== false
  db.prepare('UPDATE notifications SET archived_at = ?, is_read = CASE WHEN ? = 1 THEN 1 ELSE is_read END WHERE id = ? AND recipient_user_id = ?').run(
    archive ? new Date().toISOString() : null,
    archive ? 1 : 0,
    String(req.params.id),
    req.user!.id,
  )
  res.json({ ok: true, message: archive ? 'Notification archived (history preserved).' : 'Notification restored.' })
})

app.post('/api/notifications/read-all', requireAuth, (req: AuthedRequest, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE recipient_user_id = ? AND archived_at IS NULL').run(req.user!.id)
  res.json({ ok: true })
})

// ---------- Persistent System Settings & Profile Management ----------

db.exec(`
  CREATE TABLE IF NOT EXISTS system_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_by TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )
`)

const DEFAULT_SETTINGS: Record<string, string | number | boolean> = {
  applicationName: 'MediMate – Smart Automatic Medicine Dispensing System',
  timeZone: 'Asia/Kolkata',
  dateFormat: 'DD MMM YYYY',
  timeFormat: '12h',
  emergencyNotifications: true,
  hardwareOfflineNotifications: true,
  clientFollowUpNotifications: true,
  emailNotifications: false,
  collectionWindowSeconds: 120,
  reminderDelaySeconds: 10,
  alarmEnabled: true,
  voiceReady: 'Your medicine is ready to take. Please collect your medicine pouch.',
  voiceReminder: 'Attention! Your medicine pouch is still waiting. Please collect it immediately.',
  voiceEmergency: 'Emergency alert! The medicine pouch has not been collected. Please collect it immediately.',
  voiceSuccess: 'Thank you! Your medicine pouch has been collected successfully.',
}

function readSystemSettings() {
  const rows = db.prepare('SELECT key, value FROM system_settings').all() as Array<{ key: string; value: string }>
  const out: Record<string, string | number | boolean> = { ...DEFAULT_SETTINGS }
  for (const r of rows) {
    try {
      out[r.key] = JSON.parse(r.value)
    } catch {
      out[r.key] = r.value
    }
  }
  return out
}

app.get('/api/admin/settings', requireAuth, requireAdmin, (_req, res) => {
  res.json({ settings: readSystemSettings(), defaults: DEFAULT_SETTINGS })
})

app.put('/api/admin/settings', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const payload = req.body?.settings ?? req.body ?? {}
  const parsed = z
    .object({
      applicationName: z.string().trim().min(2).max(120).optional(),
      timeZone: z.string().trim().min(2).max(60).optional(),
      dateFormat: z.enum(['DD MMM YYYY', 'DD/MM/YYYY', 'YYYY-MM-DD']).optional(),
      timeFormat: z.enum(['12h', '24h']).optional(),
      emergencyNotifications: z.boolean().optional(),
      hardwareOfflineNotifications: z.boolean().optional(),
      clientFollowUpNotifications: z.boolean().optional(),
      emailNotifications: z.boolean().optional(),
      collectionWindowSeconds: z.coerce.number().int().min(30).max(1800).optional(),
      reminderDelaySeconds: z.coerce.number().int().min(5).max(300).optional(),
      alarmEnabled: z.boolean().optional(),
      voiceReady: z.string().trim().min(5).max(300).optional(),
      voiceReminder: z.string().trim().min(5).max(300).optional(),
      voiceEmergency: z.string().trim().min(5).max(300).optional(),
      voiceSuccess: z.string().trim().min(5).max(300).optional(),
    })
    .safeParse(payload)
  if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) })

  const now = new Date().toISOString()
  const upsert = db.prepare(
    'INSERT INTO system_settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at',
  )
  const keys = Object.keys(parsed.data) as Array<keyof typeof parsed.data>
  for (const k of keys) {
    if (parsed.data[k] !== undefined) upsert.run(k, JSON.stringify(parsed.data[k]), req.user!.email, now)
  }
  recordAudit(req.user!.email, 'UPDATE_SETTINGS', 'system_settings', 'global', `Updated settings keys: ${keys.join(', ')}`)
  res.json({ settings: readSystemSettings(), message: 'System settings saved and logged in security audit trail.' })
})

app.post('/api/admin/settings/restore-defaults', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM system_settings').run()
  recordAudit(req.user!.email, 'RESTORE_DEFAULT_SETTINGS', 'system_settings', 'global', 'Restored approved MediMate default configuration (2m + 10s).')
  res.json({ settings: readSystemSettings(), message: 'Restored approved default MediMate settings.' })
})

app.put('/api/profile', requireAuth, (req: AuthedRequest, res) => {
  const parsed = z
    .object({
      name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(120),
      phone: z.string().trim().max(32).optional().default(''),
    })
    .safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) })
  const now = new Date().toISOString()
  db.prepare('UPDATE users SET name = ?, phone = ?, updated_at = ? WHERE id = ?').run(parsed.data.name, parsed.data.phone, now, req.user!.id)
  if (req.user!.client_id) {
    db.prepare('UPDATE clients SET client_name = ?, phone = ?, updated_at = ? WHERE id = ?').run(parsed.data.name, parsed.data.phone, now, req.user!.client_id)
  }
  const fresh = sanitizeUser(getUserById(req.user!.id)!)
  recordAudit(fresh.email, 'UPDATE_PROFILE', 'users', fresh.id, 'Updated account profile details.')
  res.json({ user: fresh, message: 'Profile updated successfully.' })
})

app.patch('/api/profile/password', requireAuth, async (req: AuthedRequest, res) => {
  const parsed = z
    .object({
      currentPassword: z.string().min(1, 'Current password is required.'),
      newPassword: z.string().min(8, 'New password must be at least 8 characters.').max(128),
      confirmPassword: z.string().min(1, 'Please confirm the new password.'),
    })
    .refine((v) => v.newPassword === v.confirmPassword, { message: 'New passwords do not match.' })
    .safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) })
  const dbUser = getUserById(req.user!.id)
  if (!dbUser) return res.status(404).json({ error: 'Account not found.' })
  const ok = await bcrypt.compare(parsed.data.currentPassword, dbUser.password_hash)
  if (!ok) return res.status(401).json({ error: 'Current password is incorrect.' })
  const hash = await bcrypt.hash(parsed.data.newPassword, 12)
  updateUserPasswordHash(dbUser.id, hash)
  recordAudit(dbUser.email, 'CHANGE_PASSWORD', 'users', dbUser.id, 'User changed their account password.')
  res.json({ message: 'Password updated successfully.' })
})

// ---------- Audit Logs & Legacy Endpoints ----------

app.get('/api/audit-logs', requireAuth, requireAdmin, (_req, res) => {
  res.json({ logs: listAuditLogs(150) })
})

app.get('/api/prescription-audit-logs', requireAuth, requireAdmin, (req, res) => {
  const patientId = typeof req.query.patientId === 'string' ? req.query.patientId : undefined
  res.json({ logs: listPrescriptionAuditLogs(patientId, 150) })
})

// Legacy alarm endpoints preserved (protected by authentication)
let activeAlarm = {
  dispensingId: 'PCH-1041',
  deviceId: 'SD-PROTO-001',
  alarmStatus: 'NORMAL',
  mp3Status: 'STOPPED',
  pouchDetected: false,
  activatedAt: null as string | null,
  acknowledgedAt: null as string | null,
  stoppedAt: null as string | null,
}
const alarmHistory: Array<typeof activeAlarm> = []
app.get('/api/alarm/status', requireAuth, (_req, res) => res.json(activeAlarm))
app.get('/api/alarm/history', requireAuth, (_req, res) => res.json(alarmHistory))
app.post('/api/alarm/activate', requireAuth, requireAdmin, (req, res) => {
  activeAlarm = {
    dispensingId: String(req.body?.dispensingId || 'PCH-1041'),
    deviceId: String(req.body?.deviceId || 'SD-PROTO-001'),
    alarmStatus: 'ALARM_ACTIVE',
    mp3Status: 'PLAYING_LOOP',
    pouchDetected: true,
    activatedAt: new Date().toISOString(),
    acknowledgedAt: null,
    stoppedAt: null,
  }
  io.emit('alarm:updated', activeAlarm)
  res.json(activeAlarm)
})
app.post('/api/alarm/acknowledge', requireAuth, (_req, res) => {
  activeAlarm = { ...activeAlarm, acknowledgedAt: new Date().toISOString() }
  io.emit('alarm:updated', activeAlarm)
  res.json({ ...activeAlarm, note: 'Acknowledged; alarm continues until pouch removal sensor confirms.' })
})
app.post('/api/alarm/pouch-removed', requireAuth, (_req, res) => {
  activeAlarm = { ...activeAlarm, alarmStatus: 'POUCH_REMOVED', mp3Status: 'STOPPED', pouchDetected: false, stoppedAt: new Date().toISOString() }
  alarmHistory.unshift(activeAlarm)
  io.emit('alarm:updated', activeAlarm)
  res.json(activeAlarm)
})

// ---------- Public Contact Inquiries & Admin Inquiries Management ----------

const inquiryLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { error: 'Too many inquiry submissions. Please wait a few minutes and try again.' },
})

const createInquirySchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Please enter your name (at least 2 characters).')
    .max(120, 'Name must be 120 characters or fewer.'),
  email: z
    .string()
    .trim()
    .email('Please enter a valid email address.')
    .max(160, 'Email address must be 160 characters or fewer.'),
  message: z
    .string()
    .trim()
    .min(5, 'Please enter a message (at least 5 characters).')
    .max(3000, 'Message must be 3000 characters or fewer.'),
})

const updateInquirySchema = z
  .object({
    status: z.enum(['New', 'Read', 'In Progress', 'Resolved'] as [InquiryStatus, ...InquiryStatus[]]).optional(),
    isRead: z.boolean().optional(),
  })
  .refine((v) => v.status !== undefined || v.isRead !== undefined, {
    message: 'Provide status or isRead to update this inquiry.',
  })

function stripControlChars(value: string) {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim()
}

app.post('/api/inquiries', inquiryLimiter, (req, res) => {
  const parsed = createInquirySchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) })

  const name = stripControlChars(parsed.data.name)
  const email = stripControlChars(parsed.data.email).toLowerCase()
  const message = stripControlChars(parsed.data.message)
  if (!name || !email || !message) {
    return res.status(400).json({ error: 'All fields are required.' })
  }

  // Prevent accidental duplicate submissions within 15 seconds
  const duplicate = findRecentDuplicateInquiry(email, message, 15)
  if (duplicate) {
    return res.status(429).json({
      error: 'Your inquiry was just received. Please wait a moment before submitting it again.',
    })
  }

  try {
    const inquiry = createInquiry({ name, email, message })
    const counts = getInquiryCounts()
    recordAudit(email, 'SUBMIT_INQUIRY', 'inquiries', inquiry.id, `Public contact inquiry received from ${name}.`)

    const admin = getPrimaryAdminUser()
    if (admin) {
      createNotification({
        recipientUserId: admin.id,
        title: `New inquiry from ${name}`,
        message: message.length > 140 ? `${message.slice(0, 140)}…` : message,
        notificationType: 'INQUIRY',
        severity: 'Info',
      })
      emitScopedEvent('notification:created', { type: 'INQUIRY', inquiryId: inquiry.id }, { userId: admin.id })
    }

    emitScopedEvent('inquiry:created', { inquiry, counts }, {})
    return res.status(201).json({
      inquiry: { id: inquiry.id, createdAt: inquiry.createdAt },
      message: 'Thank you for contacting MediMate! Your inquiry has been sent to our administrator.',
    })
  } catch (err) {
    console.error('[Inquiries] Failed to save inquiry:', err)
    return res.status(500).json({ error: 'Could not save your inquiry right now. Please try again.' })
  }
})

app.get('/api/inquiries', requireAuth, requireAdmin, (req, res) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search : ''
    const status = typeof req.query.status === 'string' ? req.query.status : 'All'
    const sort = req.query.sort === 'oldest' ? 'oldest' : 'newest'
    const page = Number(req.query.page || 1)
    const limit = Number(req.query.limit || 20)
    const result = listInquiries({ search, status, sort, page, limit })
    return res.json(result)
  } catch (err) {
    console.error('[Inquiries] Failed to list inquiries:', err)
    return res.status(500).json({ error: 'Unable to load inquiries.' })
  }
})

app.get('/api/inquiries/:id', requireAuth, requireAdmin, (req, res) => {
  try {
    const inquiry = getInquiryById(String(req.params.id))
    if (!inquiry) return res.status(404).json({ error: 'Inquiry not found.' })
    return res.json({ inquiry })
  } catch (err) {
    console.error('[Inquiries] Failed to fetch inquiry:', err)
    return res.status(500).json({ error: 'Unable to load inquiry details.' })
  }
})

app.patch('/api/inquiries/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const parsed = updateInquirySchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) })
  try {
    const updated = updateInquiry(String(req.params.id), parsed.data)
    if (!updated) return res.status(404).json({ error: 'Inquiry not found.' })
    const counts = getInquiryCounts()
    recordAudit(
      req.user!.email,
      'UPDATE_INQUIRY',
      'inquiries',
      updated.id,
      `Status=${updated.status}, isRead=${updated.isRead}.`,
    )
    emitScopedEvent('inquiry:updated', { inquiry: updated, counts }, {})
    return res.json({ inquiry: updated, counts })
  } catch (err) {
    console.error('[Inquiries] Failed to update inquiry:', err)
    return res.status(500).json({ error: 'Unable to update inquiry.' })
  }
})

app.delete('/api/inquiries/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  try {
    const id = String(req.params.id)
    const deleted = deleteInquiryById(id)
    if (!deleted) return res.status(404).json({ error: 'Inquiry not found.' })
    const counts = getInquiryCounts()
    recordAudit(req.user!.email, 'DELETE_INQUIRY', 'inquiries', id, 'Deleted inquiry record.')
    emitScopedEvent('inquiry:updated', { deletedId: id, counts }, {})
    return res.json({ status: 'deleted', id, counts })
  } catch (err) {
    console.error('[Inquiries] Failed to delete inquiry:', err)
    return res.status(500).json({ error: 'Unable to delete inquiry.' })
  }
})

// ---------- Caregiver Management & Optional Patient-Caregiver Assignments ----------

const profileImageSchema = z
  .string()
  .max(2_900_000, 'Profile photograph must be smaller than 2 MB.')
  .refine(
    (v) => v === '' || /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(v),
    'Profile photograph must be a PNG, JPEG, or WebP image.',
  )

const caregiverBaseSchema = z.object({
  fullName: z.string().trim().min(2, 'Caregiver full name is required (at least 2 characters).').max(120),
  email: z.string().trim().email('Please enter a valid email address.').max(160),
  mobileNumber: z
    .string()
    .trim()
    .min(7, 'Please enter a valid mobile number.')
    .max(20, 'Mobile number is too long.')
    .regex(/^[+\d\s()-]{7,20}$/, 'Please enter a valid mobile number.'),
  gender: z.string().trim().max(32).optional().default(''),
  dateOfBirth: z.string().trim().max(32).optional().default(''),
  address: z.string().trim().max(400).optional().default(''),
  qualification: z.string().trim().max(160).optional().default(''),
  experience: z.string().trim().max(120).optional().default(''),
  specialization: z.string().trim().max(160).optional().default(''),
  emergencyContact: z.string().trim().max(64).optional().default(''),
  profileImage: profileImageSchema.optional().default(''),
  status: z.enum(['Active', 'Inactive']).optional().default('Active'),
})

const caregiverUpdateSchema = caregiverBaseSchema.partial()

const assignCaregiverSchema = z.object({
  caregiverRequired: z.boolean(),
  caregiverId: z.string().trim().optional().nullable(),
})

app.post('/api/caregivers', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const parsed = caregiverBaseSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) })

  const dup = findCaregiverDuplicate(parsed.data.email, parsed.data.mobileNumber)
  if (dup) return res.status(409).json({ error: dup })

  try {
    const caregiver = createCaregiver(parsed.data)
    recordAudit(req.user!.email, 'CREATE_CAREGIVER', 'caregivers', caregiver.id, `Added caregiver ${caregiver.fullName}.`)
    emitScopedEvent('caregiver:updated', { caregiverId: caregiver.id }, {})
    return res.status(201).json({
      caregiver,
      stats: getCaregiverStats(),
      message: `Caregiver ${caregiver.fullName} (${caregiver.id}) added successfully.`,
    })
  } catch (err) {
    console.error('[Caregivers] Create failed:', err)
    return res.status(500).json({ error: 'Could not create caregiver record.' })
  }
})

app.get('/api/caregivers', requireAuth, requireAdmin, (req, res) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search : ''
    const filter = typeof req.query.filter === 'string' ? req.query.filter : 'all'
    const sort = typeof req.query.sort === 'string' ? req.query.sort : 'newest'
    return res.json(listCaregivers({ search, filter, sort }))
  } catch (err) {
    console.error('[Caregivers] List failed:', err)
    return res.status(500).json({ error: 'Unable to load caregivers.' })
  }
})

app.get('/api/caregivers/:id', requireAuth, requireAdmin, (req, res) => {
  const detail = getCaregiverById(String(req.params.id))
  if (!detail) return res.status(404).json({ error: 'Caregiver not found.' })
  return res.json(detail)
})

app.put('/api/caregivers/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const id = String(req.params.id)
  const existing = getCaregiverById(id)
  if (!existing) return res.status(404).json({ error: 'Caregiver not found.' })

  const parsed = caregiverUpdateSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) })

  const nextEmail = parsed.data.email ?? existing.caregiver.email
  const nextMobile = parsed.data.mobileNumber ?? existing.caregiver.mobileNumber
  const dup = findCaregiverDuplicate(nextEmail, nextMobile, id)
  if (dup) return res.status(409).json({ error: dup })

  // If trying to deactivate an assigned caregiver via PUT, require explicit status endpoint resolution
  if (parsed.data.status === 'Inactive' && existing.caregiver.assignmentStatus === 'Assigned') {
    return res.status(409).json({
      error: `Caregiver is currently assigned to ${existing.caregiver.assignedPatientName}. Reassign or remove the assignment before deactivating.`,
    })
  }

  try {
    const caregiver = updateCaregiver(id, parsed.data)
    recordAudit(req.user!.email, 'UPDATE_CAREGIVER', 'caregivers', id, `Updated caregiver ${caregiver?.fullName}.`)
    emitScopedEvent('caregiver:updated', { caregiverId: id, patientId: caregiver?.assignedPatientId }, { clientId: caregiver?.assignedClientId })
    return res.json({
      caregiver,
      stats: getCaregiverStats(),
      message: 'Caregiver details updated successfully.',
    })
  } catch (err) {
    console.error('[Caregivers] Update failed:', err)
    return res.status(500).json({ error: 'Could not update caregiver record.' })
  }
})

app.patch('/api/caregivers/:id/status', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const parsed = z
    .object({
      status: z.enum(['Active', 'Inactive']),
      confirmResolve: z.boolean().optional().default(false),
    })
    .safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) })

  const id = String(req.params.id)
  const result = setCaregiverStatusTx(id, parsed.data.status, parsed.data.confirmResolve)
  if (!result.ok) {
    return res.status(result.code).json({
      error: result.error,
      ...(result.activeAssignment ? { activeAssignment: result.activeAssignment } : {}),
    })
  }

  recordAudit(
    req.user!.email,
    'UPDATE_CAREGIVER_STATUS',
    'caregivers',
    id,
    `Set status=${parsed.data.status}${result.unassignedPatientId ? `; unassigned patient ${result.unassignedPatientId}` : ''}.`,
  )
  if (result.unassignedPatientId) {
    const patient = db.prepare('SELECT assigned_client_id FROM patients WHERE id = ?').get(result.unassignedPatientId) as
      | { assigned_client_id: string | null }
      | undefined
    emitScopedEvent('caregiver:updated', { caregiverId: id, patientId: result.unassignedPatientId }, { clientId: patient?.assigned_client_id })
  } else {
    emitScopedEvent('caregiver:updated', { caregiverId: id }, {})
  }
  return res.json({
    caregiver: result.caregiver,
    stats: getCaregiverStats(),
    unassignedPatientId: result.unassignedPatientId,
    message: result.unassignedPatientId
      ? `Caregiver deactivated and unassigned from patient ${result.unassignedPatientId} (now Awaiting Assignment).`
      : `Caregiver status updated to ${parsed.data.status}.`,
  })
})

app.delete('/api/caregivers/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const id = String(req.params.id)
  const result = deleteCaregiverTx(id)
  if (!result.ok) return res.status(result.code).json({ error: result.error })
  recordAudit(req.user!.email, 'DELETE_CAREGIVER', 'caregivers', id, 'Deleted caregiver record.')
  emitScopedEvent('caregiver:updated', { deletedCaregiverId: id }, {})
  return res.json({ status: 'deleted', id, stats: getCaregiverStats(), message: 'Caregiver deleted successfully.' })
})

// Patient-Caregiver Assignment APIs
app.post('/api/patients/:patientId/caregiver', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const parsed = assignCaregiverSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) })

  const patientId = String(req.params.patientId)
  const result = assignCaregiverToPatientTx({
    patientId,
    caregiverRequired: parsed.data.caregiverRequired,
    caregiverId: parsed.data.caregiverId,
  })
  if (!result.ok) return res.status(result.code).json({ error: result.error })

  recordAudit(
    req.user!.email,
    'ASSIGN_CAREGIVER',
    'patients',
    patientId,
    `caregiverRequired=${result.data.caregiverRequired}, status=${result.data.assignmentStatus}, caregiver=${result.data.caregiver?.id || 'none'}.`,
  )
  emitScopedEvent('caregiver:updated', { patientId, caregiverId: result.data.caregiver?.id || null }, { clientId: result.data.clientId })
  return res.json({
    ...result.data,
    stats: getCaregiverStats(),
    message:
      result.data.assignmentStatus === 'Caregiver Assigned'
        ? `Assigned caregiver ${result.data.caregiver?.fullName} to patient.`
        : result.data.assignmentStatus === 'Awaiting Assignment'
          ? 'Patient marked as Caregiver Required (Awaiting Assignment).'
          : 'Updated to No Caregiver Required.',
  })
})

app.patch('/api/patients/:patientId/caregiver', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const parsed = assignCaregiverSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: formatZodError(parsed.error) })

  const patientId = String(req.params.patientId)
  const result = assignCaregiverToPatientTx({
    patientId,
    caregiverRequired: parsed.data.caregiverRequired,
    caregiverId: parsed.data.caregiverId,
  })
  if (!result.ok) return res.status(result.code).json({ error: result.error })

  recordAudit(
    req.user!.email,
    'UPDATE_CAREGIVER_ASSIGNMENT',
    'patients',
    patientId,
    `caregiverRequired=${result.data.caregiverRequired}, status=${result.data.assignmentStatus}, caregiver=${result.data.caregiver?.id || 'none'}.`,
  )
  emitScopedEvent('caregiver:updated', { patientId, caregiverId: result.data.caregiver?.id || null }, { clientId: result.data.clientId })
  return res.json({
    ...result.data,
    stats: getCaregiverStats(),
    message:
      result.data.assignmentStatus === 'Caregiver Assigned'
        ? `Caregiver assignment updated to ${result.data.caregiver?.fullName}.`
        : result.data.assignmentStatus === 'Awaiting Assignment'
          ? 'Patient marked as Awaiting Assignment.'
          : 'Updated to No Caregiver Required.',
  })
})

app.get('/api/patients/:patientId/caregiver', requireAuth, (req: AuthedRequest, res) => {
  const patientId = String(req.params.patientId)
  const patient = db.prepare('SELECT * FROM patients WHERE id = ? LIMIT 1').get(patientId) as PatientRow | undefined
  if (!patient) return res.status(404).json({ error: 'Patient not found.' })
  if (!canAccessPatient(req.user!, patient)) {
    return res.status(403).json({ error: 'You do not have permission to view this patient.' })
  }
  const isAdmin = req.user!.role === 'ADMIN'
  const info = getPatientCaregiverInfo(patientId, isAdmin)
  return res.json(info)
})

app.delete('/api/patients/:patientId/caregiver', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const patientId = String(req.params.patientId)
  const setRequiredFalse = req.query.setRequiredFalse === 'true'
  const result = removeCaregiverAssignmentTx(patientId, setRequiredFalse)
  if (!result.ok) return res.status(result.code).json({ error: result.error })

  recordAudit(req.user!.email, 'REMOVE_CAREGIVER_ASSIGNMENT', 'patients', patientId, 'Removed active caregiver assignment.')
  emitScopedEvent('caregiver:updated', { patientId, caregiverId: null }, { clientId: result.data.clientId })
  return res.json({
    ...result.data,
    stats: getCaregiverStats(),
    message: 'Caregiver assignment removed successfully.',
  })
})

// Client Portal – Strictly owner-scoped individual caregiver endpoint
app.get('/api/client/patients/:patientId/caregiver', requireAuth, (req: AuthedRequest, res) => {
  const patientId = String(req.params.patientId)
  const patient = db.prepare('SELECT * FROM patients WHERE id = ? LIMIT 1').get(patientId) as PatientRow | undefined
  if (!patient) return res.status(404).json({ error: 'Patient not found.' })
  if (!canAccessPatient(req.user!, patient)) {
    return res.status(403).json({ error: 'You do not have permission to access this patient caregiver information.' })
  }
  const info = getPatientCaregiverInfo(patientId, false)
  // Never expose unassigned caregivers or history to clients
  return res.json({
    patientId: info!.patientId,
    caregiverRequired: info!.caregiverRequired,
    assignmentStatus: info!.assignmentStatus,
    caregiver: info!.caregiver
      ? {
          id: info!.caregiver.id,
          fullName: info!.caregiver.fullName,
          email: info!.caregiver.email,
          mobileNumber: info!.caregiver.mobileNumber,
          specialization: info!.caregiver.specialization,
          profileImage: info!.caregiver.profileImage,
          assignmentStatus: 'Assigned',
          assignedAt: info!.caregiver.assignedAt,
        }
      : null,
  })
})

// Clean JSON 404 for unknown API routes
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' })
})

// Global JSON error handler (prevents HTML 500s on CORS rejections and hides stack traces)
app.use((err: Error & { status?: number }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const status = err.status && err.status >= 400 && err.status < 600 ? err.status : 500
  const message = status === 500 ? 'Internal server error.' : err.message
  res.status(status).json({ error: message })
})

io.on('connection', (socket) => {
  console.log(`[Socket.IO] Client connected: ${socket.id}`)
})

if (!isVercel) {
  server.listen(PORT, () => {
    console.log(`[MediMate API] Centralized RBAC Server listening on http://localhost:${PORT}`)
    console.log(`[MediMate DB] Persistent SQLite store: ${getDbFilePath()}`)
  })
}

export default app

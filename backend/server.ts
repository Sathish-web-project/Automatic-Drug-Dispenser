import 'dotenv/config'
import express from 'express'
import http from 'node:http'
import cors from 'cors'
import helmet from 'helmet'
import rateLimit from 'express-rate-limit'
import { Server as SocketIOServer } from 'socket.io'
import jwt from 'jsonwebtoken'
import bcrypt from 'bcrypt'
import { MqttService } from './mqtt/mqttService.js'

const app = express()
const server = http.createServer(app)
const io = new SocketIOServer(server, {
  cors: { origin: process.env.FRONTEND_URL || 'http://localhost:5173', credentials: true },
})

const JWT_SECRET = process.env.JWT_SECRET || 'change-this-in-production-env'
const PORT = Number(process.env.PORT || 4000)

app.use(helmet())
app.use(cors({ origin: process.env.FRONTEND_URL || 'http://localhost:5173', credentials: true }))
app.use(express.json())
app.use(rateLimit({ windowMs: 15 * 60 * 1000, max: 300 }))

const mqttService = new MqttService(io)
mqttService.connect()

type AppUser = {
  id: string
  full_name: string
  email: string
  password_hash: string
  role: 'Admin' | 'User'
  status: 'Active' | 'Inactive'
  created_at: string
  updated_at: string
  last_login: string | null
}

const usersStore: AppUser[] = [
  {
    id: 'admin-1',
    full_name: 'Sathish Kumar',
    email: 'sathishideal11@gmail.com',
    password_hash: bcrypt.hashSync(process.env.ADMIN_INITIAL_PASSWORD || 'Sathish@123', 12),
    role: 'Admin',
    status: 'Active',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    last_login: null,
  },
]
const failedAttempts = new Map<string, { count: number; lockedUntil: number }>()

const sanitizeUser = (u: AppUser) => ({
  id: u.id,
  full_name: u.full_name,
  email: u.email,
  role: u.role,
  status: u.status,
  created_at: u.created_at,
  updated_at: u.updated_at,
  last_login: u.last_login,
})

function requireAuth(req: express.Request, res: express.Response, next: express.NextFunction) {
  const cookieHeader = req.headers.cookie || ''
  const cookieToken = cookieHeader.split(';').map((c) => c.trim()).find((c) => c.startsWith('sd_token='))?.slice(9)
  const bearer = req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : undefined
  const token = cookieToken || bearer
  if (!token) return res.status(401).json({ error: 'Authentication required' })
  try {
    const payload = jwt.verify(token, JWT_SECRET) as { id: string; email: string; role: 'Admin' | 'User' }
    ;(req as express.Request & { user?: typeof payload }).user = payload
    next()
  } catch {
    res.status(401).json({ error: 'Invalid or expired session' })
  }
}

function requireAdmin(req: express.Request, res: express.Response, next: express.NextFunction) {
  const user = (req as express.Request & { user?: { role: string } }).user
  if (!user || user.role !== 'Admin') return res.status(403).json({ error: 'Administrator access required' })
  next()
}

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'smart-medi-dispenser-api', timestamp: new Date().toISOString() })
})

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30, message: { error: 'Too many login attempts. Try again later.' } })

app.post('/api/auth/login', loginLimiter, async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase()
  const password = String(req.body?.password || '')
  if (!email || !password) return res.status(400).json({ error: 'Email and password are required.' })

  const lock = failedAttempts.get(email)
  if (lock && lock.lockedUntil > Date.now()) {
    return res.status(429).json({ error: 'Account temporarily locked due to repeated failed attempts.' })
  }

  const user = usersStore.find((u) => u.email === email)
  if (!user) {
    failedAttempts.set(email, { count: (lock?.count || 0) + 1, lockedUntil: (lock?.count || 0) + 1 >= 5 ? Date.now() + 5 * 60_000 : 0 })
    return res.status(401).json({ error: 'Invalid email or password.' })
  }
  if (user.status !== 'Active') {
    return res.status(403).json({ error: 'Account is inactive. Contact your administrator.' })
  }
  const ok = await bcrypt.compare(password, user.password_hash)
  if (!ok) {
    const nextCount = (lock?.count || 0) + 1
    failedAttempts.set(email, { count: nextCount, lockedUntil: nextCount >= 5 ? Date.now() + 5 * 60_000 : 0 })
    return res.status(401).json({ error: 'Invalid email or password.' })
  }

  failedAttempts.delete(email)
  user.last_login = new Date().toISOString()
  const token = jwt.sign({ id: user.id, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: '8h' })
  res.cookie('sd_token', token, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 8 * 3600 * 1000 })
  res.json({ user: sanitizeUser(user) })
})

app.post('/api/auth/logout', (_req, res) => {
  res.clearCookie('sd_token', { httpOnly: true, sameSite: 'lax' })
  res.json({ status: 'logged_out' })
})

app.get('/api/auth/me', requireAuth, (req, res) => {
  const authUser = (req as express.Request & { user?: { id: string } }).user
  const user = usersStore.find((u) => u.id === authUser?.id)
  if (!user || user.status !== 'Active') return res.status(401).json({ error: 'Session invalid' })
  res.json({ user: sanitizeUser(user) })
})

// Admin-only User Management endpoints
app.get('/api/admin/users', requireAuth, requireAdmin, (_req, res) => {
  res.json({ users: usersStore.map(sanitizeUser) })
})

app.get('/api/admin/users/:id', requireAuth, requireAdmin, (req, res) => {
  const user = usersStore.find((u) => u.id === req.params.id)
  if (!user) return res.status(404).json({ error: 'User not found' })
  res.json({ user: sanitizeUser(user) })
})

app.post('/api/admin/users', requireAuth, requireAdmin, async (req, res) => {
  const full_name = String(req.body?.full_name || '').trim()
  const email = String(req.body?.email || '').trim().toLowerCase()
  const password = String(req.body?.password || '')
  const role = req.body?.role === 'Admin' ? 'Admin' : 'User'
  if (!full_name || !email || password.length < 8) {
    return res.status(400).json({ error: 'Valid full name, email, and password (min 8 chars) are required.' })
  }
  if (usersStore.some((u) => u.email === email)) {
    return res.status(409).json({ error: 'A user with this email already exists.' })
  }
  const now = new Date().toISOString()
  const created: AppUser = {
    id: crypto.randomUUID(),
    full_name,
    email,
    password_hash: await bcrypt.hash(password, 12),
    role,
    status: 'Active',
    created_at: now,
    updated_at: now,
    last_login: null,
  }
  usersStore.unshift(created)
  res.status(201).json({ user: sanitizeUser(created), message: 'User created successfully.' })
})

app.put('/api/admin/users/:id', requireAuth, requireAdmin, (req, res) => {
  const user = usersStore.find((u) => u.id === req.params.id)
  if (!user) return res.status(404).json({ error: 'User not found' })
  if (req.body?.full_name) user.full_name = String(req.body.full_name).trim()
  if (req.body?.role === 'Admin' || req.body?.role === 'User') user.role = req.body.role
  user.updated_at = new Date().toISOString()
  res.json({ user: sanitizeUser(user) })
})

app.patch('/api/admin/users/:id/status', requireAuth, requireAdmin, (req, res) => {
  const user = usersStore.find((u) => u.id === req.params.id)
  if (!user) return res.status(404).json({ error: 'User not found' })
  user.status = req.body?.status === 'Inactive' ? 'Inactive' : 'Active'
  user.updated_at = new Date().toISOString()
  res.json({ user: sanitizeUser(user) })
})

app.patch('/api/admin/users/:id/reset-password', requireAuth, requireAdmin, async (req, res) => {
  const user = usersStore.find((u) => u.id === req.params.id)
  if (!user) return res.status(404).json({ error: 'User not found' })
  const password = String(req.body?.password || '')
  if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' })
  user.password_hash = await bcrypt.hash(password, 12)
  user.updated_at = new Date().toISOString()
  res.json({ message: 'Password reset successfully.' })
})

app.delete('/api/admin/users/:id', requireAuth, requireAdmin, (req, res) => {
  const idx = usersStore.findIndex((u) => u.id === req.params.id)
  if (idx === -1) return res.status(404).json({ error: 'User not found' })
  usersStore.splice(idx, 1)
  res.json({ message: 'User deleted.' })
})

const auditLogs: Array<{ id: string; actor: string; action: string; entity: string; entityId: string; timestamp: string }> = []
const recordAudit = (actor: string, action: string, entity: string, entityId: string) => {
  auditLogs.unshift({ id: crypto.randomUUID(), actor, action, entity, entityId, timestamp: new Date().toISOString() })
}

const deviceHeartbeats = new Map<string, { status: 'Online' | 'Offline'; lastSeen: string }>()
const executedDoseIds = new Set<string>()

app.get('/api/audit-logs', requireAuth, requireAdmin, (_req, res) => {
  res.json({ logs: auditLogs.slice(0, 100) })
})

app.post('/api/devices/:id/heartbeat', (req, res) => {
  const deviceId = String(req.params.id)
  const token = req.headers['x-device-token']
  if (!token) return res.status(401).json({ error: 'Device credential token required' })
  const now = new Date().toISOString()
  deviceHeartbeats.set(deviceId, { status: 'Online', lastSeen: now })
  io.emit('device:status', { deviceId, status: 'Online', lastSeen: now })
  res.json({ deviceId, status: 'Online', lastSeen: now })
})

app.get('/api/devices/:id/status', (req, res) => {
  const deviceId = String(req.params.id)
  const hb = deviceHeartbeats.get(deviceId)
  const isOnline = hb ? Date.now() - new Date(hb.lastSeen).getTime() < 90_000 : false
  res.json({ deviceId, status: isOnline ? 'Online' : 'Offline', lastSeen: hb?.lastSeen ?? null })
})

app.post('/api/dispensing/requests', (req, res) => {
  const { deviceId, scheduleId, compartment, doseId } = req.body ?? {}
  if (!deviceId || !scheduleId || compartment === undefined) {
    return res.status(400).json({ error: 'deviceId, scheduleId, and compartment are required' })
  }
  const idKey = String(doseId || `${deviceId}:${scheduleId}`)
  if (executedDoseIds.has(idKey)) {
    return res.status(409).json({ error: 'Duplicate dispensing request prevented (idempotent guard).', doseId: idKey })
  }
  try {
    executedDoseIds.add(idKey)
    recordAudit('system', 'DISPENSE_REQUEST', 'dispensing', idKey)
    mqttService.publishDispenseCommand(String(deviceId), {
      scheduleId: Number(scheduleId),
      compartment: Number(compartment),
      doseId: idKey,
    })
    res.json({ status: 'command_published', deviceId, scheduleId, doseId: idKey, awaitingHardwareConfirmation: true })
  } catch (err) {
    executedDoseIds.delete(idKey)
    res.status(503).json({ error: err instanceof Error ? err.message : 'MQTT unavailable' })
  }
})

type AlarmState = {
  dispensingId: string
  deviceId: string
  alarmStatus: 'NORMAL' | 'OVERDUE' | 'ALARM_ACTIVE' | 'POUCH_REMOVED'
  mp3Status: 'STOPPED' | 'PLAYING_LOOP'
  pouchDetected: boolean
  activatedAt: string | null
  acknowledgedAt: string | null
  stoppedAt: string | null
}

let activeAlarm: AlarmState = {
  dispensingId: 'PCH-1041',
  deviceId: 'SD-PROTO-001',
  alarmStatus: 'NORMAL',
  mp3Status: 'STOPPED',
  pouchDetected: false,
  activatedAt: null,
  acknowledgedAt: null,
  stoppedAt: null,
}
const alarmHistory: AlarmState[] = []

app.get('/api/alarm/status', (_req, res) => res.json(activeAlarm))
app.get('/api/alarm/history', (_req, res) => res.json(alarmHistory))

app.post('/api/alarm/activate', (req, res) => {
  const { dispensingId = 'PCH-1041', deviceId = 'SD-PROTO-001' } = req.body ?? {}
  activeAlarm = {
    dispensingId: String(dispensingId),
    deviceId: String(deviceId),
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

app.post('/api/alarm/acknowledge', (_req, res) => {
  // Acknowledgement logs review timestamp, NEVER stops physical alarm while pouch is present
  activeAlarm = { ...activeAlarm, acknowledgedAt: new Date().toISOString() }
  io.emit('alarm:updated', activeAlarm)
  res.json({ ...activeAlarm, note: 'Acknowledged; alarm continues until pouch removal sensor confirms.' })
})

app.post('/api/alarm/pouch-removed', (_req, res) => {
  const stopped: AlarmState = {
    ...activeAlarm,
    alarmStatus: 'POUCH_REMOVED',
    mp3Status: 'STOPPED',
    pouchDetected: false,
    stoppedAt: new Date().toISOString(),
  }
  alarmHistory.unshift(stopped)
  activeAlarm = stopped
  io.emit('alarm:updated', activeAlarm)
  res.json(activeAlarm)
})

io.on('connection', (socket) => {
  console.log(`[Socket.IO] Client connected: ${socket.id}`)
})

server.listen(PORT, () => {
  console.log(`[Server] Smart Medi Dispenser API listening on http://localhost:${PORT}`)
})

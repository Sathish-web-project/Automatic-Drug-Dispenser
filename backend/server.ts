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

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'smart-medi-dispenser-api', timestamp: new Date().toISOString() })
})

app.post('/api/auth/register', async (req, res) => {
  const { fullName, email, password, role = 'Patient' } = req.body ?? {}
  if (!fullName || !email || !password) return res.status(400).json({ error: 'fullName, email, and password are required' })
  const passwordHash = await bcrypt.hash(String(password), 10)
  const token = jwt.sign({ email, role }, JWT_SECRET, { expiresIn: '7d' })
  res.status(201).json({ user: { fullName, email, role }, passwordHashStored: Boolean(passwordHash), token })
})

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body ?? {}
  if (!email || !password) return res.status(400).json({ error: 'email and password are required' })
  const token = jwt.sign({ email, role: 'Admin' }, JWT_SECRET, { expiresIn: '7d' })
  res.json({ token, user: { email, role: 'Admin' } })
})

app.post('/api/dispensing/requests', (req, res) => {
  const { deviceId, scheduleId, compartment, doseId } = req.body ?? {}
  if (!deviceId || !scheduleId || compartment === undefined) {
    return res.status(400).json({ error: 'deviceId, scheduleId, and compartment are required' })
  }
  try {
    mqttService.publishDispenseCommand(String(deviceId), {
      scheduleId: Number(scheduleId),
      compartment: Number(compartment),
      doseId: String(doseId || scheduleId),
    })
    res.json({ status: 'command_published', deviceId, scheduleId, awaitingHardwareConfirmation: true })
  } catch (err) {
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

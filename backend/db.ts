import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import bcrypt from 'bcryptjs'

export type UserRole = 'ADMIN' | 'CLIENT'
export type UserStatus = 'Active' | 'Inactive'
export type CollectionStatus =
  | 'SCHEDULED'
  | 'DISPENSING'
  | 'DISPENSED'
  | 'WAITING_FOR_COLLECTION'
  | 'PENDING_COLLECTION'
  | 'COLLECTED_ON_TIME'
  | 'COLLECTED_LATE'
  | 'MISSED'
  | 'DEVICE_ERROR'
  | 'CANCELLED_BY_ADMIN'
export type AlertStatus = 'NEW' | 'ACKNOWLEDGED' | 'CONTACTING_PATIENT' | 'FOLLOW_UP_IN_PROGRESS' | 'RESOLVED' | 'ESCALATED'
export type AdminSupervisionStatus =
  | 'NOT_REVIEWED'
  | 'REVIEWED'
  | 'MONITORING'
  | 'INTERVENTION_REQUIRED'
  | 'ESCALATED'
  | 'ADMINISTRATIVELY_CLOSED'
export type AlertPriority = 'MEDIUM' | 'HIGH' | 'CRITICAL'

export type DbUser = {
  id: string
  name: string
  email: string
  phone: string
  password_hash: string
  role: UserRole
  status: UserStatus
  is_primary_admin: number
  created_at: string
  updated_at: string
  last_login: string | null
}

export type PublicUser = Omit<DbUser, 'password_hash' | 'is_primary_admin'> & {
  is_primary_admin: boolean
  client_id?: string | null
}

export type ClientRow = {
  id: string
  user_id: string
  client_name: string
  phone: string
  address: string
  status: UserStatus
  created_at: string
  updated_at: string
  email?: string
  last_login?: string | null
  patient_count?: number
}

export type PatientRow = {
  id: string
  patient_name: string
  age: number
  gender: string
  assigned_client_id: string | null
  contact_number: string
  emergency_contact: string
  medical_conditions: string
  prescription_notes: string
  medical_report_id: string | null
  status: UserStatus
  created_at: string
  updated_at: string
  client_name?: string | null
  device_id?: string | null
  connection_status?: string | null
  hardware_status?: string | null
}

export type MedicalReportRow = {
  id: string
  patient_id: string
  original_name: string
  stored_filename: string
  mime_type: string
  file_size: number
  file_location: string
  prescription_reference: string
  notes: string
  verification_status: 'Pending Review' | 'Verified' | 'Rejected'
  uploaded_by: string
  uploaded_at: string
  patient_name?: string
}

export type HardwareDeviceRow = {
  id: string
  device_id: string
  device_name: string
  patient_id: string | null
  device_token_hash: string
  connection_status: 'Online' | 'Offline' | 'Simulated'
  hardware_status: string
  firmware_version: string
  last_seen: string | null
  created_at: string
  updated_at: string
  patient_name?: string | null
  client_name?: string | null
}

export type MedicineRow = {
  id: string
  patient_id: string
  medicine_name: string
  strength: string
  prescribed_dosage: string
  compartment: string
  instructions: string
  prescription_reference: string
  stock_quantity: number
  verified_by_admin: number
  status: 'Active' | 'Paused' | 'Discontinued'
  created_at: string
  updated_at: string
  patient_name?: string
}

export type ScheduleRow = {
  id: string
  patient_id: string
  medicine_id: string
  scheduled_time: string
  schedule_days: string
  start_date: string
  end_date: string | null
  status: 'Active' | 'Paused' | 'Cancelled'
  verified_against_prescription: number
  created_by: string
  created_at: string
  updated_at: string
  patient_name?: string
  medicine_name?: string
  prescribed_dosage?: string
  compartment?: string
  device_id?: string | null
}

export type DispensingCycleRow = {
  id: string
  idempotency_key: string
  patient_id: string
  client_id: string | null
  device_id: string | null
  medicine_id: string | null
  schedule_id: string | null
  medicine_name: string
  prescribed_dosage: string
  scheduled_date: string
  scheduled_time: string
  scheduled_at: string
  dispensing_time: string | null
  initial_reminder_time: string | null
  collection_deadline: string | null
  grace_deadline: string | null
  actual_collection_time: string | null
  collection_status: CollectionStatus
  collection_method: string | null
  voice_stage: string
  alarm_active: number
  alarm_triggered_at: string | null
  alarm_stopped_at: string | null
  emergency_alert_id: string | null
  notes: string
  created_at: string
  updated_at: string
  patient_name?: string
  client_name?: string | null
  alert_status?: AlertStatus | null
}

export type EmergencyAlertRow = {
  id: string
  cycle_id: string
  patient_id: string
  client_id: string | null
  device_id: string | null
  medicine_id: string | null
  medicine_name: string
  scheduled_time: string
  initial_reminder_time: string | null
  window_expired_time: string | null
  alert_triggered_at: string
  alert_status: AlertStatus
  acknowledged_at: string | null
  acknowledged_by: string | null
  action_taken: string
  resolution_notes: string
  resolved_at: string | null
  updated_at: string
  patient_name?: string
  client_name?: string | null
  contact_number?: string
  emergency_contact?: string
  alarm_active?: number
}

export type NotificationRow = {
  id: string
  recipient_user_id: string
  patient_id: string | null
  alert_id: string | null
  title: string
  message: string
  notification_type: string
  severity: 'Info' | 'Warning' | 'Critical'
  delivery_status: 'Delivered' | 'Queued' | 'Failed'
  is_read: number
  created_at: string
  patient_name?: string | null
}

export type PatientActivityRow = {
  id: string
  patient_id: string
  device_id: string | null
  event_type: string
  event_timestamp: string
  actor: string
  event_details: string
}

export type ResetRequestRow = {
  id: string
  user_id: string | null
  email: string
  note: string
  status: 'Pending' | 'Resolved'
  requested_at: string
  resolved_at: string | null
  resolved_by: string | null
}

export type AuditLogRow = {
  id: string
  actor: string
  action: string
  entity: string
  entity_id: string
  details: string
  timestamp: string
}

const isVercel = Boolean(process.env.VERCEL)
const defaultDbPath = isVercel ? '/tmp/medimate.db' : './data/medimate.db'
const defaultUploadsDir = isVercel ? '/tmp/medimate-uploads' : './uploads'
const DB_PATH = path.resolve(process.cwd(), process.env.DB_PATH || defaultDbPath)
export const UPLOADS_DIR = path.resolve(process.cwd(), process.env.UPLOADS_DIR || defaultUploadsDir)
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true })
fs.mkdirSync(UPLOADS_DIR, { recursive: true })

export const db = new DatabaseSync(DB_PATH)
db.exec('PRAGMA journal_mode = WAL;')
db.exec('PRAGMA foreign_keys = ON;')

export function shortId(prefix: string) {
  return `${prefix}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`
}

export function sanitizeUser(u: DbUser): PublicUser {
  const client = db.prepare('SELECT id FROM clients WHERE user_id = ? LIMIT 1').get(u.id) as { id: string } | undefined
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone || '',
    role: u.role,
    status: u.status,
    is_primary_admin: Boolean(u.is_primary_admin),
    client_id: client?.id ?? null,
    created_at: u.created_at,
    updated_at: u.updated_at,
    last_login: u.last_login,
  }
}

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      phone TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('ADMIN', 'CLIENT')) DEFAULT 'CLIENT',
      status TEXT NOT NULL CHECK (status IN ('Active', 'Inactive')) DEFAULT 'Active',
      is_primary_admin INTEGER NOT NULL DEFAULT 0 CHECK (is_primary_admin IN (0, 1)),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      last_login TEXT NULL
    );

    CREATE TABLE IF NOT EXISTS clients (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE,
      client_name TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK (status IN ('Active', 'Inactive')) DEFAULT 'Active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS patients (
      id TEXT PRIMARY KEY,
      patient_name TEXT NOT NULL,
      age INTEGER NOT NULL DEFAULT 0,
      gender TEXT NOT NULL DEFAULT '',
      assigned_client_id TEXT NULL,
      contact_number TEXT NOT NULL DEFAULT '',
      emergency_contact TEXT NOT NULL DEFAULT '',
      medical_conditions TEXT NOT NULL DEFAULT '',
      prescription_notes TEXT NOT NULL DEFAULT '',
      medical_report_id TEXT NULL,
      status TEXT NOT NULL CHECK (status IN ('Active', 'Inactive')) DEFAULT 'Active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (assigned_client_id) REFERENCES clients(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS medical_reports (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      original_name TEXT NOT NULL,
      stored_filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size INTEGER NOT NULL DEFAULT 0,
      file_location TEXT NOT NULL,
      prescription_reference TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      verification_status TEXT NOT NULL CHECK (verification_status IN ('Pending Review', 'Verified', 'Rejected')) DEFAULT 'Pending Review',
      uploaded_by TEXT NOT NULL,
      uploaded_at TEXT NOT NULL,
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS hardware_devices (
      id TEXT PRIMARY KEY,
      device_id TEXT NOT NULL UNIQUE COLLATE NOCASE,
      device_name TEXT NOT NULL,
      patient_id TEXT NULL UNIQUE,
      device_token_hash TEXT NOT NULL,
      connection_status TEXT NOT NULL CHECK (connection_status IN ('Online', 'Offline', 'Simulated')) DEFAULT 'Simulated',
      hardware_status TEXT NOT NULL DEFAULT 'Idle',
      firmware_version TEXT NOT NULL DEFAULT '1.0.0',
      last_seen TEXT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS medicines (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      medicine_name TEXT NOT NULL,
      strength TEXT NOT NULL DEFAULT '',
      prescribed_dosage TEXT NOT NULL,
      compartment TEXT NOT NULL DEFAULT 'A1',
      instructions TEXT NOT NULL DEFAULT '',
      prescription_reference TEXT NOT NULL DEFAULT '',
      stock_quantity INTEGER NOT NULL DEFAULT 0,
      verified_by_admin INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL CHECK (status IN ('Active', 'Paused', 'Discontinued')) DEFAULT 'Active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS medicine_schedules (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      medicine_id TEXT NOT NULL,
      scheduled_time TEXT NOT NULL,
      schedule_days TEXT NOT NULL DEFAULT 'Daily',
      start_date TEXT NOT NULL,
      end_date TEXT NULL,
      status TEXT NOT NULL CHECK (status IN ('Active', 'Paused', 'Cancelled')) DEFAULT 'Active',
      verified_against_prescription INTEGER NOT NULL DEFAULT 1,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
      FOREIGN KEY (medicine_id) REFERENCES medicines(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS dispensing_cycles (
      id TEXT PRIMARY KEY,
      idempotency_key TEXT NOT NULL UNIQUE,
      patient_id TEXT NOT NULL,
      client_id TEXT NULL,
      device_id TEXT NULL,
      medicine_id TEXT NULL,
      schedule_id TEXT NULL,
      medicine_name TEXT NOT NULL,
      prescribed_dosage TEXT NOT NULL DEFAULT '',
      scheduled_date TEXT NOT NULL,
      scheduled_time TEXT NOT NULL,
      scheduled_at TEXT NOT NULL,
      dispensing_time TEXT NULL,
      initial_reminder_time TEXT NULL,
      collection_deadline TEXT NULL,
      grace_deadline TEXT NULL,
      actual_collection_time TEXT NULL,
      collection_status TEXT NOT NULL DEFAULT 'SCHEDULED',
      collection_method TEXT NULL,
      voice_stage TEXT NOT NULL DEFAULT 'NONE',
      alarm_active INTEGER NOT NULL DEFAULT 0,
      alarm_triggered_at TEXT NULL,
      alarm_stopped_at TEXT NULL,
      emergency_alert_id TEXT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS dispensing_events (
      id TEXT PRIMARY KEY,
      cycle_id TEXT NOT NULL,
      patient_id TEXT NOT NULL,
      device_id TEXT NULL,
      medicine_id TEXT NULL,
      scheduled_time TEXT NOT NULL,
      dispensing_time TEXT NOT NULL,
      dispensing_status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (cycle_id) REFERENCES dispensing_cycles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS collection_events (
      id TEXT PRIMARY KEY,
      cycle_id TEXT NOT NULL,
      patient_id TEXT NOT NULL,
      device_id TEXT NULL,
      medicine_id TEXT NULL,
      collection_time TEXT NOT NULL,
      collection_status TEXT NOT NULL,
      collection_method TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      FOREIGN KEY (cycle_id) REFERENCES dispensing_cycles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS emergency_alerts (
      id TEXT PRIMARY KEY,
      cycle_id TEXT NOT NULL UNIQUE,
      patient_id TEXT NOT NULL,
      client_id TEXT NULL,
      follow_up_client_id TEXT NULL,
      device_id TEXT NULL,
      medicine_id TEXT NULL,
      medicine_name TEXT NOT NULL,
      scheduled_time TEXT NOT NULL,
      initial_reminder_time TEXT NULL,
      window_expired_time TEXT NULL,
      alert_triggered_at TEXT NOT NULL,
      alert_status TEXT NOT NULL DEFAULT 'NEW',
      medicine_collection_status TEXT NOT NULL DEFAULT 'MISSED',
      client_follow_up_status TEXT NOT NULL DEFAULT 'NEW',
      admin_supervision_status TEXT NOT NULL DEFAULT 'NOT_REVIEWED',
      priority TEXT NOT NULL DEFAULT 'CRITICAL',
      escalation_level INTEGER NOT NULL DEFAULT 1,
      ack_deadline_at TEXT NULL,
      escalation_notified_at TEXT NULL,
      acknowledged_at TEXT NULL,
      acknowledged_by TEXT NULL,
      action_taken TEXT NOT NULL DEFAULT '',
      resolution_notes TEXT NOT NULL DEFAULT '',
      resolved_at TEXT NULL,
      client_resolution_reason TEXT NOT NULL DEFAULT '',
      client_resolution_outcome TEXT NOT NULL DEFAULT '',
      client_resolution_notes TEXT NOT NULL DEFAULT '',
      client_resolved_by TEXT NULL,
      client_resolved_at TEXT NULL,
      admin_resolution_reason TEXT NOT NULL DEFAULT '',
      admin_resolution_notes TEXT NOT NULL DEFAULT '',
      admin_closed_by TEXT NULL,
      admin_closed_at TEXT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS client_acknowledgements (
      id TEXT PRIMARY KEY,
      alert_id TEXT NOT NULL UNIQUE,
      client_user_id TEXT NOT NULL,
      acknowledged_at TEXT NOT NULL,
      acknowledgement_notes TEXT NOT NULL DEFAULT '',
      FOREIGN KEY (alert_id) REFERENCES emergency_alerts(id) ON DELETE CASCADE,
      FOREIGN KEY (client_user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS admin_acknowledgements (
      id TEXT PRIMARY KEY,
      alert_id TEXT NOT NULL UNIQUE,
      admin_user_id TEXT NOT NULL,
      acknowledged_at TEXT NOT NULL,
      admin_notes TEXT NOT NULL DEFAULT '',
      FOREIGN KEY (alert_id) REFERENCES emergency_alerts(id) ON DELETE CASCADE,
      FOREIGN KEY (admin_user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS alert_follow_ups (
      id TEXT PRIMARY KEY,
      alert_id TEXT NOT NULL,
      performed_by_user_id TEXT NULL,
      performed_by_name TEXT NOT NULL DEFAULT 'System',
      performed_by_role TEXT NOT NULL DEFAULT 'SYSTEM',
      action_type TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      contact_outcome TEXT NOT NULL DEFAULT '',
      contact_status TEXT NOT NULL DEFAULT '',
      metadata TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (alert_id) REFERENCES emergency_alerts(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS alert_escalations (
      id TEXT PRIMARY KEY,
      alert_id TEXT NOT NULL,
      escalation_level INTEGER NOT NULL DEFAULT 2,
      escalated_by_user_id TEXT NULL,
      escalation_reason TEXT NOT NULL,
      escalation_status TEXT NOT NULL DEFAULT 'ACTIVE',
      created_at TEXT NOT NULL,
      FOREIGN KEY (alert_id) REFERENCES emergency_alerts(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS alert_reassignments (
      id TEXT PRIMARY KEY,
      alert_id TEXT NOT NULL,
      previous_client_id TEXT NULL,
      new_client_id TEXT NOT NULL,
      reason TEXT NOT NULL,
      reassigned_by_user_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (alert_id) REFERENCES emergency_alerts(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS escalation_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      client_ack_minutes INTEGER NOT NULL DEFAULT 5,
      level3_minutes INTEGER NOT NULL DEFAULT 15,
      level4_minutes INTEGER NOT NULL DEFAULT 30,
      updated_by TEXT NOT NULL DEFAULT 'system',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      recipient_user_id TEXT NOT NULL,
      patient_id TEXT NULL,
      alert_id TEXT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      notification_type TEXT NOT NULL DEFAULT 'INFO',
      severity TEXT NOT NULL CHECK (severity IN ('Info', 'Warning', 'Critical')) DEFAULT 'Info',
      delivery_status TEXT NOT NULL CHECK (delivery_status IN ('Delivered', 'Queued', 'Failed')) DEFAULT 'Delivered',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (recipient_user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS patient_activity_logs (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      device_id TEXT NULL,
      event_type TEXT NOT NULL,
      event_timestamp TEXT NOT NULL,
      actor TEXT NOT NULL,
      event_details TEXT NOT NULL DEFAULT '',
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS prescription_audit_logs (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      action TEXT NOT NULL,
      actor TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      timestamp TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS device_event_queue (
      id TEXT PRIMARY KEY,
      device_id TEXT NOT NULL,
      event_key TEXT NOT NULL UNIQUE,
      event_type TEXT NOT NULL,
      payload TEXT NOT NULL,
      synced_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS password_reset_requests (
      id TEXT PRIMARY KEY,
      user_id TEXT NULL,
      email TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK (status IN ('Pending', 'Resolved')) DEFAULT 'Pending',
      requested_at TEXT NOT NULL,
      resolved_at TEXT NULL,
      resolved_by TEXT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor TEXT NOT NULL,
      action TEXT NOT NULL,
      entity TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      timestamp TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_patients_client ON patients(assigned_client_id);
    CREATE INDEX IF NOT EXISTS idx_medicines_patient ON medicines(patient_id);
    CREATE INDEX IF NOT EXISTS idx_schedules_patient ON medicine_schedules(patient_id);
    CREATE INDEX IF NOT EXISTS idx_cycles_patient_date ON dispensing_cycles(patient_id, scheduled_date);
    CREATE INDEX IF NOT EXISTS idx_cycles_status ON dispensing_cycles(collection_status);
    CREATE INDEX IF NOT EXISTS idx_alerts_client ON emergency_alerts(client_id);
    CREATE INDEX IF NOT EXISTS idx_alerts_patient ON emergency_alerts(patient_id);
    CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON notifications(recipient_user_id, is_read);
    CREATE INDEX IF NOT EXISTS idx_activity_patient ON patient_activity_logs(patient_id);
  `)

  // Safe migration check for legacy users columns
  const userCols = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>
  const colNames = new Set(userCols.map((c) => c.name))
  if (!colNames.has('phone')) db.exec("ALTER TABLE users ADD COLUMN phone TEXT NOT NULL DEFAULT '';")
  if (!colNames.has('is_primary_admin')) db.exec('ALTER TABLE users ADD COLUMN is_primary_admin INTEGER NOT NULL DEFAULT 0;')

  // Safe migration check for emergency_alerts 3-status columns (preserves all existing alerts!)
  const alertCols = new Set(
    (db.prepare('PRAGMA table_info(emergency_alerts)').all() as Array<{ name: string }>).map((c) => c.name),
  )
  const addAlertCol = (name: string, defSql: string) => {
    if (!alertCols.has(name)) db.exec(`ALTER TABLE emergency_alerts ADD COLUMN ${name} ${defSql};`)
  }
  addAlertCol('follow_up_client_id', 'TEXT NULL')
  addAlertCol('medicine_collection_status', "TEXT NOT NULL DEFAULT 'MISSED'")
  addAlertCol('client_follow_up_status', "TEXT NOT NULL DEFAULT 'NEW'")
  addAlertCol('admin_supervision_status', "TEXT NOT NULL DEFAULT 'NOT_REVIEWED'")
  addAlertCol('priority', "TEXT NOT NULL DEFAULT 'CRITICAL'")
  addAlertCol('escalation_level', 'INTEGER NOT NULL DEFAULT 1')
  addAlertCol('ack_deadline_at', 'TEXT NULL')
  addAlertCol('escalation_notified_at', 'TEXT NULL')
  addAlertCol('client_resolution_reason', "TEXT NOT NULL DEFAULT ''")
  addAlertCol('client_resolution_outcome', "TEXT NOT NULL DEFAULT ''")
  addAlertCol('client_resolution_notes', "TEXT NOT NULL DEFAULT ''")
  addAlertCol('client_resolved_by', 'TEXT NULL')
  addAlertCol('client_resolved_at', 'TEXT NULL')
  addAlertCol('admin_resolution_reason', "TEXT NOT NULL DEFAULT ''")
  addAlertCol('admin_resolution_notes', "TEXT NOT NULL DEFAULT ''")
  addAlertCol('admin_closed_by', 'TEXT NULL')
  addAlertCol('admin_closed_at', 'TEXT NULL')

  // Backfill migrated rows once if client_follow_up_status wasn't synced with legacy alert_status
  db.exec(`
    UPDATE emergency_alerts
    SET client_follow_up_status = alert_status
    WHERE client_follow_up_status = 'NEW' AND alert_status != 'NEW';
    UPDATE emergency_alerts
    SET follow_up_client_id = client_id
    WHERE follow_up_client_id IS NULL AND client_id IS NOT NULL;
  `)

  // Ensure default configurable escalation settings exist
  db.prepare(
    `INSERT OR IGNORE INTO escalation_settings (id, client_ack_minutes, level3_minutes, level4_minutes, updated_by, updated_at)
     VALUES (1, 5, 15, 30, 'system', ?)`,
  ).run(new Date().toISOString())

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_follow_ups_alert ON alert_follow_ups(alert_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_escalations_alert ON alert_escalations(alert_id);
    CREATE INDEX IF NOT EXISTS idx_alerts_follow_up_client ON emergency_alerts(follow_up_client_id);
  `)

  runControlledAdminSeedAndCleanup()
  ensureClientProfilesForExistingUsers()
}

function runControlledAdminSeedAndCleanup() {
  const adminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase()
  const adminName = (process.env.ADMIN_NAME || 'Administrator').trim()
  const adminInitialPassword = (process.env.ADMIN_INITIAL_PASSWORD || '').trim()

  const legacyDummyEmails = [
    'demo@smartdose.local',
    'demo@medimate.local',
    'test@smartdose.local',
    'test@medimate.local',
    'user@example.com',
    'patient@example.com',
    'caregiver@example.com',
    'alex.morgan@example.com',
    'admin@example.com',
    'admin@smartdose.local',
  ].filter((e) => e !== adminEmail)

  if (legacyDummyEmails.length > 0) {
    const placeholders = legacyDummyEmails.map(() => '?').join(', ')
    const info = db
      .prepare(`DELETE FROM users WHERE LOWER(email) IN (${placeholders}) AND is_primary_admin = 0`)
      .run(...legacyDummyEmails)
    if (Number(info.changes) > 0) {
      recordAudit('system', 'CLEANUP_LEGACY_USERS', 'users', 'migration', `Removed ${info.changes} legacy dummy/test account(s).`)
    }
  }

  if (adminEmail) {
    const demoted = db
      .prepare("UPDATE users SET role = 'CLIENT', is_primary_admin = 0, updated_at = ? WHERE role = 'ADMIN' AND LOWER(email) != ?")
      .run(new Date().toISOString(), adminEmail)
    if (Number(demoted.changes) > 0) {
      recordAudit('system', 'ENFORCE_SINGLE_ADMIN', 'users', 'migration', `Downgraded ${demoted.changes} unauthorized admin account(s) to CLIENT.`)
    }
  }

  const existingPrimary = db
    .prepare('SELECT * FROM users WHERE is_primary_admin = 1 OR LOWER(email) = ? LIMIT 1')
    .get(adminEmail) as DbUser | undefined

  if (existingPrimary) {
    if (adminEmail && existingPrimary.email.toLowerCase() === adminEmail) {
      db.prepare("UPDATE users SET role = 'ADMIN', status = 'Active', is_primary_admin = 1, updated_at = ? WHERE id = ?").run(
        new Date().toISOString(),
        existingPrimary.id,
      )
    }
    return
  }

  if (!adminEmail || !adminInitialPassword) {
    console.warn(
      `[MediMate DB] No primary ADMIN exists yet. Env status: ADMIN_EMAIL=${Boolean(adminEmail)}, ADMIN_INITIAL_PASSWORD=${Boolean(adminInitialPassword)}. Configure both in backend/.env or Vercel Environment Variables.`,
    )
    return
  }

  const now = new Date().toISOString()
  const passwordHash = bcrypt.hashSync(adminInitialPassword, 12)
  const id = crypto.randomUUID()
  db.prepare(
    `INSERT INTO users (id, name, email, phone, password_hash, role, status, is_primary_admin, created_at, updated_at, last_login)
     VALUES (?, ?, ?, '', ?, 'ADMIN', 'Active', 1, ?, ?, NULL)`,
  ).run(id, adminName, adminEmail, passwordHash, now, now)

  recordAudit('system', 'SEED_PRIMARY_ADMIN', 'users', id, `Initialized single authorized ADMIN account (${adminEmail}).`)
}

function ensureClientProfilesForExistingUsers() {
  const clientUsers = db
    .prepare("SELECT * FROM users WHERE role = 'CLIENT' AND id NOT IN (SELECT user_id FROM clients)")
    .all() as DbUser[]
  for (const u of clientUsers) {
    const now = new Date().toISOString()
    db.prepare(
      'INSERT INTO clients (id, user_id, client_name, phone, address, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    ).run(shortId('CL'), u.id, u.name, u.phone || '', '', u.status, u.created_at || now, now)
  }
}

export function getPrimaryAdminUser(): DbUser | undefined {
  return db.prepare("SELECT * FROM users WHERE role = 'ADMIN' ORDER BY is_primary_admin DESC LIMIT 1").get() as DbUser | undefined
}

export function recordAudit(actor: string, action: string, entity: string, entityId: string, details = '') {
  db.prepare(
    'INSERT INTO audit_logs (id, actor, action, entity, entity_id, details, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).run(crypto.randomUUID(), actor, action, entity, entityId, details, new Date().toISOString())
}

export function recordPrescriptionAudit(
  patientId: string,
  entityType: string,
  entityId: string,
  action: string,
  actor: string,
  details: string,
) {
  db.prepare(
    'INSERT INTO prescription_audit_logs (id, patient_id, entity_type, entity_id, action, actor, details, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  ).run(crypto.randomUUID(), patientId, entityType, entityId, action, actor, details, new Date().toISOString())
}

export function recordPatientActivity(
  patientId: string,
  deviceId: string | null,
  eventType: string,
  actor: string,
  details: string,
) {
  db.prepare(
    'INSERT INTO patient_activity_logs (id, patient_id, device_id, event_type, event_timestamp, actor, event_details) VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).run(crypto.randomUUID(), patientId, deviceId, eventType, new Date().toISOString(), actor, details)
}

export function createNotification(input: {
  recipientUserId: string
  patientId?: string | null
  alertId?: string | null
  title: string
  message: string
  notificationType: string
  severity: 'Info' | 'Warning' | 'Critical'
  deliveryStatus?: 'Delivered' | 'Queued' | 'Failed'
}): NotificationRow {
  const id = shortId('NTF')
  const now = new Date().toISOString()
  db.prepare(
    `INSERT INTO notifications (id, recipient_user_id, patient_id, alert_id, title, message, notification_type, severity, delivery_status, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
  ).run(
    id,
    input.recipientUserId,
    input.patientId ?? null,
    input.alertId ?? null,
    input.title,
    input.message,
    input.notificationType,
    input.severity,
    input.deliveryStatus ?? 'Delivered',
    now,
  )
  return db
    .prepare(
      `SELECT n.*, p.patient_name FROM notifications n LEFT JOIN patients p ON p.id = n.patient_id WHERE n.id = ?`,
    )
    .get(id) as NotificationRow
}

export function getUserByEmail(email: string): DbUser | undefined {
  return db.prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?) LIMIT 1').get(email.trim()) as DbUser | undefined
}

export function getUserById(id: string): DbUser | undefined {
  return db.prepare('SELECT * FROM users WHERE id = ? LIMIT 1').get(id) as DbUser | undefined
}

export function getClientByUserId(userId: string): ClientRow | undefined {
  return db.prepare('SELECT * FROM clients WHERE user_id = ? LIMIT 1').get(userId) as ClientRow | undefined
}

export function getClientById(clientId: string): ClientRow | undefined {
  return db
    .prepare(
      `SELECT c.*, u.email, u.last_login,
              (SELECT COUNT(*) FROM patients p WHERE p.assigned_client_id = c.id) AS patient_count
       FROM clients c JOIN users u ON u.id = c.user_id WHERE c.id = ? LIMIT 1`,
    )
    .get(clientId) as ClientRow | undefined
}

export function listUsers(filters: { search?: string; role?: string; status?: string }): PublicUser[] {
  const clauses: string[] = []
  const params: string[] = []
  if (filters.search?.trim()) {
    const q = `%${filters.search.trim().toLowerCase()}%`
    clauses.push('(LOWER(name) LIKE ? OR LOWER(email) LIKE ? OR LOWER(phone) LIKE ?)')
    params.push(q, q, q)
  }
  if (filters.role === 'ADMIN' || filters.role === 'CLIENT') {
    clauses.push('role = ?')
    params.push(filters.role)
  }
  if (filters.status === 'Active' || filters.status === 'Inactive') {
    clauses.push('status = ?')
    params.push(filters.status)
  }
  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : ''
  const rows = db
    .prepare(`SELECT * FROM users ${where} ORDER BY is_primary_admin DESC, created_at DESC`)
    .all(...params) as DbUser[]
  return rows.map(sanitizeUser)
}

export function listClients(search?: string, status?: string): ClientRow[] {
  const clauses: string[] = []
  const params: string[] = []
  if (search?.trim()) {
    const q = `%${search.trim().toLowerCase()}%`
    clauses.push('(LOWER(c.client_name) LIKE ? OR LOWER(c.id) LIKE ? OR LOWER(u.email) LIKE ? OR LOWER(c.phone) LIKE ?)')
    params.push(q, q, q, q)
  }
  if (status === 'Active' || status === 'Inactive') {
    clauses.push('c.status = ?')
    params.push(status)
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''
  return db
    .prepare(
      `SELECT c.*, u.email, u.last_login,
              (SELECT COUNT(*) FROM patients p WHERE p.assigned_client_id = c.id) AS patient_count
       FROM clients c
       JOIN users u ON u.id = c.user_id
       ${where}
       ORDER BY c.created_at DESC`,
    )
    .all(...params) as ClientRow[]
}

export function createClientAccount(input: {
  name: string
  email: string
  phone: string
  address: string
  passwordHash: string
  status: UserStatus
}): { user: PublicUser; client: ClientRow } {
  const userId = crypto.randomUUID()
  const clientId = shortId('CL')
  const now = new Date().toISOString()

  db.prepare(
    `INSERT INTO users (id, name, email, phone, password_hash, role, status, is_primary_admin, created_at, updated_at, last_login)
     VALUES (?, ?, ?, ?, ?, 'CLIENT', ?, 0, ?, ?, NULL)`,
  ).run(userId, input.name.trim(), input.email.trim().toLowerCase(), input.phone.trim(), input.passwordHash, input.status, now, now)

  db.prepare(
    `INSERT INTO clients (id, user_id, client_name, phone, address, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(clientId, userId, input.name.trim(), input.phone.trim(), input.address.trim(), input.status, now, now)

  return {
    user: sanitizeUser(getUserById(userId)!),
    client: getClientById(clientId)!,
  }
}

export function updateClientUser(
  userId: string,
  updates: { name?: string; email?: string; phone?: string; address?: string; status?: UserStatus },
): PublicUser | undefined {
  const existing = getUserById(userId)
  if (!existing) return undefined

  const nextName = updates.name !== undefined ? updates.name.trim() : existing.name
  const nextEmail = updates.email !== undefined ? updates.email.trim().toLowerCase() : existing.email
  const nextPhone = updates.phone !== undefined ? updates.phone.trim() : existing.phone
  const nextStatus: UserStatus = existing.is_primary_admin === 1 ? 'Active' : updates.status ?? existing.status
  const now = new Date().toISOString()

  db.prepare('UPDATE users SET name = ?, email = ?, phone = ?, status = ?, updated_at = ? WHERE id = ?').run(
    nextName,
    nextEmail,
    nextPhone,
    nextStatus,
    now,
    userId,
  )

  const client = getClientByUserId(userId)
  if (client) {
    db.prepare('UPDATE clients SET client_name = ?, phone = ?, address = ?, status = ?, updated_at = ? WHERE id = ?').run(
      nextName,
      nextPhone,
      updates.address !== undefined ? updates.address.trim() : client.address,
      nextStatus,
      now,
      client.id,
    )
  }
  return sanitizeUser(getUserById(userId)!)
}

export function updateUserPasswordHash(id: string, passwordHash: string) {
  db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(passwordHash, new Date().toISOString(), id)
}

export function updateLastLogin(id: string) {
  const now = new Date().toISOString()
  db.prepare('UPDATE users SET last_login = ?, updated_at = ? WHERE id = ?').run(now, now, id)
}

export function deleteUserById(id: string): boolean {
  const info = db.prepare('DELETE FROM users WHERE id = ? AND is_primary_admin = 0').run(id)
  return Number(info.changes) > 0
}

export function createResetRequest(email: string, note: string) {
  const normalized = email.trim().toLowerCase()
  const user = getUserByEmail(normalized)
  const id = crypto.randomUUID()
  db.prepare(
    'INSERT INTO password_reset_requests (id, user_id, email, note, status, requested_at) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(id, user?.id ?? null, normalized, note.trim(), 'Pending', new Date().toISOString())
  return id
}

export function listResetRequests(): ResetRequestRow[] {
  return db
    .prepare("SELECT * FROM password_reset_requests ORDER BY CASE WHEN status = 'Pending' THEN 0 ELSE 1 END, requested_at DESC LIMIT 100")
    .all() as ResetRequestRow[]
}

export function resolveResetRequestsForUser(userId: string, email: string, resolvedBy: string) {
  db.prepare(
    "UPDATE password_reset_requests SET status = 'Resolved', resolved_at = ?, resolved_by = ? WHERE status = 'Pending' AND (user_id = ? OR LOWER(email) = LOWER(?))",
  ).run(new Date().toISOString(), resolvedBy, userId, email)
}

export function listAuditLogs(limit = 100): AuditLogRow[] {
  return db.prepare('SELECT * FROM audit_logs ORDER BY timestamp DESC LIMIT ?').all(limit) as AuditLogRow[]
}

export function listPrescriptionAuditLogs(patientId?: string, limit = 150) {
  if (patientId) {
    return db
      .prepare('SELECT * FROM prescription_audit_logs WHERE patient_id = ? ORDER BY timestamp DESC LIMIT ?')
      .all(patientId, limit)
  }
  return db.prepare('SELECT * FROM prescription_audit_logs ORDER BY timestamp DESC LIMIT ?').all(limit)
}

export function getEscalationSettings() {
  return db.prepare('SELECT * FROM escalation_settings WHERE id = 1').get() as {
    id: number
    client_ack_minutes: number
    level3_minutes: number
    level4_minutes: number
    updated_by: string
    updated_at: string
  }
}

export function recordAlertFollowUp(input: {
  alertId: string
  userId?: string | null
  userName?: string
  userRole?: string
  actionType: string
  notes?: string
  contactOutcome?: string
  contactStatus?: string
  metadata?: string
}) {
  const id = shortId('FUP')
  const now = new Date().toISOString()
  db.prepare(
    `INSERT INTO alert_follow_ups (id, alert_id, performed_by_user_id, performed_by_name, performed_by_role, action_type, notes, contact_outcome, contact_status, metadata, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    input.alertId,
    input.userId ?? null,
    input.userName || 'System',
    input.userRole || 'SYSTEM',
    input.actionType,
    (input.notes || '').trim(),
    (input.contactOutcome || '').trim(),
    (input.contactStatus || '').trim(),
    (input.metadata || '').trim(),
    now,
  )
  return id
}

export function getDbFilePath() {
  return DB_PATH
}

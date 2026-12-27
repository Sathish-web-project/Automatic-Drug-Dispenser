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
  caregiver_required?: number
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

    CREATE TABLE IF NOT EXISTS inquiries (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('New', 'Read', 'In Progress', 'Resolved')) DEFAULT 'New',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS caregivers (
      id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      mobile_number TEXT NOT NULL UNIQUE,
      gender TEXT NOT NULL DEFAULT '',
      date_of_birth TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      qualification TEXT NOT NULL DEFAULT '',
      experience TEXT NOT NULL DEFAULT '',
      specialization TEXT NOT NULL DEFAULT '',
      emergency_contact TEXT NOT NULL DEFAULT '',
      profile_image TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK (status IN ('Active', 'Inactive')) DEFAULT 'Active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS patient_caregiver_assignments (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      caregiver_id TEXT NULL,
      client_id TEXT NULL,
      caregiver_required INTEGER NOT NULL DEFAULT 1,
      assignment_status TEXT NOT NULL CHECK (assignment_status IN ('Assigned', 'Unassigned', 'No Caregiver Required', 'Awaiting Assignment')) DEFAULT 'Assigned',
      assigned_at TEXT NULL,
      unassigned_at TEXT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
      FOREIGN KEY (caregiver_id) REFERENCES caregivers(id) ON DELETE SET NULL,
      FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE SET NULL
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
    CREATE INDEX IF NOT EXISTS idx_inquiries_status_created ON inquiries(status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_inquiries_is_read ON inquiries(is_read);
    CREATE INDEX IF NOT EXISTS idx_caregivers_status ON caregivers(status);
    CREATE INDEX IF NOT EXISTS idx_pca_patient ON patient_caregiver_assignments(patient_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_pca_caregiver ON patient_caregiver_assignments(caregiver_id, created_at DESC);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_active_assignment_patient
      ON patient_caregiver_assignments(patient_id)
      WHERE assignment_status = 'Assigned' AND unassigned_at IS NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_active_assignment_caregiver
      ON patient_caregiver_assignments(caregiver_id)
      WHERE assignment_status = 'Assigned' AND unassigned_at IS NULL AND caregiver_id IS NOT NULL;
  `)

  // Safe migration check for optional caregiver_required column on patients (default 0 = No Caregiver Required)
  const patientCols = new Set(
    (db.prepare('PRAGMA table_info(patients)').all() as Array<{ name: string }>).map((c) => c.name),
  )
  if (!patientCols.has('caregiver_required')) {
    db.exec('ALTER TABLE patients ADD COLUMN caregiver_required INTEGER NOT NULL DEFAULT 0;')
  }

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

export type InquiryStatus = 'New' | 'Read' | 'In Progress' | 'Resolved'

type DbInquiryRow = {
  id: string
  name: string
  email: string
  message: string
  status: InquiryStatus
  is_read: number
  created_at: string
  updated_at: string
}

export type InquiryDto = {
  id: string
  name: string
  email: string
  message: string
  status: InquiryStatus
  isRead: boolean
  createdAt: string
  updatedAt: string
}

export type InquiryCounts = {
  total: number
  newCount: number
  readCount: number
  inProgressCount: number
  resolvedCount: number
  unreadCount: number
}

function mapInquiryRow(row: DbInquiryRow): InquiryDto {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    message: row.message,
    status: row.status,
    isRead: Boolean(row.is_read),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export function getInquiryCounts(): InquiryCounts {
  const row = db
    .prepare(
      `SELECT
         COUNT(*) AS total,
         SUM(CASE WHEN status = 'New' THEN 1 ELSE 0 END) AS new_count,
         SUM(CASE WHEN status = 'Read' THEN 1 ELSE 0 END) AS read_count,
         SUM(CASE WHEN status = 'In Progress' THEN 1 ELSE 0 END) AS in_progress_count,
         SUM(CASE WHEN status = 'Resolved' THEN 1 ELSE 0 END) AS resolved_count,
         SUM(CASE WHEN is_read = 0 THEN 1 ELSE 0 END) AS unread_count
       FROM inquiries`,
    )
    .get() as {
    total: number
    new_count: number | null
    read_count: number | null
    in_progress_count: number | null
    resolved_count: number | null
    unread_count: number | null
  }
  return {
    total: Number(row.total || 0),
    newCount: Number(row.new_count || 0),
    readCount: Number(row.read_count || 0),
    inProgressCount: Number(row.in_progress_count || 0),
    resolvedCount: Number(row.resolved_count || 0),
    unreadCount: Number(row.unread_count || 0),
  }
}

export function findRecentDuplicateInquiry(email: string, message: string, withinSeconds = 15): InquiryDto | undefined {
  const cutoff = new Date(Date.now() - withinSeconds * 1000).toISOString()
  const row = db
    .prepare(
      `SELECT * FROM inquiries
       WHERE LOWER(email) = LOWER(?) AND message = ? AND created_at >= ?
       ORDER BY created_at DESC LIMIT 1`,
    )
    .get(email.trim(), message.trim(), cutoff) as DbInquiryRow | undefined
  return row ? mapInquiryRow(row) : undefined
}

export function createInquiry(input: { name: string; email: string; message: string }): InquiryDto {
  const id = shortId('INQ')
  const now = new Date().toISOString()
  const cleanName = input.name.trim()
  const cleanEmail = input.email.trim().toLowerCase()
  const cleanMessage = input.message.trim()
  db.prepare(
    `INSERT INTO inquiries (id, name, email, message, status, is_read, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'New', 0, ?, ?)`,
  ).run(id, cleanName, cleanEmail, cleanMessage, now, now)
  return {
    id,
    name: cleanName,
    email: cleanEmail,
    message: cleanMessage,
    status: 'New',
    isRead: false,
    createdAt: now,
    updatedAt: now,
  }
}

export function getInquiryById(id: string): InquiryDto | undefined {
  const row = db.prepare('SELECT * FROM inquiries WHERE id = ? LIMIT 1').get(id) as DbInquiryRow | undefined
  return row ? mapInquiryRow(row) : undefined
}

export function listInquiries(params: {
  search?: string
  status?: string
  sort?: 'newest' | 'oldest'
  page?: number
  limit?: number
}) {
  const where: string[] = []
  const args: Array<string | number> = []

  const search = (params.search || '').trim()
  if (search) {
    const like = `%${search.toLowerCase()}%`
    where.push('(LOWER(name) LIKE ? OR LOWER(email) LIKE ? OR LOWER(message) LIKE ? OR LOWER(id) LIKE ?)')
    args.push(like, like, like, like)
  }

  const status = (params.status || '').trim()
  if (status && status !== 'All') {
    if (status === 'Unread') {
      where.push('is_read = 0')
    } else if (['New', 'Read', 'In Progress', 'Resolved'].includes(status)) {
      where.push('status = ?')
      args.push(status)
    }
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''
  const orderDir = params.sort === 'oldest' ? 'ASC' : 'DESC'
  const limit = Math.min(100, Math.max(1, Number(params.limit) || 20))
  const page = Math.max(1, Number(params.page) || 1)
  const offset = (page - 1) * limit

  const totalRow = db.prepare(`SELECT COUNT(*) AS c FROM inquiries ${whereSql}`).get(...args) as { c: number }
  const total = Number(totalRow.c || 0)

  const rows = db
    .prepare(`SELECT * FROM inquiries ${whereSql} ORDER BY created_at ${orderDir} LIMIT ? OFFSET ?`)
    .all(...args, limit, offset) as DbInquiryRow[]

  return {
    inquiries: rows.map(mapInquiryRow),
    counts: getInquiryCounts(),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  }
}

export function updateInquiry(id: string, patch: { status?: InquiryStatus; isRead?: boolean }): InquiryDto | undefined {
  const existing = db.prepare('SELECT * FROM inquiries WHERE id = ? LIMIT 1').get(id) as DbInquiryRow | undefined
  if (!existing) return undefined

  let nextStatus: InquiryStatus = patch.status ?? existing.status
  let nextIsRead: boolean = typeof patch.isRead === 'boolean' ? patch.isRead : Boolean(existing.is_read)

  if (patch.status !== undefined && typeof patch.isRead !== 'boolean') {
    nextIsRead = patch.status !== 'New'
  } else if (patch.status === undefined && typeof patch.isRead === 'boolean') {
    if (patch.isRead && existing.status === 'New') nextStatus = 'Read'
    if (!patch.isRead && existing.status === 'Read') nextStatus = 'New'
  }

  const now = new Date().toISOString()
  db.prepare('UPDATE inquiries SET status = ?, is_read = ?, updated_at = ? WHERE id = ?').run(
    nextStatus,
    nextIsRead ? 1 : 0,
    now,
    id,
  )
  return getInquiryById(id)
}

export function deleteInquiryById(id: string): boolean {
  const info = db.prepare('DELETE FROM inquiries WHERE id = ?').run(id)
  return Number(info.changes) > 0
}

// ---------- Caregiver Management & Optional Patient-Caregiver Assignments ----------

export type CaregiverAssignmentStatus = 'Assigned' | 'Unassigned' | 'No Caregiver Required' | 'Awaiting Assignment'

type DbCaregiverRow = {
  id: string
  full_name: string
  email: string
  mobile_number: string
  gender: string
  date_of_birth: string
  address: string
  qualification: string
  experience: string
  specialization: string
  emergency_contact: string
  profile_image: string
  status: UserStatus
  created_at: string
  updated_at: string
}

type DbAssignmentJoinedRow = {
  id: string
  patient_id: string
  caregiver_id: string | null
  client_id: string | null
  caregiver_required: number
  assignment_status: CaregiverAssignmentStatus
  assigned_at: string | null
  unassigned_at: string | null
  created_at: string
  updated_at: string
  patient_name?: string | null
  client_name?: string | null
  caregiver_name?: string | null
  caregiver_email?: string | null
  caregiver_mobile?: string | null
  caregiver_specialization?: string | null
  caregiver_profile_image?: string | null
  caregiver_status?: UserStatus | null
}

export type CaregiverDto = {
  id: string
  fullName: string
  email: string
  mobileNumber: string
  gender: string
  dateOfBirth: string
  address: string
  qualification: string
  experience: string
  specialization: string
  emergencyContact: string
  profileImage: string
  status: UserStatus
  createdAt: string
  updatedAt: string
  assignedPatientId: string | null
  assignedPatientName: string | null
  assignedClientId: string | null
  assignedClientName: string | null
  assignmentId: string | null
  assignedAt: string | null
  assignmentStatus: 'Assigned' | 'Available'
}

export type AssignedCaregiverSummary = {
  id: string
  fullName: string
  email: string
  mobileNumber: string
  specialization: string
  qualification: string
  experience: string
  profileImage: string
  status: UserStatus
  assignmentId: string
  assignmentStatus: 'Assigned'
  assignedAt: string | null
}

export type CaregiverStats = {
  totalCaregivers: number
  activeCaregivers: number
  assignedCaregivers: number
  availableCaregivers: number
  patientsRequiringCaregivers: number
  patientsWithoutCaregivers: number
  awaitingAssignment: number
}

function runTx<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE;')
  try {
    const result = fn()
    db.exec('COMMIT;')
    return result
  } catch (err) {
    try {
      db.exec('ROLLBACK;')
    } catch {
      // ignore rollback errors
    }
    throw err
  }
}

function mapCaregiverRow(row: DbCaregiverRow): CaregiverDto {
  const active = db
    .prepare(
      `SELECT pca.id, pca.patient_id, pca.client_id, pca.assigned_at,
              p.patient_name, c.client_name
       FROM patient_caregiver_assignments pca
       JOIN patients p ON p.id = pca.patient_id
       LEFT JOIN clients c ON c.id = COALESCE(p.assigned_client_id, pca.client_id)
       WHERE pca.caregiver_id = ? AND pca.assignment_status = 'Assigned' AND pca.unassigned_at IS NULL
       LIMIT 1`,
    )
    .get(row.id) as
    | {
        id: string
        patient_id: string
        client_id: string | null
        assigned_at: string | null
        patient_name: string
        client_name: string | null
      }
    | undefined

  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    mobileNumber: row.mobile_number,
    gender: row.gender,
    dateOfBirth: row.date_of_birth,
    address: row.address,
    qualification: row.qualification,
    experience: row.experience,
    specialization: row.specialization,
    emergencyContact: row.emergency_contact,
    profileImage: row.profile_image,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    assignedPatientId: active?.patient_id ?? null,
    assignedPatientName: active?.patient_name ?? null,
    assignedClientId: active?.client_id ?? null,
    assignedClientName: active?.client_name ?? null,
    assignmentId: active?.id ?? null,
    assignedAt: active?.assigned_at ?? null,
    assignmentStatus: active ? 'Assigned' : 'Available',
  }
}

export function getCaregiverStats(): CaregiverStats {
  const totalCaregivers = Number((db.prepare('SELECT COUNT(*) AS c FROM caregivers').get() as { c: number }).c)
  const activeCaregivers = Number(
    (db.prepare("SELECT COUNT(*) AS c FROM caregivers WHERE status = 'Active'").get() as { c: number }).c,
  )
  const assignedCaregivers = Number(
    (
      db
        .prepare(
          `SELECT COUNT(DISTINCT pca.caregiver_id) AS c
           FROM patient_caregiver_assignments pca
           JOIN caregivers cg ON cg.id = pca.caregiver_id
           WHERE pca.assignment_status = 'Assigned' AND pca.unassigned_at IS NULL AND cg.status = 'Active'`,
        )
        .get() as { c: number }
    ).c,
  )
  const availableCaregivers = Math.max(0, activeCaregivers - assignedCaregivers)
  const patientsRequiringCaregivers = Number(
    (db.prepare('SELECT COUNT(*) AS c FROM patients WHERE caregiver_required = 1').get() as { c: number }).c,
  )
  const awaitingAssignment = Number(
    (
      db
        .prepare(
          `SELECT COUNT(*) AS c FROM patients p
           WHERE p.caregiver_required = 1
             AND NOT EXISTS (
               SELECT 1 FROM patient_caregiver_assignments pca
               WHERE pca.patient_id = p.id AND pca.assignment_status = 'Assigned' AND pca.unassigned_at IS NULL
             )`,
        )
        .get() as { c: number }
    ).c,
  )
  const patientsWithoutCaregivers = Number(
    (
      db
        .prepare(
          `SELECT COUNT(*) AS c FROM patients p
           WHERE NOT EXISTS (
             SELECT 1 FROM patient_caregiver_assignments pca
             WHERE pca.patient_id = p.id AND pca.assignment_status = 'Assigned' AND pca.unassigned_at IS NULL
           )`,
        )
        .get() as { c: number }
    ).c,
  )

  return {
    totalCaregivers,
    activeCaregivers,
    assignedCaregivers,
    availableCaregivers,
    patientsRequiringCaregivers,
    patientsWithoutCaregivers,
    awaitingAssignment,
  }
}

export function listCaregivers(params: { search?: string; filter?: string; sort?: string }) {
  const rows = db.prepare('SELECT * FROM caregivers ORDER BY created_at DESC').all() as DbCaregiverRow[]
  let mapped = rows.map(mapCaregiverRow)

  const filter = (params.filter || 'all').toLowerCase()
  if (filter === 'assigned') mapped = mapped.filter((c) => c.assignmentStatus === 'Assigned')
  else if (filter === 'available') mapped = mapped.filter((c) => c.assignmentStatus === 'Available' && c.status === 'Active')
  else if (filter === 'active') mapped = mapped.filter((c) => c.status === 'Active')
  else if (filter === 'inactive') mapped = mapped.filter((c) => c.status === 'Inactive')

  const search = (params.search || '').trim().toLowerCase()
  if (search) {
    mapped = mapped.filter((c) =>
      `${c.id} ${c.fullName} ${c.email} ${c.mobileNumber} ${c.specialization} ${c.assignedPatientName || ''} ${c.assignedClientName || ''}`
        .toLowerCase()
        .includes(search),
    )
  }

  const sort = (params.sort || 'newest').toLowerCase()
  if (sort === 'name') mapped.sort((a, b) => a.fullName.localeCompare(b.fullName))
  else if (sort === 'oldest') mapped.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  else mapped.sort((a, b) => b.createdAt.localeCompare(a.createdAt))

  return { caregivers: mapped, stats: getCaregiverStats() }
}

export function getCaregiverById(id: string) {
  const row = db.prepare('SELECT * FROM caregivers WHERE id = ? LIMIT 1').get(id) as DbCaregiverRow | undefined
  if (!row) return undefined
  const caregiver = mapCaregiverRow(row)
  const historyRows = db
    .prepare(
      `SELECT pca.*, p.patient_name, c.client_name
       FROM patient_caregiver_assignments pca
       LEFT JOIN patients p ON p.id = pca.patient_id
       LEFT JOIN clients c ON c.id = pca.client_id
       WHERE pca.caregiver_id = ?
       ORDER BY pca.created_at DESC
       LIMIT 30`,
    )
    .all(id) as DbAssignmentJoinedRow[]

  return {
    caregiver,
    history: historyRows.map((h) => ({
      id: h.id,
      patientId: h.patient_id,
      patientName: h.patient_name || h.patient_id,
      clientId: h.client_id,
      clientName: h.client_name || null,
      assignmentStatus: h.assignment_status,
      assignedAt: h.assigned_at,
      unassignedAt: h.unassigned_at,
      createdAt: h.created_at,
    })),
  }
}

export function findCaregiverDuplicate(email: string, mobileNumber: string, excludeId?: string) {
  const normEmail = email.trim().toLowerCase()
  const normMobile = mobileNumber.replace(/\s+/g, '').trim()
  const emailHit = db
    .prepare(`SELECT id FROM caregivers WHERE LOWER(email) = ? ${excludeId ? 'AND id != ?' : ''} LIMIT 1`)
    .get(...(excludeId ? [normEmail, excludeId] : [normEmail])) as { id: string } | undefined
  if (emailHit) return 'A caregiver with this email address already exists.'

  const mobileHit = db
    .prepare(`SELECT id FROM caregivers WHERE REPLACE(mobile_number, ' ', '') = ? ${excludeId ? 'AND id != ?' : ''} LIMIT 1`)
    .get(...(excludeId ? [normMobile, excludeId] : [normMobile])) as { id: string } | undefined
  if (mobileHit) return 'A caregiver with this mobile number already exists.'
  return null
}

export function createCaregiver(input: {
  fullName: string
  email: string
  mobileNumber: string
  gender?: string
  dateOfBirth?: string
  address?: string
  qualification?: string
  experience?: string
  specialization?: string
  emergencyContact?: string
  profileImage?: string
  status?: UserStatus
}): CaregiverDto {
  const id = shortId('CG')
  const now = new Date().toISOString()
  db.prepare(
    `INSERT INTO caregivers (id, full_name, email, mobile_number, gender, date_of_birth, address, qualification, experience, specialization, emergency_contact, profile_image, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    input.fullName.trim(),
    input.email.trim().toLowerCase(),
    input.mobileNumber.trim(),
    (input.gender || '').trim(),
    (input.dateOfBirth || '').trim(),
    (input.address || '').trim(),
    (input.qualification || '').trim(),
    (input.experience || '').trim(),
    (input.specialization || '').trim(),
    (input.emergencyContact || '').trim(),
    (input.profileImage || '').trim(),
    input.status === 'Inactive' ? 'Inactive' : 'Active',
    now,
    now,
  )
  return mapCaregiverRow(db.prepare('SELECT * FROM caregivers WHERE id = ?').get(id) as DbCaregiverRow)
}

export function updateCaregiver(
  id: string,
  input: {
    fullName?: string
    email?: string
    mobileNumber?: string
    gender?: string
    dateOfBirth?: string
    address?: string
    qualification?: string
    experience?: string
    specialization?: string
    emergencyContact?: string
    profileImage?: string
    status?: UserStatus
  },
): CaregiverDto | undefined {
  const existing = db.prepare('SELECT * FROM caregivers WHERE id = ? LIMIT 1').get(id) as DbCaregiverRow | undefined
  if (!existing) return undefined
  const now = new Date().toISOString()
  db.prepare(
    `UPDATE caregivers SET
      full_name = ?, email = ?, mobile_number = ?, gender = ?, date_of_birth = ?,
      address = ?, qualification = ?, experience = ?, specialization = ?,
      emergency_contact = ?, profile_image = ?, status = ?, updated_at = ?
     WHERE id = ?`,
  ).run(
    (input.fullName ?? existing.full_name).trim(),
    (input.email ?? existing.email).trim().toLowerCase(),
    (input.mobileNumber ?? existing.mobile_number).trim(),
    (input.gender ?? existing.gender).trim(),
    (input.dateOfBirth ?? existing.date_of_birth).trim(),
    (input.address ?? existing.address).trim(),
    (input.qualification ?? existing.qualification).trim(),
    (input.experience ?? existing.experience).trim(),
    (input.specialization ?? existing.specialization).trim(),
    (input.emergencyContact ?? existing.emergency_contact).trim(),
    input.profileImage !== undefined ? input.profileImage.trim() : existing.profile_image,
    input.status === 'Inactive' ? 'Inactive' : input.status === 'Active' ? 'Active' : existing.status,
    now,
    id,
  )
  return mapCaregiverRow(db.prepare('SELECT * FROM caregivers WHERE id = ?').get(id) as DbCaregiverRow)
}

export function setCaregiverStatusTx(
  id: string,
  status: UserStatus,
  confirmResolve = false,
): { ok: true; caregiver: CaregiverDto; unassignedPatientId: string | null } | { ok: false; code: number; error: string; activeAssignment?: { patientId: string; patientName: string; clientName: string | null } } {
  return runTx(() => {
    const existing = db.prepare('SELECT * FROM caregivers WHERE id = ? LIMIT 1').get(id) as DbCaregiverRow | undefined
    if (!existing) return { ok: false as const, code: 404, error: 'Caregiver not found.' }

    let unassignedPatientId: string | null = null
    if (status === 'Inactive') {
      const active = db
        .prepare(
          `SELECT pca.id, pca.patient_id, p.patient_name, c.client_name
           FROM patient_caregiver_assignments pca
           JOIN patients p ON p.id = pca.patient_id
           LEFT JOIN clients c ON c.id = COALESCE(p.assigned_client_id, pca.client_id)
           WHERE pca.caregiver_id = ? AND pca.assignment_status = 'Assigned' AND pca.unassigned_at IS NULL
           LIMIT 1`,
        )
        .get(id) as { id: string; patient_id: string; patient_name: string; client_name: string | null } | undefined
      if (active) {
        if (!confirmResolve) {
          return {
            ok: false as const,
            code: 409,
            error: `Caregiver is currently assigned to ${active.patient_name}. Reassign the patient or confirm unassigning before deactivating.`,
            activeAssignment: {
              patientId: active.patient_id,
              patientName: active.patient_name,
              clientName: active.client_name,
            },
          }
        }
        const now = new Date().toISOString()
        db.prepare(
          `UPDATE patient_caregiver_assignments SET assignment_status = 'Unassigned', unassigned_at = ?, updated_at = ? WHERE id = ?`,
        ).run(now, now, active.id)
        unassignedPatientId = active.patient_id
      }
    }

    const now = new Date().toISOString()
    db.prepare('UPDATE caregivers SET status = ?, updated_at = ? WHERE id = ?').run(status, now, id)
    const updated = mapCaregiverRow(db.prepare('SELECT * FROM caregivers WHERE id = ?').get(id) as DbCaregiverRow)
    return { ok: true as const, caregiver: updated, unassignedPatientId }
  })
}

export function deleteCaregiverTx(id: string): { ok: true } | { ok: false; code: number; error: string } {
  return runTx(() => {
    const existing = db.prepare('SELECT id FROM caregivers WHERE id = ? LIMIT 1').get(id) as { id: string } | undefined
    if (!existing) return { ok: false as const, code: 404, error: 'Caregiver not found.' }
    const active = db
      .prepare(
        `SELECT p.patient_name FROM patient_caregiver_assignments pca
         JOIN patients p ON p.id = pca.patient_id
         WHERE pca.caregiver_id = ? AND pca.assignment_status = 'Assigned' AND pca.unassigned_at IS NULL
         LIMIT 1`,
      )
      .get(id) as { patient_name: string } | undefined
    if (active) {
      return {
        ok: false as const,
        code: 409,
        error: `Cannot delete caregiver while actively assigned to ${active.patient_name}. Remove or change the assignment first.`,
      }
    }
    db.prepare('DELETE FROM caregivers WHERE id = ?').run(id)
    return { ok: true as const }
  })
}

export function getPatientCaregiverInfo(patientId: string, includeHistory = true) {
  const patient = db.prepare('SELECT id, assigned_client_id, caregiver_required FROM patients WHERE id = ? LIMIT 1').get(patientId) as
    | { id: string; assigned_client_id: string | null; caregiver_required: number }
    | undefined
  if (!patient) return undefined

  const caregiverRequired = Boolean(patient.caregiver_required)
  const active = db
    .prepare(
      `SELECT pca.*,
              cg.full_name AS caregiver_name, cg.email AS caregiver_email, cg.mobile_number AS caregiver_mobile,
              cg.specialization AS caregiver_specialization, cg.qualification AS caregiver_qualification,
              cg.experience AS caregiver_experience, cg.profile_image AS caregiver_profile_image,
              cg.status AS caregiver_status
       FROM patient_caregiver_assignments pca
       JOIN caregivers cg ON cg.id = pca.caregiver_id
       WHERE pca.patient_id = ? AND pca.assignment_status = 'Assigned' AND pca.unassigned_at IS NULL
       LIMIT 1`,
    )
    .get(patientId) as
    | (DbAssignmentJoinedRow & { caregiver_qualification?: string; caregiver_experience?: string })
    | undefined

  let statusLabel: 'Caregiver Assigned' | 'Awaiting Assignment' | 'No Caregiver Required' = 'No Caregiver Required'
  if (caregiverRequired) {
    statusLabel = active ? 'Caregiver Assigned' : 'Awaiting Assignment'
  }

  const caregiver: AssignedCaregiverSummary | null =
    caregiverRequired && active && active.caregiver_id
      ? {
          id: active.caregiver_id,
          fullName: active.caregiver_name || '',
          email: active.caregiver_email || '',
          mobileNumber: active.caregiver_mobile || '',
          specialization: active.caregiver_specialization || '',
          qualification: active.caregiver_qualification || '',
          experience: active.caregiver_experience || '',
          profileImage: active.caregiver_profile_image || '',
          status: active.caregiver_status || 'Active',
          assignmentId: active.id,
          assignmentStatus: 'Assigned',
          assignedAt: active.assigned_at,
        }
      : null

  let history: Array<{
    id: string
    caregiverId: string | null
    caregiverName: string | null
    assignmentStatus: CaregiverAssignmentStatus
    assignedAt: string | null
    unassignedAt: string | null
    createdAt: string
  }> = []

  if (includeHistory) {
    const hRows = db
      .prepare(
        `SELECT pca.*, cg.full_name AS caregiver_name
         FROM patient_caregiver_assignments pca
         LEFT JOIN caregivers cg ON cg.id = pca.caregiver_id
         WHERE pca.patient_id = ?
         ORDER BY pca.created_at DESC
         LIMIT 20`,
      )
      .all(patientId) as DbAssignmentJoinedRow[]
    history = hRows.map((h) => ({
      id: h.id,
      caregiverId: h.caregiver_id,
      caregiverName: h.caregiver_name || null,
      assignmentStatus: h.assignment_status,
      assignedAt: h.assigned_at,
      unassignedAt: h.unassigned_at,
      createdAt: h.created_at,
    }))
  }

  return {
    patientId: patient.id,
    clientId: patient.assigned_client_id,
    caregiverRequired,
    assignmentStatus: statusLabel,
    caregiver,
    ...(includeHistory ? { history } : {}),
  }
}

export function assignCaregiverToPatientTx(input: {
  patientId: string
  caregiverRequired: boolean
  caregiverId?: string | null
}):
  | { ok: true; data: NonNullable<ReturnType<typeof getPatientCaregiverInfo>> }
  | { ok: false; code: number; error: string } {
  return runTx(() => {
    const patient = db
      .prepare('SELECT id, patient_name, assigned_client_id, caregiver_required FROM patients WHERE id = ? LIMIT 1')
      .get(input.patientId) as
      | { id: string; patient_name: string; assigned_client_id: string | null; caregiver_required: number }
      | undefined
    if (!patient) return { ok: false as const, code: 404, error: 'Patient not found.' }

    const now = new Date().toISOString()

    // Case 2: Patient does NOT require a caregiver
    if (!input.caregiverRequired) {
      db.prepare(
        `UPDATE patient_caregiver_assignments
         SET assignment_status = 'Unassigned', unassigned_at = ?, updated_at = ?
         WHERE patient_id = ? AND assignment_status = 'Assigned' AND unassigned_at IS NULL`,
      ).run(now, now, patient.id)
      db.prepare('UPDATE patients SET caregiver_required = 0, updated_at = ? WHERE id = ?').run(now, patient.id)
      return { ok: true as const, data: getPatientCaregiverInfo(patient.id, true)! }
    }

    // Case 1A: Caregiver required, but no caregiver picked yet (awaiting assignment)
    const caregiverId = (input.caregiverId || '').trim()
    if (!caregiverId) {
      db.prepare(
        `UPDATE patient_caregiver_assignments
         SET assignment_status = 'Unassigned', unassigned_at = ?, updated_at = ?
         WHERE patient_id = ? AND assignment_status = 'Assigned' AND unassigned_at IS NULL`,
      ).run(now, now, patient.id)
      db.prepare('UPDATE patients SET caregiver_required = 1, updated_at = ? WHERE id = ?').run(now, patient.id)
      return { ok: true as const, data: getPatientCaregiverInfo(patient.id, true)! }
    }

    // Case 1B: Caregiver required AND caregiver selected
    const caregiver = db.prepare('SELECT * FROM caregivers WHERE id = ? LIMIT 1').get(caregiverId) as DbCaregiverRow | undefined
    if (!caregiver) return { ok: false as const, code: 404, error: 'Caregiver not found.' }
    if (caregiver.status !== 'Active') {
      return { ok: false as const, code: 400, error: 'Only active caregivers can be assigned to patients.' }
    }

    // Prevent assigning same caregiver to multiple patients simultaneously
    const otherActive = db
      .prepare(
        `SELECT p.id, p.patient_name FROM patient_caregiver_assignments pca
         JOIN patients p ON p.id = pca.patient_id
         WHERE pca.caregiver_id = ? AND pca.assignment_status = 'Assigned' AND pca.unassigned_at IS NULL AND pca.patient_id != ?
         LIMIT 1`,
      )
      .get(caregiverId, patient.id) as { id: string; patient_name: string } | undefined
    if (otherActive) {
      return {
        ok: false as const,
        code: 409,
        error: `${caregiver.full_name} is already assigned to ${otherActive.patient_name} (${otherActive.id}). Unassign them first.`,
      }
    }

    // If this exact patient + caregiver is already actively assigned, keep idempotently without duplicate row
    const sameActive = db
      .prepare(
        `SELECT id FROM patient_caregiver_assignments
         WHERE patient_id = ? AND caregiver_id = ? AND assignment_status = 'Assigned' AND unassigned_at IS NULL
         LIMIT 1`,
      )
      .get(patient.id, caregiverId) as { id: string } | undefined
    if (sameActive) {
      db.prepare('UPDATE patients SET caregiver_required = 1, updated_at = ? WHERE id = ?').run(now, patient.id)
      db.prepare('UPDATE patient_caregiver_assignments SET client_id = ?, updated_at = ? WHERE id = ?').run(
        patient.assigned_client_id,
        now,
        sameActive.id,
      )
      return { ok: true as const, data: getPatientCaregiverInfo(patient.id, true)! }
    }

    // Close any prior active assignment on this patient so history is preserved
    db.prepare(
      `UPDATE patient_caregiver_assignments
       SET assignment_status = 'Unassigned', unassigned_at = ?, updated_at = ?
       WHERE patient_id = ? AND assignment_status = 'Assigned' AND unassigned_at IS NULL`,
    ).run(now, now, patient.id)

    db.prepare(
      `INSERT INTO patient_caregiver_assignments (id, patient_id, caregiver_id, client_id, caregiver_required, assignment_status, assigned_at, unassigned_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, 1, 'Assigned', ?, NULL, ?, ?)`,
    ).run(shortId('CGA'), patient.id, caregiverId, patient.assigned_client_id, now, now, now)

    db.prepare('UPDATE patients SET caregiver_required = 1, updated_at = ? WHERE id = ?').run(now, patient.id)
    return { ok: true as const, data: getPatientCaregiverInfo(patient.id, true)! }
  })
}

export function removeCaregiverAssignmentTx(patientId: string, setRequiredFalse = false) {
  return runTx(() => {
    const patient = db.prepare('SELECT id FROM patients WHERE id = ? LIMIT 1').get(patientId) as { id: string } | undefined
    if (!patient) return { ok: false as const, code: 404, error: 'Patient not found.' }
    const now = new Date().toISOString()
    db.prepare(
      `UPDATE patient_caregiver_assignments
       SET assignment_status = 'Unassigned', unassigned_at = ?, updated_at = ?
       WHERE patient_id = ? AND assignment_status = 'Assigned' AND unassigned_at IS NULL`,
    ).run(now, now, patientId)
    if (setRequiredFalse) {
      db.prepare('UPDATE patients SET caregiver_required = 0, updated_at = ? WHERE id = ?').run(now, patientId)
    } else {
      db.prepare('UPDATE patients SET updated_at = ? WHERE id = ?').run(now, patientId)
    }
    return { ok: true as const, data: getPatientCaregiverInfo(patientId, true)! }
  })
}

export function syncPatientAssignmentClient(patientId: string, clientId: string | null) {
  db.prepare(
    `UPDATE patient_caregiver_assignments SET client_id = ?, updated_at = ?
     WHERE patient_id = ? AND assignment_status = 'Assigned' AND unassigned_at IS NULL`,
  ).run(clientId, new Date().toISOString(), patientId)
}

export function getDbFilePath() {
  return DB_PATH
}

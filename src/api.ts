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

export type DetailedEmergencyAlert = EmergencyAlert & {
  follow_up_client_id?: string | null
  follow_up_client_name?: string | null
  client_phone?: string | null
  device_name?: string | null
  hardware_connection_status?: string | null
  hardware_status?: string | null
  dispensing_time?: string | null
  actual_collection_time?: string | null
  live_collection_status?: CollectionStatus | null
  medicine_collection_status?: CollectionStatus
  client_follow_up_status?: AlertStatus
  admin_supervision_status?: AdminSupervisionStatus
  priority?: AlertPriority
  escalation_level?: number
  ack_deadline_at?: string | null
  client_acknowledged_at?: string | null
  client_ack_notes?: string | null
  client_ack_user_name?: string | null
  admin_acknowledged_at?: string | null
  admin_ack_notes?: string | null
  admin_ack_user_name?: string | null
  last_contact_at?: string | null
  last_contact_outcome?: string | null
  client_resolution_reason?: string
  client_resolution_outcome?: string
  client_resolution_notes?: string
  client_resolved_at?: string | null
  admin_resolution_reason?: string
  admin_resolution_notes?: string
  admin_closed_at?: string | null
  prescribed_dosage?: string | null
  age?: number
  gender?: string
}

export type AlertFollowUpEntry = {
  id: string
  alert_id: string
  performed_by_user_id: string | null
  performed_by_name: string
  performed_by_role: string
  action_type: string
  notes: string
  contact_outcome: string
  contact_status: string
  metadata: string
  created_at: string
}

export type AlertSummaryCounts = {
  total: number
  newAlerts: number
  unacknowledged: number
  acknowledged: number
  inProgress: number
  resolved: number
  escalated: number
}

export type EscalationSettings = {
  id: number
  client_ack_minutes: number
  level3_minutes: number
  level4_minutes: number
  updated_by: string
  updated_at: string
}

export type AuthUser = {
  id: string
  name: string
  email: string
  phone: string
  role: UserRole
  status: UserStatus
  is_primary_admin: boolean
  client_id?: string | null
  created_at: string
  updated_at: string
  last_login: string | null
}

export type ClientRecord = {
  id: string
  user_id: string
  client_name: string
  email?: string
  phone: string
  address: string
  status: UserStatus
  patient_count?: number
  created_at: string
  updated_at: string
  last_login?: string | null
}

export type AssignedCaregiverSummary = {
  id: string
  fullName: string
  email: string
  mobileNumber: string
  specialization: string
  qualification?: string
  experience?: string
  profileImage: string
  status?: UserStatus
  assignmentId?: string
  assignmentStatus: 'Assigned'
  assignedAt: string | null
}

export type CaregiverRecord = {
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

export type CaregiverStats = {
  totalCaregivers: number
  activeCaregivers: number
  assignedCaregivers: number
  availableCaregivers: number
  patientsRequiringCaregivers: number
  patientsWithoutCaregivers: number
  awaitingAssignment: number
}

export type CaregiverAssignmentHistoryEntry = {
  id: string
  patientId?: string
  patientName?: string
  clientId?: string | null
  clientName?: string | null
  caregiverId?: string | null
  caregiverName?: string | null
  assignmentStatus: 'Assigned' | 'Unassigned' | 'No Caregiver Required' | 'Awaiting Assignment'
  assignedAt: string | null
  unassignedAt: string | null
  createdAt: string
}

export type PatientCaregiverResponse = {
  patientId: string
  clientId?: string | null
  caregiverRequired: boolean
  assignmentStatus: 'Caregiver Assigned' | 'Awaiting Assignment' | 'No Caregiver Required'
  caregiver: AssignedCaregiverSummary | null
  history?: CaregiverAssignmentHistoryEntry[]
}

export type PatientRecord = {
  id: string
  patient_name: string
  age: number
  gender: string
  assigned_client_id: string | null
  client_name?: string | null
  client_phone?: string | null
  contact_number: string
  emergency_contact: string
  medical_conditions: string
  prescription_notes: string
  medical_report_id: string | null
  caregiver_required?: boolean
  assigned_caregiver?: AssignedCaregiverSummary | null
  caregiver_assignment_status?: 'Caregiver Assigned' | 'Awaiting Assignment' | 'No Caregiver Required'
  device_id?: string | null
  device_name?: string | null
  connection_status?: string | null
  hardware_status?: string | null
  firmware_version?: string | null
  last_seen?: string | null
  status: UserStatus
  created_at: string
  updated_at: string
  nextSchedule?: { scheduled_time: string; medicine_name: string } | null
  latestCycle?: Partial<DispensingCycle> | null
  activeAlerts?: number
  todayDoses?: number
  reportCount?: number
  medicineCount?: number
}

export type MedicalReport = {
  id: string
  patient_id: string
  patient_name?: string
  original_name: string
  mime_type: string
  file_size: number
  prescription_reference: string
  notes: string
  verification_status: 'Pending Review' | 'Verified' | 'Rejected'
  uploaded_by: string
  uploaded_at: string
}

export type HardwareDevice = {
  id: string
  device_id: string
  device_name: string
  patient_id: string | null
  patient_name?: string | null
  client_name?: string | null
  connection_status: 'Online' | 'Offline' | 'Simulated'
  hardware_status: string
  firmware_version: string
  last_seen: string | null
  created_at: string
}

export type MedicineRecord = {
  id: string
  patient_id: string
  patient_name?: string
  medicine_name: string
  strength: string
  prescribed_dosage: string
  compartment: string
  instructions: string
  prescription_reference: string
  stock_quantity: number
  verified_by_admin: number
  active_schedules?: number
  status: 'Active' | 'Paused' | 'Discontinued'
  created_at: string
  updated_at: string
}

export type ScheduleRecord = {
  id: string
  patient_id: string
  patient_name?: string
  medicine_id: string
  medicine_name?: string
  prescribed_dosage?: string
  compartment?: string
  device_id?: string | null
  scheduled_time: string
  schedule_days: string
  start_date: string
  end_date: string | null
  status: 'Active' | 'Paused' | 'Cancelled'
  verified_against_prescription: number
  created_by: string
  created_at: string
}

export type DispensingCycle = {
  id: string
  patient_id: string
  patient_name?: string
  client_id: string | null
  client_name?: string | null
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
  alert_status?: AlertStatus | null
  notes: string
  created_at: string
}

export type EmergencyAlert = {
  id: string
  cycle_id: string
  patient_id: string
  patient_name?: string
  client_id: string | null
  client_name?: string | null
  contact_number?: string
  emergency_contact?: string
  device_id: string | null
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
  alarm_active?: number
  collection_status?: CollectionStatus
}

export type NotificationItem = {
  id: string
  recipient_user_id: string
  patient_id: string | null
  patient_name?: string | null
  alert_id: string | null
  title: string
  message: string
  notification_type: string
  severity: 'Info' | 'Warning' | 'Critical'
  delivery_status: string
  is_read: number
  archived_at?: string | null
  created_at: string
}

export type PatientActivity = {
  id: string
  patient_id: string
  patient_name?: string
  device_id: string | null
  event_type: string
  event_timestamp: string
  actor: string
  event_details: string
}

export type ResetRequest = {
  id: string
  user_id: string | null
  email: string
  note: string
  status: 'Pending' | 'Resolved'
  requested_at: string
  resolved_at: string | null
  resolved_by: string | null
}

export type DailyStat = {
  date: string
  label: string
  onTime: number
  late: number
  missed: number
  pending: number
}

export type InquiryStatus = 'New' | 'Read' | 'In Progress' | 'Resolved'

export type Inquiry = {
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

export type InquiryListResponse = {
  inquiries: Inquiry[]
  counts: InquiryCounts
  pagination: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}

export type AdminDashboardData = {
  kpis: {
    totalClients: number
    totalPatients: number
    activeDevices: number
    assignedDevices?: number
    onlineDevices: number
    todayScheduledDoses: number
    collectedTotal: number
    onTimeTotal: number
    lateTotal: number
    missedTotal: number
    pendingCollections: number
    activeAlerts: number
    deviceErrors: number
    adherenceRate: number
  }
  inquiries?: InquiryCounts
  charts: {
    days?: number
    dailyCollections: DailyStat[]
    clientBreakdown: Array<{ id: string; client_name: string; status?: string; patients: number; collected: number; missed: number; active_alerts: number }>
    deviceStatusBreakdown: Array<{ status: string; count: number }>
    devicesList?: Array<{
      device_id: string
      device_name: string
      patient_id: string | null
      patient_name: string | null
      connection_status: string
      effective_status: 'Online' | 'Offline' | 'Simulated'
      confirmed_online: boolean
      hardware_status: string
      last_seen: string | null
      alarm_active: boolean
    }>
  }
  recentAlerts: EmergencyAlert[]
  recentActivity: PatientActivity[]
}

export type ClientDashboardData = {
  profile: AuthUser
  client?: ClientRecord
  role: UserRole
  kpis: {
    assignedPatients: number
    activeDevices: number
    todayScheduled: number
    collected: number
    missed: number
    activeAlerts: number
  }
  dailyCollections: DailyStat[]
  recentAlerts: EmergencyAlert[]
}

export type NextUpcomingSchedule = {
  scheduleId: string
  medicineId: string
  medicine_name: string
  prescribed_dosage: string
  compartment: string
  scheduled_time: string
  scheduled_date: string
  nextTriggerAt: string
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

export type PatientMonitoringData = {
  patient: PatientRecord
  medicines: MedicineRecord[]
  schedules: ScheduleRecord[]
  nextUpcomingSchedule?: NextUpcomingSchedule | null
  lastTriggerStatus?: AutoTriggerStatus | null
  activeCycle: DispensingCycle | null
  history: DispensingCycle[]
  alerts: EmergencyAlert[]
  activity: PatientActivity[]
  reports: MedicalReport[]
  stats: { collected: number; onTime: number; late: number; missed: number; adherenceRate: number }
  serverTime: string
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  let res: Response
  try {
    res = await fetch(path, { ...init, headers, credentials: 'include' })
  } catch {
    throw new ApiError('Unable to reach the MediMate server. Please ensure the backend API is running on port 4000.', 0)
  }
  const text = await res.text()
  let data: Record<string, unknown> = {}
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>
    } catch {
      data = {}
    }
  }
  if (!res.ok) {
    throw new ApiError(typeof data.error === 'string' ? data.error : `Request failed (${res.status})`, res.status)
  }
  return data as T
}

export const api = {
  // Auth
  me: () => request<{ user: AuthUser }>('/api/auth/me'),
  login: (email: string, password: string) =>
    request<{ user: AuthUser }>('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
  logout: () => request<{ status: string; message: string }>('/api/auth/logout', { method: 'POST' }),
  forgotPassword: (email: string, note = '') =>
    request<{ status: string; message: string }>('/api/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email, note }) }),

  // Dashboards & Analytics
  adminDashboard: (days: 7 | 14 | 30 = 7) => request<AdminDashboardData>(`/api/admin/dashboard?days=${days}`),
  clientDashboard: () => request<ClientDashboardData>('/api/client/dashboard'),
  analytics: (params?: { days?: 7 | 14 | 30; clientId?: string; patientId?: string }) => {
    const qs = new URLSearchParams()
    if (params?.days) qs.set('days', String(params.days))
    if (params?.clientId && params.clientId !== 'All') qs.set('clientId', params.clientId)
    if (params?.patientId && params.patientId !== 'All') qs.set('patientId', params.patientId)
    return request<{
      days?: number
      summary?: {
        totalClients: number
        totalPatients: number
        totalScheduledDoses: number
        onTime: number
        late: number
        missed: number
        deviceErrors: number
        activeAlerts: number
        totalDevices: number
        onlineDevices: number
        availabilityPct: number
      }
      dailyCollections: DailyStat[]
      patientMetrics: Array<{ patientId: string; patientName: string; onTime: number; late: number; missed: number; deviceError: number; adherenceRate: number }>
      clientPerformance?: Array<{ id: string; client_name: string; patients: number; collected: number; missed: number; active_alerts: number }>
      devices?: Array<{ device_id: string; connection_status: string; hardware_status: string; last_seen: string | null; patient_name: string | null; confirmed_online: boolean }>
      prescriptionAudit: Array<{ id: string; patient_id: string; entity_type: string; entity_id: string; action: string; actor: string; details: string; timestamp: string }>
    }>(`/api/reports/analytics${qs.toString() ? `?${qs}` : ''}`)
  },

  // Clients (Admin)
  listClients: (search = '', status = 'All') => {
    const qs = new URLSearchParams()
    if (search.trim()) qs.set('search', search.trim())
    if (status !== 'All') qs.set('status', status)
    return request<{ clients: ClientRecord[] }>(`/api/admin/clients${qs.toString() ? `?${qs}` : ''}`)
  },
  createClient: (payload: { name: string; email: string; phone: string; address: string; password: string; confirmPassword: string; status: UserStatus }) =>
    request<{ client: ClientRecord; user: AuthUser; message: string }>('/api/admin/clients', { method: 'POST', body: JSON.stringify(payload) }),
  updateClient: (id: string, payload: { name?: string; email?: string; phone?: string; address?: string; status?: UserStatus }) =>
    request<{ client: ClientRecord; message: string }>(`/api/admin/clients/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(payload) }),
  updateClientStatus: (id: string, status: UserStatus) =>
    request<{ client: ClientRecord; message: string }>(`/api/admin/clients/${encodeURIComponent(id)}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  resetClientPassword: (id: string, password: string, confirmPassword: string) =>
    request<{ message: string }>(`/api/admin/clients/${encodeURIComponent(id)}/reset-password`, { method: 'PATCH', body: JSON.stringify({ password, confirmPassword }) }),
  deleteClient: (id: string) => request<{ message: string; archived?: boolean }>(`/api/admin/clients/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  clientDetails: (id: string) =>
    request<{ client: ClientRecord; patients: PatientRecord[]; activity: PatientActivity[] }>(`/api/admin/clients/${encodeURIComponent(id)}/details`),

  // Legacy Users (Admin)
  listUsers: () => request<{ users: AuthUser[] }>('/api/admin/users'),
  createUser: (payload: { name: string; email: string; phone: string; password: string; confirmPassword: string; status: UserStatus }) =>
    request<{ user: AuthUser; message: string }>('/api/admin/users', { method: 'POST', body: JSON.stringify({ ...payload, role: 'CLIENT' }) }),
  updateUser: (id: string, payload: { name: string; email: string; phone: string; status: UserStatus }) =>
    request<{ user: AuthUser; message: string }>(`/api/admin/users/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(payload) }),
  updateUserStatus: (id: string, status: UserStatus) =>
    request<{ user: AuthUser; message: string }>(`/api/admin/users/${encodeURIComponent(id)}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  resetUserPassword: (id: string, password: string, confirmPassword: string) =>
    request<{ message: string }>(`/api/admin/users/${encodeURIComponent(id)}/reset-password`, { method: 'PATCH', body: JSON.stringify({ password, confirmPassword }) }),
  deleteUser: (id: string) => request<{ message: string }>(`/api/admin/users/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  listResetRequests: () => request<{ requests: ResetRequest[] }>('/api/admin/reset-requests'),

  // Patients
  listPatients: (clientId?: string) =>
    request<{ patients: PatientRecord[] }>(`/api/patients${clientId && clientId !== 'All' ? `?clientId=${encodeURIComponent(clientId)}` : ''}`),
  createPatient: (payload: Record<string, unknown>) =>
    request<{ patient: PatientRecord; message: string }>('/api/admin/patients', { method: 'POST', body: JSON.stringify(payload) }),
  updatePatient: (id: string, payload: Record<string, unknown>) =>
    request<{ patient: PatientRecord; message: string }>(`/api/admin/patients/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deletePatient: (id: string) => request<{ message: string; archived?: boolean }>(`/api/admin/patients/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  patientMonitoring: (id: string) => request<PatientMonitoringData>(`/api/patients/${encodeURIComponent(id)}/monitoring`),

  // Medical Reports
  listReports: () => request<{ reports: MedicalReport[] }>('/api/medical-reports'),
  uploadReport: (patientId: string, payload: { originalName: string; mimeType: string; base64Data: string; prescriptionReference: string; notes: string }) =>
    request<{ report: MedicalReport; message: string }>(`/api/admin/patients/${encodeURIComponent(patientId)}/reports`, { method: 'POST', body: JSON.stringify(payload) }),
  verifyReport: (id: string, status: 'Pending Review' | 'Verified' | 'Rejected') =>
    request<{ report: MedicalReport }>(`/api/admin/reports/${encodeURIComponent(id)}/verify`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  deleteReport: (id: string) => request<{ message: string }>(`/api/admin/reports/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Medicines
  listMedicines: () => request<{ medicines: MedicineRecord[] }>('/api/medicines'),
  createMedicine: (payload: Record<string, unknown>) =>
    request<{ medicine: MedicineRecord; message: string }>('/api/admin/medicines', { method: 'POST', body: JSON.stringify(payload) }),
  updateMedicine: (id: string, payload: Record<string, unknown>) =>
    request<{ medicine: MedicineRecord; affectedSchedules?: number; message: string }>(`/api/admin/medicines/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteMedicine: (id: string) => request<{ message: string; archived?: boolean }>(`/api/admin/medicines/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Schedules
  listSchedules: () => request<{ schedules: ScheduleRecord[] }>('/api/schedules'),
  createSchedule: (payload: Record<string, unknown>) =>
    request<{ schedule: ScheduleRecord; message: string }>('/api/admin/schedules', { method: 'POST', body: JSON.stringify(payload) }),
  updateSchedule: (id: string, payload: Record<string, unknown>) =>
    request<{ schedule: ScheduleRecord; message: string }>(`/api/admin/schedules/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(payload) }),
  updateScheduleStatus: (id: string, status: 'Active' | 'Paused' | 'Cancelled') =>
    request<{ message: string }>(`/api/admin/schedules/${encodeURIComponent(id)}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  deleteSchedule: (id: string) => request<{ message: string; archived?: boolean }>(`/api/admin/schedules/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Devices
  listDevices: () => request<{ devices: HardwareDevice[] }>('/api/devices'),
  createDevice: (payload: { deviceId: string; deviceName: string; patientId?: string | null; firmwareVersion?: string }) =>
    request<{ device: HardwareDevice; deviceToken: string; message: string }>('/api/admin/devices', { method: 'POST', body: JSON.stringify(payload) }),
  updateDevice: (deviceId: string, payload: { deviceName?: string; patientId?: string | null; connectionStatus?: string; firmwareVersion?: string }) =>
    request<{ message: string }>(`/api/admin/devices/${encodeURIComponent(deviceId)}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteDevice: (deviceId: string) => request<{ message: string; archived?: boolean }>(`/api/admin/devices/${encodeURIComponent(deviceId)}`, { method: 'DELETE' }),

  // Dispensing Workflow
  triggerDispense: (patientId: string, payload?: { medicineId?: string; scheduleId?: string }) =>
    request<{ cycle: DispensingCycle; duplicate: boolean }>(`/api/admin/patients/${encodeURIComponent(patientId)}/trigger-dispense`, {
      method: 'POST',
      body: JSON.stringify(payload ?? {}),
    }),
  collectPouch: (patientId: string) =>
    request<{ cycle: DispensingCycle; message: string }>(`/api/patients/${encodeURIComponent(patientId)}/collect`, { method: 'POST' }),
  cancelDispenseCycle: (patientId: string, reason: string) =>
    request<{ cycle: DispensingCycle; message: string }>(`/api/admin/patients/${encodeURIComponent(patientId)}/cancel-cycle`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  reportDeviceError: (patientId: string, reason: string) =>
    request<{ cycle: DispensingCycle; message: string }>(`/api/admin/patients/${encodeURIComponent(patientId)}/device-error`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),

  // History, Alerts, Notifications, Audit
  listHistory: (params?: { patientId?: string; clientId?: string; medicine?: string; status?: string; from?: string; to?: string }) => {
    const qs = new URLSearchParams()
    if (params?.patientId && params.patientId !== 'All') qs.set('patientId', params.patientId)
    if (params?.clientId && params.clientId !== 'All') qs.set('clientId', params.clientId)
    if (params?.medicine?.trim()) qs.set('medicine', params.medicine.trim())
    if (params?.status && params.status !== 'All') qs.set('status', params.status)
    if (params?.from) qs.set('from', params.from)
    if (params?.to) qs.set('to', params.to)
    return request<{ history: DispensingCycle[] }>(`/api/history${qs.toString() ? `?${qs}` : ''}`)
  },
  addMonitoringNote: (patientId: string, note: string) =>
    request<{ message: string }>(`/api/patients/${encodeURIComponent(patientId)}/monitoring-notes`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    }),
  correctHistoryRecord: (id: string, reason: string, notes: string) =>
    request<{ message: string }>(`/api/admin/history/${encodeURIComponent(id)}/correct`, {
      method: 'POST',
      body: JSON.stringify({ reason, notes }),
    }),
  listAlerts: () => request<{ alerts: EmergencyAlert[] }>('/api/alerts'),
  updateAlert: (id: string, payload: { status: AlertStatus; actionTaken?: string; resolutionNotes?: string }) =>
    request<{ alert: EmergencyAlert; message: string }>(`/api/alerts/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  silenceAlarm: (alertId: string, reason: string) =>
    request<{ message: string; cycle: DispensingCycle }>(`/api/admin/alerts/${encodeURIComponent(alertId)}/silence-alarm`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  listNotifications: (includeArchived = false) =>
    request<{ notifications: NotificationItem[] }>(`/api/notifications${includeArchived ? '?archived=true' : ''}`),
  markNotificationRead: (id: string, isRead = true) =>
    request<{ ok: boolean }>(`/api/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH', body: JSON.stringify({ isRead }) }),
  archiveNotification: (id: string, archived = true) =>
    request<{ ok: boolean; message: string }>(`/api/notifications/${encodeURIComponent(id)}/archive`, { method: 'PATCH', body: JSON.stringify({ archived }) }),
  markAllNotificationsRead: () => request<{ ok: boolean }>('/api/notifications/read-all', { method: 'POST' }),
  listAuditLogs: () => request<{ logs: Array<{ id: string; actor: string; action: string; entity: string; entity_id: string; details: string; timestamp: string }> }>('/api/audit-logs'),
  getSystemSettings: () =>
    request<{ settings: Record<string, string | number | boolean>; defaults: Record<string, string | number | boolean> }>('/api/admin/settings'),
  updateSystemSettings: (settings: Record<string, string | number | boolean>) =>
    request<{ settings: Record<string, string | number | boolean>; message: string }>('/api/admin/settings', { method: 'PUT', body: JSON.stringify({ settings }) }),
  restoreDefaultSettings: () =>
    request<{ settings: Record<string, string | number | boolean>; message: string }>('/api/admin/settings/restore-defaults', { method: 'POST' }),
  updateProfile: (payload: { name: string; phone: string }) =>
    request<{ user: AuthUser; message: string }>('/api/profile', { method: 'PUT', body: JSON.stringify(payload) }),
  changePassword: (payload: { currentPassword: string; newPassword: string; confirmPassword: string }) =>
    request<{ message: string }>('/api/profile/password', { method: 'PATCH', body: JSON.stringify(payload) }),

  // Enhanced Admin + Client Emergency Alert Management System
  listEmergencyAlerts: (params?: {
    search?: string
    clientId?: string
    followUpStatus?: string
    supervisionStatus?: string
    priority?: string
    medicine?: string
    date?: string
    unacknowledged?: boolean
    escalated?: boolean
    sort?: 'newest' | 'oldest'
    page?: number
    pageSize?: number
  }) => {
    const qs = new URLSearchParams()
    if (params?.search?.trim()) qs.set('search', params.search.trim())
    if (params?.clientId && params.clientId !== 'All') qs.set('clientId', params.clientId)
    if (params?.followUpStatus && params.followUpStatus !== 'All') qs.set('followUpStatus', params.followUpStatus)
    if (params?.supervisionStatus && params.supervisionStatus !== 'All') qs.set('supervisionStatus', params.supervisionStatus)
    if (params?.priority && params.priority !== 'All') qs.set('priority', params.priority)
    if (params?.medicine?.trim()) qs.set('medicine', params.medicine.trim())
    if (params?.date) qs.set('date', params.date)
    if (params?.unacknowledged) qs.set('unacknowledged', 'true')
    if (params?.escalated) qs.set('escalated', 'true')
    if (params?.sort) qs.set('sort', params.sort)
    if (params?.page) qs.set('page', String(params.page))
    if (params?.pageSize) qs.set('pageSize', String(params.pageSize))
    return request<{
      alerts: DetailedEmergencyAlert[]
      summary: AlertSummaryCounts
      pagination: { page: number; pageSize: number; total: number; totalPages: number }
    }>(`/api/emergency-alerts${qs.toString() ? `?${qs}` : ''}`)
  },
  getEmergencyAlert: (id: string) =>
    request<{
      alert: DetailedEmergencyAlert
      timeline: AlertFollowUpEntry[]
      escalations: Array<{ id: string; escalation_level: number; escalation_reason: string; created_at: string }>
      reassignments: Array<{ id: string; previous_client_name: string | null; new_client_name: string | null; reason: string; reassigned_by_name: string | null; created_at: string }>
      contactAttempts: AlertFollowUpEntry[]
      settings: EscalationSettings
    }>(`/api/emergency-alerts/${encodeURIComponent(id)}`),
  clientAckAlert: (id: string, notes = '') =>
    request<{ alert: DetailedEmergencyAlert; message: string }>(`/api/emergency-alerts/${encodeURIComponent(id)}/client/acknowledge`, {
      method: 'POST',
      body: JSON.stringify({ notes }),
    }),
  clientContactPatient: (id: string, payload: { outcome: string; contactStatus?: string; notes?: string }) =>
    request<{ alert: DetailedEmergencyAlert; message: string }>(`/api/emergency-alerts/${encodeURIComponent(id)}/client/contact`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  clientAddFollowUp: (id: string, payload: { attemptDetails?: string; patientResponse?: string; observations?: string; actionTaken?: string; additionalNotes?: string }) =>
    request<{ alert: DetailedEmergencyAlert; message: string }>(`/api/emergency-alerts/${encodeURIComponent(id)}/client/follow-up`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  clientUpdateStatus: (id: string, status: AlertStatus) =>
    request<{ alert: DetailedEmergencyAlert; message: string }>(`/api/emergency-alerts/${encodeURIComponent(id)}/client/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  clientResolveAlert: (id: string, payload: { reason: string; outcome: string; notes: string }) =>
    request<{ alert: DetailedEmergencyAlert; message: string }>(`/api/emergency-alerts/${encodeURIComponent(id)}/client/resolve`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  adminAckAlert: (id: string, notes = '') =>
    request<{ alert: DetailedEmergencyAlert; message: string }>(`/api/emergency-alerts/${encodeURIComponent(id)}/admin/acknowledge`, {
      method: 'POST',
      body: JSON.stringify({ notes }),
    }),
  adminAddNotes: (id: string, notes: string, supervisionStatus?: AdminSupervisionStatus) =>
    request<{ alert: DetailedEmergencyAlert; message: string }>(`/api/emergency-alerts/${encodeURIComponent(id)}/admin/notes`, {
      method: 'POST',
      body: JSON.stringify({ notes, supervisionStatus }),
    }),
  adminIntervene: (id: string, instructions: string, supervisionStatus: AdminSupervisionStatus = 'INTERVENTION_REQUIRED') =>
    request<{ alert: DetailedEmergencyAlert; message: string }>(`/api/emergency-alerts/${encodeURIComponent(id)}/admin/intervene`, {
      method: 'POST',
      body: JSON.stringify({ instructions, supervisionStatus }),
    }),
  adminEscalateAlert: (id: string, level: number, reason: string) =>
    request<{ alert: DetailedEmergencyAlert; message: string }>(`/api/emergency-alerts/${encodeURIComponent(id)}/admin/escalate`, {
      method: 'POST',
      body: JSON.stringify({ level, reason }),
    }),
  adminReassignAlert: (id: string, newClientId: string, reason: string) =>
    request<{ alert: DetailedEmergencyAlert; message: string }>(`/api/emergency-alerts/${encodeURIComponent(id)}/admin/reassign`, {
      method: 'POST',
      body: JSON.stringify({ newClientId, reason }),
    }),
  adminCloseAlert: (id: string, reason: string, notes: string) =>
    request<{ alert: DetailedEmergencyAlert; message: string }>(`/api/emergency-alerts/${encodeURIComponent(id)}/admin/close`, {
      method: 'POST',
      body: JSON.stringify({ reason, notes }),
    }),
  getEscalationSettings: () => request<{ settings: EscalationSettings }>('/api/admin/escalation-settings'),
  updateEscalationSettings: (payload: { clientAckMinutes: number; level3Minutes: number; level4Minutes: number }) =>
    request<{ settings: EscalationSettings; message: string }>('/api/admin/escalation-settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  // Contact Inquiries (public POST, admin-only management)
  submitInquiry: (payload: { name: string; email: string; message: string }) =>
    request<{ inquiry: { id: string; createdAt: string }; message: string }>('/api/inquiries', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  listInquiries: (params?: { search?: string; status?: string; sort?: 'newest' | 'oldest'; page?: number; limit?: number }) => {
    const qs = new URLSearchParams()
    if (params?.search?.trim()) qs.set('search', params.search.trim())
    if (params?.status && params.status !== 'All') qs.set('status', params.status)
    if (params?.sort) qs.set('sort', params.sort)
    if (params?.page) qs.set('page', String(params.page))
    if (params?.limit) qs.set('limit', String(params.limit))
    return request<InquiryListResponse>(`/api/inquiries${qs.toString() ? `?${qs}` : ''}`)
  },
  getInquiry: (id: string) => request<{ inquiry: Inquiry }>(`/api/inquiries/${encodeURIComponent(id)}`),
  updateInquiry: (id: string, patch: { status?: InquiryStatus; isRead?: boolean }) =>
    request<{ inquiry: Inquiry; counts: InquiryCounts }>(`/api/inquiries/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  deleteInquiry: (id: string) =>
    request<{ status: string; id: string; counts: InquiryCounts }>(`/api/inquiries/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // Caregiver Management & Optional Patient-Caregiver Assignments
  listCaregivers: (params?: { search?: string; filter?: string; sort?: string }) => {
    const qs = new URLSearchParams()
    if (params?.search?.trim()) qs.set('search', params.search.trim())
    if (params?.filter && params.filter !== 'all') qs.set('filter', params.filter)
    if (params?.sort) qs.set('sort', params.sort)
    return request<{ caregivers: CaregiverRecord[]; stats: CaregiverStats }>(`/api/caregivers${qs.toString() ? `?${qs}` : ''}`)
  },
  getCaregiver: (id: string) =>
    request<{ caregiver: CaregiverRecord; history: CaregiverAssignmentHistoryEntry[] }>(`/api/caregivers/${encodeURIComponent(id)}`),
  createCaregiver: (payload: Partial<CaregiverRecord> & { fullName: string; email: string; mobileNumber: string }) =>
    request<{ caregiver: CaregiverRecord; stats: CaregiverStats; message: string }>('/api/caregivers', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateCaregiver: (id: string, payload: Partial<CaregiverRecord>) =>
    request<{ caregiver: CaregiverRecord; stats: CaregiverStats; message: string }>(`/api/caregivers/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  updateCaregiverStatus: (id: string, status: UserStatus, confirmResolve = false) =>
    request<{ caregiver: CaregiverRecord; stats: CaregiverStats; unassignedPatientId: string | null; message: string }>(
      `/api/caregivers/${encodeURIComponent(id)}/status`,
      { method: 'PATCH', body: JSON.stringify({ status, confirmResolve }) },
    ),
  deleteCaregiver: (id: string) =>
    request<{ status: string; id: string; stats: CaregiverStats; message: string }>(`/api/caregivers/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  getPatientCaregiver: (patientId: string) =>
    request<PatientCaregiverResponse>(`/api/patients/${encodeURIComponent(patientId)}/caregiver`),
  assignPatientCaregiver: (patientId: string, payload: { caregiverRequired: boolean; caregiverId?: string | null }) =>
    request<PatientCaregiverResponse & { stats: CaregiverStats; message: string }>(
      `/api/patients/${encodeURIComponent(patientId)}/caregiver`,
      { method: 'POST', body: JSON.stringify(payload) },
    ),
  updatePatientCaregiver: (patientId: string, payload: { caregiverRequired: boolean; caregiverId?: string | null }) =>
    request<PatientCaregiverResponse & { stats: CaregiverStats; message: string }>(
      `/api/patients/${encodeURIComponent(patientId)}/caregiver`,
      { method: 'PATCH', body: JSON.stringify(payload) },
    ),
  removePatientCaregiver: (patientId: string, setRequiredFalse = false) =>
    request<PatientCaregiverResponse & { stats: CaregiverStats; message: string }>(
      `/api/patients/${encodeURIComponent(patientId)}/caregiver${setRequiredFalse ? '?setRequiredFalse=true' : ''}`,
      { method: 'DELETE' },
    ),
  clientPatientCaregiver: (patientId: string) =>
    request<PatientCaregiverResponse>(`/api/client/patients/${encodeURIComponent(patientId)}/caregiver`),
}

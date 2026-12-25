import { useCallback, useEffect, useState, type FormEvent } from 'react'
import {
  Box,
  Cpu,
  ExternalLink,
  Eye,
  FileUp,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react'
import { api, type ClientRecord, type HardwareDevice, type PatientMonitoringData, type PatientRecord } from '../../api'
import UploadMedicalReportSection from '../../components/UploadMedicalReportSection'
import { Badge, button, card, danger, Field, input, Modal, primary, select } from '../../ui'
import CustomSelect from '../../components/CustomSelect'

function fmtTime(iso?: string | null) {
  if (!iso) return '—'
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? '—'
    : d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

export default function PatientManagement({ onOpenPatient }: { onOpenPatient: (id: string) => void }) {
  const [patients, setPatients] = useState<PatientRecord[]>([])
  const [clients, setClients] = useState<ClientRecord[]>([])
  const [devices, setDevices] = useState<HardwareDevice[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [search, setSearch] = useState('')
  const [clientFilter, setClientFilter] = useState('All')
  const [statusFilter, setStatusFilter] = useState('All')
  const [modal, setModal] = useState<'create' | 'edit' | 'view' | 'upload' | 'delete' | null>(null)
  const [target, setTarget] = useState<PatientRecord | null>(null)
  const [profileData, setProfileData] = useState<PatientMonitoringData | null>(null)
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const [formError, setFormError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [pRes, cRes, dRes] = await Promise.all([api.listPatients(clientFilter), api.listClients(), api.listDevices()])
      setPatients(pRes.patients)
      setClients(cRes.clients)
      setDevices(dRes.devices)
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Unable to load patients.' })
    } finally {
      setLoading(false)
    }
  }, [clientFilter])

  useEffect(() => {
    void load()
  }, [load])

  const filtered = patients.filter((p) => {
    if (statusFilter !== 'All' && p.status !== statusFilter) return false
    const q = search.trim().toLowerCase()
    return !q || `${p.patient_name} ${p.id} ${p.client_name || ''} ${p.device_id || ''}`.toLowerCase().includes(q)
  })

  const openView = async (p: PatientRecord) => {
    setTarget(p)
    setProfileData(null)
    setModal('view')
    try {
      setProfileData(await api.patientMonitoring(p.id))
    } catch {
      setProfileData(null)
    }
  }

  const handleSave = async (e: FormEvent<HTMLFormElement>, isEdit: boolean) => {
    e.preventDefault()
    setFormError('')
    const d = new FormData(e.currentTarget)
    const payload = {
      patientName: String(d.get('patientName') || '').trim(),
      age: Number(d.get('age') || 0),
      gender: String(d.get('gender') || ''),
      assignedClientId: String(d.get('assignedClientId') || '') || null,
      contactNumber: String(d.get('contactNumber') || '').trim(),
      emergencyContact: String(d.get('emergencyContact') || '').trim(),
      medicalConditions: String(d.get('medicalConditions') || '').trim(),
      prescriptionNotes: String(d.get('prescriptionNotes') || '').trim(),
      deviceId: String(d.get('deviceId') || '').trim() || null,
      status: d.get('status') === 'Inactive' ? 'Inactive' : 'Active',
    }
    setSaving(true)
    try {
      const res = isEdit && target ? await api.updatePatient(target.id, payload) : await api.createPatient(payload)
      setModal(null)
      setNotice({ type: 'ok', text: res.message })
      await load()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save patient.')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!target) return
    setSaving(true)
    setFormError('')
    try {
      const res = await api.deletePatient(target.id)
      setModal(null)
      setNotice({ type: 'ok', text: res.message })
      await load()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Delete failed.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-bold tracking-[.12em] text-blue-700 uppercase"><ShieldCheck size={14} /> Admin Only · Patient Registry</p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-ink">Patient Management</h1>
          <p className="mt-1 text-sm text-muted">Register patients, assign them to clients, attach medical reports, and pair individual 3D hardware units.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" className={button} onClick={() => void load()}><RefreshCw size={15} /> Refresh</button>
          <button type="button" className={primary} onClick={() => { setTarget(null); setFormError(''); setModal('create') }}><Plus size={16} /> Add Patient</button>
        </div>
      </div>

      <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900">
        <strong>Medical Governance Notice:</strong> MediMate does not diagnose patients or invent dosages. Administrators must enter and verify prescriptions against clinician-approved documentation.
      </div>

      {notice && (
        <p role="status" className={`rounded-lg border px-4 py-2.5 text-sm font-semibold ${notice.type === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-red-200 bg-red-50 text-red-800'}`}>
          {notice.text}
        </p>
      )}

      <section className={`${card} overflow-hidden`}>
        <div className="flex flex-wrap items-center gap-3 border-b border-line p-4">
          <label className="relative min-w-[220px] flex-1">
            <Search size={16} className="pointer-events-none absolute top-3 left-3 text-muted" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Enter your patient name" className={`${input} pl-9`} />
          </label>
          <CustomSelect value={clientFilter} onChange={(e) => setClientFilter(e.target.value)} className={select} aria-label="Filter by client">
            <option value="All">All clients</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.client_name} ({c.id})</option>)}
          </CustomSelect>
          <CustomSelect value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={select} aria-label="Filter by status">
            <option value="All">All statuses</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </CustomSelect>
        </div>

        <div className="overflow-x-auto">
          {loading ? (
            <div className="flex items-center justify-center gap-2 p-8 text-sm text-muted"><Loader2 size={16} className="animate-spin text-brand" /> Loading patients…</div>
          ) : filtered.length === 0 ? (
            <div className="p-10 text-center">
              <Users size={28} className="mx-auto mb-2 text-muted" />
              <p className="text-sm font-semibold">No patients found</p>
              <p className="mt-1 text-xs text-muted">Click "Add Patient" to create a patient profile and pair a MediMate hardware unit.</p>
            </div>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-muted uppercase">
                <tr>
                  <th className="px-4 py-3">Patient</th>
                  <th className="px-4 py-3">Assigned Client</th>
                  <th className="px-4 py-3">Hardware Unit</th>
                  <th className="px-4 py-3">Meds / Reports</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((p) => {
                  const mc = p.medicineCount ?? 0
                  const rc = p.reportCount ?? 0
                  return (
                    <tr key={p.id} className="border-t border-line transition hover:bg-slate-50/60">
                      <td className="px-4 py-3">
                        <button type="button" onClick={() => void openView(p)} className="text-left font-bold text-ink hover:text-brand">{p.patient_name}</button>
                        <p className="whitespace-nowrap font-mono text-xs text-muted">{p.id} · {p.age}y {p.gender}</p>
                      </td>
                      <td className="px-4 py-3 text-sm">{p.client_name || <span className="text-muted">Unassigned</span>}</td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {p.device_id ? (
                          <span className="inline-flex items-center gap-1.5 rounded-md bg-blue-50 px-2 py-1 font-mono text-xs font-bold text-blue-800"><Cpu size={13} />{p.device_id}</span>
                        ) : <span className="text-xs text-muted">No device</span>}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-muted">
                        {mc} {mc === 1 ? 'med' : 'meds'} · {rc} {rc === 1 ? 'report' : 'reports'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3"><Badge text={p.status} /></td>
                      <td className="px-4 py-3">
                        <div className="flex flex-nowrap items-center justify-end gap-1.5">
                          <button type="button" className={`${primary} min-h-8 whitespace-nowrap px-3 text-xs`} onClick={() => onOpenPatient(p.id)}><Box size={13} /> 3D Monitor</button>
                          <button type="button" className={`${button} min-h-8 px-2`} title="View patient profile" aria-label="View patient" onClick={() => void openView(p)}><Eye size={14} /></button>
                          <button type="button" className={`${button} min-h-8 px-2`} title="Upload medical report" aria-label="Upload report" onClick={() => { setTarget(p); setFormError(''); setModal('upload') }}><FileUp size={14} /></button>
                          <button type="button" className={`${button} min-h-8 px-2`} title="Edit patient" aria-label="Edit patient" onClick={() => { setTarget(p); setFormError(''); setModal('edit') }}><Pencil size={14} /></button>
                          <button type="button" className={`${button} min-h-8 px-2 hover:bg-red-50`} title="Delete or archive patient" aria-label="Delete patient" onClick={() => { setTarget(p); setFormError(''); setModal('delete') }}><Trash2 size={14} className="text-red-600" /></button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* View Patient Detailed Profile (6 organized sections) */}
      {modal === 'view' && target && (
        <Modal title={`Patient Profile · ${target.patient_name} (${target.id})`} wide onClose={() => setModal(null)}>
          {!profileData ? (
            <div className="flex items-center justify-center gap-2 p-8 text-sm text-muted"><Loader2 size={16} className="animate-spin text-brand" /> Loading complete patient profile…</div>
          ) : (
            <div className="space-y-4 text-xs">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {/* 1. Personal Information */}
                <div className="rounded-xl border border-line bg-slate-50/70 p-3.5">
                  <p className="font-bold tracking-wider text-muted uppercase">1. Personal Information</p>
                  <p className="mt-1.5 text-sm font-bold text-ink">{profileData.patient.patient_name}</p>
                  <p className="text-muted">Age / Gender: <strong className="text-ink">{profileData.patient.age}y {profileData.patient.gender || '—'}</strong></p>
                  <p className="text-muted">Phone: <strong className="text-ink">{profileData.patient.contact_number || '—'}</strong></p>
                  <p className="text-muted">Emergency: <strong className="text-red-700">{profileData.patient.emergency_contact || '—'}</strong></p>
                  <div className="mt-1.5"><Badge text={profileData.patient.status} /></div>
                </div>

                {/* 2. Assigned Client */}
                <div className="rounded-xl border border-line bg-slate-50/70 p-3.5">
                  <p className="font-bold tracking-wider text-muted uppercase">2. Assigned Client</p>
                  <p className="mt-1.5 text-sm font-bold text-ink">{profileData.patient.client_name || 'Unassigned'}</p>
                  <p className="text-muted">Client ID: <span className="font-mono">{profileData.patient.assigned_client_id || '—'}</span></p>
                  <p className="text-muted">Phone: {profileData.patient.client_phone || '—'}</p>
                  <p className="mt-1.5 text-muted">Conditions: <strong className="text-ink">{profileData.patient.medical_conditions || 'None noted'}</strong></p>
                </div>

                {/* 5. Hardware Information */}
                <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-3.5">
                  <p className="font-bold tracking-wider text-muted uppercase">5. Hardware Information</p>
                  <p className="mt-1.5 font-mono text-sm font-bold text-blue-800">{profileData.patient.device_id || 'No device paired'}</p>
                  <p className="text-muted">Status: {profileData.patient.hardware_status || 'Idle'}</p>
                  <p className="text-muted">Connection: {profileData.patient.connection_status || 'Offline'}</p>
                  <button type="button" onClick={() => { setModal(null); onOpenPatient(profileData.patient.id) }} className={`${primary} mt-2 min-h-8 w-full px-3 text-xs`}>
                    <Box size={13} /> Open 3D Monitor
                  </button>
                </div>
              </div>

              {/* 3. Medical Reports */}
              <div className="rounded-xl border border-line p-3.5">
                <div className="mb-2 flex items-center justify-between">
                  <p className="font-bold tracking-wider text-muted uppercase">3. Medical Reports ({profileData.reports.length})</p>
                  <button type="button" className={`${button} min-h-7 px-2.5 text-[11px]`} onClick={() => setModal('upload')}><FileUp size={12} /> Upload Report</button>
                </div>
                {profileData.reports.length === 0 ? (
                  <p className="text-muted">No medical reports uploaded yet.</p>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {profileData.reports.map((r) => (
                      <div key={r.id} className="flex items-center justify-between gap-2 rounded-lg border border-line bg-slate-50 px-3 py-2">
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-ink">{r.original_name}</p>
                          <p className="text-[11px] text-muted">Ref: {r.prescription_reference || '—'} · <Badge text={r.verification_status} /></p>
                        </div>
                        <a href={`/api/medical-reports/${encodeURIComponent(r.id)}/file`} target="_blank" rel="noreferrer" className="grid size-8 shrink-0 place-items-center rounded-lg border border-line bg-white text-brand hover:bg-blue-50" title="Open report file">
                          <ExternalLink size={13} />
                        </a>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* 4. Assigned Medicines */}
              <div className="rounded-xl border border-line p-3.5">
                <p className="mb-2 font-bold tracking-wider text-muted uppercase">4. Assigned Medicines ({profileData.medicines.length})</p>
                {profileData.medicines.length === 0 ? (
                  <p className="text-muted">No verified medicines assigned yet.</p>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {profileData.medicines.map((m) => (
                      <div key={m.id} className="flex items-center justify-between rounded-lg border border-line bg-slate-50 px-3 py-2">
                        <div>
                          <p className="font-semibold text-ink">{m.medicine_name} <span className="font-normal text-muted">{m.strength}</span></p>
                          <p className="text-[11px] text-muted">{m.prescribed_dosage} · Slot {m.compartment} · Ref: {m.prescription_reference} · Stock: {m.stock_quantity}</p>
                        </div>
                        <Badge text={m.status} />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* 6. Medicine Collection History */}
              <div className="rounded-xl border border-line p-3.5">
                <p className="mb-2 font-bold tracking-wider text-muted uppercase">6. Medicine Collection History ({profileData.history.length})</p>
                {profileData.history.length === 0 ? (
                  <p className="text-muted">No dispensing history recorded yet.</p>
                ) : (
                  <div className="max-h-48 overflow-y-auto rounded-lg border border-line">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-slate-50 text-muted uppercase">
                        <tr><th className="px-3 py-2">Date</th><th className="px-3 py-2">Medicine</th><th className="px-3 py-2">Scheduled</th><th className="px-3 py-2">Collected</th><th className="px-3 py-2">Status</th></tr>
                      </thead>
                      <tbody>
                        {profileData.history.slice(0, 12).map((h) => (
                          <tr key={h.id} className="border-t border-line">
                            <td className="whitespace-nowrap px-3 py-1.5">{h.scheduled_date}</td>
                            <td className="px-3 py-1.5 font-semibold">{h.medicine_name}</td>
                            <td className="px-3 py-1.5 font-mono">{h.scheduled_time}</td>
                            <td className="whitespace-nowrap px-3 py-1.5 text-muted">{fmtTime(h.actual_collection_time)}</td>
                            <td className="px-3 py-1.5"><Badge text={h.collection_status} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </Modal>
      )}

      {/* Create / Edit Patient Modal */}
      {(modal === 'create' || (modal === 'edit' && target)) && (
        <Modal title={modal === 'edit' && target ? `Edit Patient · ${target.id}` : 'Register New Patient'} wide onClose={() => setModal(null)}>
          <form className="space-y-4" onSubmit={(e) => void handleSave(e, modal === 'edit')}>
            <div>
              <p className="mb-2 text-xs font-bold tracking-wider text-muted uppercase">Patient Information</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field title="Patient Name"><input required name="patientName" defaultValue={target?.patient_name ?? ''} className={input} placeholder="Enter your patient name" /></Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field title="Age"><input required type="number" min={0} max={130} name="age" defaultValue={target?.age ?? ''} className={input} placeholder="Enter your age" /></Field>
                  <Field title="Gender"><CustomSelect name="gender" defaultValue={target?.gender ?? ''} className={input}><option value="">Select</option><option value="Female">Female</option><option value="Male">Male</option><option value="Other">Other</option></CustomSelect></Field>
                </div>
                <Field title="Contact Number"><input name="contactNumber" defaultValue={target?.contact_number ?? ''} className={input} placeholder="Enter your contact number" /></Field>
                <Field title="Emergency Contact"><input name="emergencyContact" defaultValue={target?.emergency_contact ?? ''} className={input} placeholder="Enter your emergency contact" /></Field>
              </div>
            </div>

            <div className="border-t border-line pt-3">
              <p className="mb-2 text-xs font-bold tracking-wider text-muted uppercase">Client &amp; Hardware Assignment</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field title="Assigned Client">
                  <CustomSelect name="assignedClientId" defaultValue={target?.assigned_client_id ?? ''} className={input}>
                    <option value="">Unassigned</option>
                    {clients.map((c) => <option key={c.id} value={c.id}>{c.client_name} ({c.id})</option>)}
                  </CustomSelect>
                </Field>
                <Field title="Hardware Device ID (existing or new ID)">
                  <input list="mm-devices" name="deviceId" defaultValue={target?.device_id ?? ''} className={input} placeholder="Enter your device ID" />
                  <datalist id="mm-devices">
                    {devices.map((d) => (
                      <option key={d.device_id} value={d.device_id}>
                        {d.device_name}{d.patient_id ? ` (Assigned: ${d.patient_name || d.patient_id})` : ' (Available)'}
                      </option>
                    ))}
                  </datalist>
                </Field>
                <Field title="Medical Conditions (summary)"><input name="medicalConditions" defaultValue={target?.medical_conditions ?? ''} className={input} placeholder="Enter your medical condition" /></Field>
                <Field title="Patient Status"><CustomSelect name="status" defaultValue={target?.status ?? 'Active'} className={input}><option value="Active">Active</option><option value="Inactive">Inactive</option></CustomSelect></Field>
              </div>
            </div>

            <div className="border-t border-line pt-3">
              <Field title="Authorized Prescription Details / Clinician Notes">
                <textarea name="prescriptionNotes" rows={2} defaultValue={target?.prescription_notes ?? ''} className={`${input} py-2`} placeholder="Enter your prescription details" />
              </Field>
            </div>

            {formError && <p role="alert" className="text-xs font-semibold text-red-700">{formError}</p>}
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" className={button} onClick={() => setModal(null)}>Cancel</button>
              <button type="submit" className={primary} disabled={saving}>{saving ? 'Saving…' : 'Save Patient'}</button>
            </div>
          </form>
        </Modal>
      )}

      {modal === 'upload' && target && (
        <Modal title={`Upload Medical Report · ${target.patient_name}`} wide onClose={() => setModal(null)}>
          <UploadMedicalReportSection
            compact
            fixedPatientId={target.id}
            fixedPatientName={target.patient_name}
            onCancel={() => setModal(null)}
            onUploaded={async (msg) => {
              setNotice({ type: 'ok', text: msg })
              await load()
            }}
          />
        </Modal>
      )}

      {modal === 'delete' && target && (
        <Modal title="Delete / Archive Patient" onClose={() => setModal(null)}>
          <div className="space-y-3 text-sm text-muted">
            <p>You are about to remove <strong className="text-ink">{target.patient_name}</strong> ({target.id}).</p>
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-900">
              Unresolved emergency alerts block deletion. If historical dispensing/collection records exist, the patient will be <strong>archived (Inactive)</strong>, schedules paused, and the hardware device unassigned so audit history is preserved.
            </div>
          </div>
          {formError && <p role="alert" className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">{formError}</p>}
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className={button} onClick={() => setModal(null)}>Cancel</button>
            <button type="button" className={danger} onClick={() => void handleDelete()} disabled={saving}>
              {saving ? 'Processing…' : 'Confirm Removal'}
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}

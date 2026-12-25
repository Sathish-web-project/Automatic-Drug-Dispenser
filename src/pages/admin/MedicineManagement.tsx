import { useCallback, useEffect, useState, type FormEvent } from 'react'
import {
  Eye,
  FileText,
  Loader2,
  Pencil,
  Pill,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react'
import {
  api,
  type MedicalReport,
  type MedicineRecord,
  type PatientRecord,
  type ScheduleRecord,
} from '../../api'
import { Badge, button, card, danger, Field, input, Modal, primary, select } from '../../ui'
import CustomSelect from '../../components/CustomSelect'

export default function MedicineManagement() {
  const [medicines, setMedicines] = useState<MedicineRecord[]>([])
  const [patients, setPatients] = useState<PatientRecord[]>([])
  const [reports, setReports] = useState<MedicalReport[]>([])
  const [schedules, setSchedules] = useState<ScheduleRecord[]>([])
  const [loading, setLoading] = useState(true)

  const [search, setSearch] = useState('')
  const [patientFilter, setPatientFilter] = useState('All')
  const [statusFilter, setStatusFilter] = useState('All')

  const [modal, setModal] = useState<'create' | 'edit' | 'view' | 'delete' | null>(null)
  const [target, setTarget] = useState<MedicineRecord | null>(null)
  const [pickedPatientId, setPickedPatientId] = useState('')
  const [rxRefInput, setRxRefInput] = useState('')
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const [formError, setFormError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [mRes, pRes, rRes, sRes] = await Promise.all([
        api.listMedicines(),
        api.listPatients(),
        api.listReports(),
        api.listSchedules(),
      ])
      setMedicines(mRes.medicines)
      setPatients(pRes.patients)
      setReports(rRes.reports)
      setSchedules(sRes.schedules)
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Unable to load medicines.' })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const filtered = medicines.filter((m) => {
    if (patientFilter !== 'All' && m.patient_id !== patientFilter) return false
    if (statusFilter !== 'All' && m.status !== statusFilter) return false
    const q = search.trim().toLowerCase()
    return !q || `${m.medicine_name} ${m.strength} ${m.patient_name || ''} ${m.patient_id} ${m.prescription_reference}`.toLowerCase().includes(q)
  })

  const openCreate = () => {
    setTarget(null)
    setPickedPatientId(patients[0]?.id || '')
    setRxRefInput('')
    setFormError('')
    setModal('create')
  }

  const openEdit = (m: MedicineRecord) => {
    setTarget(m)
    setPickedPatientId(m.patient_id)
    setRxRefInput(m.prescription_reference)
    setFormError('')
    setModal('edit')
  }

  const handleSave = async (e: FormEvent<HTMLFormElement>, isEdit: boolean) => {
    e.preventDefault()
    setFormError('')
    const d = new FormData(e.currentTarget)
    const stock = Number(d.get('stockQuantity'))
    if (!Number.isFinite(stock) || stock < 0 || !Number.isInteger(stock)) {
      return setFormError('Stock quantity must be a whole number of 0 or greater.')
    }
    const payload = {
      patientId: isEdit && target ? target.patient_id : pickedPatientId,
      medicineName: String(d.get('medicineName') || '').trim(),
      strength: String(d.get('strength') || '').trim(),
      prescribedDosage: String(d.get('prescribedDosage') || '').trim(),
      compartment: String(d.get('compartment') || 'A1').trim().toUpperCase(),
      instructions: String(d.get('instructions') || '').trim(),
      prescriptionReference: rxRefInput.trim(),
      stockQuantity: stock,
      status: String(d.get('status') || 'Active'),
      verifiedByAdmin: d.get('verifiedByAdmin') === 'on',
    }
    if (!payload.patientId) return setFormError('Please select a patient.')
    if (!payload.prescriptionReference) return setFormError('Authorized prescription reference is required.')
    if (!isEdit && !payload.verifiedByAdmin) {
      return setFormError('Please confirm that this medicine matches an authorized prescription.')
    }
    setSaving(true)
    try {
      const res = isEdit && target ? await api.updateMedicine(target.id, payload) : await api.createMedicine(payload)
      setModal(null)
      setNotice({ type: 'ok', text: res.message })
      await load()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save medicine.')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!target) return
    setSaving(true)
    setFormError('')
    try {
      const res = await api.deleteMedicine(target.id)
      setModal(null)
      setNotice({ type: 'ok', text: res.message })
      await load()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to remove medicine.')
    } finally {
      setSaving(false)
    }
  }

  const selectedPatient = patients.find((p) => p.id === pickedPatientId)
  const patientReports = reports.filter((r) => r.patient_id === pickedPatientId)
  const linkedSchedulesFor = (medId: string) => schedules.filter((s) => s.medicine_id === medId)

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-bold tracking-[.12em] text-blue-700 uppercase"><ShieldCheck size={14} /> Admin Only · Authorized Prescriptions</p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-ink">Medicine Management</h1>
          <p className="mt-1 text-sm text-muted">Assign prescription-verified medicines to specific patients and dispenser compartments. Every change is audited.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" className={button} onClick={() => void load()}><RefreshCw size={15} /> Refresh</button>
          <button type="button" className={primary} onClick={openCreate}><Plus size={16} /> Add Medicine</button>
        </div>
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
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Enter your medicine name" className={`${input} pl-9`} />
          </label>
          <CustomSelect value={patientFilter} onChange={(e) => setPatientFilter(e.target.value)} className={select} aria-label="Filter by patient">
            <option value="All">All patients</option>
            {patients.map((p) => <option key={p.id} value={p.id}>{p.patient_name} ({p.id})</option>)}
          </CustomSelect>
          <CustomSelect value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={select} aria-label="Filter by status">
            <option value="All">All statuses</option>
            <option value="Active">Active</option>
            <option value="Paused">Paused</option>
            <option value="Discontinued">Discontinued</option>
          </CustomSelect>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 p-8 text-sm text-muted"><Loader2 size={16} className="animate-spin text-brand" /> Loading medicines…</div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center">
            <Pill size={28} className="mx-auto mb-2 text-muted" />
            <p className="text-sm font-semibold">No medicines match your current filter</p>
            <p className="mt-1 text-xs text-muted">Click "Add Medicine" to register a prescription-verified medication.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-muted uppercase">
                <tr>
                  <th className="px-4 py-3">Medicine</th>
                  <th className="px-4 py-3">Patient</th>
                  <th className="px-4 py-3">Dosage / Slot</th>
                  <th className="whitespace-nowrap px-4 py-3">Prescription Ref</th>
                  <th className="px-4 py-3">Stock</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((m) => (
                  <tr key={m.id} className="border-t border-line transition hover:bg-slate-50/60">
                    <td className="px-4 py-3">
                      <button type="button" onClick={() => { setTarget(m); setModal('view') }} className="text-left font-semibold text-ink hover:text-brand">
                        {m.medicine_name} {m.strength && <span className="font-normal text-muted">{m.strength}</span>}
                      </button>
                      {m.instructions ? <p className="line-clamp-1 text-xs text-muted">{m.instructions}</p> : null}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span className="font-medium text-ink">{m.patient_name}</span>
                      <span className="ml-1.5 font-mono text-xs text-muted">{m.patient_id}</span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs font-semibold">{m.prescribed_dosage} · Slot {m.compartment}</td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-blue-800">{m.prescription_reference}</td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span className={`font-bold ${m.stock_quantity <= 5 ? 'text-red-700' : 'text-ink'}`}>{m.stock_quantity}</span>
                      {m.stock_quantity <= 5 && <span className="ml-1.5 rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-bold text-red-700">Low</span>}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3"><Badge text={m.status} /></td>
                    <td className="px-4 py-3">
                      <div className="flex flex-nowrap items-center justify-end gap-1.5">
                        <button type="button" className={`${button} min-h-8 px-2`} title="View medicine details" aria-label="View medicine" onClick={() => { setTarget(m); setModal('view') }}><Eye size={14} /></button>
                        <button type="button" className={`${button} min-h-8 px-2`} title="Edit medicine" aria-label="Edit medicine" onClick={() => openEdit(m)}><Pencil size={14} /></button>
                        <button type="button" className={`${button} min-h-8 px-2 hover:bg-red-50`} title="Delete or discontinue medicine" aria-label="Delete medicine" onClick={() => { setTarget(m); setFormError(''); setModal('delete') }}><Trash2 size={14} className="text-red-600" /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* View Medicine Details Modal */}
      {modal === 'view' && target && (
        <Modal title={`Medicine Details · ${target.medicine_name}`} onClose={() => setModal(null)}>
          <div className="space-y-4 text-xs">
            <div className="grid gap-3 rounded-xl border border-line bg-slate-50/70 p-4 sm:grid-cols-2">
              <div>
                <p className="font-bold tracking-wider text-muted uppercase">Medicine</p>
                <p className="mt-1 text-sm font-bold text-ink">{target.medicine_name} {target.strength}</p>
                <p className="mt-1 text-muted">Dosage: <strong className="text-ink">{target.prescribed_dosage}</strong></p>
                <p className="text-muted">Compartment: <strong className="text-ink">Slot {target.compartment}</strong></p>
                <p className="text-muted">Stock Available: <strong className={target.stock_quantity <= 5 ? 'text-red-700' : 'text-ink'}>{target.stock_quantity}</strong></p>
              </div>
              <div>
                <p className="font-bold tracking-wider text-muted uppercase">Patient &amp; Prescription</p>
                <p className="mt-1 text-sm font-bold text-ink">{target.patient_name} ({target.patient_id})</p>
                <p className="mt-1 text-muted">Prescription Ref: <strong className="font-mono text-blue-800">{target.prescription_reference}</strong></p>
                <div className="mt-1.5"><Badge text={target.status} /></div>
              </div>
            </div>
            <div className="rounded-xl border border-line p-3.5">
              <p className="font-bold tracking-wider text-muted uppercase">Administration Instructions</p>
              <p className="mt-1 text-sm text-ink">{target.instructions || 'No additional clinician instructions recorded.'}</p>
            </div>
            <div className="rounded-xl border border-line p-3.5">
              <p className="mb-2 font-bold tracking-wider text-muted uppercase">Associated Schedules ({linkedSchedulesFor(target.id).length})</p>
              {linkedSchedulesFor(target.id).length === 0 ? (
                <p className="text-muted">No schedules linked to this medicine yet.</p>
              ) : (
                <div className="space-y-1.5">
                  {linkedSchedulesFor(target.id).map((s) => (
                    <div key={s.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                      <span><strong className="font-mono text-brand">{s.scheduled_time}</strong> · {s.schedule_days} ({s.start_date} → {s.end_date || 'Ongoing'})</span>
                      <Badge text={s.status} />
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" className={button} onClick={() => setModal(null)}>Close</button>
              <button type="button" className={primary} onClick={() => openEdit(target)}><Pencil size={14} /> Edit Medicine</button>
            </div>
          </div>
        </Modal>
      )}

      {/* Create / Edit Medicine Modal */}
      {(modal === 'create' || (modal === 'edit' && target)) && (
        <Modal title={modal === 'edit' && target ? `Edit ${target.medicine_name}` : 'Add Verified Medicine'} wide onClose={() => setModal(null)}>
          <form className="grid gap-3.5 sm:grid-cols-2" onSubmit={(e) => void handleSave(e, modal === 'edit')}>
            <Field title="Patient">
              <CustomSelect
                required
                name="patientId"
                disabled={modal === 'edit'}
                value={pickedPatientId}
                onChange={(e) => setPickedPatientId(e.target.value)}
                className={input}
              >
                <option value="">Select patient…</option>
                {patients.map((p) => <option key={p.id} value={p.id}>{p.patient_name} ({p.id})</option>)}
              </CustomSelect>
            </Field>
            <Field title="Medicine Name"><input required name="medicineName" defaultValue={target?.medicine_name ?? ''} className={input} placeholder="Enter your medicine name" /></Field>

            {selectedPatient && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-100 bg-blue-50/50 px-3.5 py-2 text-xs sm:col-span-2">
                <span>
                  <strong className="text-ink">{selectedPatient.patient_name}</strong> ({selectedPatient.id}) · {selectedPatient.age}y {selectedPatient.gender} · Client: <strong>{selectedPatient.client_name || 'Unassigned'}</strong>
                </span>
                <span className="font-mono text-blue-800">{selectedPatient.device_id || 'No device paired'}</span>
              </div>
            )}

            <Field title="Medicine Strength"><input name="strength" defaultValue={target?.strength ?? ''} className={input} placeholder="Enter your medicine strength" /></Field>
            <Field title="Prescribed Dosage"><input required name="prescribedDosage" defaultValue={target?.prescribed_dosage ?? ''} className={input} placeholder="Enter your prescribed dosage" /></Field>
            <Field title="Dispensing Slot"><input required name="compartment" defaultValue={target?.compartment ?? 'A1'} className={input} placeholder="Enter your dispensing slot" /></Field>
            <Field title="Stock Quantity"><input required type="number" min={0} step={1} name="stockQuantity" defaultValue={target?.stock_quantity ?? 30} className={input} placeholder="Enter your stock quantity" /></Field>

            <div className="sm:col-span-2">
              <Field title="Authorized Prescription Reference">
                <input
                  required
                  list="mm-rx-refs"
                  name="prescriptionReference"
                  value={rxRefInput}
                  onChange={(e) => setRxRefInput(e.target.value)}
                  className={input}
                  placeholder="Enter your prescription reference"
                />
                <datalist id="mm-rx-refs">
                  {patientReports.map((r) => (
                    r.prescription_reference ? <option key={r.id} value={r.prescription_reference}>{r.original_name}</option> : null
                  ))}
                </datalist>
              </Field>
              {patientReports.length > 0 && (
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <span className="flex items-center gap-1 text-[11px] font-semibold text-muted"><FileText size={12} /> From patient reports:</span>
                  {patientReports.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setRxRefInput(r.prescription_reference || r.id)}
                      className="rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-blue-800 hover:bg-blue-100"
                    >
                      {r.prescription_reference || r.id}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <Field title="Status">
              <CustomSelect name="status" defaultValue={target?.status ?? 'Active'} className={input}>
                <option value="Active">Active</option>
                <option value="Paused">Paused</option>
                <option value="Discontinued">Discontinued</option>
              </CustomSelect>
            </Field>
            <div className="flex items-end">
              {modal === 'edit' && target && (target.active_schedules ?? 0) > 0 && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-900">
                  {target.active_schedules} active schedule(s) linked — review schedules after saving.
                </p>
              )}
            </div>

            <div className="sm:col-span-2">
              <Field title="Administration Instructions">
                <textarea name="instructions" rows={2} defaultValue={target?.instructions ?? ''} className={`${input} py-2`} placeholder="Enter your administration instructions" />
              </Field>
            </div>

            {modal === 'create' && (
              <label className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs font-semibold text-blue-900 sm:col-span-2">
                <input required type="checkbox" name="verifiedByAdmin" className="mt-0.5" />
                <span>I confirm this medicine, dosage, and instruction have been verified against an authorized prescription or clinician-approved plan.</span>
              </label>
            )}

            {formError && <p role="alert" className="text-xs font-semibold text-red-700 sm:col-span-2">{formError}</p>}
            <div className="flex justify-end gap-2 sm:col-span-2">
              <button type="button" className={button} onClick={() => setModal(null)}>Cancel</button>
              <button type="submit" className={primary} disabled={saving}>{saving ? 'Saving…' : 'Save Medicine'}</button>
            </div>
          </form>
        </Modal>
      )}

      {/* Delete / Discontinue Confirmation Modal */}
      {modal === 'delete' && target && (
        <Modal title="Delete / Discontinue Medicine" onClose={() => setModal(null)}>
          <div className="space-y-3 text-sm text-muted">
            <p>You are about to remove <strong className="text-ink">{target.medicine_name} {target.strength}</strong> for <strong>{target.patient_name}</strong>.</p>
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-900">
              Active dispensing cycles block deletion. If schedules ({linkedSchedulesFor(target.id).length}) or historical collection records depend on this medicine, it will be safely marked <strong>Discontinued</strong> and linked active schedules will be paused to preserve audit history.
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

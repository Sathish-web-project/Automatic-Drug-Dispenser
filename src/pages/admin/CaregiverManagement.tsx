import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  HeartHandshake,
  Link2,
  Loader2,
  Mail,
  Pencil,
  Phone,
  Plus,
  Power,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  UserCheck,
  UserMinus,
  Users,
  UserX,
  X,
} from 'lucide-react'
import {
  api,
  type CaregiverAssignmentHistoryEntry,
  type CaregiverRecord,
  type CaregiverStats,
  type PatientRecord,
} from '../../api'
import CustomSelect from '../../components/CustomSelect'
import CustomDatePicker from '../../components/common/CustomDatePicker'
import { Badge, button, card, danger, Field, input, Modal, primary } from '../../ui'

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'CG'
}

function fmtDate(iso?: string | null) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  })
}

function CaregiverAvatar({ name, image, size = 'md' }: { name: string; image?: string; size?: 'sm' | 'md' | 'lg' }) {
  const dim = size === 'lg' ? 'size-16 text-lg' : size === 'sm' ? 'size-8 text-xs' : 'size-10 text-xs'
  if (image) {
    return <img src={image} alt={name} className={`${dim} shrink-0 rounded-full border border-line object-cover`} />
  }
  return (
    <span className={`grid ${dim} shrink-0 place-items-center rounded-full bg-blue-100 font-bold text-blue-800`}>
      {initials(name)}
    </span>
  )
}

export default function CaregiverManagement({
  refreshToken = 0,
  onOpenPatient,
}: {
  refreshToken?: number
  onOpenPatient: (patientId: string) => void
}) {
  const [caregivers, setCaregivers] = useState<CaregiverRecord[]>([])
  const [patients, setPatients] = useState<PatientRecord[]>([])
  const [stats, setStats] = useState<CaregiverStats>({
    totalCaregivers: 0,
    activeCaregivers: 0,
    assignedCaregivers: 0,
    availableCaregivers: 0,
    patientsRequiringCaregivers: 0,
    patientsWithoutCaregivers: 0,
    awaitingAssignment: 0,
  })

  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [sort, setSort] = useState('newest')

  const [modal, setModal] = useState<'create' | 'edit' | 'view' | 'assign' | 'deactivate' | 'delete' | null>(null)
  const [target, setTarget] = useState<CaregiverRecord | null>(null)
  const [history, setHistory] = useState<CaregiverAssignmentHistoryEntry[]>([])
  const [photoPreview, setPhotoPreview] = useState('')
  const [selectedPatientId, setSelectedPatientId] = useState('')
  const [patientSearch, setPatientSearch] = useState('')
  const [formError, setFormError] = useState('')
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 220)
    return () => clearTimeout(t)
  }, [search])

  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(null), 5000)
    return () => clearTimeout(t)
  }, [notice])

  const load = useCallback(
    async (showSpin = false) => {
      if (showSpin) setRefreshing(true)
      try {
        const [cgRes, ptRes] = await Promise.all([
          api.listCaregivers({ search: debouncedSearch, filter, sort }),
          api.listPatients(),
        ])
        setCaregivers(cgRes.caregivers)
        setStats(cgRes.stats)
        setPatients(ptRes.patients)
      } catch (err) {
        setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Unable to load caregivers.' })
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [debouncedSearch, filter, sort],
  )

  useEffect(() => {
    void load()
  }, [load, refreshToken])

  const openCreate = () => {
    setTarget(null)
    setPhotoPreview('')
    setFormError('')
    setModal('create')
  }

  const openEdit = (cg: CaregiverRecord) => {
    setTarget(cg)
    setPhotoPreview(cg.profileImage || '')
    setFormError('')
    setModal('edit')
  }

  const openView = async (cg: CaregiverRecord) => {
    setTarget(cg)
    setHistory([])
    setModal('view')
    try {
      const detail = await api.getCaregiver(cg.id)
      setTarget(detail.caregiver)
      setHistory(detail.history)
    } catch {
      // keep initial row
    }
  }

  const openAssign = (cg: CaregiverRecord) => {
    setTarget(cg)
    setSelectedPatientId(cg.assignedPatientId || '')
    setPatientSearch('')
    setFormError('')
    setModal('assign')
  }

  const handlePhotoChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setFormError('Profile photograph must be PNG, JPEG, or WebP.')
      return
    }
    if (file.size > 2 * 1024 * 1024) {
      setFormError('Profile photograph must be smaller than 2 MB.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setFormError('')
        setPhotoPreview(reader.result)
      }
    }
    reader.readAsDataURL(file)
  }

  const handleSaveCaregiver = async (e: FormEvent<HTMLFormElement>, isEdit: boolean) => {
    e.preventDefault()
    setFormError('')
    const d = new FormData(e.currentTarget)
    const fullName = String(d.get('fullName') || '').trim()
    const email = String(d.get('email') || '').trim().toLowerCase()
    const mobileNumber = String(d.get('mobileNumber') || '').trim()
    if (fullName.length < 2) return setFormError('Please enter the caregiver full name.')
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setFormError('Please enter a valid email address.')
    if (!/^[+\d\s()-]{7,20}$/.test(mobileNumber)) return setFormError('Please enter a valid mobile number.')

    const payload = {
      fullName,
      email,
      mobileNumber,
      gender: String(d.get('gender') || '').trim(),
      dateOfBirth: String(d.get('dateOfBirth') || '').trim(),
      address: String(d.get('address') || '').trim(),
      qualification: String(d.get('qualification') || '').trim(),
      experience: String(d.get('experience') || '').trim(),
      specialization: String(d.get('specialization') || '').trim(),
      emergencyContact: String(d.get('emergencyContact') || '').trim(),
      profileImage: photoPreview,
      status: (d.get('status') === 'Inactive' ? 'Inactive' : 'Active') as 'Active' | 'Inactive',
    }

    setSaving(true)
    try {
      const res = isEdit && target ? await api.updateCaregiver(target.id, payload) : await api.createCaregiver(payload)
      setModal(null)
      setNotice({ type: 'ok', text: res.message })
      await load()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save caregiver.')
    } finally {
      setSaving(false)
    }
  }

  const handleAssignSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!target) return
    if (!selectedPatientId) return setFormError('Please select a patient to assign.')
    setSaving(true)
    setFormError('')
    try {
      const res = await api.assignPatientCaregiver(selectedPatientId, {
        caregiverRequired: true,
        caregiverId: target.id,
      })
      setModal(null)
      setNotice({ type: 'ok', text: res.message })
      await load()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to assign caregiver.')
    } finally {
      setSaving(false)
    }
  }

  const handleRemoveAssignment = async (cg: CaregiverRecord) => {
    if (!cg.assignedPatientId) return
    setSaving(true)
    try {
      const res = await api.removePatientCaregiver(cg.assignedPatientId, false)
      setNotice({ type: 'ok', text: `${res.message} Patient is now Awaiting Assignment.` })
      if (modal === 'view') setModal(null)
      await load()
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to remove assignment.' })
    } finally {
      setSaving(false)
    }
  }

  const handleToggleStatus = async (cg: CaregiverRecord, confirmResolve = false) => {
    const nextStatus = cg.status === 'Active' ? 'Inactive' : 'Active'
    setSaving(true)
    setFormError('')
    try {
      const res = await api.updateCaregiverStatus(cg.id, nextStatus, confirmResolve)
      setModal(null)
      setNotice({ type: 'ok', text: res.message })
      await load()
    } catch (err) {
      if (nextStatus === 'Inactive' && !confirmResolve && cg.assignmentStatus === 'Assigned') {
        setTarget(cg)
        setFormError(err instanceof Error ? err.message : 'Caregiver is currently assigned.')
        setModal('deactivate')
      } else {
        setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Could not update caregiver status.' })
      }
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!target) return
    setSaving(true)
    setFormError('')
    try {
      const res = await api.deleteCaregiver(target.id)
      setModal(null)
      setNotice({ type: 'ok', text: res.message })
      await load()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not delete caregiver.')
    } finally {
      setSaving(false)
    }
  }

  const summaryCards = [
    { label: 'Total Caregivers', value: stats.totalCaregivers, sub: 'Registered profiles', icon: Users, tone: 'text-blue-700 bg-blue-50', filterVal: 'all' },
    { label: 'Active Caregivers', value: stats.activeCaregivers, sub: 'Eligible for assignment', icon: UserCheck, tone: 'text-emerald-700 bg-emerald-50', filterVal: 'active' },
    { label: 'Assigned Caregivers', value: stats.assignedCaregivers, sub: '1-to-1 active duty', icon: Link2, tone: 'text-indigo-700 bg-indigo-50', filterVal: 'assigned' },
    { label: 'Available Caregivers', value: stats.availableCaregivers, sub: 'Ready to assign', icon: HeartHandshake, tone: 'text-cyan-700 bg-cyan-50', filterVal: 'available' },
    { label: 'Patients Requiring Caregivers', value: stats.patientsRequiringCaregivers, sub: `${stats.awaitingAssignment} awaiting assignment`, icon: AlertTriangle, tone: 'text-amber-700 bg-amber-50', filterVal: 'all' },
    { label: 'Patients Without Caregivers', value: stats.patientsWithoutCaregivers, sub: 'Includes optional independent', icon: UserX, tone: 'text-slate-700 bg-slate-100', filterVal: 'all' },
  ]

  const assignablePatients = patients.filter((p) => {
    if (p.status !== 'Active') return false
    const q = patientSearch.trim().toLowerCase()
    return !q || `${p.patient_name} ${p.id} ${p.client_name || ''}`.toLowerCase().includes(q)
  })

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-bold tracking-[.12em] text-blue-700 uppercase">
            <HeartHandshake size={14} /> Admin Only · Optional Assignment
          </p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-ink">Caregiver Management</h1>
          <p className="mt-1 text-sm text-muted">
            Register caregivers and optionally assign them to individual patients who require dedicated support.
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" className={button} onClick={() => void load(true)} disabled={refreshing}>
            <RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} /> Refresh
          </button>
          <button type="button" className={primary} onClick={openCreate}>
            <Plus size={16} /> Add Caregiver
          </button>
        </div>
      </div>

      {notice && (
        <div
          role={notice.type === 'ok' ? 'status' : 'alert'}
          className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold ${
            notice.type === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {notice.type === 'ok' ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
          <span>{notice.text}</span>
        </div>
      )}

      {/* 6 Summary Cards */}
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {summaryCards.map((item) => {
          const Icon = item.icon
          return (
            <button
              key={item.label}
              type="button"
              onClick={() => setFilter(item.filterVal)}
              className={`${card} flex items-center gap-3.5 p-4 text-left transition hover:-translate-y-0.5 hover:border-blue-200`}
            >
              <span className={`grid size-11 shrink-0 place-items-center rounded-xl ${item.tone}`}>
                <Icon size={20} />
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-muted">{item.label}</p>
                <p className="text-2xl leading-tight font-extrabold text-ink">{item.value}</p>
                <p className="truncate text-[11px] font-medium text-slate-400">{item.sub}</p>
              </div>
            </button>
          )
        })}
      </div>

      {/* Assignment Overview Table */}
      <section className={`${card} overflow-hidden`}>
        <div className="flex flex-wrap items-center gap-3 border-b border-line bg-slate-50/50 p-4">
          <div className="relative min-w-[220px] flex-1">
            <Search size={15} className="pointer-events-none absolute top-3.5 left-3 text-muted" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Enter your caregiver, patient, or client name"
              className={`${input} pl-9`}
            />
          </div>
          <div className="w-full sm:w-48">
            <CustomSelect
              value={filter}
              onValueChange={setFilter}
              options={[
                { value: 'all', label: 'All Caregivers' },
                { value: 'assigned', label: 'Assigned' },
                { value: 'available', label: 'Available' },
                { value: 'active', label: 'Active' },
                { value: 'inactive', label: 'Inactive' },
              ]}
            />
          </div>
          <div className="w-full sm:w-44">
            <CustomSelect
              value={sort}
              onValueChange={setSort}
              options={[
                { value: 'newest', label: 'Newest First' },
                { value: 'oldest', label: 'Oldest First' },
                { value: 'name', label: 'Name (A–Z)' },
              ]}
            />
          </div>
        </div>

        {loading ? (
          <div className="space-y-3 p-5">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-14 animate-pulse rounded-lg bg-slate-100" />
            ))}
          </div>
        ) : caregivers.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
            <span className="grid size-14 place-items-center rounded-2xl bg-blue-50 text-brand">
              <HeartHandshake size={26} />
            </span>
            <p className="text-base font-bold text-ink">No caregivers found</p>
            <p className="max-w-sm text-xs text-muted">
              {debouncedSearch || filter !== 'all'
                ? 'Try clearing your search or filter.'
                : 'Click "Add Caregiver" to register caregiver profiles. Assignments remain completely optional per patient.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-left text-sm">
              <thead className="border-b border-line bg-slate-50 text-[11px] font-bold tracking-wider text-muted uppercase">
                <tr>
                  <th className="px-4 py-3">Caregiver Name</th>
                  <th className="px-4 py-3">Email Address</th>
                  <th className="px-4 py-3">Mobile Number</th>
                  <th className="px-4 py-3">Assigned Patient</th>
                  <th className="px-4 py-3">Client Name</th>
                  <th className="px-4 py-3">Assignment Status</th>
                  <th className="px-4 py-3">Caregiver Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {caregivers.map((cg) => (
                  <tr key={cg.id} className="bg-white transition hover:bg-blue-50/40">
                    <td className="px-4 py-3">
                      <button type="button" onClick={() => void openView(cg)} className="flex items-center gap-2.5 text-left">
                        <CaregiverAvatar name={cg.fullName} image={cg.profileImage} size="sm" />
                        <div className="min-w-0">
                          <p className="truncate font-bold text-ink hover:text-brand">{cg.fullName}</p>
                          <p className="font-mono text-[11px] text-muted">{cg.id}{cg.specialization ? ` · ${cg.specialization}` : ''}</p>
                        </div>
                      </button>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted">{cg.email}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs font-medium text-ink">{cg.mobileNumber}</td>
                    <td className="px-4 py-3 text-xs">
                      {cg.assignedPatientId ? (
                        <button
                          type="button"
                          onClick={() => onOpenPatient(cg.assignedPatientId!)}
                          className="font-bold text-brand hover:underline"
                        >
                          {cg.assignedPatientName}
                        </button>
                      ) : (
                        <span className="text-muted">No Patient</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted">{cg.assignedClientName || '—'}</td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {cg.assignmentStatus === 'Assigned' ? (
                        <span className="inline-flex rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-bold text-indigo-800">
                          Assigned
                        </span>
                      ) : (
                        <span className="inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                          Available / Not Assigned
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3"><Badge text={cg.status} /></td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        <button type="button" className={`${button} min-h-8 px-2`} title="View details" onClick={() => void openView(cg)}>
                          <Eye size={14} />
                        </button>
                        <button type="button" className={`${button} min-h-8 px-2`} title="Edit caregiver" onClick={() => openEdit(cg)}>
                          <Pencil size={14} />
                        </button>
                        {cg.status === 'Active' && (
                          <button
                            type="button"
                            className={`${button} min-h-8 whitespace-nowrap px-2.5 text-xs`}
                            title={cg.assignmentStatus === 'Assigned' ? 'Change assignment' : 'Assign patient'}
                            onClick={() => openAssign(cg)}
                          >
                            <Link2 size={13} /> {cg.assignmentStatus === 'Assigned' ? 'Change' : 'Assign'}
                          </button>
                        )}
                        {cg.assignmentStatus === 'Assigned' && (
                          <button
                            type="button"
                            className={`${button} min-h-8 px-2 text-amber-700 hover:bg-amber-50`}
                            title="Remove assignment"
                            disabled={saving}
                            onClick={() => void handleRemoveAssignment(cg)}
                          >
                            <UserMinus size={14} />
                          </button>
                        )}
                        <button
                          type="button"
                          className={`${button} min-h-8 px-2`}
                          title={cg.status === 'Active' ? 'Deactivate caregiver' : 'Activate caregiver'}
                          disabled={saving}
                          onClick={() =>
                            cg.status === 'Active' && cg.assignmentStatus === 'Assigned'
                              ? (setTarget(cg), setFormError(''), setModal('deactivate'))
                              : void handleToggleStatus(cg)
                          }
                        >
                          <Power size={14} className={cg.status === 'Active' ? 'text-amber-600' : 'text-emerald-600'} />
                        </button>
                        <button
                          type="button"
                          className={`${button} min-h-8 px-2 hover:bg-red-50`}
                          title="Delete caregiver"
                          onClick={() => { setTarget(cg); setFormError(''); setModal('delete') }}
                        >
                          <Trash2 size={14} className="text-red-600" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Add / Edit Caregiver Modal */}
      {(modal === 'create' || (modal === 'edit' && target)) && (
        <Modal
          title={modal === 'edit' && target ? `Edit Caregiver · ${target.id}` : 'Add New Caregiver'}
          wide
          onClose={() => setModal(null)}
        >
          <form className="space-y-4" autoComplete="off" onSubmit={(e) => void handleSaveCaregiver(e, modal === 'edit')}>
            <div className="flex flex-wrap items-center gap-4 rounded-xl border border-line bg-slate-50/70 p-3.5">
              <CaregiverAvatar name={target?.fullName || 'Caregiver'} image={photoPreview} size="lg" />
              <div className="space-y-1.5">
                <p className="text-xs font-bold text-ink">Profile Photograph (optional)</p>
                <div className="flex flex-wrap items-center gap-2">
                  <label className={`${button} min-h-8 cursor-pointer px-3 text-xs`}>
                    <Upload size={13} /> Upload Image
                    <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handlePhotoChange} />
                  </label>
                  {photoPreview && (
                    <button type="button" className={`${button} min-h-8 px-2.5 text-xs text-red-700`} onClick={() => setPhotoPreview('')}>
                      <X size={13} /> Remove
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-muted">PNG, JPEG, or WebP up to 2 MB.</p>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field title="Caregiver Full Name">
                <input required name="fullName" defaultValue={target?.fullName ?? ''} className={input} placeholder="Enter your caregiver full name" />
              </Field>
              <Field title="Email Address">
                <input required type="email" name="email" defaultValue={target?.email ?? ''} className={input} placeholder="Enter your email address" />
              </Field>
              <Field title="Mobile Number">
                <input required name="mobileNumber" defaultValue={target?.mobileNumber ?? ''} className={input} placeholder="Enter your mobile number" />
              </Field>
              <Field title="Emergency Contact Number">
                <input name="emergencyContact" defaultValue={target?.emergencyContact ?? ''} className={input} placeholder="Enter your emergency contact number" />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field title="Gender">
                  <CustomSelect name="gender" defaultValue={target?.gender ?? ''} className={input}>
                    <option value="">Select</option>
                    <option value="Female">Female</option>
                    <option value="Male">Male</option>
                    <option value="Other">Other</option>
                  </CustomSelect>
                </Field>
                <Field title="Date of Birth">
                  <CustomDatePicker
                    name="dateOfBirth"
                    defaultValue={target?.dateOfBirth ?? ''}
                    placeholder="DD/MM/YY"
                    ariaLabel="Select date of birth"
                    yearRange={[1930, new Date().getFullYear()]}
                  />
                </Field>
              </div>
              <Field title="Caregiver Status">
                <CustomSelect name="status" defaultValue={target?.status ?? 'Active'} className={input}>
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </CustomSelect>
              </Field>
              <Field title="Qualification">
                <input name="qualification" defaultValue={target?.qualification ?? ''} className={input} placeholder="Enter your qualification" />
              </Field>
              <Field title="Experience">
                <input name="experience" defaultValue={target?.experience ?? ''} className={input} placeholder="Enter your experience" />
              </Field>
              <Field title="Specialization">
                <input name="specialization" defaultValue={target?.specialization ?? ''} className={input} placeholder="Enter your specialization" />
              </Field>
              <Field title="Address">
                <input name="address" defaultValue={target?.address ?? ''} className={input} placeholder="Enter your address" />
              </Field>
            </div>

            {formError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">{formError}</p>}
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" className={button} onClick={() => setModal(null)}>Cancel</button>
              <button type="submit" className={primary} disabled={saving}>
                {saving && <Loader2 size={14} className="animate-spin" />}
                {saving ? 'Saving…' : modal === 'edit' ? 'Save Changes' : 'Add Caregiver'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* View Caregiver Details */}
      {modal === 'view' && target && (
        <Modal title={`Caregiver Profile · ${target.fullName}`} wide onClose={() => setModal(null)}>
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line bg-slate-50/70 p-4">
              <div className="flex items-center gap-3.5">
                <CaregiverAvatar name={target.fullName} image={target.profileImage} size="lg" />
                <div>
                  <h3 className="text-base font-extrabold text-ink">{target.fullName}</h3>
                  <p className="font-mono text-muted">{target.id}</p>
                  <div className="mt-1 flex flex-wrap gap-2">
                    <span className="inline-flex items-center gap-1 text-muted"><Mail size={12} /> {target.email}</span>
                    <span className="inline-flex items-center gap-1 text-muted"><Phone size={12} /> {target.mobileNumber}</span>
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge text={target.status} />
                <span className={`rounded-full border px-2.5 py-0.5 font-bold ${target.assignmentStatus === 'Assigned' ? 'border-indigo-200 bg-indigo-50 text-indigo-800' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`}>
                  {target.assignmentStatus === 'Assigned' ? 'Assigned' : 'Available'}
                </span>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div className="rounded-lg border border-line p-3"><p className="text-muted">Qualification</p><p className="mt-0.5 font-bold text-ink">{target.qualification || '—'}</p></div>
              <div className="rounded-lg border border-line p-3"><p className="text-muted">Experience</p><p className="mt-0.5 font-bold text-ink">{target.experience || '—'}</p></div>
              <div className="rounded-lg border border-line p-3"><p className="text-muted">Specialization</p><p className="mt-0.5 font-bold text-ink">{target.specialization || '—'}</p></div>
              <div className="rounded-lg border border-line p-3"><p className="text-muted">Gender / DOB</p><p className="mt-0.5 font-bold text-ink">{target.gender || '—'} · {target.dateOfBirth || '—'}</p></div>
              <div className="rounded-lg border border-line p-3"><p className="text-muted">Emergency Contact</p><p className="mt-0.5 font-bold text-red-700">{target.emergencyContact || '—'}</p></div>
              <div className="rounded-lg border border-line p-3"><p className="text-muted">Address</p><p className="mt-0.5 font-bold text-ink">{target.address || '—'}</p></div>
            </div>

            <div className="rounded-xl border border-line p-3.5">
              <div className="mb-2 flex items-center justify-between">
                <p className="font-bold tracking-wider text-muted uppercase">Current Assignment</p>
                <div className="flex gap-2">
                  {target.status === 'Active' && (
                    <button type="button" className={`${button} min-h-7 px-2.5 text-[11px]`} onClick={() => openAssign(target)}>
                      <Link2 size={12} /> {target.assignedPatientId ? 'Change Assignment' : 'Assign Patient'}
                    </button>
                  )}
                  {target.assignedPatientId && (
                    <button type="button" className={`${button} min-h-7 px-2.5 text-[11px] text-amber-700`} onClick={() => void handleRemoveAssignment(target)}>
                      <UserMinus size={12} /> Remove Assignment
                    </button>
                  )}
                </div>
              </div>
              {target.assignedPatientId ? (
                <p className="text-sm">
                  Assigned to <strong className="text-brand">{target.assignedPatientName}</strong> ({target.assignedPatientId})
                  {target.assignedClientName ? <> · Client: <strong>{target.assignedClientName}</strong></> : null}
                  <span className="ml-2 text-xs text-muted">since {fmtDate(target.assignedAt)}</span>
                </p>
              ) : (
                <p className="text-muted">Available / Not Assigned to any patient.</p>
              )}
            </div>

            <div className="rounded-xl border border-line p-3.5">
              <p className="mb-2 font-bold tracking-wider text-muted uppercase">Assignment History ({history.length})</p>
              {history.length === 0 ? (
                <p className="text-muted">No assignment history recorded yet.</p>
              ) : (
                <div className="max-h-40 overflow-y-auto rounded-lg border border-line">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-slate-50 text-muted uppercase">
                      <tr><th className="px-3 py-2">Patient</th><th className="px-3 py-2">Client</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Assigned</th><th className="px-3 py-2">Ended</th></tr>
                    </thead>
                    <tbody>
                      {history.map((h) => (
                        <tr key={h.id} className="border-t border-line">
                          <td className="px-3 py-1.5 font-semibold">{h.patientName}</td>
                          <td className="px-3 py-1.5 text-muted">{h.clientName || '—'}</td>
                          <td className="px-3 py-1.5"><Badge text={h.assignmentStatus} /></td>
                          <td className="px-3 py-1.5 text-muted">{fmtDate(h.assignedAt)}</td>
                          <td className="px-3 py-1.5 text-muted">{fmtDate(h.unassignedAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </Modal>
      )}

      {/* Assign / Change Patient Modal */}
      {modal === 'assign' && target && (
        <Modal title={`Assign Patient · ${target.fullName}`} onClose={() => setModal(null)}>
          <form className="space-y-4" onSubmit={(e) => void handleAssignSubmit(e)}>
            <p className="text-xs text-muted">
              Select an active patient to assign to <strong className="text-ink">{target.fullName}</strong>. Each caregiver supports one active patient assignment at a time.
            </p>
            <div className="relative">
              <Search size={14} className="pointer-events-none absolute top-3.5 left-3 text-muted" />
              <input
                value={patientSearch}
                onChange={(e) => setPatientSearch(e.target.value)}
                placeholder="Enter your patient name"
                className={`${input} pl-9`}
              />
            </div>
            <div className="max-h-60 divide-y divide-line overflow-y-auto rounded-xl border border-line">
              {assignablePatients.length === 0 ? (
                <p className="p-4 text-center text-xs text-muted">No matching active patients found.</p>
              ) : (
                assignablePatients.map((p) => {
                  const chosen = selectedPatientId === p.id
                  const otherCg = p.assigned_caregiver && p.assigned_caregiver.id !== target.id ? p.assigned_caregiver : null
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSelectedPatientId(p.id)}
                      className={`flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left text-xs transition ${
                        chosen ? 'bg-blue-50 text-brand' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div>
                        <p className="font-bold text-ink">{p.patient_name} <span className="font-mono text-[11px] font-normal text-muted">({p.id})</span></p>
                        <p className="text-[11px] text-muted">
                          Client: {p.client_name || 'Unassigned'} · {p.caregiver_assignment_status || 'No Caregiver Required'}
                          {otherCg ? ` (Currently: ${otherCg.fullName})` : ''}
                        </p>
                      </div>
                      <span className={`size-4 shrink-0 rounded-full border-2 ${chosen ? 'border-brand bg-brand' : 'border-slate-300'}`} />
                    </button>
                  )
                })
              )}
            </div>
            {formError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">{formError}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" className={button} onClick={() => setModal(null)}>Cancel</button>
              <button type="submit" className={primary} disabled={saving || !selectedPatientId}>
                {saving ? 'Assigning…' : 'Confirm Assignment'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Deactivate Assigned Caregiver Confirmation */}
      {modal === 'deactivate' && target && (
        <Modal title="Deactivate Assigned Caregiver" onClose={() => setModal(null)}>
          <div className="space-y-3 text-sm text-muted">
            <p>
              <strong className="text-ink">{target.fullName}</strong> is currently assigned to{' '}
              <strong className="text-ink">{target.assignedPatientName}</strong>
              {target.assignedClientName ? ` (Client: ${target.assignedClientName})` : ''}.
            </p>
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              Deactivating this caregiver will unassign them from <strong>{target.assignedPatientName}</strong> (marking the patient as <strong>Awaiting Assignment</strong>) and block any new assignments until reactivated. Assignment history is preserved.
            </div>
            {formError && <p role="alert" className="text-xs font-semibold text-red-700">{formError}</p>}
          </div>
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <button type="button" className={button} onClick={() => openAssign(target)}>Reassign First</button>
            <button type="button" className={button} onClick={() => setModal(null)}>Cancel</button>
            <button type="button" className={danger} disabled={saving} onClick={() => void handleToggleStatus(target, true)}>
              {saving ? 'Processing…' : 'Unassign & Deactivate'}
            </button>
          </div>
        </Modal>
      )}

      {/* Delete Caregiver Confirmation */}
      {modal === 'delete' && target && (
        <Modal title="Delete Caregiver" onClose={() => setModal(null)}>
          <p className="text-sm text-muted">
            Are you sure you want to permanently delete <strong className="text-ink">{target.fullName}</strong> ({target.id})?
          </p>
          {target.assignmentStatus === 'Assigned' && (
            <p className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-800">
              This caregiver is currently assigned to {target.assignedPatientName}. Remove or change the assignment before deleting.
            </p>
          )}
          {formError && <p role="alert" className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">{formError}</p>}
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className={button} onClick={() => setModal(null)}>Cancel</button>
            <button type="button" className={danger} disabled={saving || target.assignmentStatus === 'Assigned'} onClick={() => void handleDelete()}>
              {saving ? 'Deleting…' : 'Confirm Delete'}
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}

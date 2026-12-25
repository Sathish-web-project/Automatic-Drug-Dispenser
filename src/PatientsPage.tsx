import { useState, type FormEvent } from 'react'
import {
  Activity,
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Download,
  Edit,
  Eye,
  History,
  Mail,
  Phone,
  Pill,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react'
import type { PlatformState } from './Platform'
import { button, card, Field, input, Modal, primary } from './ui'
import CustomSelect from './components/CustomSelect'

export default function PatientsPage({
  s,
  query,
  navigate,
}: {
  s: PlatformState
  query: string
  navigate: (p: string) => void
}) {
  const [search, setSearch] = useState('')
  const [caregiverFilter, setCaregiverFilter] = useState('All')
  const [statusFilter, setStatusFilter] = useState('All')
  const [attentionOnly, setAttentionOnly] = useState(false)
  const [sortBy, setSortBy] = useState<'name' | 'age'>('name')
  const [page, setPage] = useState(1)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [drawerId, setDrawerId] = useState<string | null>(null)
  const [modal, setModal] = useState<'add' | 'edit' | 'delete' | null>(null)
  const [targetRow, setTargetRow] = useState<(typeof s.patients)[number] | null>(null)
  const [formError, setFormError] = useState('')
  const [notice, setNotice] = useState('')

  if (s.role !== 'ADMIN' && s.role !== 'CLIENT') {
    return (
      <section className={`${card} p-6`}>
        <h2 className="font-bold">Patient records restricted</h2>
        <p className="mt-1 text-sm text-muted">Sign in with an authorized MediMate account to view patient records.</p>
      </section>
    )
  }

  const allDoses = s.doses
  const caregivers = [...new Set(s.patients.map((p) => p.caregiver).filter(Boolean))]
  const hasAttention = (patientId: string) =>
    allDoses.some((d) => d.patient === patientId && (d.status === 'Missed' || d.status === 'Failed'))

  const filtered = s.patients
    .filter((p) => {
      const q = (query || search).trim().toLowerCase()
      const matchQ = !q || `${p.name} ${p.id} ${p.caregiver} ${p.phone ?? ''} ${p.email ?? ''}`.toLowerCase().includes(q)
      const matchC = caregiverFilter === 'All' || p.caregiver === caregiverFilter
      const pStatus = p.status || 'Active'
      const matchS = statusFilter === 'All' || pStatus === statusFilter
      const matchA = !attentionOnly || hasAttention(p.id)
      return matchQ && matchC && matchS && matchA
    })
    .sort((a, b) => (sortBy === 'age' ? Number(a.age) - Number(b.age) : a.name.localeCompare(b.name)))

  const perPage = 8
  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage))
  const paged = filtered.slice((page - 1) * perPage, page * perPage)

  const totalPatients = s.patients.length
  const activePatients = s.patients.filter((p) => (p.status || 'Active') === 'Active').length
  const attentionCount = s.patients.filter((p) => hasAttention(p.id)).length
  const hasActiveFilters = Boolean(search || caregiverFilter !== 'All' || statusFilter !== 'All' || attentionOnly)

  const clearFilters = () => {
    setSearch('')
    setCaregiverFilter('All')
    setStatusFilter('All')
    setAttentionOnly(false)
    setPage(1)
  }

  const exportCSV = (rows: typeof s.patients) => {
    const csv = [
      ['Patient ID', 'Name', 'Age', 'Caregiver', 'Status'],
      ...rows.map((p) => [p.id, p.name, p.age, p.caregiver, p.status || 'Active']),
    ]
      .map((r) => r.map((v) => `"${String(v ?? '').replaceAll('"', '""')}"`).join(','))
      .join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    a.download = 'medimate-patients.csv'
    a.click()
  }

  const handleSavePatient = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setFormError('')
    const d = new FormData(e.currentTarget)
    const name = String(d.get('name') || '').trim()
    const age = String(d.get('age') || '').trim()
    const caregiver = String(d.get('caregiver') || '').trim()
    if (!name || !age || !caregiver) {
      setFormError('Full name, age, and caregiver are required.')
      return
    }
    const record = {
      ...(targetRow ?? { id: `PT-${String(s.patients.length + 101)}` }),
      name,
      age,
      caregiver,
      phone: String(d.get('phone') || '').trim(),
      email: String(d.get('email') || '').trim(),
      emergencyContact: String(d.get('emergencyContact') || '').trim(),
      status: String(d.get('status') || 'Active'),
    }
    s.setPatients((old) => (targetRow ? old.map((p) => (p.id === targetRow.id ? record : p)) : [...old, record]))
    s.notify(targetRow ? 'Patient updated' : 'New patient created', `${name} was saved to the directory.`)
    setNotice(`${targetRow ? 'Updated' : 'Created'} patient ${name}.`)
    setModal(null)
    setTargetRow(null)
  }

  const confirmDelete = () => {
    if (!targetRow) return
    s.setPatients((old) => old.filter((p) => p.id !== targetRow.id))
    setNotice(`Removed patient ${targetRow.name}.`)
    if (drawerId === targetRow.id) setDrawerId(null)
    setModal(null)
    setTargetRow(null)
  }

  const drawerPatient = s.patients.find((p) => p.id === drawerId)

  return (
    <div className="space-y-4">
      {/* Single Clean Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold tracking-[.12em] text-blue-700 uppercase">Workspace &gt; Patients</p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-[#14213d]">Patients ({totalPatients})</h1>
          <p className="mt-1 text-sm text-muted">Manage patient profiles, caregivers, and medication schedules · Fictional sample records only.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button} onClick={() => exportCSV(filtered)}><Download size={15} /> Export Patients</button>
          <button type="button" className={primary} onClick={() => { setTargetRow(null); setFormError(''); setModal('add') }}><Plus size={16} /> Add Patient</button>
        </div>
      </div>

      {notice && <p role="status" className="rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-900">{notice}</p>}

      {/* Compact 4 KPI Cards */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className={`${card} flex items-center gap-3 p-3.5`}>
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-blue-50 text-brand"><Users size={18} /></span>
          <div><p className="text-xs font-semibold text-muted">Total Patients</p><p className="text-xl font-extrabold text-ink">{totalPatients}</p></div>
        </div>
        <div className={`${card} flex items-center gap-3 p-3.5`}>
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-700"><UserCheck size={18} /></span>
          <div><p className="text-xs font-semibold text-muted">Active Patients</p><p className="text-xl font-extrabold text-emerald-700">{activePatients}</p></div>
        </div>
        <button
          type="button"
          onClick={() => { setAttentionOnly((v) => !v); setPage(1) }}
          aria-pressed={attentionOnly}
          className={`${card} flex items-center gap-3 p-3.5 text-left transition ${attentionOnly ? 'ring-2 ring-amber-500' : 'hover:border-amber-300'}`}
        >
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-amber-50 text-amber-600"><AlertTriangle size={18} /></span>
          <div>
            <p className="text-xs font-semibold text-muted">Requiring Attention</p>
            <p className="text-xl font-extrabold text-amber-600">{attentionCount}</p>
          </div>
        </button>
        <div className={`${card} flex items-center gap-3 p-3.5`}>
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-blue-50 text-brand"><ShieldCheck size={18} /></span>
          <div><p className="text-xs font-semibold text-muted">Assigned Caregivers</p><p className="text-xl font-extrabold text-ink">{caregivers.length}</p></div>
        </div>
      </div>

      {/* Patient Directory: Single-Row Toolbar + Table */}
      <section className={`${card} overflow-hidden`}>
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3.5 lg:flex-nowrap">
          <label className="relative min-w-[200px] flex-1">
            <Search size={15} className="pointer-events-none absolute top-3.5 left-3 text-muted" />
            <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }} placeholder="Enter your patient name" className={`${input} pl-9`} />
          </label>
          <CustomSelect value={caregiverFilter} onChange={(e) => { setCaregiverFilter(e.target.value); setPage(1) }} className={`${input} w-full sm:w-auto`} aria-label="Filter by caregiver">
            <option value="All">All caregivers</option>
            {caregivers.map((c) => <option key={c} value={c}>{c}</option>)}
          </CustomSelect>
          <CustomSelect value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1) }} className={`${input} w-full sm:w-auto`} aria-label="Filter by status">
            <option value="All">All statuses</option><option value="Active">Active</option><option value="Inactive">Inactive</option>
          </CustomSelect>
          <CustomSelect value={sortBy} onChange={(e) => setSortBy(e.target.value as 'name' | 'age')} className={`${input} w-full sm:w-auto`} aria-label="Sort patients">
            <option value="name">Sort: Name</option><option value="age">Sort: Age</option>
          </CustomSelect>
          {hasActiveFilters && (
            <button type="button" onClick={clearFilters} className={`${button} shrink-0 text-xs`}>Clear filters</button>
          )}
        </div>

        {selectedIds.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-blue-50/70 px-4 py-2 text-xs font-semibold text-blue-900">
            <span>{selectedIds.length} selected</span>
            <div className="flex gap-2">
              <button type="button" className={button} onClick={() => exportCSV(s.patients.filter((p) => selectedIds.includes(p.id)))}>Export Selected</button>
              <button type="button" className={button} onClick={() => setSelectedIds([])}>Clear</button>
            </div>
          </div>
        )}

        {/* Desktop Table */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 bg-slate-50 text-xs text-muted uppercase">
              <tr>
                <th className="px-4 py-3"><input type="checkbox" aria-label="Select all" checked={selectedIds.length === paged.length && paged.length > 0} onChange={(e) => setSelectedIds(e.target.checked ? paged.map((p) => p.id) : [])} /></th>
                <th className="px-4 py-3">Patient</th>
                <th className="px-4 py-3">ID</th>
                <th className="px-4 py-3">Age</th>
                <th className="px-4 py-3">Contact</th>
                <th className="px-4 py-3">Caregiver</th>
                <th className="px-4 py-3">Medicines</th>
                <th className="px-4 py-3">Device</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {paged.map((p) => {
                const medCount = s.meds.filter((m) => m.patient === p.id).length
                const initials = p.name.split(/\s+/).slice(0, 2).map((n) => n[0]).join('').toUpperCase()
                const isInactive = p.status === 'Inactive'
                return (
                  <tr
                    key={p.id}
                    onClick={() => setDrawerId(p.id)}
                    className="cursor-pointer border-t border-line transition-colors hover:bg-blue-50/40"
                  >
                    <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" aria-label={`Select ${p.name}`} checked={selectedIds.includes(p.id)} onChange={(e) => setSelectedIds((old) => e.target.checked ? [...old, p.id] : old.filter((id) => id !== p.id))} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-blue-100 text-xs font-bold text-blue-800">{initials}</span>
                        <span className="font-semibold text-ink">{p.name}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-muted">{p.id}</td>
                    <td className="px-4 py-3">{p.age}</td>
                    <td className="px-4 py-3 text-xs" onClick={(e) => e.stopPropagation()}>
                      {p.phone ? (
                        <span className="inline-flex items-center gap-1 text-muted"><Phone size={12} /> {p.phone}</span>
                      ) : (
                        <button type="button" onClick={() => { setTargetRow(p); setFormError(''); setModal('edit') }} className="font-semibold text-brand hover:underline">
                          + Add phone
                        </button>
                      )}
                    </td>
                    <td className="px-4 py-3">{p.caregiver}</td>
                    <td className="px-4 py-3 font-semibold">{medCount}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${s.online ? 'bg-blue-50 text-blue-800' : 'bg-slate-100 text-slate-700'}`}>
                        {s.online ? <Wifi size={12} /> : <WifiOff size={12} />}
                        {s.online ? 'Simulated' : 'Not Connected'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${isInactive ? 'bg-slate-100 text-slate-700' : 'bg-emerald-50 text-emerald-800'}`}>
                        <CheckCircle2 size={12} />
                        {isInactive ? 'Inactive' : 'Active'}
                      </span>
                    </td>
                    <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                      <div className="flex gap-1">
                        <button type="button" className={button} title="View Patient" aria-label={`View ${p.name}`} onClick={() => setDrawerId(p.id)}><Eye size={14} /></button>
                        <button type="button" className={button} title="Edit Patient" aria-label={`Edit ${p.name}`} onClick={() => { setTargetRow(p); setFormError(''); setModal('edit') }}><Edit size={14} /></button>
                        <button type="button" className={button} title="Delete Patient" aria-label={`Delete ${p.name}`} onClick={() => { setTargetRow(p); setModal('delete') }}><Trash2 size={14} className="text-red-600" /></button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {/* Mobile Card List */}
        <div className="grid gap-2.5 p-3 md:hidden">
          {paged.map((p) => (
            <div key={p.id} onClick={() => setDrawerId(p.id)} className="rounded-lg border border-line bg-white p-3.5 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <div><p className="font-bold text-ink">{p.name}</p><p className="text-xs text-muted">{p.id} · Age {p.age} · Caregiver: {p.caregiver}</p></div>
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800">{p.status || 'Active'}</span>
              </div>
              <div className="mt-2.5 flex items-center justify-between border-t border-line pt-2 text-xs">
                <span>{p.phone || 'No phone'}</span>
                <div className="flex gap-1.5" onClick={(e) => e.stopPropagation()}>
                  <button type="button" className={button} onClick={() => { setTargetRow(p); setFormError(''); setModal('edit') }}>Edit</button>
                  <button type="button" className={button} onClick={() => { setTargetRow(p); setModal('delete') }}>Delete</button>
                </div>
              </div>
            </div>
          ))}
        </div>

        {filtered.length === 0 && (
          <div className="p-8 text-center">
            <Activity size={28} className="mx-auto text-muted" />
            <p className="mt-2 font-bold text-ink">No patients found.</p>
            <p className="mt-1 text-xs text-muted">Try changing your search or filters, or add a new patient.</p>
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-line px-4 py-2.5 text-xs text-muted">
            <span>Page {page} of {totalPages}</span>
            <div className="flex gap-1.5">
              <button type="button" className={button} disabled={page === 1} onClick={() => setPage((p) => p - 1)}>Previous</button>
              <button type="button" className={button} disabled={page === totalPages} onClick={() => setPage((p) => p + 1)}>Next</button>
            </div>
          </div>
        )}
      </section>

      {/* Slide-over Patient Side Drawer */}
      {drawerPatient && (
        <div className="fixed inset-0 z-40 flex justify-end bg-slate-950/30" onClick={() => setDrawerId(null)}>
          <aside className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <div>
                <h2 className="text-lg font-extrabold text-ink">{drawerPatient.name}</h2>
                <p className="text-xs text-muted">{drawerPatient.id} · Age {drawerPatient.age}</p>
              </div>
              <button type="button" onClick={() => setDrawerId(null)} aria-label="Close panel" className="grid size-9 place-items-center rounded-lg hover:bg-slate-100"><X size={18} /></button>
            </div>
            <div className="flex-1 space-y-5 overflow-y-auto p-5 text-sm">
              <section>
                <h3 className="text-xs font-bold tracking-wider text-muted uppercase">Profile &amp; Caregiver</h3>
                <dl className="mt-2 grid gap-2 rounded-lg border border-line p-3">
                  <div className="flex justify-between"><dt className="text-muted">Caregiver</dt><dd className="font-semibold">{drawerPatient.caregiver}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted">Phone</dt><dd className="font-semibold">{drawerPatient.phone || 'Not provided'}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted">Email</dt><dd className="font-semibold flex items-center gap-1"><Mail size={12} />{drawerPatient.email || 'Not provided'}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted">Device</dt><dd className="font-semibold">{s.deviceName} ({s.online ? 'Simulated' : 'Not Connected'})</dd></div>
                </dl>
              </section>
              <section>
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold tracking-wider text-muted uppercase">Assigned Medicines</h3>
                  <button type="button" className="text-xs font-semibold text-brand hover:underline" onClick={() => navigate('Medicines')}>Manage</button>
                </div>
                <ul className="mt-2 space-y-1.5">
                  {s.meds.filter((m) => m.patient === drawerPatient.id).map((m) => (
                    <li key={m.id} className="flex items-center justify-between rounded-lg border border-line px-3 py-2">
                      <span className="flex items-center gap-2 font-semibold"><Pill size={14} className="text-brand" />{m.name}</span>
                      <span className="text-xs text-muted">{m.strength} · {m.dosage}</span>
                    </li>
                  ))}
                </ul>
              </section>
              <section>
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold tracking-wider text-muted uppercase">Recent Schedule &amp; History</h3>
                  <button type="button" className="text-xs font-semibold text-brand hover:underline" onClick={() => navigate('Medicine Schedule')}>Calendar</button>
                </div>
                <ul className="mt-2 space-y-1.5">
                  {allDoses.filter((d) => d.patient === drawerPatient.id).slice(0, 6).map((d) => (
                    <li key={d.id} className="flex items-center justify-between rounded-lg border border-line px-3 py-2 text-xs">
                      <span className="flex items-center gap-1.5"><CalendarDays size={13} className="text-muted" />{d.date} {d.time}</span>
                      <span className="font-bold">{d.status}</span>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
            <div className="flex gap-2 border-t border-line p-4">
              <button type="button" className={`${button} flex-1`} onClick={() => navigate('Dispensing History')}><History size={15} /> History</button>
              <button type="button" className={`${primary} flex-1`} onClick={() => { setTargetRow(drawerPatient); setFormError(''); setModal('edit') }}><Edit size={15} /> Edit Patient</button>
            </div>
          </aside>
        </div>
      )}

      {/* Add / Edit Modal */}
      {(modal === 'add' || modal === 'edit') && (
        <Modal title={targetRow ? `Edit ${targetRow.name}` : 'Add Patient'} onClose={() => { setModal(null); setTargetRow(null) }}>
          <form className="grid gap-3 sm:grid-cols-2" onSubmit={handleSavePatient} noValidate>
            <Field title="Full Name"><input required name="name" defaultValue={targetRow?.name ?? ''} className={input} placeholder="Enter your full name" /></Field>
            <Field title="Age"><input required type="number" min={0} name="age" defaultValue={targetRow?.age ?? ''} className={input} placeholder="Enter your age" /></Field>
            <Field title="Phone Number"><input name="phone" defaultValue={targetRow?.phone ?? ''} className={input} placeholder="Enter your phone number" /></Field>
            <Field title="Email Address"><input type="email" name="email" defaultValue={targetRow?.email ?? ''} className={input} placeholder="Enter your email address" /></Field>
            <Field title="Caregiver Name"><input required name="caregiver" defaultValue={targetRow?.caregiver ?? ''} className={input} placeholder="Enter your caregiver name" /></Field>
            <Field title="Account Status"><CustomSelect name="status" defaultValue={targetRow?.status ?? 'Active'} className={input}><option value="Active">Active</option><option value="Inactive">Inactive</option></CustomSelect></Field>
            <div className="sm:col-span-2"><Field title="Emergency Contact"><input name="emergencyContact" defaultValue={targetRow?.emergencyContact ?? ''} className={input} placeholder="Enter your emergency contact" /></Field></div>
            {formError && <p role="alert" className="text-xs font-semibold text-red-700 sm:col-span-2">{formError}</p>}
            <div className="flex justify-end gap-2 pt-2 sm:col-span-2">
              <button type="button" className={button} onClick={() => { setModal(null); setTargetRow(null) }}>Cancel</button>
              <button type="submit" className={primary}>Save Patient</button>
            </div>
          </form>
        </Modal>
      )}

      {/* Delete Confirmation Modal */}
      {modal === 'delete' && targetRow && (
        <Modal title="Confirm Patient Removal" onClose={() => { setModal(null); setTargetRow(null) }}>
          <p className="text-sm text-muted">Are you sure you want to remove <strong className="text-ink">{targetRow.name}</strong> ({targetRow.id}) from the patient directory?</p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className={button} onClick={() => { setModal(null); setTargetRow(null) }}>Cancel</button>
            <button type="button" className="inline-flex min-h-11 items-center justify-center rounded-lg bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700" onClick={confirmDelete}>Delete Patient</button>
          </div>
        </Modal>
      )}
    </div>
  )
}

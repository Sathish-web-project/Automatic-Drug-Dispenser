import { useState, type FormEvent } from 'react'
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  CalendarDays,
  Cpu,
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
  UserCheck,
  Users,
} from 'lucide-react'
import type { PlatformState } from './Platform'
import { Badge, button, card, Field, input, Modal, primary } from './ui'

type ProfileTab = 'Overview' | 'Medicines' | 'Medication Schedule' | 'Caregivers' | 'Device' | 'Dispensing History' | 'Notes'
const PROFILE_TABS: ProfileTab[] = ['Overview', 'Medicines', 'Medication Schedule', 'Caregivers', 'Device', 'Dispensing History', 'Notes']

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
  const [sortBy, setSortBy] = useState<'name' | 'age'>('name')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [viewingId, setViewingId] = useState<string | null>(null)
  const [profileTab, setProfileTab] = useState<ProfileTab>('Overview')
  const [modal, setModal] = useState<'add' | 'edit' | null>(null)
  const [editRow, setEditRow] = useState<(typeof s.patients)[number] | null>(null)
  const [notice, setNotice] = useState('')
  const [notesByPatient, setNotesByPatient] = useState<Record<string, string>>({})

  if (s.role === 'Demo viewer') {
    return (
      <section className={`${card} p-6`}>
        <h2 className="font-bold">Patient records restricted</h2>
        <p className="mt-1 text-sm text-muted">The demo viewer cannot open patient profiles. Sign in as an Administrator to manage patients.</p>
      </section>
    )
  }

  const allDoses = s.doses()
  const caregivers = [...new Set(s.patients.map((p) => p.caregiver).filter(Boolean))]

  const filtered = s.patients
    .filter((p) => {
      const q = (query || search).trim().toLowerCase()
      const matchQ = !q || `${p.name} ${p.id} ${p.caregiver} ${p.phone ?? ''} ${p.email ?? ''}`.toLowerCase().includes(q)
      const matchC = caregiverFilter === 'All' || p.caregiver === caregiverFilter
      const pStatus = p.status || 'Active'
      const matchS = statusFilter === 'All' || pStatus === statusFilter
      return matchQ && matchC && matchS
    })
    .sort((a, b) => (sortBy === 'age' ? Number(a.age) - Number(b.age) : a.name.localeCompare(b.name)))

  const totalPatients = s.patients.length
  const activePatients = s.patients.filter((p) => (p.status || 'Active') === 'Active').length
  const attentionCount = s.patients.filter((p) =>
    allDoses.some((d) => d.patient === p.id && (d.status === 'Missed' || d.status === 'Failed'))
  ).length

  const exportCSV = (rows: typeof s.patients) => {
    const csv = [
      ['Patient ID', 'Name', 'Age', 'Caregiver', 'Status'],
      ...rows.map((p) => [p.id, p.name, p.age, p.caregiver, p.status || 'Active']),
    ]
      .map((r) => r.map((v) => `"${String(v ?? '').replaceAll('"', '""')}"`).join(','))
      .join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    a.download = 'smartdose-patients.csv'
    a.click()
  }

  const handleSavePatient = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const d = new FormData(e.currentTarget)
    const name = String(d.get('name') || '').trim()
    const age = String(d.get('age') || '').trim()
    const caregiver = String(d.get('caregiver') || '').trim()
    if (!name || !age || !caregiver) return
    const record = {
      ...(editRow ?? { id: `PT-${String(s.patients.length + 101)}` }),
      name,
      age,
      caregiver,
      phone: String(d.get('phone') || '').trim(),
      email: String(d.get('email') || '').trim(),
      address: String(d.get('address') || '').trim(),
      emergencyContact: String(d.get('emergencyContact') || '').trim(),
      status: String(d.get('status') || 'Active'),
    }
    s.setPatients((old) => (editRow ? old.map((p) => (p.id === editRow.id ? record : p)) : [...old, record]))
    s.notify(editRow ? 'Patient updated' : 'New patient created', `${name} was saved to the directory.`)
    setNotice(`${editRow ? 'Updated' : 'Created'} patient ${name}.`)
    setModal(null)
    setEditRow(null)
  }

  const viewingPatient = s.patients.find((p) => p.id === viewingId)

  if (viewingPatient) {
    const pMeds = s.meds.filter((m) => m.patient === viewingPatient.id)
    const pDoses = allDoses.filter((d) => d.patient === viewingPatient.id)
    const initials = viewingPatient.name.split(/\s+/).slice(0, 2).map((n) => n[0]).join('').toUpperCase()
    return (
      <div className="space-y-4">
        <button type="button" className={button} onClick={() => setViewingId(null)}>
          <ArrowLeft size={16} /> Back to Patient Directory
        </button>

        <section className={`${card} p-5`}>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="grid size-14 place-items-center rounded-2xl bg-blue-100 text-lg font-extrabold text-blue-800">{initials}</div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-extrabold text-ink">{viewingPatient.name}</h2>
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700">{viewingPatient.id}</span>
                  <Badge text={viewingPatient.status === 'Inactive' ? 'Pending' : 'Online'} />
                </div>
                <p className="mt-1 text-sm text-muted">
                  Age {viewingPatient.age} · Caregiver: <strong className="text-ink">{viewingPatient.caregiver}</strong>
                </p>
              </div>
            </div>
            <button type="button" className={primary} onClick={() => { setEditRow(viewingPatient); setModal('edit') }}>
              <Edit size={15} /> Edit Patient
            </button>
          </div>

          <nav className="mt-5 flex flex-wrap gap-1 border-t border-line pt-3" aria-label="Patient profile tabs">
            {PROFILE_TABS.map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setProfileTab(tab)}
                className={`rounded-lg px-3 py-2 text-xs font-bold transition ${
                  profileTab === tab ? 'bg-blue-50 text-blue-700' : 'text-muted hover:bg-slate-50 hover:text-ink'
                }`}
              >
                {tab}
              </button>
            ))}
          </nav>
        </section>

        {profileTab === 'Overview' && (
          <div className="grid gap-4 md:grid-cols-2">
            <section className={`${card} p-5`}>
              <h3 className="font-bold text-ink">Personal &amp; Contact Information</h3>
              <dl className="mt-3 grid gap-2.5 text-sm">
                <div className="flex justify-between"><dt className="text-muted">Patient ID</dt><dd className="font-semibold">{viewingPatient.id}</dd></div>
                <div className="flex justify-between"><dt className="text-muted">Age</dt><dd className="font-semibold">{viewingPatient.age}</dd></div>
                <div className="flex justify-between"><dt className="text-muted">Phone</dt><dd className="font-semibold">{viewingPatient.phone || 'Not provided'}</dd></div>
                <div className="flex justify-between"><dt className="text-muted">Email</dt><dd className="font-semibold">{viewingPatient.email || 'Not provided'}</dd></div>
                <div className="flex justify-between"><dt className="text-muted">Emergency Contact</dt><dd className="font-semibold">{viewingPatient.emergencyContact || viewingPatient.caregiver}</dd></div>
              </dl>
            </section>
            <section className={`${card} p-5`}>
              <h3 className="font-bold text-ink">Care &amp; Device Summary</h3>
              <dl className="mt-3 grid gap-2.5 text-sm">
                <div className="flex justify-between"><dt className="text-muted">Assigned Caregiver</dt><dd className="font-semibold">{viewingPatient.caregiver}</dd></div>
                <div className="flex justify-between"><dt className="text-muted">Assigned Medicines</dt><dd className="font-semibold">{pMeds.length}</dd></div>
                <div className="flex justify-between"><dt className="text-muted">Assigned Device</dt><dd className="font-semibold">{s.deviceName} (SD-PROTO-001)</dd></div>
                <div className="flex justify-between"><dt className="text-muted">Device Mode</dt><dd className="font-semibold">{s.online ? 'Simulated Online' : 'Simulated Standby'}</dd></div>
              </dl>
            </section>
          </div>
        )}

        {profileTab === 'Medicines' && (
          <section className={`${card} p-5`}>
            <div className="flex items-center justify-between"><h3 className="font-bold">Assigned Medicines ({pMeds.length})</h3><button type="button" className={button} onClick={() => navigate('Medicines')}><Pill size={15} /> Manage Medicines</button></div>
            {pMeds.length ? (
              <div className="mt-3 overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-muted"><tr><th className="px-3 py-2">Medicine</th><th className="px-3 py-2">Strength</th><th className="px-3 py-2">Dosage</th><th className="px-3 py-2">Quantity</th></tr></thead><tbody>{pMeds.map((m) => <tr key={m.id} className="border-t border-line"><td className="px-3 py-2 font-semibold">{m.name}</td><td className="px-3 py-2">{m.strength}</td><td className="px-3 py-2">{m.dosage}</td><td className="px-3 py-2">{m.quantity}</td></tr>)}</tbody></table></div>
            ) : <p className="mt-3 text-sm text-muted">No medicines assigned. Assign a medicine to start managing this patient's schedule.</p>}
          </section>
        )}

        {(profileTab === 'Medication Schedule' || profileTab === 'Dispensing History') && (
          <section className={`${card} p-5`}>
            <div className="flex items-center justify-between"><h3 className="font-bold">{profileTab}</h3><button type="button" className={button} onClick={() => navigate('Medicine Schedule')}><CalendarDays size={15} /> Open Calendar</button></div>
            {pDoses.length ? (
              <div className="mt-3 overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-muted"><tr><th className="px-3 py-2">Date</th><th className="px-3 py-2">Time</th><th className="px-3 py-2">Dosage</th><th className="px-3 py-2">Status</th></tr></thead><tbody>{pDoses.slice(0, 12).map((d) => <tr key={d.id} className="border-t border-line"><td className="px-3 py-2">{d.date}</td><td className="px-3 py-2">{d.time}</td><td className="px-3 py-2">{d.dosage}</td><td className="px-3 py-2"><Badge text={d.status} /></td></tr>)}</tbody></table></div>
            ) : <p className="mt-3 text-sm text-muted">No scheduled or recorded dispensing events found.</p>}
          </section>
        )}

        {profileTab === 'Caregivers' && (
          <section className={`${card} p-5`}><h3 className="font-bold">Primary Caregiver</h3><p className="mt-2 text-sm text-muted">Name: <strong className="text-ink">{viewingPatient.caregiver}</strong> · Assigned to {viewingPatient.name}</p></section>
        )}

        {profileTab === 'Device' && (
          <section className={`${card} p-5`}><h3 className="font-bold flex items-center gap-2"><Cpu size={16} className="text-brand" /> {s.deviceName}</h3><p className="mt-2 text-sm text-muted">Device ID: SD-PROTO-001 · Controller: ESP32 · Status: {s.online ? 'Simulated Online' : 'Not Connected'}</p></section>
        )}

        {profileTab === 'Notes' && (
          <section className={`${card} p-5`}>
            <h3 className="font-bold">Administrator Notes</h3>
            <textarea
              rows={4}
              value={notesByPatient[viewingPatient.id] ?? ''}
              onChange={(e) => setNotesByPatient((old) => ({ ...old, [viewingPatient.id]: e.target.value }))}
              placeholder="Add administrative care or device notes (fictional sample data only)…"
              className={`${input} mt-3 py-2`}
            />
          </section>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-5">
      {/* Header & Quick Actions */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold tracking-[.12em] text-blue-700 uppercase">Workspace &gt; Patients</p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-ink">Patients ({totalPatients})</h1>
          <p className="mt-1 text-sm text-muted">Manage patient profiles, caregivers, medication assignments, and treatment schedules. Fictional sample records only.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button} onClick={() => exportCSV(filtered)}><Download size={15} /> Export Patients</button>
          <button type="button" className={primary} onClick={() => { setEditRow(null); setModal('add') }}><Plus size={16} /> Add Patient</button>
        </div>
      </div>

      {notice && <p role="status" className="rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-900">{notice}</p>}

      {/* 4 Patient Overview KPI Cards */}
      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <div className={`${card} p-4`}><p className="text-xs font-semibold text-muted">Total Patients</p><p className="mt-1 flex items-center gap-2 text-2xl font-extrabold text-ink"><Users size={20} className="text-brand" />{totalPatients}</p><p className="mt-1 text-xs text-muted">Registered in directory</p></div>
        <div className={`${card} p-4`}><p className="text-xs font-semibold text-muted">Active Patients</p><p className="mt-1 flex items-center gap-2 text-2xl font-extrabold text-emerald-700"><UserCheck size={20} />{activePatients}</p><p className="mt-1 text-xs text-muted">Currently active schedules</p></div>
        <div className={`${card} p-4`}><p className="text-xs font-semibold text-muted">Requiring Attention</p><p className="mt-1 flex items-center gap-2 text-2xl font-extrabold text-amber-600"><AlertTriangle size={20} />{attentionCount}</p><p className="mt-1 text-xs text-muted">Missed or failed dose alerts</p></div>
        <div className={`${card} p-4`}><p className="text-xs font-semibold text-muted">Assigned Caregivers</p><p className="mt-1 flex items-center gap-2 text-2xl font-extrabold text-ink"><ShieldCheck size={20} className="text-brand" />{caregivers.length}</p><p className="mt-1 text-xs text-muted">Active care coordinators</p></div>
      </div>

      {/* Patient Directory */}
      <section className={`${card} overflow-hidden`}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            <label className="relative min-w-[220px] flex-1 max-w-sm">
              <Search size={16} className="pointer-events-none absolute top-3.5 left-3 text-muted" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, ID, email, or phone…" className={`${input} pl-9`} />
            </label>
            <select value={caregiverFilter} onChange={(e) => setCaregiverFilter(e.target.value)} className={`${input} w-auto`} aria-label="Filter by caregiver">
              <option value="All">All caregivers</option>
              {caregivers.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={`${input} w-auto`} aria-label="Filter by status">
              <option value="All">All statuses</option><option value="Active">Active</option><option value="Inactive">Inactive</option>
            </select>
            <select value={sortBy} onChange={(e) => setSortBy(e.target.value as 'name' | 'age')} className={`${input} w-auto`} aria-label="Sort patients">
              <option value="name">Sort: Name</option><option value="age">Sort: Age</option>
            </select>
          </div>
          {selectedIds.length > 0 && (
            <button type="button" className={button} onClick={() => exportCSV(s.patients.filter((p) => selectedIds.includes(p.id)))}>
              Export Selected ({selectedIds.length})
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs text-muted uppercase">
              <tr>
                <th className="px-4 py-3"><input type="checkbox" aria-label="Select all" checked={selectedIds.length === filtered.length && filtered.length > 0} onChange={(e) => setSelectedIds(e.target.checked ? filtered.map((p) => p.id) : [])} /></th>
                <th className="px-4 py-3">Patient</th>
                <th className="px-4 py-3">Patient ID</th>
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
              {filtered.map((p) => {
                const medCount = s.meds.filter((m) => m.patient === p.id).length
                const initials = p.name.split(/\s+/).slice(0, 2).map((n) => n[0]).join('').toUpperCase()
                return (
                  <tr key={p.id} className="border-t border-line hover:bg-slate-50/70">
                    <td className="px-4 py-3"><input type="checkbox" checked={selectedIds.includes(p.id)} onChange={(e) => setSelectedIds((old) => e.target.checked ? [...old, p.id] : old.filter((id) => id !== p.id))} /></td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-blue-100 text-xs font-bold text-blue-800">{initials}</span>
                        <span className="font-semibold text-ink">{p.name}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-muted">{p.id}</td>
                    <td className="px-4 py-3">{p.age}</td>
                    <td className="px-4 py-3 text-xs text-muted">
                      <div className="flex flex-col gap-0.5">
                        <span className="inline-flex items-center gap-1"><Phone size={11} /> {p.phone || 'Not set'}</span>
                        {p.email && <span className="inline-flex items-center gap-1"><Mail size={11} /> {p.email}</span>}
                      </div>
                    </td>
                    <td className="px-4 py-3">{p.caregiver}</td>
                    <td className="px-4 py-3 font-semibold">{medCount}</td>
                    <td className="px-4 py-3"><Badge text={s.online ? 'Online' : 'Pending'} /></td>
                    <td className="px-4 py-3"><Badge text={p.status === 'Inactive' ? 'Pending' : 'Online'} /></td>
                    <td className="px-4 py-3">
                      <div className="flex gap-1">
                        <button type="button" className={button} title="View Patient Profile" onClick={() => { setViewingId(p.id); setProfileTab('Overview') }}><Eye size={14} /></button>
                        <button type="button" className={button} title="Edit Patient" onClick={() => { setEditRow(p); setModal('edit') }}><Edit size={14} /></button>
                        <button type="button" className={button} title="Dispensing History" onClick={() => navigate('Dispensing History')}><History size={14} /></button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {filtered.length === 0 && (
            <div className="p-8 text-center">
              <Activity size={28} className="mx-auto text-muted" />
              <p className="mt-2 font-bold text-ink">No patients found.</p>
              <p className="mt-1 text-xs text-muted">Try changing your search or filters, or add a new patient.</p>
            </div>
          )}
        </div>
      </section>

      {modal && (
        <Modal title={editRow ? `Edit ${editRow.name}` : 'Add Patient'} onClose={() => { setModal(null); setEditRow(null) }}>
          <form className="grid gap-3 sm:grid-cols-2" onSubmit={handleSavePatient}>
            <Field title="Full Name"><input required name="name" defaultValue={editRow?.name ?? ''} className={input} placeholder="Enter patient name" /></Field>
            <Field title="Age"><input required type="number" min={0} name="age" defaultValue={editRow?.age ?? ''} className={input} placeholder="Age" /></Field>
            <Field title="Phone Number"><input name="phone" defaultValue={editRow?.phone ?? ''} className={input} placeholder="Phone number" /></Field>
            <Field title="Email Address"><input type="email" name="email" defaultValue={editRow?.email ?? ''} className={input} placeholder="Email (optional)" /></Field>
            <Field title="Caregiver Name"><input required name="caregiver" defaultValue={editRow?.caregiver ?? ''} className={input} placeholder="Assigned caregiver" /></Field>
            <Field title="Account Status"><select name="status" defaultValue={editRow?.status ?? 'Active'} className={input}><option value="Active">Active</option><option value="Inactive">Inactive</option></select></Field>
            <div className="sm:col-span-2"><Field title="Emergency Contact"><input name="emergencyContact" defaultValue={editRow?.emergencyContact ?? ''} className={input} placeholder="Emergency contact name & phone" /></Field></div>
            <div className="flex justify-end gap-2 pt-2 sm:col-span-2">
              <button type="button" className={button} onClick={() => { setModal(null); setEditRow(null) }}>Cancel</button>
              <button type="submit" className={primary}>Save Patient</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}

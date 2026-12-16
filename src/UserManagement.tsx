import { useState, type FormEvent } from 'react'
import { KeyRound, Pencil, Plus, Search, ShieldCheck, Trash2, UserCheck, UserMinus, Users } from 'lucide-react'
import { Badge, button, card, Field, input, Modal, primary } from './ui'

type ManagedUser = {
  id: string
  full_name: string
  email: string
  role: 'Admin' | 'User'
  status: 'Active' | 'Inactive'
  last_login: string | null
}

const INITIAL_USERS: ManagedUser[] = [
  { id: 'u-1', full_name: 'Dr. Alex Morgan', email: 'alex.morgan@smartdose.health', role: 'Admin', status: 'Active', last_login: 'Today, 09:15 AM IST' },
  { id: 'u-2', full_name: 'Eleanor Vance', email: 'eleanor.vance@smartdose.health', role: 'User', status: 'Active', last_login: 'Today, 08:40 AM IST' },
  { id: 'u-3', full_name: 'Arthur Pendelton', email: 'arthur.p@smartdose.health', role: 'User', status: 'Inactive', last_login: '12 Dec, 06:20 PM IST' },
]

export default function UserManagement() {
  const [users, setUsers] = useState<ManagedUser[]>(INITIAL_USERS)
  const [query, setQuery] = useState('')
  const [roleFilter, setRoleFilter] = useState('All')
  const [statusFilter, setStatusFilter] = useState('All')
  const [modal, setModal] = useState<'create' | 'edit' | 'reset' | null>(null)
  const [target, setTarget] = useState<ManagedUser | null>(null)
  const [notice, setNotice] = useState('')

  const filtered = users.filter((u) => {
    const matchQ = `${u.full_name} ${u.email}`.toLowerCase().includes(query.trim().toLowerCase())
    const matchR = roleFilter === 'All' || u.role === roleFilter
    const matchS = statusFilter === 'All' || u.status === statusFilter
    return matchQ && matchR && matchS
  })

  const total = users.length
  const activeCount = users.filter((u) => u.status === 'Active').length
  const inactiveCount = total - activeCount

  const handleCreate = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const d = new FormData(e.currentTarget)
    const email = String(d.get('email') || '').trim().toLowerCase()
    if (users.some((u) => u.email === email)) {
      setNotice('A user with this email already exists.')
      return
    }
    const created: ManagedUser = {
      id: `u-${Date.now()}`,
      full_name: String(d.get('full_name') || '').trim(),
      email,
      role: d.get('role') === 'Admin' ? 'Admin' : 'User',
      status: 'Active',
      last_login: 'Never',
    }
    setUsers((old) => [created, ...old])
    setModal(null)
    setNotice(`Created account for ${created.full_name}.`)
  }

  const handleEdit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!target) return
    const d = new FormData(e.currentTarget)
    setUsers((old) =>
      old.map((u) =>
        u.id === target.id
          ? { ...u, full_name: String(d.get('full_name') || u.full_name).trim(), role: d.get('role') === 'Admin' ? 'Admin' : 'User' }
          : u
      )
    )
    setModal(null)
    setNotice(`Updated ${target.full_name}.`)
  }

  const handleReset = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!target) return
    setModal(null)
    setNotice(`Password reset for ${target.email}.`)
  }

  const toggleStatus = (u: ManagedUser) => {
    const next = u.status === 'Active' ? 'Inactive' : 'Active'
    setUsers((old) => old.map((x) => (x.id === u.id ? { ...x, status: next } : x)))
    setNotice(`${u.full_name} marked ${next}.`)
  }

  const deleteUser = (u: ManagedUser) => {
    if (!confirm(`Delete user ${u.full_name} (${u.email})?`)) return
    setUsers((old) => old.filter((x) => x.id !== u.id))
    setNotice(`Deleted ${u.email}.`)
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-1.5 flex items-center gap-2 text-xs font-bold tracking-[.12em] text-blue-700 uppercase">
            <ShieldCheck size={15} /> Administrator Access Control
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-ink">User Management</h1>
          <p className="mt-1 text-sm text-muted">Provision, manage, and audit SmartDose user accounts. Public registration is disabled.</p>
        </div>
        <button type="button" className={primary} onClick={() => { setTarget(null); setModal('create') }}>
          <Plus size={16} /> Create New User
        </button>
      </div>

      {notice && <p role="status" className="rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-900">{notice}</p>}

      <div className="grid gap-3.5 sm:grid-cols-3">
        <div className={`${card} p-4`}><p className="text-xs font-semibold text-muted">Total Users</p><p className="mt-1 flex items-center gap-2 text-2xl font-extrabold text-ink"><Users size={20} className="text-brand" />{total}</p></div>
        <div className={`${card} p-4`}><p className="text-xs font-semibold text-muted">Active Users</p><p className="mt-1 flex items-center gap-2 text-2xl font-extrabold text-emerald-700"><UserCheck size={20} />{activeCount}</p></div>
        <div className={`${card} p-4`}><p className="text-xs font-semibold text-muted">Inactive Users</p><p className="mt-1 flex items-center gap-2 text-2xl font-extrabold text-slate-600"><UserMinus size={20} />{inactiveCount}</p></div>
      </div>

      <section className={`${card} overflow-hidden`}>
        <div className="flex flex-wrap items-center gap-3 border-b border-line p-4">
          <label className="relative flex-1 min-w-[200px]">
            <Search size={16} className="pointer-events-none absolute top-3.5 left-3 text-muted" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name or email…" className={`${input} pl-9`} />
          </label>
          <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className={`${input} w-auto`}>
            <option value="All">All roles</option><option value="Admin">Admin</option><option value="User">User</option>
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={`${input} w-auto`}>
            <option value="All">All statuses</option><option value="Active">Active</option><option value="Inactive">Inactive</option>
          </select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs text-muted uppercase">
              <tr><th className="px-4 py-3">Full Name</th><th className="px-4 py-3">Email</th><th className="px-4 py-3">Role</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Last Login</th><th className="px-4 py-3">Actions</th></tr>
            </thead>
            <tbody>
              {filtered.map((u) => (
                <tr key={u.id} className="border-t border-line">
                  <td className="px-4 py-3 font-semibold">{u.full_name}</td>
                  <td className="px-4 py-3 text-muted">{u.email}</td>
                  <td className="px-4 py-3"><span className="rounded-md bg-blue-50 px-2 py-0.5 text-xs font-bold text-blue-800">{u.role}</span></td>
                  <td className="px-4 py-3"><Badge text={u.status === 'Active' ? 'Online' : 'Pending'} /></td>
                  <td className="px-4 py-3 text-xs text-muted">{u.last_login || 'Never'}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1.5">
                      <button type="button" className={button} title="Edit user" onClick={() => { setTarget(u); setModal('edit') }}><Pencil size={14} /></button>
                      <button type="button" className={button} title="Reset password" onClick={() => { setTarget(u); setModal('reset') }}><KeyRound size={14} /></button>
                      <button type="button" className={button} onClick={() => toggleStatus(u)}>{u.status === 'Active' ? 'Deactivate' : 'Activate'}</button>
                      <button type="button" className={button} title="Delete user" onClick={() => deleteUser(u)}><Trash2 size={14} className="text-red-600" /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {modal === 'create' && (
        <Modal title="Create New User" onClose={() => setModal(null)}>
          <form className="grid gap-3.5" onSubmit={handleCreate}>
            <Field title="Full Name"><input required name="full_name" className={input} placeholder="Jane Doe" /></Field>
            <Field title="Email Address"><input required type="email" name="email" className={input} placeholder="jane.doe@smartdose.health" /></Field>
            <Field title="Initial Password"><input required type="password" minLength={8} name="password" className={input} placeholder="Minimum 8 characters" /></Field>
            <Field title="Role"><select name="role" className={input}><option value="User">User</option><option value="Admin">Admin</option></select></Field>
            <div className="flex justify-end gap-2 pt-2"><button type="button" className={button} onClick={() => setModal(null)}>Cancel</button><button type="submit" className={primary}>Create User</button></div>
          </form>
        </Modal>
      )}

      {modal === 'edit' && target && (
        <Modal title={`Edit ${target.full_name}`} onClose={() => setModal(null)}>
          <form className="grid gap-3.5" onSubmit={handleEdit}>
            <Field title="Full Name"><input required name="full_name" defaultValue={target.full_name} className={input} /></Field>
            <Field title="Role"><select name="role" defaultValue={target.role} className={input}><option value="User">User</option><option value="Admin">Admin</option></select></Field>
            <div className="flex justify-end gap-2 pt-2"><button type="button" className={button} onClick={() => setModal(null)}>Cancel</button><button type="submit" className={primary}>Save</button></div>
          </form>
        </Modal>
      )}

      {modal === 'reset' && target && (
        <Modal title={`Reset Password · ${target.email}`} onClose={() => setModal(null)}>
          <form className="grid gap-3.5" onSubmit={handleReset}>
            <Field title="New Password"><input required type="password" minLength={8} name="password" className={input} placeholder="Minimum 8 characters" /></Field>
            <div className="flex justify-end gap-2 pt-2"><button type="button" className={button} onClick={() => setModal(null)}>Cancel</button><button type="submit" className={primary}>Reset Password</button></div>
          </form>
        </Modal>
      )}
    </div>
  )
}

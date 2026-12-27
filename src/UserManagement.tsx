import { useCallback, useEffect, useState, type FormEvent } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Mail,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserMinus,
  Users,
} from 'lucide-react'
import { api, ApiError, type AuthUser, type ResetRequest, type UserStatus } from './api'
import { Badge, button, card, Field, input, Modal, primary } from './ui'
import CustomSelect from './components/CustomSelect'

function formatDateTime(iso: string | null) {
  if (!iso) return 'Never'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export default function UserManagement({ onUnauthorized }: { onUnauthorized?: () => void }) {
  const [users, setUsers] = useState<AuthUser[]>([])
  const [resetRequests, setResetRequests] = useState<ResetRequest[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [formError, setFormError] = useState('')
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  const [query, setQuery] = useState('')
  const [roleFilter, setRoleFilter] = useState('All')
  const [statusFilter, setStatusFilter] = useState('All')

  const [modal, setModal] = useState<'create' | 'edit' | 'reset' | 'delete' | null>(null)
  const [target, setTarget] = useState<AuthUser | null>(null)
  const [showPw, setShowPw] = useState(false)
  const [showConfirmPw, setShowConfirmPw] = useState(false)

  const handleApiError = useCallback(
    (err: unknown, fallback: string) => {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized?.()
        return err.message
      }
      return err instanceof Error ? err.message : fallback
    },
    [onUnauthorized],
  )

  const fetchData = useCallback(async () => {
    setLoading(true)
    setLoadError('')
    try {
      const [usersRes, reqRes] = await Promise.all([api.listUsers(), api.listResetRequests()])
      setUsers(usersRes.users)
      setResetRequests(reqRes.requests)
    } catch (err) {
      setLoadError(handleApiError(err, 'Failed to load user accounts from the backend.'))
    } finally {
      setLoading(false)
    }
  }, [handleApiError])

  useEffect(() => {
    void fetchData()
  }, [fetchData])

  const filtered = users.filter((u) => {
    const q = query.trim().toLowerCase()
    const matchQ = !q || `${u.name} ${u.email} ${u.phone}`.toLowerCase().includes(q)
    const matchR = roleFilter === 'All' || u.role === roleFilter
    const matchS = statusFilter === 'All' || u.status === statusFilter
    return matchQ && matchR && matchS
  })

  const clients = users.filter((u) => u.role === 'CLIENT')
  const activeClients = clients.filter((u) => u.status === 'Active').length
  const inactiveClients = clients.length - activeClients
  const pendingResets = resetRequests.filter((r) => r.status === 'Pending')

  const openModal = (next: 'create' | 'edit' | 'reset' | 'delete', user: AuthUser | null = null) => {
    setTarget(user)
    setFormError('')
    setShowPw(false)
    setShowConfirmPw(false)
    setModal(next)
  }

  const handleCreate = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setFormError('')
    const d = new FormData(e.currentTarget)
    const name = String(d.get('name') || '').trim()
    const email = String(d.get('email') || '').trim().toLowerCase()
    const phone = String(d.get('phone') || '').trim()
    const password = String(d.get('password') || '')
    const confirmPassword = String(d.get('confirmPassword') || '')
    const status: UserStatus = d.get('status') === 'Inactive' ? 'Inactive' : 'Active'

    if (name.length < 2) return setFormError('Client name must be at least 2 characters.')
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setFormError('Please enter a valid email address.')
    if (password.length < 8) return setFormError('Temporary password must be at least 8 characters.')
    if (password !== confirmPassword) return setFormError('Password and confirm password do not match.')

    setSaving(true)
    try {
      const res = await api.createUser({ name, email, phone, password, confirmPassword, status })
      setModal(null)
      setNotice({ type: 'success', text: res.message || `Created CLIENT account for ${res.user.name}.` })
      await fetchData()
    } catch (err) {
      setFormError(handleApiError(err, 'Unable to create client account.'))
    } finally {
      setSaving(false)
    }
  }

  const handleEdit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!target) return
    setFormError('')
    const d = new FormData(e.currentTarget)
    const name = String(d.get('name') || '').trim()
    const email = String(d.get('email') || '').trim().toLowerCase()
    const phone = String(d.get('phone') || '').trim()
    const status: UserStatus = target.is_primary_admin
      ? 'Active'
      : d.get('status') === 'Inactive'
        ? 'Inactive'
        : 'Active'

    if (name.length < 2) return setFormError('Name must be at least 2 characters.')
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setFormError('Please enter a valid email address.')

    setSaving(true)
    try {
      const res = await api.updateUser(target.id, { name, email, phone, status })
      setModal(null)
      setNotice({ type: 'success', text: res.message || `Updated ${res.user.name}.` })
      await fetchData()
    } catch (err) {
      setFormError(handleApiError(err, 'Unable to update user account.'))
    } finally {
      setSaving(false)
    }
  }

  const handleReset = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!target) return
    setFormError('')
    const d = new FormData(e.currentTarget)
    const password = String(d.get('password') || '')
    const confirmPassword = String(d.get('confirmPassword') || '')

    if (password.length < 8) return setFormError('New password must be at least 8 characters.')
    if (password !== confirmPassword) return setFormError('Password and confirm password do not match.')

    setSaving(true)
    try {
      const res = await api.resetUserPassword(target.id, password, confirmPassword)
      setModal(null)
      setNotice({ type: 'success', text: res.message })
      await fetchData()
    } catch (err) {
      setFormError(handleApiError(err, 'Unable to reset password.'))
    } finally {
      setSaving(false)
    }
  }

  const toggleStatus = async (u: AuthUser) => {
    const next: UserStatus = u.status === 'Active' ? 'Inactive' : 'Active'
    setNotice(null)
    try {
      const res = await api.updateUserStatus(u.id, next)
      setNotice({ type: 'success', text: res.message })
      await fetchData()
    } catch (err) {
      setNotice({ type: 'error', text: handleApiError(err, 'Unable to update account status.') })
    }
  }

  const confirmDelete = async () => {
    if (!target) return
    setSaving(true)
    setFormError('')
    try {
      const res = await api.deleteUser(target.id)
      setModal(null)
      setNotice({ type: 'success', text: res.message })
      await fetchData()
    } catch (err) {
      setFormError(handleApiError(err, 'Unable to delete account.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-1.5 flex items-center gap-2 text-xs font-bold tracking-[.12em] text-blue-700 uppercase">
            <ShieldCheck size={15} /> MediMate Administrator Access Control
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-ink">User Management</h1>
          <p className="mt-1 text-sm text-muted">
            Create, manage, and audit MediMate client accounts directly from the backend database. Public registration is disabled.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button} onClick={() => void fetchData()} disabled={loading}>
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
          <button type="button" className={primary} onClick={() => openModal('create')}>
            <Plus size={16} /> Create Client Account
          </button>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className={`flex items-center gap-2 rounded-lg border px-4 py-2.5 text-sm font-semibold ${
            notice.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {notice.type === 'success' ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
          <span>{notice.text}</span>
        </div>
      )}

      {loadError && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800">
          {loadError}
        </div>
      )}

      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <div className={`${card} p-4`}>
          <p className="text-xs font-semibold text-muted">Total Accounts</p>
          <p className="mt-1 flex items-center gap-2 text-2xl font-extrabold text-ink">
            <Users size={20} className="text-brand" />
            {users.length}
          </p>
        </div>
        <div className={`${card} p-4`}>
          <p className="text-xs font-semibold text-muted">Active Clients</p>
          <p className="mt-1 flex items-center gap-2 text-2xl font-extrabold text-emerald-700">
            <UserCheck size={20} />
            {activeClients}
          </p>
        </div>
        <div className={`${card} p-4`}>
          <p className="text-xs font-semibold text-muted">Inactive Clients</p>
          <p className="mt-1 flex items-center gap-2 text-2xl font-extrabold text-slate-600">
            <UserMinus size={20} />
            {inactiveClients}
          </p>
        </div>
        <div className={`${card} p-4`}>
          <p className="text-xs font-semibold text-muted">Pending Password Resets</p>
          <p className="mt-1 flex items-center gap-2 text-2xl font-extrabold text-amber-700">
            <KeyRound size={20} />
            {pendingResets.length}
          </p>
        </div>
      </div>

      <section className={`${card} overflow-hidden`}>
        <div className="flex flex-wrap items-center gap-3 border-b border-line p-4">
          <label className="relative min-w-[220px] flex-1">
            <Search size={16} className="pointer-events-none absolute top-3.5 left-3 text-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Enter your name or email"
              className={`${input} pl-9`}
            />
          </label>
          <CustomSelect value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} aria-label="Filter by role" className={`${input} w-auto`}>
            <option value="All">All roles</option>
            <option value="ADMIN">ADMIN</option>
            <option value="CLIENT">CLIENT</option>
          </CustomSelect>
          <CustomSelect value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by status" className={`${input} w-auto`}>
            <option value="All">All statuses</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </CustomSelect>
        </div>

        <div className="overflow-x-auto">
          {loading ? (
            <div className="flex items-center justify-center gap-2 p-8 text-sm text-muted">
              <Loader2 size={18} className="animate-spin text-brand" /> Loading accounts from database…
            </div>
          ) : filtered.length === 0 ? (
            <p className="p-8 text-center text-sm text-muted">No accounts match your search or filter criteria.</p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-muted uppercase">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Created</th>
                  <th className="px-4 py-3">Last Login</th>
                  <th className="px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((u) => (
                  <tr key={u.id} className="border-t border-line">
                    <td className="px-4 py-3 font-semibold text-ink">
                      {u.name}
                      {u.is_primary_admin && (
                        <span className="ml-2 rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-800 uppercase">
                          Owner
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-muted">{u.email}</td>
                    <td className="px-4 py-3 text-muted">{u.phone || '—'}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-md px-2 py-0.5 text-xs font-bold ${
                          u.role === 'ADMIN' ? 'bg-indigo-50 text-indigo-800' : 'bg-blue-50 text-blue-800'
                        }`}
                      >
                        {u.role}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <Badge text={u.status === 'Active' ? 'Online' : 'Pending'} />
                      <span className="sr-only">{u.status}</span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-muted">{formatDateTime(u.created_at)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-muted">{formatDateTime(u.last_login)}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        <button type="button" className={button} title="Edit account" onClick={() => openModal('edit', u)}>
                          <Pencil size={14} />
                        </button>
                        <button type="button" className={button} title="Reset password" onClick={() => openModal('reset', u)}>
                          <KeyRound size={14} />
                        </button>
                        {!u.is_primary_admin && (
                          <>
                            <button type="button" className={button} onClick={() => void toggleStatus(u)}>
                              {u.status === 'Active' ? 'Deactivate' : 'Activate'}
                            </button>
                            <button type="button" className={button} title="Delete client" onClick={() => openModal('delete', u)}>
                              <Trash2 size={14} className="text-red-600" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {pendingResets.length > 0 && (
        <section className={`${card} overflow-hidden`}>
          <div className="border-b border-line px-5 py-3.5">
            <h2 className="flex items-center gap-2 text-sm font-bold text-ink">
              <KeyRound size={16} className="text-amber-600" /> Pending Password Reset Requests
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              Submitted from the login screen. Reset the corresponding user's password to resolve their request.
            </p>
          </div>
          <div className="divide-y divide-line">
            {pendingResets.map((req) => {
              const match = users.find((u) => u.email.toLowerCase() === req.email.toLowerCase())
              return (
                <div key={req.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                  <div>
                    <p className="font-semibold text-ink">{req.email}</p>
                    <p className="text-xs text-muted">
                      Requested {formatDateTime(req.requested_at)}
                      {req.note ? ` · "${req.note}"` : ''}
                    </p>
                  </div>
                  {match ? (
                    <button type="button" className={button} onClick={() => openModal('reset', match)}>
                      <KeyRound size={14} /> Reset Password
                    </button>
                  ) : (
                    <span className="text-xs font-medium text-muted">No matching account found</span>
                  )}
                </div>
              )
            })}
          </div>
        </section>
      )}

      {modal === 'create' && (
        <Modal title="Create Client Account" onClose={() => setModal(null)}>
          <form className="grid gap-3.5" autoComplete="off" onSubmit={(e) => void handleCreate(e)}>
            <Field title="Client Name">
              <input required minLength={2} name="name" autoComplete="off" className={input} placeholder="Enter your client name" />
            </Field>
            <Field title="Email Address">
              <div className="relative">
                <Mail size={16} className="pointer-events-none absolute top-3.5 left-3 text-muted" />
                <input required type="email" name="email" autoComplete="off" autoCapitalize="none" spellCheck={false} className={`${input} pl-9`} placeholder="Enter your email address" />
              </div>
            </Field>
            <Field title="Phone Number">
              <div className="relative">
                <Phone size={16} className="pointer-events-none absolute top-3.5 left-3 text-muted" />
                <input type="tel" name="phone" autoComplete="off" className={`${input} pl-9`} placeholder="Enter your phone number" />
              </div>
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field title="Temporary Password">
                <div className="relative">
                  <input
                    required
                    type={showPw ? 'text' : 'password'}
                    minLength={8}
                    name="password"
                    autoComplete="new-password"
                    className={`${input} pr-10`}
                    placeholder="Enter your temporary password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((v) => !v)}
                    aria-label={showPw ? 'Hide password' : 'Show password'}
                    className="absolute top-2.5 right-2 grid size-6 place-items-center text-muted hover:text-ink"
                  >
                    {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </Field>
              <Field title="Confirm Password">
                <div className="relative">
                  <input
                    required
                    type={showConfirmPw ? 'text' : 'password'}
                    minLength={8}
                    name="confirmPassword"
                    autoComplete="new-password"
                    className={`${input} pr-10`}
                    placeholder="Enter your confirm password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPw((v) => !v)}
                    aria-label={showConfirmPw ? 'Hide password' : 'Show password'}
                    className="absolute top-2.5 right-2 grid size-6 place-items-center text-muted hover:text-ink"
                  >
                    {showConfirmPw ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field title="Account Status">
                <CustomSelect name="status" defaultValue="Active" className={input}>
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </CustomSelect>
              </Field>
              <Field title="Assigned Role">
                <input readOnly value="CLIENT" className={`${input} bg-slate-50 font-semibold text-blue-800`} />
              </Field>
            </div>
            <p className="text-xs text-muted">
              Only the authorized owner holds the <strong className="text-ink">ADMIN</strong> role. All newly created accounts are assigned <strong className="text-ink">CLIENT</strong> access.
            </p>
            {formError && (
              <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800">
                {formError}
              </p>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" className={button} onClick={() => setModal(null)} disabled={saving}>
                Cancel
              </button>
              <button type="submit" className={primary} disabled={saving}>
                {saving && <Loader2 size={15} className="animate-spin" />}
                {saving ? 'Creating…' : 'Create Client Account'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {modal === 'edit' && target && (
        <Modal title={`Edit ${target.name}`} onClose={() => setModal(null)}>
          <form className="grid gap-3.5" onSubmit={(e) => void handleEdit(e)}>
            <Field title="Full Name">
              <input required minLength={2} name="name" defaultValue={target.name} className={input} placeholder="Enter your full name" />
            </Field>
            <Field title="Email Address">
              <input required type="email" name="email" defaultValue={target.email} className={input} placeholder="Enter your email address" />
            </Field>
            <Field title="Phone Number">
              <input type="tel" name="phone" defaultValue={target.phone} className={input} placeholder="Enter your phone number" />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field title="Account Status">
                <CustomSelect name="status" defaultValue={target.status} disabled={target.is_primary_admin} className={input}>
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </CustomSelect>
              </Field>
              <Field title="Role">
                <input readOnly value={target.role} className={`${input} bg-slate-50 font-semibold text-blue-800`} />
              </Field>
            </div>
            {formError && (
              <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800">
                {formError}
              </p>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" className={button} onClick={() => setModal(null)} disabled={saving}>
                Cancel
              </button>
              <button type="submit" className={primary} disabled={saving}>
                {saving && <Loader2 size={15} className="animate-spin" />}
                {saving ? 'Saving…' : 'Save Changes'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {modal === 'reset' && target && (
        <Modal title={`Reset Password · ${target.email}`} onClose={() => setModal(null)}>
          <form className="grid gap-3.5" onSubmit={(e) => void handleReset(e)}>
            <Field title="New Password">
              <div className="relative">
                <input
                  required
                  type={showPw ? 'text' : 'password'}
                  minLength={8}
                  name="password"
                  className={`${input} pr-10`}
                  placeholder="Enter your new password"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                  className="absolute top-2.5 right-2 grid size-6 place-items-center text-muted hover:text-ink"
                >
                  {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </Field>
            <Field title="Confirm New Password">
              <input
                required
                type={showPw ? 'text' : 'password'}
                minLength={8}
                name="confirmPassword"
                className={input}
                placeholder="Enter your confirm new password"
              />
            </Field>
            {formError && (
              <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800">
                {formError}
              </p>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" className={button} onClick={() => setModal(null)} disabled={saving}>
                Cancel
              </button>
              <button type="submit" className={primary} disabled={saving}>
                {saving && <Loader2 size={15} className="animate-spin" />}
                {saving ? 'Resetting…' : 'Reset Password'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {modal === 'delete' && target && (
        <Modal title="Delete Client Account" onClose={() => setModal(null)}>
          <div className="space-y-4">
            <p className="text-sm text-muted">
              Are you sure you want to permanently delete the client account for{' '}
              <strong className="text-ink">{target.name}</strong> ({target.email})? They will immediately lose access to MediMate.
            </p>
            {formError && (
              <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800">
                {formError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" className={button} onClick={() => setModal(null)} disabled={saving}>
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void confirmDelete()}
                disabled={saving}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700 disabled:bg-red-400"
              >
                {saving && <Loader2 size={15} className="animate-spin" />}
                {saving ? 'Deleting…' : 'Delete Account'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}

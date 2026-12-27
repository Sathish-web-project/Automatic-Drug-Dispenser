import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Building2, Eye, EyeOff, KeyRound, Loader2, Pencil, Plus, RefreshCw, Search, Trash2, Users } from 'lucide-react'
import { api, type ClientRecord, type PatientActivity, type PatientRecord, type ResetRequest, type UserStatus } from '../../api'
import { Badge, button, card, danger, Field, input, Modal, primary, select } from '../../ui'
import CustomSelect from '../../components/CustomSelect'

function fmt(iso?: string | null) {
  if (!iso) return 'Never'
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

export default function ClientManagement({ onOpenPatient }: { onOpenPatient: (id: string) => void }) {
  const [clients, setClients] = useState<ClientRecord[]>([])
  const [resets, setResets] = useState<ResetRequest[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const [formError, setFormError] = useState('')
  const [createUnlocked, setCreateUnlocked] = useState(false)
  const [modal, setModal] = useState<'create' | 'edit' | 'reset' | 'delete' | 'details' | null>(null)
  const [target, setTarget] = useState<ClientRecord | null>(null)
  const [detailData, setDetailData] = useState<{ patients: PatientRecord[]; activity: PatientActivity[] } | null>(null)
  const [showPw, setShowPw] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [cRes, rRes] = await Promise.all([api.listClients(search, statusFilter), api.listResetRequests()])
      setClients(cRes.clients)
      setResets(rRes.requests.filter((r) => r.status === 'Pending'))
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to load clients.' })
    } finally {
      setLoading(false)
    }
  }, [search, statusFilter])

  useEffect(() => {
    void load()
  }, [load])

  const openDetails = async (c: ClientRecord) => {
    setTarget(c)
    setModal('details')
    setDetailData(null)
    try {
      const res = await api.clientDetails(c.id)
      setDetailData({ patients: res.patients, activity: res.activity })
    } catch {
      setDetailData({ patients: [], activity: [] })
    }
  }

  const handleCreate = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setFormError('')
    const d = new FormData(e.currentTarget)
    const password = String(d.get('password') || '')
    const confirmPassword = String(d.get('confirmPassword') || '')
    if (password !== confirmPassword) return setFormError('Passwords do not match.')
    setSaving(true)
    try {
      const res = await api.createClient({
        name: String(d.get('name') || ''),
        email: String(d.get('email') || ''),
        phone: String(d.get('phone') || ''),
        address: String(d.get('address') || ''),
        password,
        confirmPassword,
        status: d.get('status') === 'Inactive' ? 'Inactive' : 'Active',
      })
      setModal(null)
      setNotice({ type: 'ok', text: res.message })
      await load()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to create client.')
    } finally {
      setSaving(false)
    }
  }

  const handleEdit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!target) return
    setFormError('')
    const d = new FormData(e.currentTarget)
    setSaving(true)
    try {
      const res = await api.updateClient(target.id, {
        name: String(d.get('name') || ''),
        email: String(d.get('email') || ''),
        phone: String(d.get('phone') || ''),
        address: String(d.get('address') || ''),
        status: d.get('status') === 'Inactive' ? 'Inactive' : 'Active',
      })
      setModal(null)
      setNotice({ type: 'ok', text: res.message })
      await load()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to update client.')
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
    if (password !== confirmPassword) return setFormError('Passwords do not match.')
    setSaving(true)
    try {
      const res = await api.resetClientPassword(target.id, password, confirmPassword)
      setModal(null)
      setNotice({ type: 'ok', text: res.message })
      await load()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to reset password.')
    } finally {
      setSaving(false)
    }
  }

  const toggleStatus = async (c: ClientRecord) => {
    const next: UserStatus = c.status === 'Active' ? 'Inactive' : 'Active'
    try {
      const res = await api.updateClientStatus(c.id, next)
      setNotice({ type: 'ok', text: res.message })
      await load()
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Status update failed.' })
    }
  }

  const handleDelete = async () => {
    if (!target) return
    setSaving(true)
    try {
      const res = await api.deleteClient(target.id)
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
          <p className="text-xs font-bold tracking-[.12em] text-blue-700 uppercase">Admin Only · Multi-Client Registry</p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-ink">Client Management</h1>
          <p className="mt-1 text-sm text-muted">Create and manage independent client accounts. Clients can only monitor patients assigned to them.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" className={button} onClick={() => void load()}><RefreshCw size={15} /> Refresh</button>
          <button type="button" className={primary} onClick={() => { setFormError(''); setShowPw(false); setModal('create') }}><Plus size={16} /> Create Client</button>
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
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Enter your client name" className={`${input} pl-9`} />
          </label>
          <CustomSelect value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={select} aria-label="Filter client status">
            <option value="All">All statuses</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </CustomSelect>
        </div>

        <div className="overflow-x-auto">
          {loading ? (
            <div className="flex items-center justify-center gap-2 p-8 text-sm text-muted"><Loader2 size={16} className="animate-spin text-brand" /> Loading clients…</div>
          ) : clients.length === 0 ? (
            <div className="p-10 text-center">
              <Building2 size={28} className="mx-auto mb-2 text-muted" />
              <p className="text-sm font-semibold text-ink">No client accounts yet</p>
              <p className="mt-1 text-xs text-muted">Click "Create Client" to provision your first independent monitoring client.</p>
            </div>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-muted uppercase">
                <tr>
                  <th className="whitespace-nowrap px-4 py-3">Client ID</th>
                  <th className="px-4 py-3">Client Name</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3">Patients</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="whitespace-nowrap px-4 py-3">Last Login</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {clients.map((c) => (
                  <tr key={c.id} className="border-t border-line transition hover:bg-slate-50/60">
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-bold text-blue-800">{c.id}</td>
                    <td className="min-w-[160px] px-4 py-3"><p className="font-semibold text-ink">{c.client_name}</p><p className="line-clamp-1 text-xs text-muted">{c.address || 'No address added'}</p></td>
                    <td className="whitespace-nowrap px-4 py-3"><p className="text-xs font-medium text-ink">{c.email}</p><p className="text-xs text-muted">{c.phone || 'No phone added'}</p></td>
                    <td className="px-4 py-3"><button type="button" className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2.5 py-1 text-xs font-bold text-blue-800 transition hover:bg-blue-100" onClick={() => void openDetails(c)} title="View assigned patients"><Users size={13} />{c.patient_count ?? 0}</button></td>
                    <td className="whitespace-nowrap px-4 py-3"><Badge text={c.status} /></td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-muted">{fmt(c.last_login)}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-nowrap items-center justify-end gap-1.5">
                        <button type="button" className={`${button} min-h-8 px-2`} title="View client profile & patients" aria-label="View client" onClick={() => void openDetails(c)}><Eye size={14} /></button>
                        <button type="button" className={`${button} min-h-8 px-2`} title="Edit client" aria-label="Edit client" onClick={() => { setTarget(c); setFormError(''); setModal('edit') }}><Pencil size={14} /></button>
                        <button type="button" className={`${button} min-h-8 px-2`} title="Reset password" aria-label="Reset password" onClick={() => { setTarget(c); setFormError(''); setShowPw(false); setModal('reset') }}><KeyRound size={14} /></button>
                        <button type="button" className={`${button} min-h-8 whitespace-nowrap px-2.5 text-xs`} onClick={() => void toggleStatus(c)}>{c.status === 'Active' ? 'Deactivate' : 'Activate'}</button>
                        <button type="button" className={`${button} min-h-8 px-2 hover:bg-red-50`} title="Delete or archive client" aria-label="Delete client" onClick={() => { setTarget(c); setFormError(''); setModal('delete') }}><Trash2 size={14} className="text-red-600" /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {resets.length > 0 && (
        <section className={`${card} overflow-hidden`}>
          <div className="border-b border-line px-5 py-3"><h2 className="text-sm font-bold">Pending Password Reset Requests</h2></div>
          <div className="divide-y divide-line">
            {resets.map((r) => {
              const matched = clients.find((c) => c.email?.toLowerCase() === r.email.toLowerCase())
              return (
                <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                  <div><p className="font-semibold">{r.email}</p><p className="text-xs text-muted">{fmt(r.requested_at)}{r.note ? ` · ${r.note}` : ''}</p></div>
                  {matched && <button type="button" className={button} onClick={() => { setTarget(matched); setFormError(''); setModal('reset') }}><KeyRound size={14} /> Reset Password</button>}
                </div>
              )
            })}
          </div>
        </section>
      )}

      {modal === 'create' && (
        <Modal title="Create Client Account" onClose={() => { setModal(null); setCreateUnlocked(false) }}>
          <form className="grid gap-3.5" autoComplete="off" onSubmit={(e) => void handleCreate(e)}>
            <Field title="Client Name"><input required name="name" autoComplete="off" className={input} placeholder="Enter your client name" /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field title="Email Address">
                <input
                  required
                  type="email"
                  name="email"
                  autoComplete="off"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  readOnly={!createUnlocked}
                  onFocus={() => setCreateUnlocked(true)}
                  onMouseDown={() => setCreateUnlocked(true)}
                  onTouchStart={() => setCreateUnlocked(true)}
                  className={input}
                  placeholder="Enter your email address"
                />
              </Field>
              <Field title="Phone Number"><input name="phone" autoComplete="off" className={input} placeholder="Enter your phone number" /></Field>
            </div>
            <Field title="Address"><input name="address" autoComplete="off" className={input} placeholder="Enter your address" /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field title="Password">
                <div className="relative">
                  <input
                    required
                    minLength={8}
                    type={showPw ? 'text' : 'password'}
                    name="password"
                    autoComplete="new-password"
                    readOnly={!createUnlocked}
                    onFocus={() => setCreateUnlocked(true)}
                    onMouseDown={() => setCreateUnlocked(true)}
                    onTouchStart={() => setCreateUnlocked(true)}
                    className={`${input} pr-10`}
                    placeholder="Enter your password"
                  />
                  <button type="button" onClick={() => setShowPw((v) => !v)} className="absolute top-2.5 right-2 text-muted">{showPw ? <EyeOff size={15} /> : <Eye size={15} />}</button>
                </div>
              </Field>
              <Field title="Confirm Password">
                <input
                  required
                  minLength={8}
                  type={showPw ? 'text' : 'password'}
                  name="confirmPassword"
                  autoComplete="new-password"
                  readOnly={!createUnlocked}
                  onFocus={() => setCreateUnlocked(true)}
                  onMouseDown={() => setCreateUnlocked(true)}
                  onTouchStart={() => setCreateUnlocked(true)}
                  className={input}
                  placeholder="Enter your confirm password"
                />
              </Field>
            </div>
            <Field title="Account Status"><CustomSelect name="status" className={input} defaultValue="Active"><option value="Active">Active</option><option value="Inactive">Inactive</option></CustomSelect></Field>
            {formError && <p role="alert" className="text-xs font-semibold text-red-700">{formError}</p>}
            <div className="flex justify-end gap-2 pt-2"><button type="button" className={button} onClick={() => { setModal(null); setCreateUnlocked(false) }}>Cancel</button><button type="submit" className={primary} disabled={saving}>{saving ? 'Creating…' : 'Create Client'}</button></div>
          </form>
        </Modal>
      )}

      {modal === 'edit' && target && (
        <Modal title={`Edit Client · ${target.id}`} onClose={() => setModal(null)}>
          <form className="grid gap-3.5" onSubmit={(e) => void handleEdit(e)}>
            <Field title="Client Name"><input required name="name" defaultValue={target.client_name} className={input} placeholder="Enter your client name" /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field title="Email"><input required type="email" name="email" defaultValue={target.email} className={input} placeholder="Enter your email" /></Field>
              <Field title="Phone"><input name="phone" defaultValue={target.phone} className={input} placeholder="Enter your phone number" /></Field>
            </div>
            <Field title="Address"><input name="address" defaultValue={target.address} className={input} placeholder="Enter your address" /></Field>
            <Field title="Status"><CustomSelect name="status" defaultValue={target.status} className={input}><option value="Active">Active</option><option value="Inactive">Inactive</option></CustomSelect></Field>
            {formError && <p role="alert" className="text-xs font-semibold text-red-700">{formError}</p>}
            <div className="flex justify-end gap-2"><button type="button" className={button} onClick={() => setModal(null)}>Cancel</button><button type="submit" className={primary} disabled={saving}>Save Changes</button></div>
          </form>
        </Modal>
      )}

      {modal === 'reset' && target && (
        <Modal title={`Reset Password · ${target.client_name}`} onClose={() => { setModal(null); setCreateUnlocked(false) }}>
          <form className="grid gap-3.5" autoComplete="off" onSubmit={(e) => void handleReset(e)}>
            <Field title="New Password"><input required minLength={8} type={showPw ? 'text' : 'password'} name="password" autoComplete="new-password" readOnly={!createUnlocked} onFocus={() => setCreateUnlocked(true)} onMouseDown={() => setCreateUnlocked(true)} className={input} placeholder="Enter your new password" /></Field>
            <Field title="Confirm Password"><input required minLength={8} type={showPw ? 'text' : 'password'} name="confirmPassword" autoComplete="new-password" readOnly={!createUnlocked} onFocus={() => setCreateUnlocked(true)} onMouseDown={() => setCreateUnlocked(true)} className={input} placeholder="Enter your confirm password" /></Field>
            {formError && <p role="alert" className="text-xs font-semibold text-red-700">{formError}</p>}
            <div className="flex justify-end gap-2"><button type="button" className={button} onClick={() => { setModal(null); setCreateUnlocked(false) }}>Cancel</button><button type="submit" className={primary} disabled={saving}>Reset Password</button></div>
          </form>
        </Modal>
      )}

      {modal === 'delete' && target && (
        <Modal title="Delete / Archive Client Account" onClose={() => setModal(null)}>
          <div className="space-y-3 text-sm text-muted">
            <p>You are about to remove <strong className="text-ink">{target.client_name}</strong> ({target.id} · {target.email}).</p>
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-900">
              If this client has assigned patients ({target.patient_count ?? 0}) or historical dispensing/alert records, the account will be <strong>safely deactivated (archived)</strong> instead of permanently deleted so all medical history remains intact.
            </div>
          </div>
          {formError && <p role="alert" className="mt-2 text-xs font-semibold text-red-700">{formError}</p>}
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className={button} onClick={() => setModal(null)}>Cancel</button>
            <button type="button" className={danger} onClick={() => void handleDelete()} disabled={saving}>
              {saving ? 'Processing…' : (target.patient_count ?? 0) > 0 ? 'Archive Client' : 'Delete Client'}
            </button>
          </div>
        </Modal>
      )}

      {modal === 'details' && target && (
        <Modal title={`Client Profile · ${target.client_name} (${target.id})`} wide onClose={() => setModal(null)}>
          {!detailData ? (
            <div className="flex items-center justify-center gap-2 p-6 text-sm text-muted"><Loader2 size={16} className="animate-spin text-brand" /> Loading client profile…</div>
          ) : (
            <div className="space-y-5">
              <div className="grid gap-3 rounded-xl border border-line bg-slate-50/70 p-4 text-xs sm:grid-cols-3">
                <div>
                  <p className="font-bold tracking-wider text-muted uppercase">Personal &amp; Contact</p>
                  <p className="mt-1 font-semibold text-ink">{target.client_name}</p>
                  <p className="text-muted">{target.email || '—'}</p>
                  <p className="text-muted">{target.phone || '—'}</p>
                </div>
                <div>
                  <p className="font-bold tracking-wider text-muted uppercase">Address</p>
                  <p className="mt-1 text-ink">{target.address || 'No address recorded'}</p>
                </div>
                <div>
                  <p className="font-bold tracking-wider text-muted uppercase">Account Status</p>
                  <div className="mt-1"><Badge text={target.status} /></div>
                  <p className="mt-1.5 text-muted">Created: {fmt(target.created_at)}</p>
                  <p className="text-muted">Last login: {fmt(target.last_login)}</p>
                </div>
              </div>
              <div>
                <h3 className="mb-2 text-sm font-bold">Assigned Patients ({detailData.patients.length})</h3>
                {detailData.patients.length === 0 ? (
                  <p className="text-sm text-muted">No patients assigned to this client yet.</p>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {detailData.patients.map((p) => (
                      <button key={p.id} type="button" onClick={() => { setModal(null); onOpenPatient(p.id) }} className="flex items-center justify-between rounded-lg border border-line p-3 text-left transition hover:border-brand hover:bg-blue-50/60">
                        <div><p className="font-bold text-ink">{p.patient_name}</p><p className="font-mono text-xs text-muted">{p.id} · {p.device_id || 'No device'}</p></div>
                        <Badge text={p.hardware_status || 'Idle'} />
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div>
                <h3 className="mb-2 text-sm font-bold">Recent Client Activity</h3>
                {detailData.activity.length === 0 ? (
                  <p className="text-sm text-muted">No activity yet.</p>
                ) : (
                  <div className="max-h-56 divide-y divide-line overflow-y-auto rounded-lg border border-line">
                    {detailData.activity.map((a) => (
                      <div key={a.id} className="px-3.5 py-2 text-xs">
                        <p className="font-semibold">{a.patient_name} · <span className="text-brand">{a.event_type.replaceAll('_', ' ')}</span></p>
                        <p className="text-muted">{a.event_details}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </Modal>
      )}
    </div>
  )
}

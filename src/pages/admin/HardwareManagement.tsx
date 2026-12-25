import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Box, Cpu, KeyRound, Loader2, Pencil, Plus, RefreshCw, Search, Trash2 } from 'lucide-react'
import { api, type HardwareDevice, type PatientRecord } from '../../api'
import HardwareArchitecture from '../../HardwareArchitecture'
import { Badge, button, card, danger, Field, input, Modal, primary, select } from '../../ui'
import CustomSelect from '../../components/CustomSelect'

function fmtSeen(iso?: string | null) {
  if (!iso) return 'No communication yet'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return 'Unknown'
  const mins = Math.floor((Date.now() - d.getTime()) / 60_000)
  if (mins < 1) return 'Just now'
  if (mins < 60) return `${mins}m ago`
  return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
}

export default function HardwareManagement({ onOpenPatient }: { onOpenPatient: (id: string) => void }) {
  const [tab, setTab] = useState<'fleet' | 'architecture'>('fleet')
  const [devices, setDevices] = useState<HardwareDevice[]>([])
  const [patients, setPatients] = useState<PatientRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [modal, setModal] = useState<'create' | 'edit' | 'delete' | null>(null)
  const [target, setTarget] = useState<HardwareDevice | null>(null)
  const [newToken, setNewToken] = useState<{ deviceId: string; token: string } | null>(null)
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [dRes, pRes] = await Promise.all([api.listDevices(), api.listPatients()])
      setDevices(dRes.devices)
      setPatients(pRes.patients)
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Unable to load hardware fleet.' })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const filtered = devices.filter((d) => {
    const q = search.trim().toLowerCase()
    return !q || `${d.device_id} ${d.device_name} ${d.patient_name || ''} ${d.client_name || ''}`.toLowerCase().includes(q)
  })

  const handleCreate = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setFormError('')
    const d = new FormData(e.currentTarget)
    setSaving(true)
    try {
      const res = await api.createDevice({
        deviceId: String(d.get('deviceId') || '').trim().toUpperCase(),
        deviceName: String(d.get('deviceName') || '').trim(),
        patientId: String(d.get('patientId') || '') || null,
        firmwareVersion: String(d.get('firmwareVersion') || '1.0.0').trim(),
      })
      setModal(null)
      setNewToken({ deviceId: res.device.device_id, token: res.deviceToken })
      setNotice({ type: 'ok', text: res.message })
      await load()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to register device.')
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
      const res = await api.updateDevice(target.device_id, {
        deviceName: String(d.get('deviceName') || '').trim(),
        patientId: String(d.get('patientId') || '') || null,
        firmwareVersion: String(d.get('firmwareVersion') || target.firmware_version).trim(),
        connectionStatus: String(d.get('connectionStatus') || target.connection_status),
      })
      setModal(null)
      setNotice({ type: 'ok', text: res.message })
      await load()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to update device.')
    } finally {
      setSaving(false)
    }
  }

  const reassign = async (deviceId: string, patientId: string) => {
    setNotice(null)
    try {
      await api.updateDevice(deviceId, { patientId: patientId || null })
      setNotice({ type: 'ok', text: `Updated patient assignment for ${deviceId}.` })
      await load()
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Unable to update assignment.' })
    }
  }

  const handleDelete = async () => {
    if (!target) return
    setSaving(true)
    setFormError('')
    try {
      const res = await api.deleteDevice(target.device_id)
      setModal(null)
      setNotice({ type: 'ok', text: res.message })
      await load()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to remove device.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold tracking-[.12em] text-blue-700 uppercase">Admin Only · Fleet &amp; Reference Architecture</p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-ink">3D Hardware Management</h1>
          <p className="mt-1 text-sm text-muted">Assign independent MediMate dispenser units (1:1 per patient) and inspect the interactive 3D reference architecture.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={tab === 'fleet' ? primary : button} onClick={() => setTab('fleet')}><Cpu size={15} /> Device Fleet ({devices.length})</button>
          <button type="button" className={tab === 'architecture' ? primary : button} onClick={() => setTab('architecture')}><Box size={15} /> 3D Reference Model</button>
          {tab === 'fleet' && <button type="button" className={primary} onClick={() => { setFormError(''); setModal('create') }}><Plus size={16} /> Register Device</button>}
        </div>
      </div>

      {notice && (
        <p role="status" className={`rounded-lg border px-4 py-2.5 text-sm font-semibold ${notice.type === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-red-200 bg-red-50 text-red-800'}`}>
          {notice.text}
        </p>
      )}

      {newToken && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm">
          <p className="flex items-center gap-2 font-bold text-amber-900"><KeyRound size={16} /> One-Time Device Auth Token for {newToken.deviceId}</p>
          <p className="mt-1 text-xs text-amber-800">Save this token in your ESP32 firmware <code>x-device-token</code> header. It is stored hashed and will not be shown again.</p>
          <code className="mt-2 block overflow-x-auto rounded bg-white px-3 py-2 font-mono text-xs font-bold text-ink shadow-xs">{newToken.token}</code>
          <button type="button" className={`${button} mt-2`} onClick={() => setNewToken(null)}>Dismiss</button>
        </div>
      )}

      {tab === 'architecture' ? (
        <HardwareArchitecture device={{ state: 'Standby', online: false, name: 'MediMate Reference Dispenser' }} />
      ) : (
        <section className="space-y-4">
          <div className={`${card} flex flex-wrap items-center justify-between gap-3 p-4`}>
            <label className="relative min-w-[220px] flex-1">
              <Search size={15} className="pointer-events-none absolute top-3 left-3 text-muted" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Enter your device ID or patient name" className={`${input} pl-9`} />
            </label>
            <button type="button" className={button} onClick={() => void load()}><RefreshCw size={14} /> Refresh</button>
          </div>

          {loading ? (
            <div className={`${card} flex items-center justify-center gap-2 p-10 text-sm text-muted`}><Loader2 size={16} className="animate-spin text-brand" /> Loading devices…</div>
          ) : filtered.length === 0 ? (
            <div className={`${card} p-10 text-center`}><Cpu size={28} className="mx-auto mb-2 text-muted" /><p className="text-sm font-semibold">No hardware units match your filter</p></div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filtered.map((d) => (
                <article key={d.id} className={`${card} flex flex-col justify-between p-5`}>
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="inline-flex items-center gap-1.5 rounded-md bg-blue-50 px-2 py-0.5 font-mono text-xs font-extrabold text-blue-800"><Cpu size={12} /> {d.device_id}</span>
                        <h3 className="mt-1.5 text-base font-extrabold text-ink">{d.device_name}</h3>
                        <p className="text-xs text-muted">FW {d.firmware_version} · {d.hardware_status}</p>
                      </div>
                      <Badge text={d.connection_status} />
                    </div>

                    <dl className="mt-4 space-y-2 rounded-xl border border-line bg-slate-50/70 p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <dt className="text-muted">Assigned Patient</dt>
                        <dd className="font-semibold text-ink">{d.patient_name || 'Unassigned'}</dd>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <dt className="text-muted">Assigned Client</dt>
                        <dd className="font-medium text-ink">{d.client_name || '—'}</dd>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <dt className="text-muted">Last Communication</dt>
                        <dd className="text-muted">{fmtSeen(d.last_seen)}</dd>
                      </div>
                    </dl>

                    <div className="mt-3">
                      <label className="mb-1 block text-[11px] font-bold tracking-wider text-muted uppercase">Quick Patient Pair</label>
                      <CustomSelect value={d.patient_id || ''} onChange={(e) => void reassign(d.device_id, e.target.value)} className={`${select} min-h-9 w-full py-1 text-xs`}>
                        <option value="">Unassigned</option>
                        {patients.map((p) => <option key={p.id} value={p.id}>{p.patient_name} ({p.id})</option>)}
                      </CustomSelect>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                    {d.patient_id ? (
                      <button type="button" className={`${primary} min-h-8 px-3 text-xs`} onClick={() => onOpenPatient(d.patient_id!)}>
                        <Box size={13} /> 3D Monitor
                      </button>
                    ) : (
                      <button type="button" className={`${button} min-h-8 px-3 text-xs`} onClick={() => setTab('architecture')}>
                        <Box size={13} /> Preview 3D
                      </button>
                    )}
                    <div className="flex gap-1.5">
                      <button type="button" className={`${button} min-h-8 px-2`} title="Edit device configuration" onClick={() => { setTarget(d); setFormError(''); setModal('edit') }}><Pencil size={13} /></button>
                      <button type="button" className={`${button} min-h-8 px-2 hover:bg-red-50`} title="Deactivate or remove device" onClick={() => { setTarget(d); setFormError(''); setModal('delete') }}><Trash2 size={13} className="text-red-600" /></button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {modal === 'create' && (
        <Modal title="Register Hardware Dispenser Unit" onClose={() => setModal(null)}>
          <form className="grid gap-3.5" onSubmit={(e) => void handleCreate(e)}>
            <Field title="Device ID"><input required name="deviceId" className={input} placeholder="Enter your device ID" /></Field>
            <Field title="Device Name"><input required name="deviceName" className={input} placeholder="Enter your device name" /></Field>
            <Field title="Assign to Patient">
              <CustomSelect name="patientId" className={input}>
                <option value="">Unassigned</option>
                {patients.map((p) => <option key={p.id} value={p.id}>{p.patient_name} ({p.id})</option>)}
              </CustomSelect>
            </Field>
            <Field title="Firmware Version"><input name="firmwareVersion" defaultValue="1.0.0" className={input} placeholder="Enter your firmware version" /></Field>
            {formError && <p role="alert" className="text-xs font-semibold text-red-700">{formError}</p>}
            <div className="flex justify-end gap-2"><button type="button" className={button} onClick={() => setModal(null)}>Cancel</button><button type="submit" className={primary} disabled={saving}>{saving ? 'Registering…' : 'Register Device'}</button></div>
          </form>
        </Modal>
      )}

      {modal === 'edit' && target && (
        <Modal title={`Configure Device · ${target.device_id}`} onClose={() => setModal(null)}>
          <form className="grid gap-3.5" onSubmit={(e) => void handleEdit(e)}>
            <Field title="Device Name"><input required name="deviceName" defaultValue={target.device_name} className={input} placeholder="Enter your device name" /></Field>
            <Field title="Assigned Patient">
              <CustomSelect name="patientId" defaultValue={target.patient_id ?? ''} className={input}>
                <option value="">Unassigned</option>
                {patients.map((p) => <option key={p.id} value={p.id}>{p.patient_name} ({p.id})</option>)}
              </CustomSelect>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field title="Firmware Version"><input name="firmwareVersion" defaultValue={target.firmware_version} className={input} placeholder="Enter your firmware version" /></Field>
              <Field title="Connection Status">
                <CustomSelect name="connectionStatus" defaultValue={target.connection_status} className={input}>
                  <option value="Simulated">Simulated</option>
                  <option value="Offline">Offline</option>
                  <option value="Online">Online</option>
                </CustomSelect>
              </Field>
            </div>
            {formError && <p role="alert" className="text-xs font-semibold text-red-700">{formError}</p>}
            <div className="flex justify-end gap-2"><button type="button" className={button} onClick={() => setModal(null)}>Cancel</button><button type="submit" className={primary} disabled={saving}>{saving ? 'Saving…' : 'Save Configuration'}</button></div>
          </form>
        </Modal>
      )}

      {modal === 'delete' && target && (
        <Modal title="Deactivate / Remove Device" onClose={() => setModal(null)}>
          <div className="space-y-3 text-sm text-muted">
            <p>Remove hardware unit <strong className="font-mono text-ink">{target.device_id}</strong> ({target.device_name})?</p>
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-900">
              Active dispensing cycles block removal. If historical logs reference this device, it will be safely marked <strong>Offline / Deactivated</strong> and unassigned to preserve history.
            </div>
          </div>
          {formError && <p role="alert" className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">{formError}</p>}
          <div className="mt-4 flex justify-end gap-2"><button type="button" className={button} onClick={() => setModal(null)}>Cancel</button><button type="button" className={danger} onClick={() => void handleDelete()} disabled={saving}>{saving ? 'Processing…' : 'Confirm'}</button></div>
        </Modal>
      )}
    </div>
  )
}

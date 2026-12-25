import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { BellRing, Box, Loader2, Phone, RefreshCw, ShieldAlert, VolumeX } from 'lucide-react'
import { api, type AlertStatus, type EmergencyAlert } from '../api'
import { Badge, button, card, danger, Field, input, Modal, primary, select } from '../ui'
import CustomSelect from '../components/CustomSelect'

export default function EmergencyAlertsPage({
  isAdmin,
  refreshToken,
  onOpenPatient,
}: {
  isAdmin: boolean
  refreshToken: number
  onOpenPatient: (id: string) => void
}) {
  const [alerts, setAlerts] = useState<EmergencyAlert[]>([])
  const [loading, setLoading] = useState(true)
  const [active, setActive] = useState<EmergencyAlert | null>(null)
  const [silenceTarget, setSilenceTarget] = useState<EmergencyAlert | null>(null)
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await api.listAlerts()
      setAlerts(res.alerts)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load, refreshToken])

  const submitFollowUp = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!active) return
    const d = new FormData(e.currentTarget)
    setSaving(true)
    try {
      const res = await api.updateAlert(active.id, {
        status: String(d.get('status')) as AlertStatus,
        actionTaken: String(d.get('actionTaken') || ''),
        resolutionNotes: String(d.get('resolutionNotes') || ''),
      })
      setActive(null)
      setNotice(res.message)
      await load()
    } finally {
      setSaving(false)
    }
  }

  const submitSilence = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!silenceTarget) return
    const d = new FormData(e.currentTarget)
    const reason = String(d.get('reason') || '').trim()
    if (!reason) return
    setSaving(true)
    try {
      const res = await api.silenceAlarm(silenceTarget.id, reason)
      setSilenceTarget(null)
      setNotice(res.message)
      await load()
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-bold tracking-[.12em] text-red-700 uppercase"><BellRing size={14} /> Urgent Collection Escalations</p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-ink">{isAdmin ? 'Emergency Alerts' : 'Missed Dose Alerts'}</h1>
          <p className="mt-1 text-sm text-muted">Acknowledging an alert logs your follow-up but NEVER marks medicine collected or stops the physical alarm.</p>
        </div>
        <button type="button" className={button} onClick={() => void load()}><RefreshCw size={15} /> Refresh</button>
      </div>

      {notice && <p role="status" className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm font-semibold text-blue-900">{notice}</p>}

      <div className="space-y-3">
        {loading ? (
          <div className="flex items-center justify-center gap-2 p-8 text-sm text-muted"><Loader2 size={16} className="animate-spin text-brand" /> Loading alerts…</div>
        ) : alerts.length === 0 ? (
          <section className={`${card} p-10 text-center`}><ShieldAlert size={28} className="mx-auto mb-2 text-emerald-600" /><p className="font-semibold">No emergency alerts</p><p className="mt-1 text-xs text-muted">All scheduled doses are currently within normal parameters.</p></section>
        ) : (
          alerts.map((a) => (
            <article key={a.id} className={`${card} p-5 ${a.alarm_active ? 'border-red-400 bg-red-50/30' : ''}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-extrabold text-ink">URGENT – {a.patient_name} ({a.patient_id})</h2>
                    <Badge text={a.alert_status} />
                    {a.alarm_active ? <span className="rounded-full bg-red-600 px-2.5 py-0.5 text-xs font-bold text-white">ALARM ACTIVE</span> : null}
                  </div>
                  <p className="mt-1 text-sm text-muted">
                    Missed <strong className="text-ink">{a.medicine_name}</strong> · Scheduled <strong className="text-ink">{a.scheduled_time}</strong> · Device <strong className="font-mono text-ink">{a.device_id || 'Unassigned'}</strong> · Client: {a.client_name || 'Unassigned'}
                  </p>
                  <p className="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted">
                    <span className="inline-flex items-center gap-1"><Phone size={12} /> Patient: <strong className="text-ink">{a.contact_number || '—'}</strong></span>
                    <span>Emergency Contact: <strong className="text-red-700">{a.emergency_contact || '—'}</strong></span>
                    <span>Triggered: {new Date(a.alert_triggered_at).toLocaleString('en-IN')}</span>
                  </p>
                  {(a.action_taken || a.resolution_notes) && (
                    <p className="mt-2 rounded bg-white/80 px-3 py-1.5 text-xs text-slate-700">
                      <strong>Follow-up:</strong> {a.action_taken} {a.resolution_notes && `· ${a.resolution_notes}`}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={button} onClick={() => onOpenPatient(a.patient_id)}><Box size={14} /> 3D Monitor</button>
                  <button type="button" className={primary} onClick={() => setActive(a)}>Update / Acknowledge</button>
                  {isAdmin && a.alarm_active ? (
                    <button type="button" className={danger} onClick={() => setSilenceTarget(a)}><VolumeX size={14} /> Silence Alarm</button>
                  ) : null}
                </div>
              </div>
            </article>
          ))
        )}
      </div>

      {active && (
        <Modal title={`Alert Follow-Up · ${active.patient_name}`} onClose={() => setActive(null)}>
          <form className="grid gap-3.5" onSubmit={(e) => void submitFollowUp(e)}>
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-900">
              Acknowledging or updating this alert records your response only. It does NOT mark the medicine collected or stop the physical alarm.
            </div>
            <Field title="Alert Status">
              <CustomSelect name="status" defaultValue={active.alert_status === 'NEW' ? 'ACKNOWLEDGED' : active.alert_status} className={select}>
                <option value="NEW">NEW</option>
                <option value="ACKNOWLEDGED">ACKNOWLEDGED</option>
                <option value="CONTACTING_PATIENT">CONTACTING_PATIENT</option>
                <option value="ESCALATED">ESCALATED</option>
                <option value="RESOLVED">RESOLVED</option>
              </CustomSelect>
            </Field>
            <Field title="Action Taken"><input name="actionTaken" defaultValue={active.action_taken} className={input} placeholder="Enter your action taken" /></Field>
            <Field title="Resolution / Follow-Up Notes"><textarea name="resolutionNotes" rows={3} defaultValue={active.resolution_notes} className={`${input} py-2`} placeholder="Enter your resolution notes" /></Field>
            <div className="flex justify-end gap-2"><button type="button" className={button} onClick={() => setActive(null)}>Cancel</button><button type="submit" className={primary} disabled={saving}>Save Follow-Up</button></div>
          </form>
        </Modal>
      )}

      {silenceTarget && (
        <Modal title="Silence Emergency Alarm (Admin Policy)" onClose={() => setSilenceTarget(null)}>
          <form className="grid gap-3.5" onSubmit={(e) => void submitSilence(e)}>
            <p className="text-sm text-muted">This stops the continuous alarm for <strong className="text-ink">{silenceTarget.patient_name}</strong> without marking the medicine collected (status remains <strong className="text-red-700">MISSED</strong>).</p>
            <Field title="Mandatory Administrator Reason"><textarea required name="reason" rows={2} className={`${input} py-2`} placeholder="Enter your reason" /></Field>
            <div className="flex justify-end gap-2"><button type="button" className={button} onClick={() => setSilenceTarget(null)}>Cancel</button><button type="submit" className={danger} disabled={saving}>Silence Alarm</button></div>
          </form>
        </Modal>
      )}
    </div>
  )
}

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Bell, Cpu, Loader2, Lock, RotateCcw, Save, ShieldCheck, Sliders, User } from 'lucide-react'
import { api, type AuthUser } from '../api'
import { Badge, button, card, danger, Field, input, Modal, primary, select } from '../ui'
import CustomSelect from '../components/CustomSelect'

export default function ProfileSettingsPage({ user, isAdmin }: { user: AuthUser; isAdmin: boolean }) {
  const [auditLogs, setAuditLogs] = useState<Array<{ id: string; actor: string; action: string; entity: string; details: string; timestamp: string }>>([])
  const [settings, setSettings] = useState<Record<string, string | number | boolean> | null>(null)
  const [profileName, setProfileName] = useState(user.name)
  const [profilePhone, setProfilePhone] = useState(user.phone || '')
  const [saving, setSaving] = useState(false)
  const [restoreOpen, setRestoreOpen] = useState(false)
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  const loadAdmin = useCallback(async () => {
    if (!isAdmin) return
    const [aRes, sRes] = await Promise.all([api.listAuditLogs(), api.getSystemSettings()])
    setAuditLogs(aRes.logs)
    setSettings(sRes.settings)
  }, [isAdmin])

  useEffect(() => {
    void loadAdmin().catch(() => {})
  }, [loadAdmin])

  const saveProfile = async (e: FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setNotice(null)
    try {
      const res = await api.updateProfile({ name: profileName.trim(), phone: profilePhone.trim() })
      setNotice({ type: 'ok', text: res.message })
      if (isAdmin) void loadAdmin()
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Unable to update profile.' })
    } finally {
      setSaving(false)
    }
  }

  const savePassword = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = e.currentTarget
    const d = new FormData(form)
    setSaving(true)
    setNotice(null)
    try {
      const res = await api.changePassword({
        currentPassword: String(d.get('currentPassword') || ''),
        newPassword: String(d.get('newPassword') || ''),
        confirmPassword: String(d.get('confirmPassword') || ''),
      })
      form.reset()
      setNotice({ type: 'ok', text: res.message })
      if (isAdmin) void loadAdmin()
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Unable to change password.' })
    } finally {
      setSaving(false)
    }
  }

  const saveSettings = async (e: FormEvent) => {
    e.preventDefault()
    if (!settings) return
    setSaving(true)
    setNotice(null)
    try {
      const res = await api.updateSystemSettings(settings)
      setSettings(res.settings)
      setNotice({ type: 'ok', text: res.message })
      void loadAdmin()
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Unable to save settings.' })
    } finally {
      setSaving(false)
    }
  }

  const restoreDefaults = async () => {
    setSaving(true)
    setNotice(null)
    try {
      const res = await api.restoreDefaultSettings()
      setSettings(res.settings)
      setRestoreOpen(false)
      setNotice({ type: 'ok', text: res.message })
      void loadAdmin()
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Unable to restore defaults.' })
    } finally {
      setSaving(false)
    }
  }

  const setField = (key: string, val: string | number | boolean) =>
    setSettings((prev) => (prev ? { ...prev, [key]: val } : prev))

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold tracking-[.12em] text-blue-700 uppercase">{isAdmin ? 'Centralized Configuration & Security' : 'Client Profile'}</p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-ink">{isAdmin ? 'Settings' : 'Profile'}</h1>
          <p className="mt-1 text-sm text-muted">Manage your profile, security credentials{isAdmin ? ', notification preferences, and approved dispensing defaults' : ''}.</p>
        </div>
        {isAdmin && (
          <button type="button" className={button} onClick={() => setRestoreOpen(true)}>
            <RotateCcw size={14} /> Restore Defaults
          </button>
        )}
      </div>

      {notice && (
        <p role="status" className={`rounded-lg border px-4 py-2.5 text-sm font-semibold ${notice.type === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-red-200 bg-red-50 text-red-800'}`}>
          {notice.text}
        </p>
      )}

      {/* A. Profile & E. Security */}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className={`${card} p-5`}>
          <h2 className="flex items-center gap-2 font-bold text-ink"><User size={17} className="text-brand" /> {isAdmin ? 'Administrator Profile' : 'Account Profile'}</h2>
          <form className="mt-4 grid gap-3" onSubmit={(e) => void saveProfile(e)}>
            <Field title="Name"><input required value={profileName} onChange={(e) => setProfileName(e.target.value)} className={input} placeholder="Enter your name" /></Field>
            <Field title="Email Address"><input disabled value={user.email} className={input} /></Field>
            <Field title="Contact Number"><input value={profilePhone} onChange={(e) => setProfilePhone(e.target.value)} className={input} placeholder="Enter your contact number" /></Field>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
              <div className="flex items-center gap-2">
                <span className="rounded bg-blue-50 px-2 py-0.5 font-bold text-blue-800">{user.role}</span>
                <Badge text={user.status} />
                {user.client_id && <span className="font-mono font-bold text-teal-700">{user.client_id}</span>}
              </div>
              <button type="submit" disabled={saving} className={primary}><Save size={14} /> Update Profile</button>
            </div>
          </form>
        </section>

        <section className={`${card} p-5`}>
          <h2 className="flex items-center gap-2 font-bold text-ink"><Lock size={17} className="text-brand" /> Security &amp; Password</h2>
          <form className="mt-4 grid gap-3" autoComplete="off" onSubmit={(e) => void savePassword(e)}>
            <Field title="Current Password"><input required type="password" name="currentPassword" autoComplete="new-password" className={input} placeholder="Enter your current password" /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field title="New Password"><input required minLength={8} type="password" name="newPassword" autoComplete="new-password" className={input} placeholder="Enter your new password" /></Field>
              <Field title="Confirm Password"><input required minLength={8} type="password" name="confirmPassword" autoComplete="new-password" className={input} placeholder="Enter your confirm password" /></Field>
            </div>
            <div className="flex justify-end pt-1">
              <button type="submit" disabled={saving} className={primary}>Change Password</button>
            </div>
          </form>
          <p className="mt-3 text-[11px] leading-relaxed text-muted">
            Sessions use secure HTTP-only cookies and bcrypt password hashing. Pouch removal confirms collection only and never proves ingestion.
          </p>
        </section>
      </div>

      {/* B, C, D. Admin Application, Notification & Hardware Settings */}
      {isAdmin && (
        !settings ? (
          <div className={`${card} flex items-center justify-center gap-2 p-8 text-sm text-muted`}><Loader2 size={16} className="animate-spin text-brand" /> Loading system configuration…</div>
        ) : (
          <form onSubmit={(e) => void saveSettings(e)} className="space-y-4">
            <div className="grid gap-4 lg:grid-cols-2">
              <section className={`${card} p-5`}>
                <h2 className="flex items-center gap-2 font-bold text-ink"><Sliders size={17} className="text-brand" /> Application Preferences</h2>
                <div className="mt-4 grid gap-3">
                  <Field title="Application Name"><input value={String(settings.applicationName)} onChange={(e) => setField('applicationName', e.target.value)} className={input} placeholder="Enter your application name" /></Field>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Field title="Time Zone"><input value={String(settings.timeZone)} onChange={(e) => setField('timeZone', e.target.value)} className={input} placeholder="Enter your time zone" /></Field>
                    <Field title="Date Format">
                      <CustomSelect value={String(settings.dateFormat)} onChange={(e) => setField('dateFormat', e.target.value)} className={`${select} w-full`}>
                        <option value="DD MMM YYYY">DD MMM YYYY</option>
                        <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                        <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                      </CustomSelect>
                    </Field>
                    <Field title="Time Format">
                      <CustomSelect value={String(settings.timeFormat)} onChange={(e) => setField('timeFormat', e.target.value)} className={`${select} w-full`}>
                        <option value="12h">12-Hour</option>
                        <option value="24h">24-Hour</option>
                      </CustomSelect>
                    </Field>
                  </div>
                </div>
              </section>

              <section className={`${card} p-5`}>
                <h2 className="flex items-center gap-2 font-bold text-ink"><Bell size={17} className="text-brand" /> Notification Preferences</h2>
                <div className="mt-4 space-y-3 text-sm">
                  {([
                    ['emergencyNotifications', 'Emergency Missed-Dose Notifications'],
                    ['hardwareOfflineNotifications', 'Hardware Offline Alerts'],
                    ['clientFollowUpNotifications', 'Client Follow-Up Updates'],
                    ['emailNotifications', 'Email Notifications (when SMTP configured)'],
                  ] as const).map(([key, label]) => (
                    <label key={key} className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-line bg-slate-50/70 px-3.5 py-2.5">
                      <span className="text-xs font-semibold text-ink">{label}</span>
                      <input type="checkbox" checked={Boolean(settings[key])} onChange={(e) => setField(key, e.target.checked)} className="size-4 accent-brand" />
                    </label>
                  ))}
                </div>
              </section>
            </div>

            <section className={`${card} p-5`}>
              <h2 className="flex items-center gap-2 font-bold text-ink"><Cpu size={17} className="text-brand" /> Hardware &amp; Alarm Configuration</h2>
              <p className="mt-0.5 text-xs text-muted">Defaults are 120 seconds (2m) collection window + 10 seconds final reminder grace period.</p>
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <Field title="Collection Window (seconds)"><input type="number" min={30} max={1800} value={Number(settings.collectionWindowSeconds)} onChange={(e) => setField('collectionWindowSeconds', Number(e.target.value))} className={input} placeholder="Enter your collection window" /></Field>
                <Field title="Reminder Delay (seconds)"><input type="number" min={5} max={300} value={Number(settings.reminderDelaySeconds)} onChange={(e) => setField('reminderDelaySeconds', Number(e.target.value))} className={input} placeholder="Enter your reminder delay" /></Field>
                <div className="flex items-end">
                  <label className="flex min-h-10 w-full cursor-pointer items-center justify-between rounded-lg border border-line bg-slate-50 px-3 text-xs font-semibold">
                    <span>Continuous Alarm Enabled</span>
                    <input type="checkbox" checked={Boolean(settings.alarmEnabled)} onChange={(e) => setField('alarmEnabled', e.target.checked)} className="size-4 accent-brand" />
                  </label>
                </div>
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <Field title="Ready Voice Message"><input value={String(settings.voiceReady)} onChange={(e) => setField('voiceReady', e.target.value)} className={input} placeholder="Enter your ready voice message" /></Field>
                <Field title="10s Reminder Voice Message"><input value={String(settings.voiceReminder)} onChange={(e) => setField('voiceReminder', e.target.value)} className={input} placeholder="Enter your reminder voice message" /></Field>
                <Field title="Emergency Voice Message"><input value={String(settings.voiceEmergency)} onChange={(e) => setField('voiceEmergency', e.target.value)} className={input} placeholder="Enter your emergency voice message" /></Field>
                <Field title="Success Voice Message"><input value={String(settings.voiceSuccess)} onChange={(e) => setField('voiceSuccess', e.target.value)} className={input} placeholder="Enter your success voice message" /></Field>
              </div>
              <div className="mt-4 flex justify-end">
                <button type="submit" disabled={saving} className={primary}><Save size={15} /> {saving ? 'Saving…' : 'Save Configuration'}</button>
              </div>
            </section>
          </form>
        )
      )}

      {isAdmin && (
        <section className={`${card} overflow-hidden`}>
          <div className="flex items-center gap-2 border-b border-line px-5 py-3.5">
            <ShieldCheck size={16} className="text-brand" />
            <h2 className="font-bold text-ink">System Security Audit Log</h2>
          </div>
          <div className="max-h-72 divide-y divide-line overflow-y-auto">
            {auditLogs.length === 0 ? <p className="p-5 text-sm text-muted">No audit logs yet.</p> : auditLogs.map((l) => (
              <div key={l.id} className="px-5 py-2.5 text-xs">
                <p className="font-semibold text-ink"><span className="text-brand">{l.action}</span> · {l.entity} · <span className="font-normal text-muted">{l.actor}</span></p>
                <p className="text-muted">{l.details} · {new Date(l.timestamp).toLocaleString('en-IN')}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {restoreOpen && (
        <Modal title="Restore Approved Defaults" onClose={() => setRestoreOpen(false)}>
          <p className="text-sm text-muted">Restore MediMate's approved defaults (120-second collection window, 10-second reminder delay, standard IST display, and official voice prompts)?</p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className={button} onClick={() => setRestoreOpen(false)}>Cancel</button>
            <button type="button" disabled={saving} className={danger} onClick={() => void restoreDefaults()}>Restore Defaults</button>
          </div>
        </Modal>
      )}
    </div>
  )
}

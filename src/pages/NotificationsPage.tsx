import { useCallback, useEffect, useMemo, useState } from 'react'
import { Archive, ArchiveRestore, Bell, Box, CheckCheck, RefreshCw, Search } from 'lucide-react'
import { api, type NotificationItem } from '../api'
import { button, card, input, select } from '../ui'
import CustomSelect from '../components/CustomSelect'

export default function NotificationsPage({
  refreshToken,
  onOpenPatient,
  onUnreadChange,
}: {
  refreshToken: number
  onOpenPatient: (id: string) => void
  onUnreadChange: (count: number) => void
}) {
  const [items, setItems] = useState<NotificationItem[]>([])
  const [loading, setLoading] = useState(true)
  const [showArchived, setShowArchived] = useState(false)
  const [typeFilter, setTypeFilter] = useState('All')
  const [search, setSearch] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await api.listNotifications(showArchived)
      setItems(res.notifications)
      onUnreadChange(res.notifications.filter((n) => !n.is_read && !n.archived_at).length)
    } finally {
      setLoading(false)
    }
  }, [showArchived, onUnreadChange])

  useEffect(() => {
    void load()
  }, [load, refreshToken])

  const types = useMemo(() => Array.from(new Set(items.map((n) => n.notification_type))), [items])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return items.filter((n) => {
      if (typeFilter !== 'All' && n.notification_type !== typeFilter) return false
      return !q || `${n.title} ${n.message} ${n.patient_name || ''}`.toLowerCase().includes(q)
    })
  }, [items, typeFilter, search])

  const markRead = async (id: string, isRead: boolean) => {
    await api.markNotificationRead(id, isRead)
    await load()
  }

  const toggleArchive = async (n: NotificationItem) => {
    const nextArchive = !n.archived_at
    const res = await api.archiveNotification(n.id, nextArchive)
    setNotice(res.message)
    await load()
  }

  const markAll = async () => {
    await api.markAllNotificationsRead()
    setNotice('All active notifications marked as read.')
    await load()
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-bold tracking-[.12em] text-blue-700 uppercase"><Bell size={14} /> Recipient-Isolated Inbox</p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-ink">Notifications</h1>
          <p className="mt-1 text-sm text-muted">Emergency alerts, missed collections, device updates, and follow-up notices. Archived notifications remain preserved for audit.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button} onClick={() => void load()}><RefreshCw size={15} /> Refresh</button>
          <button type="button" className={button} onClick={() => void markAll()} disabled={items.every((i) => i.is_read || i.archived_at)}><CheckCheck size={15} /> Mark all read</button>
        </div>
      </div>

      {notice && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-900">{notice}</p>}

      <section className={`${card} overflow-hidden`}>
        <div className="flex flex-wrap items-center gap-3 border-b border-line p-4">
          <label className="relative min-w-[200px] flex-1">
            <Search size={15} className="pointer-events-none absolute top-3 left-3 text-muted" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Enter your notification keyword" className={`${input} pl-9`} />
          </label>
          <CustomSelect value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className={select} aria-label="Filter notification type">
            <option value="All">All types</option>
            {types.map((t) => <option key={t} value={t}>{t.replaceAll('_', ' ')}</option>)}
          </CustomSelect>
          <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-muted">
            <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
            Show archived
          </label>
        </div>

        {loading ? (
          <p className="p-8 text-center text-sm text-muted">Loading notifications…</p>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center"><Bell size={28} className="mx-auto mb-2 text-muted" /><p className="text-sm font-semibold">No notifications match your filter</p></div>
        ) : (
          <div className="divide-y divide-line">
            {filtered.map((n) => (
              <div key={n.id} className={`flex flex-wrap items-start justify-between gap-3 p-5 ${n.archived_at ? 'opacity-65' : !n.is_read ? 'bg-blue-50/40' : ''} ${n.severity === 'Critical' && !n.is_read && !n.archived_at ? 'border-l-4 border-l-red-600 bg-red-50/30' : ''}`}>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-extrabold text-ink">{n.title}</h2>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${n.severity === 'Critical' ? 'bg-red-100 text-red-800' : n.severity === 'Warning' ? 'bg-amber-100 text-amber-900' : 'bg-blue-100 text-blue-800'}`}>{n.severity}</span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">{n.notification_type.replaceAll('_', ' ')}</span>
                    {n.archived_at && <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">Archived</span>}
                  </div>
                  <pre className="mt-2 font-sans text-xs leading-relaxed whitespace-pre-wrap text-slate-700">{n.message}</pre>
                  <p className="mt-2 text-[11px] text-muted">{new Date(n.created_at).toLocaleString('en-IN')}{n.patient_name ? ` · Patient: ${n.patient_name}` : ''}</p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {n.patient_id && <button type="button" className={`${button} min-h-8 px-2.5 text-xs`} onClick={() => onOpenPatient(n.patient_id!)}><Box size={13} /> Open 3D</button>}
                  <button type="button" className={`${button} min-h-8 px-2.5 text-xs`} onClick={() => void markRead(n.id, !n.is_read)}>{n.is_read ? 'Mark unread' : 'Mark read'}</button>
                  <button type="button" className={`${button} min-h-8 px-2`} title={n.archived_at ? 'Restore notification' : 'Archive notification'} onClick={() => void toggleArchive(n)}>
                    {n.archived_at ? <ArchiveRestore size={14} /> : <Archive size={14} />}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

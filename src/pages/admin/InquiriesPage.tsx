import { useCallback, useEffect, useState } from 'react'
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  Inbox,
  Loader2,
  Mail,
  MailOpen,
  MessageSquareText,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { api, type Inquiry, type InquiryCounts, type InquiryStatus } from '../../api'
import CustomSelect from '../../components/CustomSelect'
import { button, card, danger, input, Modal, primary } from '../../ui'

const STATUS_STYLES: Record<InquiryStatus, string> = {
  New: 'border-blue-200 bg-blue-50 text-blue-700',
  Read: 'border-slate-200 bg-slate-100 text-slate-700',
  'In Progress': 'border-amber-200 bg-amber-50 text-amber-800',
  Resolved: 'border-emerald-200 bg-emerald-50 text-emerald-800',
}

function fmtDate(iso: string) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

function fmtDateTime(iso: string) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return `${d.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  })} IST`
}

function StatusPill({ status, isRead }: { status: InquiryStatus; isRead?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold ${STATUS_STYLES[status]}`}>
      {!isRead && <span className="size-1.5 rounded-full bg-blue-600" aria-hidden="true" />}
      {status}
    </span>
  )
}

export default function InquiriesPage({
  refreshToken = 0,
  onCountsChange,
}: {
  refreshToken?: number
  onCountsChange?: (counts: InquiryCounts) => void
}) {
  const [items, setItems] = useState<Inquiry[]>([])
  const [counts, setCounts] = useState<InquiryCounts>({
    total: 0,
    newCount: 0,
    readCount: 0,
    inProgressCount: 0,
    resolvedCount: 0,
    unreadCount: 0,
  })
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 })
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest')
  const [page, setPage] = useState(1)

  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const [selected, setSelected] = useState<Inquiry | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [actionBusy, setActionBusy] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search)
      setPage(1)
    }, 250)
    return () => clearTimeout(t)
  }, [search])

  const load = useCallback(
    async (showSpin = false) => {
      setError('')
      if (showSpin) setRefreshing(true)
      try {
        const res = await api.listInquiries({
          search: debouncedSearch,
          status: statusFilter,
          sort: sortOrder,
          page,
          limit: 15,
        })
        setItems(res.inquiries)
        setCounts(res.counts)
        setPagination(res.pagination)
        onCountsChange?.(res.counts)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load inquiries.')
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [debouncedSearch, statusFilter, sortOrder, page, onCountsChange],
  )

  useEffect(() => {
    void load()
  }, [load, refreshToken])

  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(''), 4000)
    return () => clearTimeout(t)
  }, [notice])

  const openDetail = async (item: Inquiry) => {
    setSelected(item)
    setConfirmDeleteId(null)
    setDetailLoading(true)
    try {
      const res = await api.getInquiry(item.id)
      setSelected(res.inquiry)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load inquiry details.')
    } finally {
      setDetailLoading(false)
    }
  }

  const patchInquiry = async (id: string, patch: { status?: InquiryStatus; isRead?: boolean }, message: string) => {
    setActionBusy(true)
    setError('')
    try {
      const res = await api.updateInquiry(id, patch)
      setSelected((prev) => (prev && prev.id === id ? res.inquiry : prev))
      setItems((prev) => prev.map((it) => (it.id === id ? res.inquiry : it)))
      setCounts(res.counts)
      onCountsChange?.(res.counts)
      setNotice(message)
      void load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update inquiry.')
    } finally {
      setActionBusy(false)
    }
  }

  const removeInquiry = async (id: string) => {
    setActionBusy(true)
    setError('')
    try {
      const res = await api.deleteInquiry(id)
      setCounts(res.counts)
      onCountsChange?.(res.counts)
      setConfirmDeleteId(null)
      if (selected?.id === id) setSelected(null)
      setNotice('Inquiry deleted successfully.')
      void load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete inquiry.')
    } finally {
      setActionBusy(false)
    }
  }

  const summaryCards = [
    {
      label: 'Total Inquiries',
      value: counts.total,
      sub: `${counts.unreadCount} unread`,
      icon: Inbox,
      tone: 'text-blue-700 bg-blue-50',
      filter: 'All',
    },
    {
      label: 'New Inquiries',
      value: counts.newCount,
      sub: 'Awaiting review',
      icon: Sparkles,
      tone: 'text-indigo-700 bg-indigo-50',
      filter: 'New',
    },
    {
      label: 'Read Inquiries',
      value: counts.readCount,
      sub: `${counts.inProgressCount} in progress`,
      icon: MailOpen,
      tone: 'text-amber-700 bg-amber-50',
      filter: 'Read',
    },
    {
      label: 'Resolved Inquiries',
      value: counts.resolvedCount,
      sub: 'Completed follow-ups',
      icon: CheckCircle2,
      tone: 'text-emerald-700 bg-emerald-50',
      filter: 'Resolved',
    },
  ]

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="mb-1 flex items-center gap-2 text-xs font-bold tracking-[.12em] text-blue-700 uppercase">
            <MessageSquareText size={14} /> Public Website Submissions
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-[#14213d]">Inquiries</h1>
          <p className="mt-1 text-sm text-muted">
            Manage and respond to contact inquiries submitted through the public website.
          </p>
        </div>
        <button type="button" className={button} onClick={() => void load(true)} disabled={refreshing}>
          <RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      {notice && (
        <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-900">
          <CheckCircle2 size={16} className="shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800">
          <span>{error}</span>
          <button type="button" className={button} onClick={() => void load(true)}>Retry</button>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        {summaryCards.map((item) => {
          const Icon = item.icon
          const active = statusFilter === item.filter
          return (
            <button
              key={item.label}
              type="button"
              onClick={() => {
                setStatusFilter(item.filter)
                setPage(1)
              }}
              className={`${card} flex items-center gap-3.5 p-4 text-left transition hover:-translate-y-0.5 hover:border-blue-200 ${
                active ? 'border-blue-400 ring-2 ring-blue-100' : ''
              }`}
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

      {/* Filters & Listing Card */}
      <section className={`${card} overflow-hidden`}>
        <div className="flex flex-wrap items-center gap-3 border-b border-line bg-slate-50/50 p-4">
          <div className="relative min-w-[220px] flex-1">
            <Search size={15} className="pointer-events-none absolute top-3.5 left-3 text-muted" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Enter your visitor name, email, or message"
              className={`${input} pl-9`}
            />
          </div>
          <div className="w-full sm:w-48">
            <CustomSelect
              value={statusFilter}
              onValueChange={(val) => {
                setStatusFilter(val)
                setPage(1)
              }}
              options={[
                { value: 'All', label: 'All Statuses' },
                { value: 'New', label: 'New' },
                { value: 'Read', label: 'Read' },
                { value: 'In Progress', label: 'In Progress' },
                { value: 'Resolved', label: 'Resolved' },
              ]}
            />
          </div>
          <div className="w-full sm:w-44">
            <CustomSelect
              value={sortOrder}
              onValueChange={(val) => {
                setSortOrder(val === 'oldest' ? 'oldest' : 'newest')
                setPage(1)
              }}
              options={[
                { value: 'newest', label: 'Newest First' },
                { value: 'oldest', label: 'Oldest First' },
              ]}
            />
          </div>
        </div>

        {loading ? (
          <div className="space-y-3 p-5" aria-label="Loading inquiries">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-14 animate-pulse rounded-lg bg-slate-100" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 px-6 py-16 text-center">
            <span className="grid size-14 place-items-center rounded-2xl bg-blue-50 text-brand">
              <Inbox size={26} />
            </span>
            <h2 className="mt-1 text-base font-bold text-ink">
              {debouncedSearch || statusFilter !== 'All' ? 'No matching inquiries found' : 'No inquiries submitted yet'}
            </h2>
            <p className="max-w-sm text-xs leading-relaxed text-muted">
              {debouncedSearch || statusFilter !== 'All'
                ? 'Try clearing your search or selecting a different status filter.'
                : 'Messages sent through the public MediMate Contact Us form will appear here automatically.'}
            </p>
            {(debouncedSearch || statusFilter !== 'All') && (
              <button
                type="button"
                className={`${button} mt-2`}
                onClick={() => {
                  setSearch('')
                  setStatusFilter('All')
                  setPage(1)
                }}
              >
                Clear Filters
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-sm">
              <thead className="border-b border-line bg-slate-50 text-[11px] font-bold tracking-wider text-muted uppercase">
                <tr>
                  <th className="px-4 py-3">Visitor Name</th>
                  <th className="px-4 py-3">Email Address</th>
                  <th className="px-4 py-3">Message Preview</th>
                  <th className="px-4 py-3">Submitted Date</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {items.map((item) => (
                  <tr
                    key={item.id}
                    onClick={() => void openDetail(item)}
                    className={`cursor-pointer transition hover:bg-blue-50/40 ${
                      !item.isRead ? 'bg-blue-50/20' : 'bg-white'
                    }`}
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        {!item.isRead && (
                          <span className="size-2 shrink-0 rounded-full bg-brand" title="Unread" />
                        )}
                        <div className="min-w-0">
                          <p className={`truncate ${!item.isRead ? 'font-extrabold text-ink' : 'font-semibold text-ink'}`}>
                            {item.name}
                          </p>
                          <p className="font-mono text-[11px] text-muted">{item.id}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-muted">{item.email}</td>
                    <td className="max-w-[260px] px-4 py-3">
                      <p className="truncate text-xs text-slate-600">{item.message}</p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-muted">
                      {fmtDate(item.createdAt)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <StatusPill status={item.status} isRead={item.isRead} />
                    </td>
                    <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void openDetail(item)}
                          className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-line bg-white px-2.5 text-xs font-semibold text-ink hover:border-blue-200 hover:bg-blue-50 hover:text-brand"
                          title="View inquiry details"
                        >
                          <Eye size={13} /> View
                        </button>
                        {confirmDeleteId === item.id ? (
                          <>
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() => void removeInquiry(item.id)}
                              className="inline-flex min-h-8 items-center rounded-lg bg-red-600 px-2.5 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-60"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() => setConfirmDeleteId(null)}
                              className="inline-flex min-h-8 items-center rounded-lg border border-line bg-white px-2 text-xs font-semibold text-muted hover:bg-slate-50"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(item.id)}
                            className="grid size-8 place-items-center rounded-lg border border-line bg-white text-muted hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                            title="Delete inquiry"
                            aria-label={`Delete inquiry from ${item.name}`}
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {pagination.totalPages > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-slate-50/40 px-4 py-3 text-xs text-muted">
            <span>
              Showing page <strong className="text-ink">{pagination.page}</strong> of{' '}
              <strong className="text-ink">{pagination.totalPages}</strong> ({pagination.total} total)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className={button}
                disabled={pagination.page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft size={14} /> Previous
              </button>
              <button
                type="button"
                className={button}
                disabled={pagination.page >= pagination.totalPages || loading}
                onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
              >
                Next <ChevronRight size={14} />
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Detail Modal */}
      {selected && (
        <Modal title={`Inquiry Details · ${selected.id}`} onClose={() => { setSelected(null); setConfirmDeleteId(null) }}>
          <div className="space-y-4">
            {detailLoading && (
              <div className="flex items-center gap-2 text-xs text-muted">
                <Loader2 size={14} className="animate-spin text-brand" /> Refreshing latest inquiry details…
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-slate-50/70 p-4">
              <div>
                <p className="text-base font-extrabold text-ink">{selected.name}</p>
                <a
                  href={`mailto:${selected.email}`}
                  className="mt-0.5 inline-flex items-center gap-1.5 text-xs font-semibold text-brand hover:underline"
                >
                  <Mail size={13} /> {selected.email}
                </a>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill status={selected.status} isRead={selected.isRead} />
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                    selected.isRead
                      ? 'border-slate-200 bg-white text-slate-600'
                      : 'border-blue-200 bg-blue-50 text-blue-700'
                  }`}
                >
                  {selected.isRead ? <MailOpen size={12} /> : <Mail size={12} />}
                  {selected.isRead ? 'Read' : 'Unread'}
                </span>
              </div>
            </div>

            <div className="grid gap-3 text-xs sm:grid-cols-2">
              <div className="rounded-lg border border-line bg-white px-3.5 py-2.5">
                <p className="font-semibold text-muted">Submitted Date &amp; Time</p>
                <p className="mt-0.5 flex items-center gap-1.5 font-bold text-ink">
                  <Clock size={13} className="text-brand" /> {fmtDateTime(selected.createdAt)}
                </p>
              </div>
              <div className="rounded-lg border border-line bg-white px-3.5 py-2.5">
                <p className="font-semibold text-muted">Last Updated</p>
                <p className="mt-0.5 font-bold text-ink">{fmtDateTime(selected.updatedAt)}</p>
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-xs font-bold tracking-wider text-muted uppercase">Complete Message</p>
              <div className="max-h-64 overflow-y-auto whitespace-pre-wrap rounded-xl border border-line bg-slate-50/60 p-4 text-sm leading-relaxed text-ink">
                {selected.message}
              </div>
            </div>

            <div className="border-t border-line pt-4">
              <p className="mb-2.5 text-xs font-bold tracking-wider text-muted uppercase">Actions</p>
              <div className="flex flex-wrap gap-2">
                {selected.isRead ? (
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void patchInquiry(selected.id, { isRead: false }, 'Inquiry marked as unread.')}
                    className={button}
                  >
                    <Mail size={14} /> Mark as Unread
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void patchInquiry(selected.id, { isRead: true }, 'Inquiry marked as read.')}
                    className={button}
                  >
                    <MailOpen size={14} /> Mark as Read
                  </button>
                )}

                <button
                  type="button"
                  disabled={actionBusy || selected.status === 'In Progress'}
                  onClick={() => void patchInquiry(selected.id, { status: 'In Progress', isRead: true }, 'Inquiry marked as In Progress.')}
                  className={button}
                >
                  <Clock size={14} /> Mark as In Progress
                </button>

                <button
                  type="button"
                  disabled={actionBusy || selected.status === 'Resolved'}
                  onClick={() => void patchInquiry(selected.id, { status: 'Resolved', isRead: true }, 'Inquiry marked as Resolved.')}
                  className={primary}
                >
                  <CheckCircle2 size={14} /> Mark as Resolved
                </button>

                <div className="ml-auto flex items-center gap-2">
                  {confirmDeleteId === selected.id ? (
                    <>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => void removeInquiry(selected.id)}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-red-600 px-3 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-60"
                      >
                        <Trash2 size={14} /> Confirm Delete
                      </button>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => setConfirmDeleteId(null)}
                        className={button}
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => setConfirmDeleteId(selected.id)}
                      className={danger}
                    >
                      <Trash2 size={14} /> Delete Inquiry
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}

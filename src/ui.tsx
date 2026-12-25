import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'

export const card =
  'rounded-xl border border-line bg-white shadow-[0_1px_3px_#1720330a,0_1px_2px_#17203306] transition-shadow duration-200 hover:shadow-[0_4px_12px_#1720330c]'
export const button =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-line bg-white px-3.5 text-sm font-semibold text-ink transition-colors duration-150 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30 disabled:cursor-not-allowed disabled:opacity-55'
export const primary =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-brand px-4 text-sm font-semibold text-white shadow-xs transition-colors duration-150 hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 disabled:cursor-not-allowed disabled:opacity-60'
export const danger =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-red-600 px-4 text-sm font-semibold text-white shadow-xs transition-colors duration-150 hover:bg-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300 disabled:cursor-not-allowed disabled:opacity-60'
export const input =
  'min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm text-ink transition-colors duration-150 placeholder:text-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 disabled:bg-slate-50 disabled:text-muted'
export const select =
  'min-h-10 rounded-lg border border-line bg-white px-3 text-sm text-ink transition-colors duration-150 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 disabled:bg-slate-50'

export const statusesClass: Record<string, string> = {
  Installed: 'bg-emerald-50 text-emerald-800',
  Collected: 'bg-emerald-50 text-emerald-800',
  COLLECTED_ON_TIME: 'bg-emerald-50 text-emerald-800',
  COLLECTED_LATE: 'bg-amber-50 text-amber-900',
  Online: 'bg-emerald-50 text-emerald-800',
  Active: 'bg-emerald-50 text-emerald-800',
  Verified: 'bg-emerald-50 text-emerald-800',
  RESOLVED: 'bg-emerald-50 text-emerald-800',
  Simulated: 'bg-blue-50 text-blue-800',
  SCHEDULED: 'bg-blue-50 text-blue-800',
  DISPENSING: 'bg-blue-50 text-blue-800',
  DISPENSED: 'bg-blue-50 text-blue-800',
  WAITING_FOR_COLLECTION: 'bg-sky-50 text-sky-900',
  PENDING_COLLECTION: 'bg-amber-50 text-amber-900',
  Pending: 'bg-amber-50 text-amber-900',
  'Pending Review': 'bg-amber-50 text-amber-900',
  ACKNOWLEDGED: 'bg-amber-50 text-amber-900',
  CONTACTING_PATIENT: 'bg-indigo-50 text-indigo-800',
  FOLLOW_UP_IN_PROGRESS: 'bg-purple-50 text-purple-800',
  NOT_REVIEWED: 'bg-slate-100 text-slate-700',
  REVIEWED: 'bg-blue-50 text-blue-800',
  MONITORING: 'bg-cyan-50 text-cyan-800',
  INTERVENTION_REQUIRED: 'bg-orange-50 text-orange-900',
  ADMINISTRATIVELY_CLOSED: 'bg-slate-200 text-slate-800',
  CRITICAL: 'bg-red-600 text-white',
  HIGH: 'bg-orange-100 text-orange-900',
  MEDIUM: 'bg-amber-50 text-amber-900',
  Paused: 'bg-slate-100 text-slate-700',
  Inactive: 'bg-slate-100 text-slate-700',
  Offline: 'bg-slate-100 text-slate-700',
  'Needs Inspection': 'bg-orange-50 text-orange-900',
  DEVICE_ERROR: 'bg-orange-50 text-orange-900',
  ESCALATED: 'bg-red-50 text-red-800',
  NEW: 'bg-red-50 text-red-800',
  MISSED: 'bg-red-50 text-red-800',
  'Fault Detected': 'bg-red-50 text-red-800',
  Rejected: 'bg-red-50 text-red-800',
  Missed: 'bg-red-50 text-red-800',
  Failed: 'bg-red-50 text-red-800',
  CANCELLED_BY_ADMIN: 'bg-slate-100 text-slate-700',
  Cancelled: 'bg-slate-100 text-slate-700',
  Discontinued: 'bg-slate-100 text-slate-700',
}

export function formatStatusLabel(text: string) {
  return text.includes('_') ? text.replaceAll('_', ' ') : text
}

export function Badge({ text }: { text: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${
        statusesClass[text] ?? 'bg-slate-100 text-slate-700'
      }`}
    >
      <span className="size-1.5 rounded-full bg-current" />
      {formatStatusLabel(text)}
    </span>
  )
}

export function Field({ title, children }: { title: string; children: ReactNode }) {
  return (
    <label className="grid gap-1.5 text-sm font-semibold text-ink">
      {title}
      {children}
    </label>
  )
}

export function Modal({
  title,
  children,
  onClose,
  wide = false,
}: {
  title: string
  children: ReactNode
  onClose: () => void
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      className={`m-auto max-h-[90vh] ${
        wide ? 'w-[min(94vw,860px)]' : 'w-[min(92vw,580px)]'
      } overflow-y-auto rounded-xl border border-line bg-white text-ink shadow-2xl backdrop:bg-slate-950/40`}
    >
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-white px-5 py-3">
        <h2 className="font-bold">{title}</h2>
        <button
          type="button"
          className="grid size-10 place-items-center rounded-lg hover:bg-slate-100"
          aria-label="Close"
          onClick={onClose}
        >
          <X size={19} />
        </button>
      </div>
      <div className="p-5">{children}</div>
    </dialog>
  )
}

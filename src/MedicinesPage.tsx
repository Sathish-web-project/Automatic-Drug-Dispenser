import { useState, type FormEvent } from 'react'
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Edit,
  Eye,
  Package,
  PackageMinus,
  PackagePlus,
  Pill,
  Plus,
  PowerOff,
  Search,
  X,
} from 'lucide-react'
import type { PlatformState } from './Platform'
import { button, card, Field, input, Modal, primary } from './ui'
import { formatISTDateTime } from './utils/istTime'
import CustomSelect from './components/CustomSelect'
import CustomDatePicker from './components/common/CustomDatePicker'

type StockTx = { id: string; medId: string; delta: number; reason: string; user: string; at: string }
type DetailTab = 'Overview' | 'Stock History' | 'Dispensing History'

export default function MedicinesPage({
  s,
  query,
}: {
  s: PlatformState
  query: string
}) {
  const [search, setSearch] = useState('')
  const [stockFilter, setStockFilter] = useState<'All' | 'Low' | 'Out'>('All')
  const [expiryFilter, setExpiryFilter] = useState<'All' | 'Soon' | 'Expired'>('All')
  const [sortBy, setSortBy] = useState<'name' | 'quantity'>('name')
  const [drawerMode, setDrawerMode] = useState<'add' | 'edit' | 'view' | null>(null)
  const [detailTab, setDetailTab] = useState<DetailTab>('Overview')
  const [target, setTarget] = useState<(typeof s.meds)[number] | null>(null)
  const [stockModal, setStockModal] = useState<(typeof s.meds)[number] | null>(null)
  const [stockHistory, setStockHistory] = useState<StockTx[]>([])
  const [formError, setFormError] = useState('')
  const [notice, setNotice] = useState('')

  const nowDate = new Date()
  const soonDate = new Date(nowDate.getTime() + 14 * 86_400_000).toISOString().slice(0, 10)
  const todayStr = nowDate.toISOString().slice(0, 10)

  const getMin = (m: (typeof s.meds)[number]) => Number(m.minStock || 5)
  const isExpired = (m: (typeof s.meds)[number]) => Boolean(m.expiry && m.expiry < todayStr)
  const isExpiringSoon = (m: (typeof s.meds)[number]) => Boolean(m.expiry && m.expiry >= todayStr && m.expiry <= soonDate)
  const isOut = (m: (typeof s.meds)[number]) => Number(m.quantity) <= 0
  const isLow = (m: (typeof s.meds)[number]) => Number(m.quantity) > 0 && Number(m.quantity) <= getMin(m)
  const patientLabel = (id: string) => s.patients.find((p) => p.id === id)?.name ?? 'Unassigned'

  const filtered = s.meds
    .filter((m) => {
      const q = (query || search).trim().toLowerCase()
      const pName = patientLabel(m.patient).toLowerCase()
      const matchQ = !q || `${m.name} ${m.compartment} ${pName}`.toLowerCase().includes(q)
      const matchStock = stockFilter === 'All' || (stockFilter === 'Out' ? isOut(m) : isLow(m))
      const matchExp = expiryFilter === 'All' || (expiryFilter === 'Expired' ? isExpired(m) : isExpiringSoon(m))
      return matchQ && matchStock && matchExp
    })
    .sort((a, b) => (sortBy === 'quantity' ? Number(a.quantity) - Number(b.quantity) : a.name.localeCompare(b.name)))

  const totalCount = s.meds.length
  const lowCount = s.meds.filter(isLow).length
  const outCount = s.meds.filter(isOut).length
  const soonCount = s.meds.filter((m) => isExpiringSoon(m) || isExpired(m)).length
  const hasFilters = Boolean(search || stockFilter !== 'All' || expiryFilter !== 'All')

  const clearFilters = () => {
    setSearch('')
    setStockFilter('All')
    setExpiryFilter('All')
  }

  const handleSaveMedicine = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setFormError('')
    const d = new FormData(e.currentTarget)
    const name = String(d.get('name') || '').trim()
    const strength = String(d.get('strength') || '').trim()
    const dosage = String(d.get('dosage') || '').trim()
    const quantity = Number(d.get('quantity') || 0)
    const minStock = Number(d.get('minStock') || 5)
    const compartment = String(d.get('compartment') || '').trim().toUpperCase()
    const expiry = String(d.get('expiry') || '').trim()
    const patient = String(d.get('patient') || '').trim()

    if (!name || !dosage || !compartment) {
      setFormError('Medicine name, dosage, and compartment are required.')
      return
    }
    if (quantity < 0 || minStock < 0) {
      setFormError('Quantities cannot be negative.')
      return
    }
    const occupied = s.meds.find(
      (m) => m.compartment.toUpperCase() === compartment && m.id !== target?.id && m.status !== 'Inactive'
    )
    if (occupied) {
      setFormError(`Compartment ${compartment} is already occupied by ${occupied.name}.`)
      return
    }

    const record = {
      ...(target ?? { id: `MED-${String(s.meds.length + 101)}`, start: todayStr, end: soonDate }),
      name,
      strength,
      dosage,
      quantity: String(quantity),
      minStock: String(minStock),
      compartment,
      expiry,
      patient,
      status: target?.status ?? 'Active',
    }
    s.setMeds((old) => (target ? old.map((m) => (m.id === target.id ? record : m)) : [...old, record]))
    setNotice(`${target ? 'Updated' : 'Added'} ${name} in compartment ${compartment}.`)
    setDrawerMode(null)
    setTarget(null)
  }

  const handleAdjustStock = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!stockModal) return
    const d = new FormData(e.currentTarget)
    const delta = Number(d.get('delta') || 0)
    const reason = String(d.get('reason') || '').trim()
    const nextQty = Number(stockModal.quantity) + delta
    if (!reason) {
      setFormError('A reason is required for stock adjustments.')
      return
    }
    if (nextQty < 0) {
      setFormError('Stock cannot become negative.')
      return
    }
    s.setMeds((old) => old.map((m) => (m.id === stockModal.id ? { ...m, quantity: String(nextQty) } : m)))
    setStockHistory((old) => [
      { id: `TX-${Date.now()}`, medId: stockModal.id, delta, reason, user: s.profile, at: formatISTDateTime() },
      ...old,
    ])
    if (nextQty <= getMin(stockModal) && !s.notices.some((n) => !n.read && n.body.includes(stockModal.name))) {
      s.notify('Low medicine stock', `${stockModal.name} has ${nextQty} units remaining.`, 'Warning')
    }
    setNotice(`Updated stock for ${stockModal.name} to ${nextQty} units.`)
    setStockModal(null)
    setFormError('')
  }

  const deactivateMedicine = (m: (typeof s.meds)[number]) => {
    const next = m.status === 'Inactive' ? 'Active' : 'Inactive'
    s.setMeds((old) => old.map((x) => (x.id === m.id ? { ...x, status: next } : x)))
    setNotice(`${m.name} marked ${next}.`)
  }

  const statusBadge = (m: (typeof s.meds)[number]) => {
    if (m.status === 'Inactive') return <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">Inactive</span>
    if (isExpired(m)) return <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-800">Expired (Blocked)</span>
    if (isOut(m)) return <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-800">Out of stock</span>
    if (isLow(m)) return <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-900">Low stock</span>
    if (isExpiringSoon(m)) return <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-900">Expiring soon</span>
    return <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">In stock</span>
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold tracking-[.12em] text-blue-700 uppercase">Workspace &gt; Medicines</p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-[#14213d]">Medicines ({totalCount})</h1>
          <p className="mt-1 text-sm text-muted">Manage medicine inventory, compartment assignments, stock levels, and expiry · Fictional sample records only.</p>
        </div>
        <button type="button" className={primary} onClick={() => { setTarget(null); setFormError(''); setDrawerMode('add') }}>
          <Plus size={16} /> Add medicine
        </button>
      </div>

      {notice && <p role="status" className="rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-900">{notice}</p>}

      {/* 4 Clickable KPI Cards */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <button type="button" onClick={clearFilters} className={`${card} flex items-center gap-3 p-3.5 text-left`}>
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-blue-50 text-brand"><Package size={18} /></span>
          <div><p className="text-xs font-semibold text-muted">Total</p><p className="text-xl font-extrabold text-ink">{totalCount}</p></div>
        </button>
        <button type="button" onClick={() => setStockFilter(stockFilter === 'Low' ? 'All' : 'Low')} className={`${card} flex items-center gap-3 p-3.5 text-left ${stockFilter === 'Low' ? 'ring-2 ring-amber-500' : ''}`}>
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-amber-50 text-amber-600"><AlertTriangle size={18} /></span>
          <div><p className="text-xs font-semibold text-muted">Low stock</p><p className="text-xl font-extrabold text-amber-600">{lowCount}</p></div>
        </button>
        <button type="button" onClick={() => setStockFilter(stockFilter === 'Out' ? 'All' : 'Out')} className={`${card} flex items-center gap-3 p-3.5 text-left ${stockFilter === 'Out' ? 'ring-2 ring-red-500' : ''}`}>
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-red-50 text-red-600"><PackageMinus size={18} /></span>
          <div><p className="text-xs font-semibold text-muted">Out of stock</p><p className="text-xl font-extrabold text-red-600">{outCount}</p></div>
        </button>
        <button type="button" onClick={() => setExpiryFilter(expiryFilter === 'Soon' ? 'All' : 'Soon')} className={`${card} flex items-center gap-3 p-3.5 text-left ${expiryFilter === 'Soon' ? 'ring-2 ring-amber-500' : ''}`}>
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-amber-50 text-amber-600"><CalendarClock size={18} /></span>
          <div><p className="text-xs font-semibold text-muted">Expiring soon</p><p className="text-xl font-extrabold text-amber-600">{soonCount}</p></div>
        </button>
      </div>

      {/* Single-Row Toolbar + Table */}
      <section className={`${card} overflow-hidden`}>
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3.5 lg:flex-nowrap">
          <label className="relative min-w-[200px] flex-1">
            <Search size={15} className="pointer-events-none absolute top-3.5 left-3 text-muted" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Enter your medicine name" className={`${input} pl-9`} />
          </label>
          <CustomSelect value={stockFilter} onChange={(e) => setStockFilter(e.target.value as 'All' | 'Low' | 'Out')} className={`${input} w-full sm:w-auto`} aria-label="Stock filter">
            <option value="All">All stock</option><option value="Low">Low stock</option><option value="Out">Out of stock</option>
          </CustomSelect>
          <CustomSelect value={expiryFilter} onChange={(e) => setExpiryFilter(e.target.value as 'All' | 'Soon' | 'Expired')} className={`${input} w-full sm:w-auto`} aria-label="Expiry filter">
            <option value="All">All expiry</option><option value="Soon">Expiring soon</option><option value="Expired">Expired</option>
          </CustomSelect>
          <CustomSelect value={sortBy} onChange={(e) => setSortBy(e.target.value as 'name' | 'quantity')} className={`${input} w-full sm:w-auto`} aria-label="Sort medicines">
            <option value="name">Sort: Name</option><option value="quantity">Sort: Quantity</option>
          </CustomSelect>
          {hasFilters && <button type="button" onClick={clearFilters} className={`${button} shrink-0 text-xs`}>Clear</button>}
        </div>

        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 bg-slate-50 text-xs text-muted uppercase">
              <tr>
                <th className="px-4 py-3">Medicine + strength</th>
                <th className="px-4 py-3">Dosage</th>
                <th className="px-4 py-3">Qty / min</th>
                <th className="px-4 py-3">Expiry</th>
                <th className="px-4 py-3">Patient</th>
                <th className="px-4 py-3">Compartment</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((m) => (
                <tr key={m.id} className="border-t border-line hover:bg-blue-50/35">
                  <td className="px-4 py-3 font-semibold text-ink">{m.name} <span className="text-xs font-normal text-muted">{m.strength}</span></td>
                  <td className="px-4 py-3">{m.dosage}</td>
                  <td className="px-4 py-3 font-mono text-xs font-bold">{m.quantity} / {getMin(m)}</td>
                  <td className="px-4 py-3 text-xs text-muted">{m.expiry || 'Not set'}</td>
                  <td className="px-4 py-3">{patientLabel(m.patient)}</td>
                  <td className="px-4 py-3 font-mono text-xs font-bold">{m.compartment}</td>
                  <td className="px-4 py-3">{statusBadge(m)}</td>
                  <td className="px-4 py-3">
                    <div className="flex gap-1">
                      <button type="button" className={button} title="View details" onClick={() => { setTarget(m); setDetailTab('Overview'); setDrawerMode('view') }}><Eye size={14} /></button>
                      <button type="button" className={button} title="Edit medicine" onClick={() => { setTarget(m); setFormError(''); setDrawerMode('edit') }}><Edit size={14} /></button>
                      <button type="button" className={button} title="Update stock" onClick={() => { setStockModal(m); setFormError('') }}><PackagePlus size={14} className="text-brand" /></button>
                      <button type="button" className={button} title={m.status === 'Inactive' ? 'Activate' : 'Deactivate'} onClick={() => deactivateMedicine(m)}><PowerOff size={14} className="text-slate-600" /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Mobile Cards */}
        <div className="grid gap-2.5 p-3 md:hidden">
          {filtered.map((m) => (
            <div key={m.id} className="rounded-lg border border-line bg-white p-3.5 shadow-xs">
              <div className="flex items-start justify-between gap-2">
                <div><p className="font-bold text-ink">{m.name} {m.strength}</p><p className="text-xs text-muted">{m.dosage} · Slot {m.compartment} · {patientLabel(m.patient)}</p></div>
                {statusBadge(m)}
              </div>
              <div className="mt-2.5 flex items-center justify-between border-t border-line pt-2 text-xs">
                <span>Qty: <strong>{m.quantity}</strong> / {getMin(m)}</span>
                <div className="flex gap-1.5">
                  <button type="button" className={button} onClick={() => { setTarget(m); setDetailTab('Overview'); setDrawerMode('view') }}>View</button>
                  <button type="button" className={button} onClick={() => { setStockModal(m); setFormError('') }}>Stock</button>
                </div>
              </div>
            </div>
          ))}
        </div>

        {filtered.length === 0 && (
          <div className="p-8 text-center">
            <Pill size={28} className="mx-auto text-muted" />
            <p className="mt-2 font-bold text-ink">No medicines found.</p>
            <p className="mt-1 text-xs text-muted">Try clearing filters or add a new medicine.</p>
          </div>
        )}
      </section>

      {/* Add / Edit / Details Side Drawer */}
      {drawerMode && (
        <div className="fixed inset-0 z-40 flex justify-end bg-slate-950/30" onClick={() => { setDrawerMode(null); setTarget(null) }}>
          <aside className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <h2 className="text-lg font-extrabold text-ink">
                {drawerMode === 'view' ? target?.name : drawerMode === 'edit' ? `Edit ${target?.name}` : 'Add medicine'}
              </h2>
              <button type="button" onClick={() => { setDrawerMode(null); setTarget(null) }} aria-label="Close" className="grid size-9 place-items-center rounded-lg hover:bg-slate-100"><X size={18} /></button>
            </div>

            {drawerMode === 'view' && target ? (
              <div className="flex-1 overflow-y-auto p-5 text-sm space-y-4">
                <div className="flex gap-1 border-b border-line pb-2">
                  {(['Overview', 'Stock History', 'Dispensing History'] as const).map((t) => (
                    <button key={t} type="button" onClick={() => setDetailTab(t)} className={`rounded-md px-2.5 py-1.5 text-xs font-bold ${detailTab === t ? 'bg-blue-50 text-blue-700' : 'text-muted hover:bg-slate-50'}`}>{t}</button>
                  ))}
                </div>
                {detailTab === 'Overview' && (
                  <dl className="grid gap-2.5">
                    <div className="flex justify-between"><dt className="text-muted">Strength</dt><dd className="font-semibold">{target.strength}</dd></div>
                    <div className="flex justify-between"><dt className="text-muted">Dosage</dt><dd className="font-semibold">{target.dosage}</dd></div>
                    <div className="flex justify-between"><dt className="text-muted">Quantity / Min</dt><dd className="font-semibold">{target.quantity} / {getMin(target)}</dd></div>
                    <div className="flex justify-between"><dt className="text-muted">Expiry</dt><dd className="font-semibold">{target.expiry || 'Not set'}</dd></div>
                    <div className="flex justify-between"><dt className="text-muted">Patient</dt><dd className="font-semibold">{patientLabel(target.patient)}</dd></div>
                    <div className="flex justify-between"><dt className="text-muted">Compartment</dt><dd className="font-semibold">{target.compartment}</dd></div>
                  </dl>
                )}
                {detailTab === 'Stock History' && (
                  <ul className="space-y-2">
                    {stockHistory.filter((tx) => tx.medId === target.id).map((tx) => (
                      <li key={tx.id} className="rounded-lg border border-line p-2.5 text-xs">
                        <div className="flex justify-between font-bold"><span>{tx.delta >= 0 ? `+${tx.delta}` : tx.delta} units</span><span>{tx.at}</span></div>
                        <p className="mt-1 text-muted">{tx.reason} · by {tx.user}</p>
                      </li>
                    ))}
                    {stockHistory.filter((tx) => tx.medId === target.id).length === 0 && <p className="text-xs text-muted">No stock adjustments recorded yet.</p>}
                  </ul>
                )}
                {detailTab === 'Dispensing History' && (
                  <ul className="space-y-2">
                    {s.doses.filter((d) => d.medicine === target.id).slice(0, 8).map((d) => (
                      <li key={d.id} className="flex justify-between rounded-lg border border-line p-2.5 text-xs">
                        <span>{d.date} {d.time}</span><span className="font-bold">{d.status}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : (
              <form className="flex-1 space-y-3 overflow-y-auto p-5" onSubmit={handleSaveMedicine} noValidate>
                <Field title="Medicine Name"><input required name="name" defaultValue={target?.name ?? ''} className={input} placeholder="Enter your medicine name" /></Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field title="Strength"><input name="strength" defaultValue={target?.strength ?? ''} className={input} placeholder="Enter your strength" /></Field>
                  <Field title="Dosage"><input required name="dosage" defaultValue={target?.dosage ?? ''} className={input} placeholder="Enter your dosage" /></Field>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Field title="Quantity"><input required type="number" min={0} name="quantity" defaultValue={target?.quantity ?? '10'} className={input} placeholder="Enter your quantity" /></Field>
                  <Field title="Minimum Stock"><input required type="number" min={0} name="minStock" defaultValue={target?.minStock ?? '5'} className={input} placeholder="Enter your minimum stock" /></Field>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Field title="Compartment"><input required name="compartment" defaultValue={target?.compartment ?? ''} className={input} placeholder="Enter your compartment" /></Field>
                  <Field title="Expiry Date"><CustomDatePicker name="expiry" defaultValue={target?.expiry ?? ''} placeholder="DD/MM/YY" ariaLabel="Select expiry date" /></Field>
                </div>
                <Field title="Assigned Patient">
                  <CustomSelect name="patient" defaultValue={target?.patient ?? ''} className={input}>
                    <option value="">Unassigned</option>
                    {s.patients.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </CustomSelect>
                </Field>
                {formError && <p role="alert" className="text-xs font-semibold text-red-700">{formError}</p>}
                <div className="flex justify-end gap-2 pt-3">
                  <button type="button" className={button} onClick={() => { setDrawerMode(null); setTarget(null) }}>Cancel</button>
                  <button type="submit" className={primary}><CheckCircle2 size={15} /> Save Medicine</button>
                </div>
              </form>
            )}
          </aside>
        </div>
      )}

      {/* Update Stock Modal */}
      {stockModal && (
        <Modal title={`Update Stock · ${stockModal.name}`} onClose={() => setStockModal(null)}>
          <form className="grid gap-3" onSubmit={handleAdjustStock} noValidate>
            <p className="text-xs text-muted">Current quantity: <strong className="text-ink">{stockModal.quantity}</strong></p>
            <Field title="Quantity Change (e.g. +10 or -2)"><input required type="number" name="delta" className={input} placeholder="Enter your quantity change" /></Field>
            <Field title="Reason (Required)"><input required name="reason" className={input} placeholder="Enter your reason" /></Field>
            {formError && <p role="alert" className="text-xs font-semibold text-red-700">{formError}</p>}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" className={button} onClick={() => setStockModal(null)}>Cancel</button>
              <button type="submit" className={primary}>Save Stock</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}

import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'

export const card='rounded-xl border border-line bg-white shadow-[0_1px_3px_#1720330a,0_1px_2px_#17203306] transition-shadow duration-200 hover:shadow-[0_4px_12px_#1720330c]'
export const button='inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-line bg-white px-3.5 text-sm font-semibold text-ink transition-colors duration-150 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30'
export const primary='inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-brand px-4 text-sm font-semibold text-white shadow-xs transition-colors duration-150 hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40'
export const input='min-h-11 w-full rounded-lg border border-line bg-white px-3 text-sm text-ink transition-colors duration-150 placeholder:text-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15'
export const statusesClass:Record<string,string>={
  Installed:'bg-emerald-50 text-emerald-800', Collected:'bg-emerald-50 text-emerald-800', Online:'bg-emerald-50 text-emerald-800',
  Pending:'bg-amber-50 text-amber-900', 'Needs Inspection':'bg-orange-50 text-orange-900',
  'Fault Detected':'bg-red-50 text-red-800', Missed:'bg-red-50 text-red-800', Failed:'bg-red-50 text-red-800',
}
export function Badge({text}:{text:string}){return <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${statusesClass[text]??'bg-slate-100 text-slate-700'}`}><span className="size-1.5 rounded-full bg-current"/>{text}</span>}
export function Field({title,children}: {title:string;children:ReactNode}){return <label className="grid gap-1.5 text-sm font-semibold">{title}{children}</label>}
export function Modal({title,children,onClose}:{title:string;children:ReactNode;onClose:()=>void}){
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{const dialog=ref.current;dialog?.showModal();return()=>dialog?.close()},[])
  return <dialog ref={ref} aria-label={title} onCancel={e=>{e.preventDefault();onClose()}} onClick={e=>{if(e.target===e.currentTarget)onClose()}} className="m-auto max-h-[90vh] w-[min(92vw,560px)] overflow-y-auto rounded-xl border border-line bg-white text-ink shadow-2xl backdrop:bg-slate-950/40"><div className="flex items-center justify-between border-b border-line px-5 py-3"><h2 className="font-bold">{title}</h2><button type="button" className="grid size-11 place-items-center rounded hover:bg-slate-100" aria-label="Close" onClick={onClose}><X size={19}/></button></div><div className="p-5">{children}</div></dialog>
}

import { useState, type FormEvent, type ReactNode } from 'react'
import { Activity, AlertTriangle, ArrowRight, Bell, BellRing, Box, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, CircleCheck, Clock, Cpu, Download, Edit, Eye, EyeOff, HeartPulse, History, Loader2, Lock, Mail, Network, PackageCheck, Phone, Pill, Plus, Search, ShieldCheck, Trash2, Users, Wifi } from 'lucide-react'
import { api, type AuthUser } from './api'
import HardwareViewer from './HardwareViewer'
import { DeviceStatus } from './HardwareArchitecture'
import PatientsPage from './PatientsPage'
import MedicinesPage from './MedicinesPage'
import SchedulePage from './SchedulePage'
import type { View } from './hardware'
import { Badge, button, card, Field, input, Modal, primary } from './ui'
import CustomSelect from './components/CustomSelect'
import CustomDatePicker from './components/common/CustomDatePicker'

export const dateKey=(day=new Date())=>`${day.getFullYear()}-${String(day.getMonth()+1).padStart(2,'0')}-${String(day.getDate()).padStart(2,'0')}`
const shift=(day:Date,by:number)=>new Date(day.getFullYear(),day.getMonth(),day.getDate()+by)
const dateFrom=(value:string)=>new Date(`${value}T12:00:00`)
const today=()=>dateKey()
const uid=()=>crypto.randomUUID()
type Row={id:string;[key:string]:string}
type DoseStatus='Upcoming'|'Due'|'Dispensing'|'Dispensed'|'Collected'|'Missed'|'Failed'
type EventRecord={status:DoseStatus;dispensed?:string;collected?:string}
type Notice={id:string;title:string;body:string;at:string;read:boolean;severity:'Notice'|'Warning'|'Critical'}
type Dose={id:string;patient:string;medicine:string;date:string;time:string;dosage:string;status:DoseStatus;dispensed?:string;collected?:string}
type FormField={key:string;label:string;type?:string;opts?:{value:string;label:string}[];optional?:boolean}
const time=()=>new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})
const samplePatients:Row[]=[{id:'P-001',name:'Avery Morgan',age:'64',caregiver:'Jordan Morgan',notes:'Fictional sample record.'},{id:'P-002',name:'Taylor Brooks',age:'72',caregiver:'Casey Brooks',notes:'Fictional sample record.'}]
const sampleMeds:Row[]=[{id:'M-001',name:'Sample Medicine A',category:'Demo inventory',strength:'Sample',dosage:'1 unit',quantity:'18',compartment:'A1',start:today(),end:dateKey(shift(new Date(),30)),patient:'P-001',instructions:'Illustrative label only.'},{id:'M-002',name:'Sample Medicine B',category:'Demo inventory',strength:'Sample',dosage:'1 unit',quantity:'3',compartment:'A2',start:today(),end:dateKey(shift(new Date(),6)),patient:'P-002'}]
const sampleSchedules:Row[]=[{id:'S-001',patient:'P-001',medicine:'M-001',dosage:'1 unit',start:dateKey(shift(new Date(),-6)),end:dateKey(shift(new Date(),12)),times:'08:00, 18:00',repeat:'Daily'},{id:'S-002',patient:'P-002',medicine:'M-002',dosage:'1 unit',start:today(),end:dateKey(shift(new Date(),6)),times:'12:30',repeat:'Daily'}]
const yesterday=dateKey(shift(new Date(),-1))
const initialEvents:Record<string,EventRecord>={[`S-001/${yesterday}/08:00`]:{status:'Collected',dispensed:'08:00',collected:'08:03'},[`S-001/${yesterday}/18:00`]:{status:'Missed',dispensed:'18:00'}}
const initialNotices:Notice[]=[{id:'n1',title:'Low medicine stock',body:'Sample Medicine B has 3 units remaining.',at:new Date().toISOString(),read:false,severity:'Warning'},{id:'n2',title:'Missed medication',body:'A sample dose was dispensed but collection was not confirmed.',at:dateFrom(yesterday).toISOString(),read:false,severity:'Critical'}]
const fieldsPatient:FormField[]=[{key:'name',label:'Full name'},{key:'age',label:'Age',type:'number'},{key:'phone',label:'Phone number',type:'tel',optional:true},{key:'email',label:'Email',type:'email',optional:true},{key:'emergency',label:'Emergency contact',optional:true},{key:'caregiver',label:'Assigned caregiver',optional:true},{key:'notes',label:'Medical notes',optional:true}]
const columns=(labels:string[],keys:string[])=>labels.map((label,i)=>({label,key:keys[i]}))

export function usePlatform(){
  const [patients,setPatients]=useState(samplePatients),[meds,setMeds]=useState(sampleMeds),[schedules,setSchedules]=useState(sampleSchedules)
  const [events,setEvents]=useState(initialEvents),[notices,setNotices]=useState(initialNotices)
  const [online,setOnline]=useState(false),[deviceState,setDeviceState]=useState('Standby'),[deviceName,setDeviceName]=useState('MediMate Dispenser')
  const [logs,setLogs]=useState<string[]>([]),[profile,setProfile]=useState(''),[role,setRole]=useState<'ADMIN'|'CLIENT'>('CLIENT')
  const notify=(title:string,body:string,severity:Notice['severity']='Notice')=>setNotices(items=>[{id:uid(),title,body,at:new Date().toISOString(),read:false,severity},...items])
  const first=shift(new Date(),-7),last=shift(new Date(),35)
  const dosesBetween=(start:Date,end:Date)=>schedules.flatMap(s=>{
    const result:Dose[]=[]
    const from=dateKey(start)>s.start?start:dateFrom(s.start), endKey=dateKey(end)<s.end?dateKey(end):s.end
    for(let day=from;dateKey(day)<=endKey;day=shift(day,1)){
      const date=dateKey(day)
      if(s.repeat==='Once'&&date!==s.start || s.repeat==='Weekly'&&day.getDay()!==dateFrom(s.start).getDay())continue
      if(s.cancelled && date>=s.cancelled)continue
      const effective=(s.previous && date<s.changedAt) ? JSON.parse(s.previous) as Row : s
      for(const t of effective.times.split(',').map(x=>x.trim())){
        const id=`${s.id}/${date}/${t}`, event=events[id]
        result.push({id,patient:effective.patient,medicine:effective.medicine,date,time:t,dosage:effective.dosage,status:event?.status??(date===today()&&t<=new Date().toTimeString().slice(0,5)?'Due':'Upcoming'),dispensed:event?.dispensed,collected:event?.collected})
      }
    }
    return result
  }).sort((a,b)=>`${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`))
  const archive=Object.entries(events).map(([id,event])=>{
    const [scheduleId,date,t]=id.split('/'),s=schedules.find(row=>row.id===scheduleId)
    const effective=s?.previous&&date<s.changedAt?JSON.parse(s.previous) as Row:s
    return {id,date,time:t,patient:effective?.patient??'',medicine:effective?.medicine??'',dosage:effective?.dosage??'',...event}
  })
  const doses=[...new Map([...dosesBetween(first,last),...archive].map(d=>[d.id,d])).values()].sort((a,b)=>`${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`))
  const simulate=(d:Dose,status:DoseStatus)=>{
    if(!online)return
    setEvents(old=>({...old,[d.id]:{...old[d.id],status,...(status==='Dispensed'?{dispensed:time()}:status==='Collected'?{collected:time()}:{})}}))
    setDeviceState(status==='Dispensed'?'Medicine Ready':status==='Missed'?'Alert Active':status==='Failed'?'Maintenance Required':status==='Dispensing'?'Dispensing':'Standby')
    setLogs(old=>[`${time()} · ${status} · ${d.date} ${d.time}`,...old])
    if(status==='Dispensed')notify('Medicine reminder','A simulated dose is ready for collection.')
    if(status==='Missed'){notify('Medicine not collected','The simulated collection window ended.','Warning');notify('Missed medication','A simulated alert was recorded for caregiver review. No message was sent.','Critical')}
    if(status==='Failed')notify('Hardware error','The simulated dispensing attempt failed.','Critical')
  }
  return {patients,setPatients,meds,setMeds,schedules,setSchedules,doses,dosesBetween,notices,setNotices,online,setOnline,deviceState,setDeviceState,deviceName,setDeviceName,logs,setLogs,profile,setProfile,role,setRole,simulate,notify}
}
export type PlatformState=ReturnType<typeof usePlatform>

function Panel({title,detail,action,children}:{title:string;detail?:string;action?:ReactNode;children:ReactNode}){
  return <section className={`${card} min-w-0 overflow-hidden`}><div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4"><div><h2 className="font-bold">{title}</h2>{detail&&<p className="mt-1 text-sm text-muted">{detail}</p>}</div>{action}</div>{children}</section>
}
function Table({heads,rows,empty='No matching records.'}:{heads:string[];rows:{id:string;cells:ReactNode[]}[];empty?:string}){
  return rows.length?<div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-muted"><tr>{heads.map(v=><th key={v} className="px-5 py-3 font-semibold">{v}</th>)}</tr></thead><tbody>{rows.map(row=><tr key={row.id} className="border-t border-line">{row.cells.map((v,i)=><td key={i} className="px-5 py-3">{v||'—'}</td>)}</tr>)}</tbody></table></div>:<p className="p-5 text-sm text-muted">{empty}</p>
}
const options=(items:Row[])=>items.map(row=>({value:row.id,label:row.name}))
function SearchField({value,onChange,placeholder='Enter your search term'}:{value:string;onChange:(s:string)=>void;placeholder?:string}){
  return <label className="relative block w-full sm:max-w-60"><Search size={16} className="pointer-events-none absolute top-3.5 left-3 text-muted"/><input className={`${input} pl-9`} value={value} onChange={e=>onChange(e.target.value)} aria-label={placeholder} placeholder={placeholder}/></label>
}
function RecordForm({fields,row,save,cancel}:{fields:FormField[];row?:Row;save:(r:Row)=>void;cancel:()=>void}){
  const [error,setError]=useState('')
  return <form className="grid gap-3 sm:grid-cols-2" onSubmit={e=>{
    e.preventDefault();const data=Object.fromEntries([...new FormData(e.currentTarget)].map(([k,v])=>[k,String(v).trim()]))
    if(fields.some(f=>!f.optional&&!data[f.key]))return setError('Complete all required fields.')
    if(data.start&&data.end&&data.end<data.start)return setError('End date must be on or after the start date.')
    if(data.times&&!data.times.split(',').every(v=>/^([01]\d|2[0-3]):[0-5]\d$/.test(v.trim())))return setError('Use 24-hour times separated by commas, for example 08:00, 18:00.')
    if(data.times)data.times=[...new Set(data.times.split(',').map(v=>v.trim()))].join(', ')
    save({...row,...data,id:row?.id??uid()})
  }}>{fields.map(f=><Field key={f.key} title={f.label}>{f.opts?<CustomSelect className={input} required={!f.optional} name={f.key} defaultValue={row?.[f.key]??''}><option value="">Select…</option>{f.opts.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</CustomSelect>:<input className={input} name={f.key} type={f.type??'text'} min={f.type==='number'?0:undefined} defaultValue={row?.[f.key]??(f.type==='date'?today():'')} required={!f.optional} placeholder={f.type==='date'?undefined:`Enter your ${f.label.toLowerCase()}`} />}</Field>)}
    {error&&<p role="alert" className="text-sm text-red-800 sm:col-span-2">{error}</p>}<div className="flex justify-end gap-2 pt-2 sm:col-span-2"><button type="button" className={button} onClick={cancel}>Cancel</button><button type="submit" className={primary}>Save changes</button></div>
  </form>
}

function RecordPage({kind,s,query}:{kind:'patient'|'medicine';s:PlatformState;query:string}){
  const patient=kind==='patient', items=patient?s.patients:s.meds, set=patient?s.setPatients:s.setMeds
  const [search,setSearch]=useState(''),[filter,setFilter]=useState(''),[dialog,setDialog]=useState<{type:string;row?:Row}>()
  const cols=patient?columns(['Patient','Age','Caregiver'],['name','age','caregiver']):columns(['Medicine','Strength','Dosage','Quantity','Compartment','Patient'],['name','strength','dosage','quantity','compartment','patient'])
  const medicineFields:FormField[]=[{key:'name',label:'Medicine name'},{key:'category',label:'Category'},{key:'strength',label:'Strength'},{key:'dosage',label:'Prescribed dosage'},{key:'quantity',label:'Quantity',type:'number'},{key:'compartment',label:'Compartment'},{key:'start',label:'Start date',type:'date'},{key:'end',label:'End date',type:'date'},{key:'expiry',label:'Expiry date',type:'date',optional:true},{key:'instructions',label:'Instructions',optional:true},{key:'patient',label:'Assigned patient',opts:options(s.patients)}]
  const visible=items.filter(row=>`${row.name} ${row.caregiver??row.category??''}`.toLowerCase().includes((query||search).toLowerCase())&&(!filter||(patient?row.caregiver===filter:Number(row.quantity)<=5)))
  const name=(id:string)=>s.patients.find(p=>p.id===id)?.name??'Archived patient'
  return <Panel title={patient?'Patient directory':'Medicine inventory'} detail="Fictional sample records. Do not enter real patient information." action={<button type="button" className={primary} onClick={()=>setDialog({type:'add'})}><Plus size={16}/>Add {kind}</button>}>
    <div className="flex flex-wrap gap-2 p-4"><SearchField value={search} onChange={setSearch}/><CustomSelect className={`${input} w-auto`} aria-label="Filter records" value={filter} onChange={e=>setFilter(e.target.value)}><option value="">{patient?'All caregivers':'All stock levels'}</option>{patient?[...new Set(items.map(r=>r.caregiver).filter(Boolean))].map(x=><option key={x}>{x}</option>):<option value="low">Low stock</option>}</CustomSelect></div>
    <Table heads={[...cols.map(c=>c.label),...(!patient?['Inventory notices']:[]),'Actions']} rows={visible.map(row=>({id:row.id,cells:[...cols.map(c=>c.key==='patient'?name(row.patient):row[c.key]),...(!patient?[Number(row.quantity)<=5?'Low stock':row.expiry&&row.expiry<=dateKey(shift(new Date(),14))?'Expiry reminder':'In stock']:[]),<div className="flex gap-1">{([{type:'view',Icon:Eye},{type:'edit',Icon:Edit},...(!patient?[{type:'delete',Icon:Trash2}]:[])]).map(({type,Icon})=><button type="button" className={button} key={type} aria-label={`${type} ${row.name}`} onClick={()=>setDialog({type,row})}><Icon size={15}/></button>)}</div>]}))}/>
    {dialog&&<Modal title={`${dialog.type==='view'?'Details:':dialog.type==='delete'?'Archive':dialog.type==='edit'?'Edit':'Add'} ${dialog.row?.name??kind}`} onClose={()=>setDialog(undefined)}>
      {dialog.type==='view'?<dl className="grid grid-cols-2 gap-3 text-sm">{(patient?fieldsPatient:medicineFields).map(f=><div key={f.key}><dt className="text-muted">{f.label}</dt><dd className="font-semibold">{f.key==='patient'?name(dialog.row?.patient??''):dialog.row?.[f.key]||'Not provided'}</dd></div>)}</dl>:dialog.type==='delete'?<><p className="mb-4 text-sm text-muted">{s.schedules.some(r=>r.medicine===dialog.row?.id&&!r.cancelled)?'Cancel the active schedule before removing this medicine.':'Remove this medicine from active inventory? Historical events are retained.'}</p><div className="flex justify-end gap-2"><button type="button" className={button} onClick={()=>setDialog(undefined)}>Cancel</button><button type="button" className={`${primary} disabled:bg-slate-500`} disabled={s.schedules.some(r=>r.medicine===dialog.row?.id&&!r.cancelled)} onClick={()=>{set(old=>old.filter(r=>r.id!==dialog.row?.id));setDialog(undefined)}}>Remove medicine</button></div></>:<RecordForm fields={patient?fieldsPatient:medicineFields} row={dialog.row} cancel={()=>setDialog(undefined)} save={r=>{
        set(old=>old.some(item=>item.id===r.id)?old.map(item=>item.id===r.id?r:item):[...old,r])
        if(!patient&&Number(r.quantity)<=5)s.notify('Low medicine stock',`${r.name} has ${r.quantity} sample units remaining.`,'Warning')
        if(!patient&&r.expiry&&r.expiry<=dateKey(shift(new Date(),14)))s.notify('Medicine expiry reminder',`${r.name} has an expiry date of ${r.expiry}.`,'Warning')
        setDialog(undefined)
      }}/>}
    </Modal>}
  </Panel>
}

function Schedule({s,query}:{s:PlatformState;query:string}){
  const [mode,setMode]=useState('Weekly'),[day,setDay]=useState(new Date()),[modal,setModal]=useState<{row?:Row;cancel?:boolean}>()
  const [picked,setPicked]=useState<Dose>()
  const start=mode==='Monthly'?new Date(day.getFullYear(),day.getMonth(),1):day
  const count=mode==='Monthly'?new Date(day.getFullYear(),day.getMonth()+1,0).getDate():mode==='Weekly'?7:mode==='Upcoming'?30:1
  const end=shift(start,count-1)
  const items=s.dosesBetween(start,end).filter(d=>`${patientName(s,d.patient)} ${medicineName(s,d.medicine)}`.toLowerCase().includes(query.toLowerCase()))
  const fields:FormField[]=[{key:'patient',label:'Patient',opts:options(s.patients)},{key:'medicine',label:'Medicine',opts:options(s.meds)},{key:'dosage',label:'Prescribed dosage'},{key:'repeat',label:'Recurrence',opts:['Once','Daily','Weekly'].map(v=>({value:v,label:v}))},{key:'start',label:'Start date',type:'date'},{key:'end',label:'End date',type:'date'},{key:'times',label:'Times (e.g. 08:00, 18:00)'}]
  const move=(by:number)=>setDay(mode==='Monthly'?new Date(day.getFullYear(),day.getMonth()+by,1):shift(day,count*by))
  return <div className="grid gap-4"><Panel title="Medication calendar" detail="Scheduled dosage stays as entered; a missed dose is never automatically rescheduled." action={<button type="button" className={primary} onClick={()=>setModal({})}><Plus size={16}/>New schedule</button>}>
    <div className="flex flex-wrap items-center justify-between gap-3 p-4"><div className="flex flex-wrap items-center gap-1">{['Daily','Weekly','Monthly','Upcoming'].map(m=><button type="button" key={m} className={mode===m?primary:button} aria-pressed={mode===m} onClick={()=>setMode(m)}>{m}</button>)}</div><div className="flex flex-wrap items-center gap-2 text-sm font-semibold"><button type="button" className={button} aria-label="Previous period" onClick={()=>move(-1)}><ChevronLeft size={17}/></button><button type="button" className={button} onClick={()=>setDay(new Date())}>Today</button><button type="button" className={button} aria-label="Next period" onClick={()=>move(1)}><ChevronRight size={17}/></button><span>{start.toLocaleDateString()} – {end.toLocaleDateString()}</span></div></div>
    {mode==='Upcoming'?<DoseTable s={s} items={items.filter(d=>d.status==='Upcoming'||d.status==='Due')}/>:<div className={`grid gap-px bg-line border-t border-line ${mode==='Daily'?'grid-cols-1':'grid-cols-2 sm:grid-cols-4 xl:grid-cols-7'}`}>{Array.from({length:count},(_,i)=>shift(start,i)).map(d=><div key={dateKey(d)} className="min-h-27 min-w-0 bg-white p-2.5"><h3 className="mb-2 text-sm font-bold">{d.toLocaleDateString(undefined,{weekday:'short',day:'numeric'})}</h3>{items.filter(item=>item.date===dateKey(d)).map(item=><button type="button" key={item.id} onClick={()=>setPicked(item)} className="mb-1 block min-h-11 w-full break-words rounded-md bg-blue-50 px-2 py-1.5 text-left text-sm font-semibold text-blue-900"><span className="block">{item.time} · {medicineName(s,item.medicine)}</span><Badge text={item.status}/></button>)}</div>)}</div>}
    </Panel>
    <Panel title="Schedule rules"><Table heads={['Patient','Medicine','Dosage','Times','Recurrence','Actions']} rows={s.schedules.filter(r=>!r.cancelled).map(r=>({id:r.id,cells:[patientName(s,r.patient),medicineName(s,r.medicine),r.dosage,r.times,r.repeat,<div className="flex gap-1"><button type="button" className={button} onClick={()=>setModal({row:r})}>Edit</button><button type="button" className={button} onClick={()=>setModal({row:r,cancel:true})}>Cancel</button></div>]}))}/></Panel>
    {picked&&<Modal title="Scheduled dose" onClose={()=>setPicked(undefined)}><p className="mb-2 font-semibold">{medicineName(s,picked.medicine)} · {picked.dosage}</p><p className="mb-3 text-sm text-muted">{patientName(s,picked.patient)} · {picked.date} at {picked.time}</p><Badge text={picked.status}/></Modal>}
    {modal&&<Modal title={modal.cancel?'Cancel schedule':modal.row?'Edit schedule':'New schedule'} onClose={()=>setModal(undefined)}>{modal.cancel?<><p className="mb-4 text-sm text-muted">Future occurrences will stop. Recorded events will remain in history.</p><button type="button" className={primary} onClick={()=>{s.setSchedules(old=>old.map(r=>r.id===modal.row?.id?{...r,cancelled:today()}:r));setModal(undefined)}}>Confirm cancellation</button></>:<RecordForm fields={fields} row={modal.row} cancel={()=>setModal(undefined)} save={r=>{s.setSchedules(old=>old.some(x=>x.id===r.id)?old.map(x=>x.id===r.id?{...r,previous:JSON.stringify(x),changedAt:today()}:x):[...old,r]);setModal(undefined)}}/>}</Modal>}
  </div>
}

const patientName=(s:PlatformState,id:string)=>s.patients.find(p=>p.id===id)?.name??'Archived patient'
const medicineName=(s:PlatformState,id:string)=>s.meds.find(m=>m.id===id)?.name??'Archived medicine'
function DoseTable({s,items,history=false}:{s:PlatformState;items:Dose[];history?:boolean}){
  return <Table heads={['Patient','Medicine','Scheduled time',...(history?['Dispensed at','Collected at']:[]),'Dosage','Status']} rows={items.map(d=>({id:d.id,cells:[patientName(s,d.patient),medicineName(s,d.medicine),`${d.date} ${d.time}`,...(history?[d.dispensed,d.collected]:[]),d.dosage,<Badge text={d.status}/>]}))}/>
}
function downloadCSV(heads:string[],rows:string[][]){
  const quote=(s:string)=>`"${(/^[=+\-@\t\r]/.test(s)?"'"+s:s).replaceAll('"','""')}"`
  const url=URL.createObjectURL(new Blob([[heads,...rows].map(row=>row.map(quote).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}))
  const a=document.createElement('a');a.href=url;a.download='medimate-dispensing-history.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
}
function HistoryPage({s,query}:{s:PlatformState;query:string}){
  const [date,setDate]=useState(''),[patient,setPatient]=useState(''),[medicine,setMedicine]=useState(''),[status,setStatus]=useState('')
  const items=s.doses.filter(d=>['Dispensed','Collected','Missed','Failed'].includes(d.status)&&(!date||d.date===date)&&(!patient||d.patient===patient)&&(!medicine||d.medicine===medicine)&&(!status||d.status===status)&&`${patientName(s,d.patient)} ${medicineName(s,d.medicine)}`.toLowerCase().includes(query.toLowerCase()))
  return <Panel title="Dispensing events" detail="Dispensing and collection are separate events. Neither proves ingestion." action={<button type="button" className={button} onClick={()=>downloadCSV(['Patient','Medicine','Scheduled','Dispensed','Collected','Dosage','Status'],items.map(d=>[patientName(s,d.patient),medicineName(s,d.medicine),`${d.date} ${d.time}`,d.dispensed??'',d.collected??'',d.dosage,d.status]))}><Download size={16}/>Export CSV</button>}>
    <div className="grid gap-2 p-4 sm:grid-cols-2 xl:grid-cols-4"><Field title="Date"><CustomDatePicker value={date} onChange={setDate} placeholder="DD/MM/YY" ariaLabel="Filter date" /></Field><Field title="Patient"><CustomSelect className={input} value={patient} onChange={e=>setPatient(e.target.value)}><option value="">All patients</option>{s.patients.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</CustomSelect></Field><Field title="Medicine"><CustomSelect className={input} value={medicine} onChange={e=>setMedicine(e.target.value)}><option value="">All medicines</option>{s.meds.map(m=><option value={m.id} key={m.id}>{m.name}</option>)}</CustomSelect></Field><Field title="Status"><CustomSelect className={input} value={status} onChange={e=>setStatus(e.target.value)}><option value="">All statuses</option>{['Dispensed','Collected','Missed','Failed'].map(v=><option key={v}>{v}</option>)}</CustomSelect></Field></div>
    <DoseTable s={s} items={items} history/>
  </Panel>
}

function Adherence({items}:{items:Dose[]}){
  const days=Array.from({length:7},(_,i)=>shift(new Date(),i-6))
  const tKey=today()
  const max=Math.max(1,...days.map(d=>{const dk=dateKey(d),r=items.filter(i=>i.date===dk);return dk<tKey?r.filter(i=>i.status==='Collected'||i.status==='Missed').length:r.length}))
  return <div className="p-5">
    <div className="mb-4 flex flex-wrap gap-4 text-sm text-muted"><span className="flex items-center gap-2"><i className="size-3 rounded bg-blue-600"/>Collected</span><span className="flex items-center gap-2"><i className="size-3 rounded bg-red-500"/>Missed</span><span className="flex items-center gap-2"><i className="size-3 rounded bg-slate-200"/>Scheduled (today)</span></div>
    <div className="flex gap-3">
      <div className="flex h-36 flex-col justify-between pb-6 text-[11px] font-semibold text-muted" aria-hidden="true"><span>{max}</span><span>{Math.ceil(max/2)}</span><span>0</span></div>
      <div className="grid flex-1 grid-cols-7 items-end gap-2">{days.map(d=>{
        const dk=dateKey(d),rows=items.filter(i=>i.date===dk),collected=rows.filter(i=>i.status==='Collected').length,missed=rows.filter(i=>i.status==='Missed').length
        const other=dk<tKey?0:Math.max(0,rows.length-collected-missed)
        const total=collected+missed+other
        return <div key={dk} role="img" title={`${dk}: ${collected} collected, ${missed} missed${other?`, ${other} scheduled`:''}`} aria-label={`${dk}: ${collected} collected, ${missed} missed`} className="grid gap-1.5 text-center">
          <span className="text-[11px] font-bold text-ink">{total}</span>
          <div className="mx-auto flex h-32 w-full max-w-11 flex-col justify-end rounded-t bg-slate-50/70"><div className="rounded-t bg-slate-200 transition-all" style={{height:`${other/max*100}%`}}/><div className="bg-red-500 transition-all" style={{height:`${missed/max*100}%`}}/><div className="bg-blue-600 transition-all" style={{height:`${collected/max*100}%`}}/></div>
          <span className="text-xs font-semibold text-muted">{d.toLocaleDateString(undefined,{weekday:'short'})}</span>
        </div>
      })}</div>
    </div>
  </div>
}
function Stats({items}:{items:{label:string;value:string|number;icon?:typeof Users}[]}){
  return <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{items.map(({label,value,icon:Icon=Activity})=><div className={`${card} flex items-center gap-3 p-4`} key={label}><span className="grid size-11 shrink-0 place-items-center rounded-lg bg-blue-50 text-brand"><Icon size={20}/></span><div><p className="text-sm text-muted">{label}</p><p className="text-2xl font-bold">{value}</p></div></div>)}</div>
}
function Dashboard({s,navigate}:{s:PlatformState;navigate:(p:string)=>void}){
  const tKey=today(), daily=s.doses.filter(d=>d.date===tKey), alerts=s.notices.filter(n=>n.severity==='Critical'&&!n.read)
  const urgency:Record<string,number>={Due:0,Missed:1,Failed:2,Dispensing:3,Upcoming:4,Dispensed:5,Collected:6}
  const urgentToday=[...daily].sort((a,b)=>(urgency[a.status]??9)-(urgency[b.status]??9)||a.time.localeCompare(b.time))
  return <div className="grid gap-4">
    <Stats items={[{label:'Total patients (Current)',value:s.patients.length,icon:Users},{label:'Active medicines (Today)',value:s.meds.filter(m=>m.start<=tKey&&m.end>=tKey).length,icon:Pill},{label:"Scheduled doses (Today)",value:daily.length,icon:CalendarDays},{label:'Completed doses (Today)',value:daily.filter(d=>d.status==='Collected').length,icon:CircleCheck},{label:'Missed doses (Today)',value:daily.filter(d=>d.status==='Missed').length,icon:AlertTriangle},{label:'Simulated connected devices (Now)',value:Number(s.online),icon:Wifi}]}/>
    <Panel title="Today's doses" detail="Sorted by urgency (Due, Missed, Upcoming, Collected)" action={<button type="button" className={button} onClick={()=>navigate('Medicine Schedule')}>Open calendar<ArrowRight size={15}/></button>}><DoseTable s={s} items={urgentToday}/></Panel>
    <div className="grid gap-4 lg:grid-cols-2"><Panel title="Medication adherence" detail="Last 7 days · Recorded events only"><Adherence items={s.doses}/></Panel><DeviceStatus state={s.deviceState} online={s.online} name={s.deviceName}/></div>
    <Panel title="Recent dispensing activity"><DoseTable s={s} items={s.doses.filter(d=>d.dispensed||d.status==='Failed').slice(-5).reverse()} history/></Panel>
    <Panel title="Missed-dose alerts" action={<button type="button" className={button} onClick={()=>navigate('Notifications')}>Open notifications</button>}>{alerts.length?alerts.map(a=><p className="border-b border-line px-5 py-3 text-sm" key={a.id}>{a.title} · {a.body}</p>):<p className="p-5 text-sm text-muted">No unread critical alerts.</p>}</Panel>
  </div>
}

function Devices({s,navigate}:{s:PlatformState;navigate:(p:string)=>void}){
  const [view,setView]=useState<View>('Assembled'),[selected,setSelected]=useState('HW-015'),[dose,setDose]=useState(''),[checking,setChecking]=useState(false),[result,setResult]=useState(''),[configure,setConfigure]=useState(false)
  const candidates=s.doses.filter(d=>d.date===today()), current=candidates.find(d=>d.id===dose)
  const next:DoseStatus[]=!current?[]:current.status==='Dispensing'?['Dispensed','Failed']:current.status==='Dispensed'?['Collected','Missed']:['Upcoming','Due'].includes(current.status)?['Dispensing']:[]
  return <div className="grid gap-4"><div className="grid gap-4 xl:grid-cols-[1.3fr_1fr]"><HardwareViewer compact {...{view,setView,selected}} hidden={[]} onSelect={setSelected}/><div className="grid content-start gap-4"><DeviceStatus state={s.deviceState} online={s.online} name={s.deviceName}/><Panel title="Simulation controls" detail="No physical hardware is paired. No commands, alarms, or messages are sent.">
    <div className="grid gap-3 p-4"><div className="flex flex-wrap gap-2"><button type="button" className={primary} onClick={()=>{s.setOnline(!s.online);s.setDeviceState(s.online?'Offline':'Standby');s.setLogs(old=>[`${time()} · ${s.online?'Demo device disconnected':'Demo device paired'}`,...old]);if(s.online)s.notify('Device disconnected','The simulated device was taken offline.','Warning')}}>{s.online?'Disconnect demo':'Pair simulated device'}</button><button type="button" className={button} onClick={()=>setConfigure(true)}>Configure</button><button type="button" className={button} disabled={checking} onClick={()=>{setChecking(true);setTimeout(()=>{setChecking(false);setResult(s.online?'Simulated diagnostics passed. No hardware was queried.':'Simulation is offline. No hardware was queried.')},450)}}>{checking?'Checking…':'Run diagnostics'}</button></div>
    {result&&<p role="status" className="text-sm text-muted">{result}</p>}
    <Field title="Simulate an event on today's schedule"><CustomSelect className={input} value={dose} onChange={e=>setDose(e.target.value)}><option value="">Choose a dose</option>{candidates.map(d=><option key={d.id} value={d.id}>{d.time} · {medicineName(s,d.medicine)} · {d.status}</option>)}</CustomSelect></Field>
    <div className="flex flex-wrap gap-2">{next.map(status=><button type="button" key={status} disabled={!s.online} className={`${button} disabled:cursor-not-allowed disabled:text-muted`} onClick={()=>current&&s.simulate(current,status)}>{status==='Missed'?'Simulate collection timeout':status}</button>)}</div></div>
  </Panel></div></div><Panel title="Medicine compartments" action={<button type="button" className={button} onClick={()=>navigate('Hardware Architecture')}>Inspect hardware</button>}><Table heads={['Compartment','Medicine','Sample units']} rows={s.meds.map(m=>({id:m.id,cells:[m.compartment,m.name,m.quantity]}))}/></Panel><Panel title="Hardware activity log">{s.logs.length?s.logs.map((l,i)=><p className="border-b border-line p-3 text-sm" key={i}>{l}</p>):<p className="p-4 text-sm text-muted">No simulated events yet.</p>}</Panel>
  {configure&&<Modal title="Device configuration" onClose={()=>setConfigure(false)}><form className="grid gap-4" onSubmit={e=>{e.preventDefault();s.setDeviceName(String(new FormData(e.currentTarget).get('name')).trim()||s.deviceName);setConfigure(false)}}><Field title="Device name"><input name="name" required className={input} defaultValue={s.deviceName} placeholder="Enter your device name"/></Field><button type="submit" className={primary}>Save demo configuration</button></form></Modal>}</div>
}

function Notifications({s}:{s:PlatformState}){
  const [filter,setFilter]=useState('All')
  const rows=s.notices.filter(n=>filter==='All'||(filter==='Unread'?!n.read:n.read))
  return <Panel title="Notification center" detail="In-app simulation history only. No caregiver notifications are sent." action={<button type="button" className={button} onClick={()=>s.setNotices(r=>r.map(n=>({...n,read:true})))}>Mark all as read</button>}>
    <div className="flex flex-wrap gap-1 p-4">{['All','Unread','Read'].map(v=><button key={v} type="button" className={v===filter?primary:button} aria-pressed={v===filter} onClick={()=>setFilter(v)}>{v}</button>)}</div>
    {rows.length?rows.map(n=><div key={n.id} className={`flex flex-wrap items-center justify-between gap-3 border-t border-line p-4 ${!n.read?'bg-blue-50/50':''}`}><div><div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-bold">{n.title}</h3><span className={`rounded-full px-2 py-1 text-xs font-semibold ${n.severity==='Critical'?'bg-red-50 text-red-800':n.severity==='Warning'?'bg-amber-50 text-amber-900':'bg-slate-100 text-slate-700'}`}>{n.severity}</span></div><p className="mt-1 text-sm text-muted">{n.body}</p><time className="mt-1 block text-sm text-muted" dateTime={n.at}>{new Date(n.at).toLocaleString()}</time></div><button type="button" className={button} onClick={()=>s.setNotices(old=>old.map(r=>r.id===n.id?{...r,read:!r.read}:r))}>{n.read?'Mark unread':'Mark read'}</button></div>):<p className="p-5 text-sm text-muted">No notifications in this view.</p>}
  </Panel>
}

function Reports({s}:{s:PlatformState}){
  const [period,setPeriod]=useState('Weekly'),[group,setGroup]=useState('Patient')
  const rows=s.doses.filter(d=>d.date>=dateKey(shift(new Date(),period==='Weekly'?-6:0))&&d.date<=today())
  const stats=(items:Dose[])=>{const col=items.filter(d=>d.status==='Collected').length,miss=items.filter(d=>d.status==='Missed').length,disp=items.filter(d=>d.dispensed).length,fail=items.filter(d=>d.status==='Failed').length,eligible=items.filter(d=>!['Upcoming','Dispensing'].includes(d.status)).length;return {col,miss,adherence:eligible?`${Math.round(col/eligible*100)}%`:'—',success:disp+fail?`${Math.round(disp/(disp+fail)*100)}%`:'—'}}
  const {col,miss,adherence,success}=stats(rows)
  return <div className="grid gap-4"><div className="flex flex-wrap gap-2">{['Daily','Weekly'].map(v=><button type="button" key={v} aria-pressed={period===v} className={period===v?primary:button} onClick={()=>setPeriod(v)}>{v}</button>)}</div><Stats items={[{label:'Recorded collection rate',value:adherence},{label:'Scheduled doses',value:rows.length},{label:'Collected doses',value:col},{label:'Missed doses',value:miss},{label:'Dispensing success rate',value:success}]}/>
    <Panel title="Collection trends" detail="Collection is not proof that medication was swallowed."><Adherence items={rows}/></Panel>
    <Panel title={`${group} report`} action={<CustomSelect className={`${input} w-auto`} aria-label="Report grouping" value={group} onChange={e=>setGroup(e.target.value)}><option>Patient</option><option>Medicine</option></CustomSelect>}><Table heads={[group,'Scheduled','Collected','Missed','Collection rate']} rows={[...new Set(rows.map(d=>group==='Patient'?d.patient:d.medicine))].map(id=>{const selected=rows.filter(d=>(group==='Patient'?d.patient:d.medicine)===id), m=stats(selected);return {id,cells:[group==='Patient'?patientName(s,id):medicineName(s,id),selected.length,m.col,m.miss,m.adherence]}})}/></Panel></div>
}

function Settings({s,navigate}:{s:PlatformState;navigate:(p:string)=>void}){
  const [saved,setSaved]=useState(false),[pref,setPref]=useState({reminders:true,missed:true,devices:true}),[caregiver,setCaregiver]=useState('')
  return <div className="grid gap-4 lg:grid-cols-2"><Panel title="Administrator Profile" detail="Active authenticated session profile for MediMate."><form className="grid gap-3 p-4" onSubmit={e=>{e.preventDefault();const data=new FormData(e.currentTarget);s.setProfile(String(data.get('name')).trim()||s.profile);setSaved(true)}}><Field title="Display Name"><input className={input} name="name" defaultValue={s.profile} required placeholder="Enter your display name"/></Field><Field title="Assigned Role"><input readOnly className={`${input} bg-slate-50 font-semibold text-blue-800`} value={s.role}/></Field><button type="submit" className={primary}>Update Display Name</button>{saved&&<p className="text-sm text-emerald-800" role="status">Profile display updated for this session.</p>}</form></Panel><Panel title="Caregiver & Notification Preferences" detail="Configure alert preferences for missed doses and device status."><div className="grid gap-2 p-4"><Field title="Caregiver Contact Label"><input className={input} value={caregiver} onChange={e=>setCaregiver(e.target.value)} placeholder="Enter your caregiver contact label"/></Field>{(Object.keys(pref) as (keyof typeof pref)[]).map(key=><label key={key} className="flex min-h-11 items-center gap-3 text-sm capitalize"><input type="checkbox" checked={pref[key]} onChange={e=>setPref({...pref,[key]:e.target.checked})}/>{key} alerts</label>)}</div></Panel><Panel title="Access Control & Security" detail="Manage client accounts, account statuses, and password resets securely."><div className="p-4"><button type="button" className={button} onClick={()=>navigate('User Management')}>Open User Management</button></div></Panel><Panel title="Device Settings" detail="Configure dispenser connectivity and telemetry parameters."><div className="p-4"><button type="button" className={button} onClick={()=>navigate('Devices')}>Open Device Configuration</button></div></Panel></div>
}

export function WorkspacePage({page,s,query,navigate}:{page:string;s:PlatformState;query:string;navigate:(p:string)=>void}){
  const isAdmin=s.role==='ADMIN'
  const title=page==='Dashboard'?`Welcome, ${s.profile.split(' ')[0] || 'User'}`:page
  return <>{page!=='Patients'&&page!=='Medicines'&&page!=='Medicine Schedule'&&<div className="mb-5 flex flex-wrap items-end justify-between gap-4">
      <div>
        <div className="mb-2 text-xs font-bold tracking-[.13em] text-blue-700 uppercase">{isAdmin?'MediMate Admin Dashboard':'MediMate Client Dashboard'}</div>
        <h1 className="text-3xl font-extrabold tracking-[-.04em] text-[#14213d]">{title}</h1>
        <p className="mt-1 text-sm text-muted">{page==='Dashboard'?`${new Date().toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric',year:'numeric'})} · MediMate – Smart Automatic Medicine Dispensing System`:'MediMate workspace · Role-verified session'}</p>
      </div>
      {page==='Dashboard'&&<div className="flex flex-wrap gap-2">
        {isAdmin&&<button type="button" className={button} onClick={()=>navigate('User Management')}><ShieldCheck size={15} className="text-brand"/>Manage Clients</button>}
        <button type="button" className={button} onClick={()=>navigate('Patients')}><Users size={15} className="text-brand"/>Patients</button>
        <button type="button" className={button} onClick={()=>navigate('Medicines')}><Pill size={15} className="text-brand"/>Medicines</button>
        <button type="button" className={primary} onClick={()=>navigate('Medicine Schedule')}><CalendarDays size={15}/>Schedule Medicine</button>
      </div>}
    </div>}
    {page==='Dashboard'?<Dashboard s={s} navigate={navigate}/>:page==='Patients'?<PatientsPage s={s} query={query} navigate={navigate}/>:page==='Medicines'?<MedicinesPage s={s} query={query}/>:page==='Medicine Schedule'?<SchedulePage s={s} query={query}/>:page==='Devices'?<Devices s={s} navigate={navigate}/>:page==='Dispensing History'?<HistoryPage s={s} query={query}/>:page==='Notifications'?<Notifications s={s}/>:page==='Reports'?<Reports s={s}/>:<Settings s={s} navigate={navigate}/>}
  </>
}

export function Logo({onClick,dark=false}:{onClick:()=>void;dark?:boolean}){
  return <button type="button" onClick={onClick} aria-label="MediMate home" className="flex min-h-11 items-center gap-2.5 rounded-lg text-left"><span className="grid size-9 place-items-center rounded-[10px] bg-brand text-white shadow-sm"><HeartPulse strokeWidth={2.1} size={22}/></span><span className={`text-[21px] font-extrabold tracking-[-.05em] ${dark?'text-white':'text-[#14213d]'}`}>Medi<span className={dark?'text-blue-400':'text-brand'}>Mate</span></span></button>
}

const features=[
  ['Smart Medicine Scheduling',CalendarDays,'Organize daily, weekly, and custom prescribed routines in one clear calendar.'],
  ['Automated Medicine Dispensing',Box,'Selects the right compartment and delivers each dose accurately on time.'],
  ['Real-Time Notifications',Bell,'Deliver timely reminders, refill notices, and overdue dose alerts.'],
  ['Sensor-Confirmed Collection',PackageCheck,'Track dispensed pouches separately from confirmed patient pickup.'],
  ['Patient & Caregiver Records',Users,'Centralize patient profiles, dosages, and emergency contacts securely.'],
  ['Admin-Controlled Access',ShieldCheck,'Role-based security ensures only the administrator provisions client accounts.'],
  ['Complete Dispensing History',History,'Audit and export accurate timestamped dispensing and collection logs.'],
  ['IoT Hardware Connectivity',Network,'ESP32 + MQTT architecture with real-time device status and diagnostics.'],
] as const

const benefits=[
  ['Improved Medication Adherence',CheckCircle2,'Consistent scheduling and continuous pickup alerts reduce missed or delayed doses.'],
  ['Peace of Mind for Caregivers',HeartPulse,'Remote visibility into collection events and timely escalations protect vulnerable patients.'],
  ['Strict Security & Privacy',Lock,'Backend-validated bcrypt authentication and role-based access keep accounts protected.'],
  ['Operational Clarity',Activity,'Unified dashboards unify inventory, schedules, history, and 3D hardware monitoring.'],
] as const

const dispensingSteps=[
  ['1. Schedule Trigger',Clock,'MediMate verifies the active prescription schedule and compartment assignment.'],
  ['2. Automated Release',Cpu,'The ESP32 controller actuates the dispensing mechanism for the exact dose pouch.'],
  ['3. Sensor Verification',PackageCheck,'Pouch-presence sensors confirm dispensing and start the pickup countdown timer.'],
  ['4. Collection & Escalation',BellRing,'Removing the pouch stops alerts; overdue pouches trigger continuous caregiver alarms.'],
] as const

export function PublicPage({navigate,user}:{navigate:(p:string,ctx?:'ADMIN'|'CLIENT')=>void;user?:AuthUser|null}){
  const [view,setView]=useState<View>('Assembled'),[selected,setSelected]=useState('HW-015')
  const [contactName,setContactName]=useState('')
  const [contactEmail,setContactEmail]=useState('')
  const [contactMessage,setContactMessage]=useState('')
  const [contactBusy,setContactBusy]=useState(false)
  const [contactError,setContactError]=useState('')
  const [contactSent,setContactSent]=useState('')
  const navLinks=['Home','About MediMate','Features','How It Works','Benefits','Contact Us']
  const scrollTo=(id:string)=>document.getElementById(id)?.scrollIntoView({behavior:'smooth'})

  const submitContactInquiry=async(e:FormEvent<HTMLFormElement>)=>{
    e.preventDefault()
    if(contactBusy) return
    setContactError('')
    setContactSent('')
    const name=contactName.trim()
    const email=contactEmail.trim().toLowerCase()
    const message=contactMessage.trim()
    if(!name||name.length<2) return setContactError('Please enter your name (at least 2 characters).')
    if(!email||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setContactError('Please enter a valid email address.')
    if(!message||message.length<5) return setContactError('Please enter your message (at least 5 characters).')
    setContactBusy(true)
    try{
      const res=await api.submitInquiry({name,email,message})
      setContactSent(res.message||'Thank you for contacting MediMate. Your inquiry has been received.')
      setContactName('')
      setContactEmail('')
      setContactMessage('')
    }catch(err){
      setContactError(err instanceof Error?err.message:'Unable to submit your inquiry right now. Please try again.')
    }finally{
      setContactBusy(false)
    }
  }

  return <div className="min-h-screen bg-white text-ink">
    <header className="sticky top-0 z-30 border-b border-line bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-3">
        <Logo onClick={()=>scrollTo('Home')}/>
        <nav aria-label="Public navigation" className="hidden flex-wrap items-center gap-x-5 gap-y-1 text-sm font-semibold lg:flex">
          {navLinks.map(label=><a key={label} className="inline-flex min-h-10 items-center text-muted transition-colors hover:text-brand" href={`#${label.toLowerCase().replaceAll(' ','-')}`} onClick={e=>{e.preventDefault();scrollTo(label)}}>{label}</a>)}
        </nav>
        <div className="flex flex-wrap items-center gap-2">
          {user?(
            <button type="button" className={primary} onClick={()=>navigate('Dashboard')}>Open Dashboard<ArrowRight size={15}/></button>
          ):(
            <>
              <button type="button" className={button} onClick={()=>navigate('Login','CLIENT')}>Client Login</button>
              <button type="button" className={primary} onClick={()=>navigate('Login','ADMIN')}>Admin Login</button>
            </>
          )}
        </div>
      </div>
    </header>

    <main id="Home">
      <section className="relative overflow-hidden bg-gradient-to-b from-[#f3f7ff] via-white to-white">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-5 py-14 lg:grid-cols-2 lg:py-20">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3.5 py-1 text-xs font-bold tracking-wider text-blue-800 uppercase">
              <HeartPulse size={14}/> MediMate – Smart Automatic Medicine Dispensing System
            </div>
            <h1 className="mt-5 text-4xl leading-[1.06] font-extrabold tracking-[-.05em] text-[#14213d] sm:text-5xl xl:text-6xl">
              Reliable, Automated Care for Every Dose.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-muted">
              MediMate combines intelligent scheduling, automated compartment dispensing, real-time pouch monitoring, and role-based caregiver access to keep medication routines safe, punctual, and accountable.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <button type="button" className={primary} onClick={()=>navigate('Login','CLIENT')}>Client Login<ArrowRight size={16}/></button>
              <button type="button" className={button} onClick={()=>navigate('Login','ADMIN')}>Admin Login</button>
              <button type="button" className={button} onClick={()=>scrollTo('How It Works')}>How It Works</button>
            </div>
            <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-xs font-semibold text-muted">
              <span className="inline-flex items-center gap-1.5"><ShieldCheck size={15} className="text-brand"/>Admin-Controlled Accounts</span>
              <span className="inline-flex items-center gap-1.5"><Wifi size={15} className="text-brand"/>ESP32 + MQTT Ready</span>
              <span className="inline-flex items-center gap-1.5"><BellRing size={15} className="text-brand"/>Continuous Overdue Alerts</span>
            </div>
          </div>
          <div id="Product Introduction" className="min-w-0">
            <HardwareViewer compact hidden={[]} onSelect={setSelected} {...{view,setView,selected}}/>
            <p className="mt-2.5 text-center text-xs font-medium text-muted">Interactive 3D view of the MediMate automated medicine dispenser assembly.</p>
          </div>
        </div>
      </section>

      <section id="About MediMate" className="border-t border-line bg-white py-16">
        <div className="mx-auto grid max-w-7xl gap-8 px-5 lg:grid-cols-[1.2fr_1fr] lg:items-center">
          <div>
            <p className="text-xs font-bold tracking-[.14em] text-brand uppercase">About MediMate</p>
            <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-[#14213d]">Product Introduction</h2>
            <p className="mt-4 leading-relaxed text-muted">
              Managing multiple prescriptions across daily routines is challenging for patients, families, and care teams. MediMate is an end-to-end smart automatic medicine dispensing system designed to bridge web-based medication scheduling with sensor-verified hardware dispensing.
            </p>
            <p className="mt-3 leading-relaxed text-muted">
              From a single centralized platform, the authorized administrator manages client accounts, medicines, schedules, and hardware telemetry—while assigned clients access only the dashboards and records permitted for their care routine.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              ['Precision Timing','Automated schedules aligned with IST time zone tracking.'],
              ['Pouch Detection','Hardware sensors verify release and pickup separately.'],
              ['Role-Based Access','Strict ADMIN and CLIENT separation enforced by the backend.'],
              ['Audit Ready','Every login, account change, and dispensing action is logged.'],
            ].map(([t,d])=><div key={t} className={`${card} p-4`}><h3 className="text-sm font-bold text-[#14213d]">{t}</h3><p className="mt-1 text-xs leading-relaxed text-muted">{d}</p></div>)}
          </div>
        </div>
      </section>

      <section id="Features" className="border-t border-line bg-workspace py-16">
        <div className="mx-auto max-w-7xl px-5">
          <p className="text-xs font-bold tracking-[.14em] text-brand uppercase">Platform Capabilities</p>
          <h2 className="mt-2 mb-8 text-3xl font-extrabold tracking-tight text-[#14213d]">Features</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {features.map(([name,Icon,text])=><article key={name} className={`${card} p-5 transition-shadow hover:shadow-md`}><span className="mb-3 grid size-10 place-items-center rounded-lg bg-blue-50 text-brand"><Icon size={21}/></span><h3 className="font-bold text-[#14213d]">{name}</h3><p className="mt-1.5 text-sm leading-relaxed text-muted">{text}</p></article>)}
          </div>
        </div>
      </section>

      <section id="How It Works" className="border-t border-line bg-white py-16">
        <div className="mx-auto max-w-7xl px-5">
          <p className="text-xs font-bold tracking-[.14em] text-brand uppercase">End-to-End Workflow</p>
          <h2 className="mt-2 mb-8 text-3xl font-extrabold tracking-tight text-[#14213d]">How It Works</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ['Provision Authorized Access','The MediMate administrator creates secure client accounts with role-based permissions.'],
              ['Configure Patients & Medicines','Add patient profiles, load compartments, and record stock levels and expiry dates.'],
              ['Set Medication Schedules','Define daily, weekly, or custom dose times backed by accurate time-zone validation.'],
              ['Monitor Dispensing & Alerts','Track automated release, pouch pickup confirmation, and overdue emergency alarms.'],
            ].map(([title,text],i)=><div key={title} className={`${card} p-5`}><span className="mb-3 grid size-8 place-items-center rounded-full bg-blue-600 text-sm font-bold text-white">{i+1}</span><h3 className="font-bold text-[#14213d]">{title}</h3><p className="mt-1.5 text-sm leading-relaxed text-muted">{text}</p></div>)}
          </div>
        </div>
      </section>

      <section id="Medicine Dispensing Process" className="border-t border-line bg-workspace py-16">
        <div className="mx-auto max-w-7xl px-5">
          <p className="text-xs font-bold tracking-[.14em] text-brand uppercase">Hardware + Software Integration</p>
          <h2 className="mt-2 mb-8 text-3xl font-extrabold tracking-tight text-[#14213d]">Medicine Dispensing Process</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {dispensingSteps.map(([title,Icon,text])=><div key={title} className={`${card} p-5`}><Icon size={22} className="mb-3 text-brand"/><h3 className="font-bold text-[#14213d]">{title}</h3><p className="mt-1.5 text-sm leading-relaxed text-muted">{text}</p></div>)}
          </div>
          <p className="mt-6 rounded-lg border border-blue-100 bg-blue-50 px-4 py-3 text-sm font-semibold text-blue-900">
            MediMate Web Platform → Secure Express API &amp; MQTT Broker → ESP32 Dispenser Controller &amp; Pouch Sensors
          </p>
        </div>
      </section>

      <section id="Benefits" className="border-t border-line bg-white py-16">
        <div className="mx-auto max-w-7xl px-5">
          <p className="text-xs font-bold tracking-[.14em] text-brand uppercase">Why MediMate</p>
          <h2 className="mt-2 mb-8 text-3xl font-extrabold tracking-tight text-[#14213d]">Key Benefits</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {benefits.map(([title,Icon,text])=><div key={title} className={`${card} flex gap-4 p-5`}><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-blue-50 text-brand"><Icon size={22}/></span><div><h3 className="font-bold text-[#14213d]">{title}</h3><p className="mt-1 text-sm leading-relaxed text-muted">{text}</p></div></div>)}
          </div>
        </div>
      </section>

      <section id="Contact Us" className="border-t border-line bg-workspace py-16">
        <div className="mx-auto grid max-w-7xl gap-8 px-5 lg:grid-cols-2">
          <div>
            <p className="text-xs font-bold tracking-[.14em] text-brand uppercase">Contact Us</p>
            <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-[#14213d]">Get in Touch with MediMate</h2>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-muted">
              Client accounts are provisioned exclusively by the MediMate system administrator. Need account access, password assistance, or hardware deployment details? Send us a message below.
            </p>
            <div className="mt-6 space-y-3 text-sm text-muted">
              <p className="flex items-center gap-2.5"><ShieldCheck size={17} className="text-brand"/>Public self-registration is disabled for security.</p>
              <p className="flex items-center gap-2.5"><Clock size={17} className="text-brand"/>Already have credentials? Use Admin Login or Client Login above.</p>
            </div>
            <div className="mt-6 flex flex-wrap gap-2">
              <button type="button" className={primary} onClick={()=>navigate('Login','CLIENT')}>Client Login</button>
              <button type="button" className={button} onClick={()=>navigate('Login','ADMIN')}>Admin Login</button>
            </div>
          </div>
          <form className={`${card} grid gap-3.5 p-6`} autoComplete="off" onSubmit={e=>void submitContactInquiry(e)} noValidate>
            <Field title="Your Name">
              <input
                required
                className={input}
                value={contactName}
                onChange={e=>{setContactName(e.target.value);if(contactError)setContactError('');if(contactSent)setContactSent('')}}
                maxLength={120}
                disabled={contactBusy}
                autoComplete="off"
                placeholder="Enter your name"
              />
            </Field>
            <Field title="Email Address">
              <input
                required
                type="email"
                className={input}
                value={contactEmail}
                onChange={e=>{setContactEmail(e.target.value);if(contactError)setContactError('');if(contactSent)setContactSent('')}}
                maxLength={160}
                disabled={contactBusy}
                autoComplete="off"
                placeholder="Enter your email address"
              />
            </Field>
            <Field title="Message">
              <textarea
                required
                rows={3}
                className={`${input} py-2.5`}
                value={contactMessage}
                onChange={e=>{setContactMessage(e.target.value);if(contactError)setContactError('');if(contactSent)setContactSent('')}}
                maxLength={3000}
                disabled={contactBusy}
                placeholder="Enter your message"
              />
            </Field>
            <button type="submit" className={`${primary} disabled:bg-slate-400`} disabled={contactBusy}>
              {contactBusy?<><Loader2 size={15} className="animate-spin"/>Sending Inquiry…</>:<>Send Inquiry<ArrowRight size={15}/></>}
            </button>
            {contactError&&<p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800">{contactError}</p>}
            {contactSent&&<p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900">{contactSent}</p>}
          </form>
        </div>
      </section>
    </main>

    <footer className="border-t border-line bg-[#0f1f3d] text-slate-300">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-6 px-5 py-10">
        <div>
          <Logo dark onClick={()=>scrollTo('Home')}/>
          <p className="mt-2 max-w-sm text-xs leading-relaxed text-slate-400">
            MediMate – Smart Automatic Medicine Dispensing System. Precision medication scheduling, automated dispensing, and secure role-based monitoring.
          </p>
        </div>
        <div className="flex flex-wrap gap-5 text-sm font-medium">
          {navLinks.map(label=><a key={label} href={`#${label.toLowerCase().replaceAll(' ','-')}`} className="hover:text-white" onClick={e=>{e.preventDefault();scrollTo(label)}}>{label}</a>)}
          <button type="button" className="hover:text-white" onClick={()=>navigate('Login','ADMIN')}>Admin Login</button>
          <button type="button" className="hover:text-white" onClick={()=>navigate('Login','CLIENT')}>Client Login</button>
        </div>
      </div>
      <div className="border-t border-white/10 py-4 text-center text-xs text-slate-400">
        © {new Date().getFullYear()} MediMate – Smart Automatic Medicine Dispensing System. All rights reserved.
      </div>
    </footer>
  </div>
}

export function AuthPage({navigate,onSignIn,initialPortal='CLIENT'}:{page?:string;navigate:(p:string)=>void;onSignIn:(user:AuthUser)=>void;initialPortal?:'ADMIN'|'CLIENT'}){
  const [portal,setPortal]=useState<'ADMIN'|'CLIENT'>(initialPortal)
  const [mode,setMode]=useState<'login'|'forgot'>('login')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [success,setSuccess]=useState('')
  const [showPw,setShowPw]=useState(false)
  const [email,setEmail]=useState('')
  const [password,setPassword]=useState('')
  const [forgotEmail,setForgotEmail]=useState('')
  const [forgotNote,setForgotNote]=useState('')
  const [fieldsUnlocked,setFieldsUnlocked]=useState(false)

  const switchPortal=(next:'ADMIN'|'CLIENT')=>{
    setPortal(next)
    setMode('login')
    setEmail('')
    setPassword('')
    setForgotEmail('')
    setForgotNote('')
    setShowPw(false)
    setFieldsUnlocked(false)
    setError('')
    setSuccess('')
  }

  const unlockFields=()=>{
    if(!fieldsUnlocked) setFieldsUnlocked(true)
  }

  const submitLogin=async(e:FormEvent<HTMLFormElement>)=>{
    e.preventDefault()
    setError('')
    setSuccess('')
    const normalizedEmail=email.trim().toLowerCase()
    if(!normalizedEmail||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)){
      return setError('Please enter a valid email address.')
    }
    if(!password){
      return setError('Please enter your password.')
    }
    setBusy(true)
    try{
      const {user}=await api.login(normalizedEmail,password)
      setSuccess(`Welcome to MediMate, ${user.name}. Redirecting…`)
      onSignIn(user)
    }catch(err){
      setError(err instanceof Error?err.message:'Authentication failed. Please check your credentials.')
    }finally{
      setBusy(false)
    }
  }

  const submitForgot=async(e:FormEvent<HTMLFormElement>)=>{
    e.preventDefault()
    setError('')
    setSuccess('')
    const normalizedEmail=forgotEmail.trim().toLowerCase()
    const note=forgotNote.trim()
    if(!normalizedEmail||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)){
      return setError('Please enter a valid email address.')
    }
    setBusy(true)
    try{
      const res=await api.forgotPassword(normalizedEmail,note)
      setSuccess(res.message)
      setForgotEmail('')
      setForgotNote('')
    }catch(err){
      setError(err instanceof Error?err.message:'Could not submit password reset request.')
    }finally{
      setBusy(false)
    }
  }

  return <main className="grid min-h-screen bg-workspace lg:grid-cols-[1.05fr_1fr]">
    <aside className="relative hidden flex-col justify-between overflow-hidden bg-[#0f1f3d] p-10 text-white lg:flex xl:p-14">
      <div className="pointer-events-none absolute -top-24 -right-24 size-96 rounded-full bg-blue-500/20 blur-3xl"/>
      <div className="pointer-events-none absolute -bottom-24 -left-24 size-96 rounded-full bg-cyan-400/15 blur-3xl"/>
      <div className="relative z-10">
        <Logo dark onClick={()=>navigate('Home')}/>
        <div className="mt-12 inline-flex items-center gap-2 rounded-full border border-blue-400/30 bg-blue-500/15 px-3 py-1 text-xs font-semibold text-blue-200">
          <span className="size-1.5 rounded-full bg-emerald-400"/>MediMate · Secure Role-Based Access
        </div>
        <h2 className="mt-5 max-w-md text-3xl leading-tight font-extrabold tracking-tight xl:text-4xl">
          MediMate – Smart Automatic Medicine Dispensing System
        </h2>
        <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-300">
          Sign in with your administrator-issued credentials. Your role is validated securely on the backend and routes you directly to your authorized dashboard.
        </p>
      </div>
      <div className="relative z-10 grid gap-4 border-t border-white/10 pt-8 text-sm">
        <div className="flex items-start gap-3"><ShieldCheck size={18} className="mt-0.5 shrink-0 text-blue-400"/><div><p className="font-semibold">Single Authorized Administrator</p><p className="text-xs text-slate-400">Public registration is disabled. Only the admin provisions client accounts.</p></div></div>
        <div className="flex items-start gap-3"><Lock size={18} className="mt-0.5 shrink-0 text-emerald-400"/><div><p className="font-semibold">HTTP-Only Session Protection</p><p className="text-xs text-slate-400">Passwords are encrypted with bcrypt and verified server-side.</p></div></div>
        <div className="flex items-start gap-3"><BellRing size={18} className="mt-0.5 shrink-0 text-amber-400"/><div><p className="font-semibold">Real-Time Monitoring</p><p className="text-xs text-slate-400">Sensor-confirmed dispensing, countdowns, and overdue alerts.</p></div></div>
      </div>
    </aside>

    <div className="grid place-items-center p-5 sm:p-8">
      <section className={`${card} w-full max-w-[440px] p-6 sm:p-8`}>
        <div className="flex items-center justify-between gap-2 lg:hidden"><Logo onClick={()=>navigate('Home')}/></div>

        <div className="mt-4 mb-5 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 lg:mt-0">
          <button type="button" onClick={()=>switchPortal('CLIENT')} className={`min-h-9 rounded-md text-xs font-bold transition-colors ${portal==='CLIENT'?'bg-white text-brand shadow-xs':'text-muted hover:text-ink'}`}>Client Login</button>
          <button type="button" onClick={()=>switchPortal('ADMIN')} className={`min-h-9 rounded-md text-xs font-bold transition-colors ${portal==='ADMIN'?'bg-white text-brand shadow-xs':'text-muted hover:text-ink'}`}>Admin Login</button>
        </div>

        {mode==='login'?(
          <>
            <h1 className="text-2xl font-extrabold tracking-tight text-ink">
              {portal==='ADMIN'?'Administrator Sign In':'Client Sign In'}
            </h1>
            <p className="mt-1.5 text-xs leading-relaxed text-muted">
              {portal==='ADMIN'
                ?'Sign in with the authorized MediMate administrator account.'
                :'Enter the email and password provided by your MediMate administrator.'}
            </p>
            <form key={portal} className="mt-5 grid gap-3.5" onSubmit={e=>void submitLogin(e)} autoComplete="off" noValidate>
              <Field title="Email address">
                <div className="relative">
                  <Mail size={16} className="pointer-events-none absolute top-3.5 left-3 text-muted"/>
                  <input
                    required
                    name={`mm-${portal.toLowerCase()}-email`}
                    type="email"
                    value={email}
                    onChange={e=>setEmail(e.target.value)}
                    onFocus={unlockFields}
                    onMouseDown={unlockFields}
                    onTouchStart={unlockFields}
                    readOnly={!fieldsUnlocked}
                    className={`${input} pl-9`}
                    placeholder="Enter your email address"
                    autoComplete="off"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                  />
                </div>
              </Field>
              <Field title="Password">
                <div className="relative">
                  <Lock size={16} className="pointer-events-none absolute top-3.5 left-3 text-muted"/>
                  <input
                    required
                    name={`mm-${portal.toLowerCase()}-password`}
                    type={showPw?'text':'password'}
                    value={password}
                    onChange={e=>setPassword(e.target.value)}
                    onFocus={unlockFields}
                    onMouseDown={unlockFields}
                    onTouchStart={unlockFields}
                    readOnly={!fieldsUnlocked}
                    className={`${input} pr-10 pl-9`}
                    placeholder="Enter your password"
                    autoComplete="new-password"
                  />
                  <button type="button" onClick={()=>setShowPw(v=>!v)} aria-label={showPw?'Hide password':'Show password'} className="absolute top-2.5 right-2 grid size-6 place-items-center rounded text-muted hover:text-ink">
                    {showPw?<EyeOff size={15}/>:<Eye size={15}/>}
                  </button>
                </div>
              </Field>
              <div className="flex items-center justify-end">
                <button type="button" onClick={()=>{setMode('forgot');setEmail('');setPassword('');setFieldsUnlocked(false);setError('');setSuccess('')}} className="text-xs font-semibold text-brand hover:underline">
                  Forgot password?
                </button>
              </div>
              {error&&<p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800">{error}</p>}
              {success&&<p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900">{success}</p>}
              <button type="submit" className={`${primary} mt-1 w-full disabled:bg-slate-500`} disabled={busy}>
                {busy&&<Loader2 size={16} className="animate-spin"/>}
                {busy?'Verifying credentials…':'Sign In'}
                {!busy&&<ArrowRight size={16}/>}
              </button>
            </form>
          </>
        ):(
          <>
            <h1 className="text-2xl font-extrabold tracking-tight text-ink">Request Password Reset</h1>
            <p className="mt-1.5 text-xs leading-relaxed text-muted">
              Passwords in MediMate are managed by the authorized administrator. Submit your email to log a reset request.
            </p>
            <form className="mt-5 grid gap-3.5" onSubmit={e=>void submitForgot(e)} autoComplete="off" noValidate>
              <Field title="Account Email Address">
                <div className="relative">
                  <Mail size={16} className="pointer-events-none absolute top-3.5 left-3 text-muted"/>
                  <input
                    required
                    name="mm-reset-email"
                    type="email"
                    value={forgotEmail}
                    onChange={e=>setForgotEmail(e.target.value)}
                    onFocus={unlockFields}
                    onMouseDown={unlockFields}
                    onTouchStart={unlockFields}
                    readOnly={!fieldsUnlocked}
                    className={`${input} pl-9`}
                    placeholder="Enter your account email address"
                    autoComplete="off"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                  />
                </div>
              </Field>
              <Field title="Optional Note">
                <input
                  name="mm-reset-note"
                  type="text"
                  maxLength={200}
                  value={forgotNote}
                  onChange={e=>setForgotNote(e.target.value)}
                  className={input}
                  placeholder="Enter your note"
                  autoComplete="off"
                />
              </Field>
              {error&&<p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800">{error}</p>}
              {success&&<p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900">{success}</p>}
              <button type="submit" className={`${primary} mt-1 w-full disabled:bg-slate-500`} disabled={busy}>
                {busy&&<Loader2 size={16} className="animate-spin"/>}
                {busy?'Submitting…':'Submit Reset Request'}
              </button>
              <button type="button" className={button} onClick={()=>{setMode('login');setError('');setSuccess('')}}>
                ← Back to Sign In
              </button>
            </form>
          </>
        )}

        <div className="mt-5 flex items-center justify-between border-t border-line pt-4 text-xs text-muted">
          <span>Accounts are created by Admin only.</span>
          <button type="button" className="font-semibold text-brand hover:underline" onClick={()=>navigate('Home')}>← Public Website</button>
        </div>
      </section>
    </div>
  </main>
}

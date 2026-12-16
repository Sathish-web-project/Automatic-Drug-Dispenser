import { useState, type FormEvent, type ReactNode } from 'react'
import { Activity, AlertTriangle, ArrowRight, Bell, BellRing, Box, CalendarDays, ChevronLeft, ChevronRight, CircleCheck, Download, Edit, Eye, EyeOff, HeartPulse, History, Lock, Mail, Network, Phone, Pill, Plus, Search, ShieldCheck, Trash2, User, Users, Wifi } from 'lucide-react'
import HardwareViewer from './HardwareViewer'
import { DeviceStatus } from './HardwareArchitecture'
import type { View } from './hardware'
import { Badge, button, card, Field, input, Modal, primary } from './ui'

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
  const [online,setOnline]=useState(false),[deviceState,setDeviceState]=useState('Standby'),[deviceName,setDeviceName]=useState('SmartDose Dispenser')
  const [logs,setLogs]=useState<string[]>([]),[profile,setProfile]=useState('Alex Morgan'),[role,setRole]=useState('Demo administrator')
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
function SearchField({value,onChange,placeholder='Search records…'}:{value:string;onChange:(s:string)=>void;placeholder?:string}){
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
  }}>{fields.map(f=><Field key={f.key} title={f.label}>{f.opts?<select className={input} required={!f.optional} name={f.key} defaultValue={row?.[f.key]??''}><option value="">Select…</option>{f.opts.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select>:<input className={input} name={f.key} type={f.type??'text'} min={f.type==='number'?0:undefined} defaultValue={row?.[f.key]??(f.type==='date'?today():'')} required={!f.optional} />}</Field>)}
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
  if(patient&&s.role==='Demo viewer')return <Panel title="Patient records restricted"><p className="p-5 text-sm text-muted">The demo viewer cannot open patient profiles. This is a UI preview, not production authorization.</p></Panel>
  return <Panel title={patient?'Patient directory':'Medicine inventory'} detail="Fictional sample records. Do not enter real patient information." action={<button type="button" className={primary} onClick={()=>setDialog({type:'add'})}><Plus size={16}/>Add {kind}</button>}>
    <div className="flex flex-wrap gap-2 p-4"><SearchField value={search} onChange={setSearch}/><select className={`${input} w-auto`} aria-label="Filter records" value={filter} onChange={e=>setFilter(e.target.value)}><option value="">{patient?'All caregivers':'All stock levels'}</option>{patient?[...new Set(items.map(r=>r.caregiver).filter(Boolean))].map(x=><option key={x}>{x}</option>):<option value="low">Low stock</option>}</select></div>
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

const patientName=(s:PlatformState,id:string)=>s.role==='Demo viewer'?'Restricted':s.patients.find(p=>p.id===id)?.name??'Archived patient'
const medicineName=(s:PlatformState,id:string)=>s.meds.find(m=>m.id===id)?.name??'Archived medicine'
function DoseTable({s,items,history=false}:{s:PlatformState;items:Dose[];history?:boolean}){
  return <Table heads={['Patient','Medicine','Scheduled time',...(history?['Dispensed at','Collected at']:[]),'Dosage','Status']} rows={items.map(d=>({id:d.id,cells:[patientName(s,d.patient),medicineName(s,d.medicine),`${d.date} ${d.time}`,...(history?[d.dispensed,d.collected]:[]),d.dosage,<Badge text={d.status}/>]}))}/>
}
function downloadCSV(heads:string[],rows:string[][]){
  const quote=(s:string)=>`"${(/^[=+\-@\t\r]/.test(s)?"'"+s:s).replaceAll('"','""')}"`
  const url=URL.createObjectURL(new Blob([[heads,...rows].map(row=>row.map(quote).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}))
  const a=document.createElement('a');a.href=url;a.download='smartdose-dispensing-history.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
}
function HistoryPage({s,query}:{s:PlatformState;query:string}){
  const [date,setDate]=useState(''),[patient,setPatient]=useState(''),[medicine,setMedicine]=useState(''),[status,setStatus]=useState('')
  const items=s.doses.filter(d=>['Dispensed','Collected','Missed','Failed'].includes(d.status)&&(!date||d.date===date)&&(!patient||d.patient===patient)&&(!medicine||d.medicine===medicine)&&(!status||d.status===status)&&`${patientName(s,d.patient)} ${medicineName(s,d.medicine)}`.toLowerCase().includes(query.toLowerCase()))
  return <Panel title="Dispensing events" detail="Dispensing and collection are separate events. Neither proves ingestion." action={<button type="button" className={button} onClick={()=>downloadCSV(['Patient','Medicine','Scheduled','Dispensed','Collected','Dosage','Status'],items.map(d=>[patientName(s,d.patient),medicineName(s,d.medicine),`${d.date} ${d.time}`,d.dispensed??'',d.collected??'',d.dosage,d.status]))}><Download size={16}/>Export CSV</button>}>
    <div className="grid gap-2 p-4 sm:grid-cols-2 xl:grid-cols-4"><Field title="Date"><input className={input} type="date" value={date} onChange={e=>setDate(e.target.value)}/></Field><Field title="Patient"><select className={input} value={patient} onChange={e=>setPatient(e.target.value)}><option value="">All patients</option>{s.role!=='Demo viewer'&&s.patients.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></Field><Field title="Medicine"><select className={input} value={medicine} onChange={e=>setMedicine(e.target.value)}><option value="">All medicines</option>{s.meds.map(m=><option value={m.id} key={m.id}>{m.name}</option>)}</select></Field><Field title="Status"><select className={input} value={status} onChange={e=>setStatus(e.target.value)}><option value="">All statuses</option>{['Dispensed','Collected','Missed','Failed'].map(v=><option key={v}>{v}</option>)}</select></Field></div>
    <DoseTable s={s} items={items} history/>
  </Panel>
}

function Adherence({items}:{items:Dose[]}){
  const days=Array.from({length:7},(_,i)=>shift(new Date(),i-6))
  const max=Math.max(1,...days.map(d=>items.filter(i=>i.date===dateKey(d)).length))
  return <div className="p-5"><div className="mb-4 flex flex-wrap gap-4 text-sm text-muted"><span className="flex items-center gap-2"><i className="size-3 rounded bg-blue-600"/>Collected</span><span className="flex items-center gap-2"><i className="size-3 rounded bg-red-500"/>Missed</span><span className="flex items-center gap-2"><i className="size-3 rounded bg-slate-200"/>Other scheduled</span></div><div className="grid grid-cols-7 items-end gap-2">{days.map(d=>{
    const rows=items.filter(i=>i.date===dateKey(d)),collected=rows.filter(i=>i.status==='Collected').length,missed=rows.filter(i=>i.status==='Missed').length
    return <div key={dateKey(d)} role="img" aria-label={`${dateKey(d)}: ${collected} collected, ${missed} missed, ${rows.length} scheduled`} className="grid gap-2 text-center"><div className="mx-auto flex h-36 w-full max-w-11 flex-col justify-end"><div className="rounded-t bg-slate-200" style={{height:`${(rows.length-collected-missed)/max*100}%`}}/><div className="bg-red-500" style={{height:`${missed/max*100}%`}}/><div className="bg-blue-600" style={{height:`${collected/max*100}%`}}/></div><span className="text-xs font-semibold text-muted">{d.toLocaleDateString(undefined,{weekday:'short'})}</span></div>
  })}</div></div>
}
function Stats({items}:{items:{label:string;value:string|number;icon?:typeof Users}[]}){
  return <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{items.map(({label,value,icon:Icon=Activity})=><div className={`${card} flex items-center gap-3 p-4`} key={label}><span className="grid size-11 shrink-0 place-items-center rounded-lg bg-blue-50 text-brand"><Icon size={20}/></span><div><p className="text-sm text-muted">{label}</p><p className="text-2xl font-bold">{value}</p></div></div>)}</div>
}
function Dashboard({s,navigate}:{s:PlatformState;navigate:(p:string)=>void}){
  const daily=s.doses.filter(d=>d.date===today()), alerts=s.notices.filter(n=>n.severity==='Critical'&&!n.read),upcoming=s.doses.filter(d=>d.date>=today()&&['Upcoming','Due'].includes(d.status)).slice(0,5)
  return <div className="grid gap-4">
    <Stats items={[{label:'Total patients',value:s.patients.length,icon:Users},{label:'Active medicines',value:s.meds.filter(m=>m.start<=today()&&m.end>=today()).length,icon:Pill},{label:"Today's scheduled doses",value:daily.length,icon:CalendarDays},{label:'Completed doses',value:daily.filter(d=>d.status==='Collected').length,icon:CircleCheck},{label:'Missed doses',value:daily.filter(d=>d.status==='Missed').length,icon:AlertTriangle},{label:'Simulated connected devices',value:Number(s.online),icon:Wifi}]}/>
    <div className="grid gap-4 lg:grid-cols-2"><Panel title="Medication adherence" detail="Last 7 days · Recorded events only"><Adherence items={s.doses}/></Panel><DeviceStatus state={s.deviceState} online={s.online} name={s.deviceName}/></div>
    <Panel title="Today's medication schedule" action={<button type="button" className={button} onClick={()=>navigate('Medicine Schedule')}>Open calendar<ArrowRight size={15}/></button>}><DoseTable s={s} items={daily}/></Panel>
    <Panel title="Upcoming medicine reminders"><DoseTable s={s} items={upcoming}/></Panel>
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
    <Field title="Simulate an event on today's schedule"><select className={input} value={dose} onChange={e=>setDose(e.target.value)}><option value="">Choose a dose</option>{candidates.map(d=><option key={d.id} value={d.id}>{d.time} · {medicineName(s,d.medicine)} · {d.status}</option>)}</select></Field>
    <div className="flex flex-wrap gap-2">{next.map(status=><button type="button" key={status} disabled={!s.online} className={`${button} disabled:cursor-not-allowed disabled:text-muted`} onClick={()=>current&&s.simulate(current,status)}>{status==='Missed'?'Simulate collection timeout':status}</button>)}</div></div>
  </Panel></div></div><Panel title="Medicine compartments" action={<button type="button" className={button} onClick={()=>navigate('Hardware Architecture')}>Inspect hardware</button>}><Table heads={['Compartment','Medicine','Sample units']} rows={s.meds.map(m=>({id:m.id,cells:[m.compartment,m.name,m.quantity]}))}/></Panel><Panel title="Hardware activity log">{s.logs.length?s.logs.map((l,i)=><p className="border-b border-line p-3 text-sm" key={i}>{l}</p>):<p className="p-4 text-sm text-muted">No simulated events yet.</p>}</Panel>
  {configure&&<Modal title="Device configuration" onClose={()=>setConfigure(false)}><form className="grid gap-4" onSubmit={e=>{e.preventDefault();s.setDeviceName(String(new FormData(e.currentTarget).get('name')).trim()||s.deviceName);setConfigure(false)}}><Field title="Demo device name"><input name="name" required className={input} defaultValue={s.deviceName}/></Field><button type="submit" className={primary}>Save demo configuration</button></form></Modal>}</div>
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
    <Panel title={`${group} report`} action={<select className={`${input} w-auto`} aria-label="Report grouping" value={group} onChange={e=>setGroup(e.target.value)}><option>Patient</option><option>Medicine</option></select>}><Table heads={[group,'Scheduled','Collected','Missed','Collection rate']} rows={[...new Set(rows.map(d=>group==='Patient'?d.patient:d.medicine))].map(id=>{const selected=rows.filter(d=>(group==='Patient'?d.patient:d.medicine)===id), m=stats(selected);return {id,cells:[group==='Patient'?patientName(s,id):medicineName(s,id),selected.length,m.col,m.miss,m.adherence]}})}/></Panel></div>
}

function Settings({s,navigate}:{s:PlatformState;navigate:(p:string)=>void}){
  const [saved,setSaved]=useState(false),[pref,setPref]=useState({reminders:true,missed:true,devices:true}),[caregiver,setCaregiver]=useState('')
  return <div className="grid gap-4 lg:grid-cols-2"><Panel title="User profile & account" detail="Changes apply to this demo session only."><form className="grid gap-3 p-4" onSubmit={e=>{e.preventDefault();const data=new FormData(e.currentTarget);s.setProfile(String(data.get('name')).trim()||s.profile);s.setRole(String(data.get('role')));setSaved(true)}}><Field title="Name"><input className={input} name="name" defaultValue={s.profile} required/></Field><Field title="Preview role"><select className={input} name="role" defaultValue={s.role}><option>Demo administrator</option><option>Demo viewer</option></select></Field><button type="submit" className={primary}>Save account settings</button>{saved&&<p className="text-sm text-emerald-800" role="status">Demo profile updated.</p>}</form></Panel><Panel title="Caregiver & notification preferences" detail="Preference preview. Only in-app demo alerts are available."><div className="grid gap-2 p-4"><Field title="Sample caregiver label"><input className={input} value={caregiver} onChange={e=>setCaregiver(e.target.value)}/></Field>{(Object.keys(pref) as (keyof typeof pref)[]).map(key=><label key={key} className="flex min-h-11 items-center gap-3 text-sm capitalize"><input type="checkbox" checked={pref[key]} onChange={e=>setPref({...pref,[key]:e.target.checked})}/>{key}</label>)}</div></Panel><Panel title="Password & security" detail="Demo only. No passwords or credentials are stored."><div className="p-4"><button type="button" className={button} onClick={()=>navigate('Reset password')}>Preview password reset</button></div></Panel><Panel title="Device settings"><div className="p-4"><button type="button" className={button} onClick={()=>navigate('Devices')}>Open device configuration</button></div></Panel></div>
}

export function WorkspacePage({page,s,query,navigate}:{page:string;s:PlatformState;query:string;navigate:(p:string)=>void}){
  const title=page==='Dashboard'?`Welcome, ${s.profile.split(' ')[0]}`:page
  return <><div className="mb-5"><div className="mb-2 text-xs font-bold tracking-[.13em] text-blue-700 uppercase">SmartDose workspace</div><h1 className="text-3xl font-extrabold tracking-[-.04em] text-[#14213d]">{title}</h1><p className="mt-1 text-sm text-muted">{page==='Dashboard'?new Date().toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric',year:'numeric'}):'Demo workspace · Fictional data only'}</p></div>
    {page==='Dashboard'?<Dashboard s={s} navigate={navigate}/>:page==='Patients'?<RecordPage key={page} kind="patient" s={s} query={query}/>:page==='Medicines'?<RecordPage key={page} kind="medicine" s={s} query={query}/>:page==='Medicine Schedule'?<Schedule s={s} query={query}/>:page==='Devices'?<Devices s={s} navigate={navigate}/>:page==='Dispensing History'?<HistoryPage s={s} query={query}/>:page==='Notifications'?<Notifications s={s}/>:page==='Reports'?<Reports s={s}/>:<Settings s={s} navigate={navigate}/>}
  </>
}

export function Logo({onClick}:{onClick:()=>void}){
  return <button type="button" onClick={onClick} aria-label="SmartDose home" className="flex min-h-11 items-center gap-2.5 rounded-lg text-left"><span className="grid size-9 place-items-center rounded-[10px] bg-brand text-white shadow-sm"><HeartPulse strokeWidth={2.1} size={23}/></span><span className="text-[21px] font-extrabold tracking-[-.07em] text-[#14213d]">Smart<span className="text-brand">Dose</span></span></button>
}
const features=[['Smart Medicine Scheduling',CalendarDays,'Manage prescribed schedules in a single calendar.'],['Automated Medicine Dispensing',Box,'Preview how the device selects a scheduled compartment.'],['Real-Time Notifications',Bell,'Follow reminders and sample device events.'],['Missed Dose Detection',AlertTriangle,'Distinguish dispensed medicine from confirmed collection.'],['Patient Management',Users,'Organize patient and caregiver details.'],['Caregiver Monitoring',ShieldCheck,'Review collection and missed-dose alerts.'],['Medication History',History,'Explore and export a clear dispensing record.'],['Device Connectivity',Network,'Inspect component architecture and simulated status.']] as const
export function PublicPage({navigate}:{navigate:(p:string)=>void}){
  const [view,setView]=useState<View>('Assembled'),[selected,setSelected]=useState('HW-015')
  return <div className="min-h-screen bg-white"><header className="border-b border-line"><div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-3"><Logo onClick={()=>navigate('Home')}/><nav aria-label="Public navigation" className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-semibold">{['Home','Features','How It Works','Our Device','About','Contact'].map(label=><a key={label} className="inline-flex min-h-11 items-center hover:text-brand" href={`#home/${label.toLowerCase().replaceAll(' ','-')}`} onClick={e=>{e.preventDefault();document.getElementById(label)?.scrollIntoView()}}>{label}</a>)}</nav><div className="flex gap-2"><button type="button" className={button} onClick={()=>navigate('Login')}>Login</button><button type="button" className={primary} onClick={()=>navigate('Registration')}>Get Started</button></div></div></header>
    <main id="Home" className="mx-auto max-w-7xl px-5"><section className="grid items-center gap-8 py-12 lg:grid-cols-2 lg:py-20"><div><div className="text-sm font-bold tracking-widest text-brand uppercase">Intelligent medication management</div><h1 className="mt-4 text-4xl leading-[1.06] font-extrabold tracking-[-.06em] text-[#14213d] sm:text-6xl">Never Miss a Medication. Never Miss a Moment.</h1><p className="mt-5 max-w-lg leading-relaxed text-muted">An intelligent medication management platform combining automated medicine dispensing, smart scheduling and real-time notifications to help patients follow their prescribed medication routines.</p><div className="mt-6 flex flex-wrap gap-2"><button type="button" className={primary} onClick={()=>navigate('Hardware Architecture')}>Explore Our Device<ArrowRight size={16}/></button><button type="button" className={button} onClick={()=>navigate('Registration')}>Get Started</button></div></div><div id="Our Device"><HardwareViewer compact hidden={[]} onSelect={setSelected} {...{view,setView,selected}}/></div></section>
    <section id="Features" className="border-t border-line py-12"><h2 className="mb-5 text-3xl font-extrabold tracking-tight">Features</h2><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{features.map(([name,Icon,text])=><article key={name} className={`${card} p-5 transition-shadow hover:shadow-md`}><Icon size={23} className="mb-3 text-brand"/><h3 className="font-bold">{name}</h3><p className="mt-1 text-sm text-muted">{text}</p></article>)}</div></section>
    <section id="How It Works" className="border-t border-line py-12"><h2 className="mb-5 text-3xl font-extrabold tracking-tight">How It Works</h2><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{['Register a patient and record medicine details.','Configure a prescribed medication schedule.','The device selects and dispenses the scheduled medicine.','The system checks collection and records the dose status.'].map((text,i)=><div key={text} className={`${card} p-5`}><span className="mb-3 grid size-8 place-items-center rounded-full bg-blue-50 text-sm font-bold text-brand">{i+1}</span><p className="text-sm">{text}</p></div>)}</div><p className="mt-4 text-sm font-semibold text-blue-800">SmartDose software → Future cloud communication service → Dispenser controller</p></section>
    <section id="About" className="border-t border-line py-10"><h2 className="text-2xl font-bold">About SmartDose</h2><p className="mt-2 text-sm text-muted">A medication-management prototype for exploring caregiver workflows and dispenser design. It is not connected to a physical device.</p></section><section id="Contact" className="border-t border-line py-10"><h2 className="text-2xl font-bold">Contact</h2><p className="mt-2 text-sm text-muted">No support inbox is connected to this prototype. Explore the demo workspace to review the platform.</p><button type="button" className={`${button} mt-3`} onClick={()=>navigate('Dashboard')}>Open demo workspace</button></section></main></div>
}

export function AuthPage({page,navigate,onSignIn}:{page:string;navigate:(p:string)=>void;onSignIn:(name:string)=>void}){
  const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState(''),[showPw,setShowPw]=useState(false)
  const registering=page==='Registration', forgot=page==='Forgot password',reset=page==='Reset password'
  const submit=(e:FormEvent<HTMLFormElement>)=>{
    e.preventDefault();setError('');setMessage('')
    const data=new FormData(e.currentTarget)
    if((registering||reset)&&data.get('password')!==data.get('confirm'))return setError('Passwords do not match.')
    setBusy(true);setTimeout(()=>{setBusy(false);if(forgot)setMessage('Reset request preview complete. No email was sent.');else if(reset)setMessage('Password reset preview complete. No password was saved.');else {const label=String(data.get('name')||'Alex Morgan');onSignIn(label);navigate('Dashboard')}},450)
  }
  return <main className="grid min-h-screen bg-workspace lg:grid-cols-[1.05fr_1fr]">
    <aside className="relative hidden flex-col justify-between overflow-hidden bg-[#0f1f3d] p-10 text-white lg:flex xl:p-14">
      <div className="pointer-events-none absolute -top-24 -right-24 size-96 rounded-full bg-blue-500/20 blur-3xl"/>
      <div className="pointer-events-none absolute -bottom-24 -left-24 size-96 rounded-full bg-cyan-400/15 blur-3xl"/>
      <div className="relative z-10">
        <button type="button" onClick={()=>navigate('Home')} className="inline-flex items-center gap-2.5 text-left">
          <span className="grid size-10 place-items-center rounded-xl bg-brand text-white shadow-sm"><HeartPulse size={20}/></span>
          <span className="text-xl font-extrabold tracking-tight">Smart<span className="text-blue-400">Dose</span></span>
        </button>
        <div className="mt-12 inline-flex items-center gap-2 rounded-full border border-blue-400/30 bg-blue-500/15 px-3 py-1 text-xs font-semibold text-blue-200">
          <span className="size-1.5 rounded-full bg-emerald-400"/>ESP32 + MQTT Ready · 3D Hardware Twin
        </div>
        <h2 className="mt-5 max-w-md text-3xl leading-tight font-extrabold tracking-tight xl:text-4xl">Precision Medication Management &amp; Real-Time IoT Monitoring</h2>
        <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-300">Coordinate patient schedules, monitor hanging medicine pouch collection, and inspect your 3D dispenser hardware in one unified clinical platform.</p>
      </div>
      <div className="relative z-10 grid gap-4 border-t border-white/10 pt-8 text-sm">
        <div className="flex items-start gap-3"><ShieldCheck size={18} className="mt-0.5 shrink-0 text-blue-400"/><div><p className="font-semibold">Role-Based Clinical Access</p><p className="text-xs text-slate-400">Dedicated workflows for Admins, Caregivers, and Patients.</p></div></div>
        <div className="flex items-start gap-3"><Activity size={18} className="mt-0.5 shrink-0 text-emerald-400"/><div><p className="font-semibold">Sensor-Confirmed Dispensing</p><p className="text-xs text-slate-400">Real-time pouch presence detection and pickup countdowns.</p></div></div>
        <div className="flex items-start gap-3"><BellRing size={18} className="mt-0.5 shrink-0 text-amber-400"/><div><p className="font-semibold">Overdue Emergency Alerts</p><p className="text-xs text-slate-400">Continuous device alarm and caregiver notifications.</p></div></div>
      </div>
    </aside>
    <div className="grid place-items-center p-5 sm:p-8">
      <section className={`${card} w-full max-w-[460px] p-6 sm:p-8`}>
        <div className="flex items-center justify-between gap-2 lg:hidden"><Logo onClick={()=>navigate('Home')}/></div>
        {(page==='Login'||page==='Registration')&&<div className="mt-4 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 lg:mt-0">
          <button type="button" onClick={()=>navigate('Login')} className={`rounded-md py-2 text-xs font-bold transition ${page==='Login'?'bg-white text-ink shadow-xs':'text-muted hover:text-ink'}`}>Sign In</button>
          <button type="button" onClick={()=>navigate('Registration')} className={`rounded-md py-2 text-xs font-bold transition ${page==='Registration'?'bg-white text-ink shadow-xs':'text-muted hover:text-ink'}`}>Create Account</button>
        </div>}
        <h1 className="mt-5 text-2xl font-extrabold tracking-tight text-ink">{registering?'Create your account':page==='Login'?'Welcome back':page}</h1>
        <p className="mt-1.5 text-xs leading-relaxed text-muted">Authentication preview only. Do not enter real credentials. No accounts, passwords, or reset emails are stored or sent.</p>
        <form className="mt-5 grid gap-3.5" onSubmit={submit}>
          {registering&&<Field title="Full name"><div className="relative"><User size={16} className="pointer-events-none absolute top-3.5 left-3 text-muted"/><input required name="name" className={`${input} pl-9`} placeholder="Alex Morgan" autoComplete="off"/></div></Field>}
          {!reset&&<Field title="Email address"><div className="relative"><Mail size={16} className="pointer-events-none absolute top-3.5 left-3 text-muted"/><input required name="email" type="email" className={`${input} pl-9`} placeholder="demo@example.com" autoComplete="off"/></div></Field>}
          {registering&&<Field title="Phone number"><div className="relative"><Phone size={16} className="pointer-events-none absolute top-3.5 left-3 text-muted"/><input required name="phone" type="tel" className={`${input} pl-9`} placeholder="+1 (555) 014-8820" autoComplete="off"/></div></Field>}
          {!forgot&&<Field title="Password"><div className="relative"><Lock size={16} className="pointer-events-none absolute top-3.5 left-3 text-muted"/><input required name="password" type={showPw?'text':'password'} minLength={8} className={`${input} pr-10 pl-9`} placeholder="••••••••" autoComplete="new-password"/><button type="button" onClick={()=>setShowPw(s=>!s)} aria-label={showPw?'Hide password':'Show password'} className="absolute top-2.5 right-2 grid size-6 place-items-center rounded text-muted hover:text-ink">{showPw?<EyeOff size={15}/>:<Eye size={15}/>}</button></div></Field>}
          {(registering||reset)&&<Field title="Confirm password"><div className="relative"><Lock size={16} className="pointer-events-none absolute top-3.5 left-3 text-muted"/><input required name="confirm" type={showPw?'text':'password'} minLength={8} className={`${input} pl-9`} placeholder="••••••••" autoComplete="new-password"/></div></Field>}
          {page==='Login'&&<div className="flex flex-wrap items-center justify-between gap-2"><label className="flex min-h-10 items-center gap-2 text-xs font-medium text-muted"><input type="checkbox" name="remember" className="rounded border-line"/>Remember me (preview)</label><button type="button" className="min-h-10 text-xs font-semibold text-brand hover:underline" onClick={()=>navigate('Forgot password')}>Forgot password?</button></div>}
          {error&&<p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800">{error}</p>}
          {message&&<p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">{message}</p>}
          <button type="submit" className={`${primary} mt-1 w-full disabled:bg-slate-600`} disabled={busy}>{busy?'Working…':forgot?'Preview reset request':reset?'Preview password reset':registering?'Enter demo workspace':'Log in to demo'}<ArrowRight size={16}/></button>
        </form>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 text-xs font-semibold text-brand">
          {(page==='Login'?['Registration','Home']:forgot?['Login','Reset password']:['Login','Home']).map(p=><button key={p} type="button" className="hover:underline" onClick={()=>navigate(p)}>{p==='Home'?'← Back to Home':p}</button>)}
        </div>
      </section>
    </div>
  </main>
}

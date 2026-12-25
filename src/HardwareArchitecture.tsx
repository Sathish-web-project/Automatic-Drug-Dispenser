import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Activity, BatteryCharging, Box, Check, ChevronDown, ChevronRight, CircuitBoard, ClipboardList, Cpu, Eye, EyeOff, FileUp, Layers3, ListTree, MapPin, Monitor, Pencil, Radio, Search, Settings2, ShieldCheck, Workflow, Zap } from 'lucide-react'
import HardwareViewer from './HardwareViewer'
import PouchMonitoring from './PouchMonitoring'
import { categories, initialParts, statuses, type Part, type View } from './hardware'
import { Badge, button, card, Field, input, Modal, primary } from './ui'
import CustomSelect from './components/CustomSelect'

const partIcons={Electronics:Cpu,Mechanical:Settings2,Sensors:Radio,Power:Zap,Display:Monitor,Structural:Box}
const tabs=[['3D Assembly',Box],['Component Inventory',ClipboardList],['Connection Diagram',Workflow]] as const
type Tab=typeof tabs[number][0]

export function DeviceStatus({state='Standby',online=false,name='MediMate Dispenser'}:{state?:string;online?:boolean;name?:string}){
  return <section className={`${card} min-w-0 p-4`}><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="flex items-center gap-2 text-sm font-bold"><Activity size={17} className="text-brand"/>Device status</h2><span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-800">Simulated</span></div>
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-3">
      {[['Device name',name],['Device ID','SD-PROTO-001'],['Controller','ESP32'],['Network',online?'Simulated online':'Not connected'],['Power','Simulated standby'],['Operating state',state],['Last communication','No hardware communication']].map(([key,value])=><div key={key}><dt className="text-muted">{key}</dt><dd className="mt-0.5 font-semibold">{value}</dd></div>)}
    </dl>
  </section>
}

export function InstallationProgress({parts}:{parts:Part[]}){
  const total=parts.length,installed=parts.filter(p=>p.status==='Installed').length,pct=Math.round(100*installed/total)
  return <section className={`${card} min-w-0 p-4`}><div className="flex items-center justify-between gap-3"><h2 className="flex items-center gap-2 text-sm font-bold"><ShieldCheck size={18} className="text-brand"/>Installation progress</h2><span className="text-sm font-bold text-brand">{pct}%</span></div>
    <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-label="Sample installation progress" aria-valuenow={pct}><div className="h-full rounded-full bg-brand transition-all" style={{width:`${pct}%`}}/></div>
    <div className="mt-3 flex flex-wrap justify-between gap-2 text-sm text-muted"><span><strong className="text-ink">{installed} of {total}</strong> marked installed</span><span>Sample workspace</span></div>
  </section>
}

function ListFilters({query,setQuery,category,setCategory}:{query:string;setQuery:(s:string)=>void;category:string;setCategory:(s:string)=>void}){
  return <div className="flex flex-col gap-2">
    <label className="relative"><Search size={16} className="pointer-events-none absolute top-3.5 left-3 text-muted"/><input value={query} onChange={e=>setQuery(e.target.value)} aria-label="Search components" placeholder="Enter your component name" className={`${input} pl-9`}/></label>
    <CustomSelect aria-label="Filter components by category" className={input} value={category} onChange={e=>setCategory(e.target.value)}><option>All categories</option>{categories.map(c=><option key={c}>{c}</option>)}</CustomSelect>
  </div>
}

export function ComponentList({parts,total,selected,onSelect,filters}:{parts:Part[];total:number;selected:string;onSelect:(id:string)=>void;filters:React.ReactNode}){
  const [open,setOpen]=useState(false)
  return <aside className={`${card} flex min-w-0 flex-col overflow-hidden`}>
    <button type="button" className="flex min-h-12 items-center justify-between px-4 text-left text-sm font-bold lg:hidden" onClick={()=>setOpen(!open)} aria-expanded={open}><span className="flex items-center gap-2"><ListTree size={17} className="text-brand"/>Components ({total})</span><ChevronDown size={16} className={open?'rotate-180':''}/></button>
    <div className="hidden items-center justify-between px-4 pt-4 pb-3 lg:flex"><h2 className="flex items-center gap-2 text-sm font-bold"><ListTree size={17} className="text-brand"/>Components</h2><span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-bold text-muted">{total}</span></div>
    <div className={`${open?'flex':'hidden'} min-h-0 flex-1 flex-col lg:flex`}><div className="px-3.5 pb-3">{filters}</div>
      <div className="max-h-[400px] flex-1 space-y-1 overflow-y-auto border-t border-line px-2.5 py-2 [scrollbar-width:thin]">
        {parts.length===0&&<p className="p-2 text-sm text-muted">No matching components.</p>}
        {parts.map(p=>{const Icon=partIcons[p.category];const active=selected===p.id;return <button type="button" key={p.id} aria-pressed={active} onClick={()=>onSelect(p.id)} className={`group flex min-h-[54px] w-full items-center gap-2 rounded-lg border px-2 py-1.5 text-left ${active?'border-blue-200 bg-blue-50 text-blue-800':'border-transparent text-ink hover:bg-slate-50'}`}><span className={`grid size-8 shrink-0 place-items-center rounded-md ${active?'bg-blue-100 text-brand':'bg-slate-100 text-slate-600'}`}><Icon size={16}/></span><span className="min-w-0 flex-1"><span className="block text-sm leading-tight font-semibold">{p.name}</span><span className="mt-0.5 block text-xs font-medium text-muted">{p.id}</span></span>{active&&<ChevronRight size={14} className="shrink-0 text-brand"/>}</button>})}
      </div>
      <div className="border-t border-line px-3.5 py-3 text-xs font-medium text-muted">{parts.length} of {total} components</div>
    </div>
  </aside>
}

function PartPreview({part}:{part:Part}){
  const Icon=partIcons[part.category]
  return <div className="relative grid h-[84px] place-items-center overflow-hidden rounded-lg border border-blue-100 bg-[#f2f7ff] bg-[radial-gradient(#bfcee6_0.75px,transparent_0.75px)] bg-size-[12px_12px]">
    {part.category==='Electronics'?<svg viewBox="0 0 120 80" className="h-[78px] w-[122px]" role="img" aria-label={`${part.name} schematic preview`}>
      <g transform="translate(60 40) rotate(-27) skewX(12) translate(-43 -23)"><rect y="3" width="86" height="46" rx="5" fill="#12335f"/><rect width="86" height="46" rx="5" fill="#245aa8"/><rect x="27" y="10" width="28" height="26" rx="3" fill="#172944"/><rect x="31" y="14" width="20" height="18" rx="2" fill="#aebed1"/><rect x="72" y="15" width="17" height="15" rx="2" fill="#dbebf9"/>{Array.from({length:10},(_,i)=><path key={i} d={`M${8+i*7} 3v4m0 32v4`} stroke="#f6ce76" strokeWidth="2.6"/>)}<path d="M6 14h12v5H6v5h12v5H6v6" fill="none" stroke="#80baff" strokeWidth="2"/></g></svg>:<Icon size={44} strokeWidth={1.25} className="text-brand" role="img" aria-label={`${part.category} component symbol`}/>}
  </div>
}

export function ComponentDetails({part,hidden,toggleHidden,onEdit,onStatus}:{part:Part;hidden:boolean;toggleHidden:()=>void;onEdit:()=>void;onStatus:(s:Part['status'])=>void}){
  return <aside className={`${card} flex min-w-0 flex-col p-4`}>
    <div className="mb-3 flex items-center justify-between gap-2"><h2 className="flex items-center gap-2 text-sm font-bold"><Cpu size={17} className="text-brand"/>Component Details</h2><button type="button" title={hidden?'Show component':'Hide component'} aria-label={hidden?'Show component':'Hide component'} aria-pressed={hidden} onClick={toggleHidden} className="-my-2 grid size-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-slate-100">{hidden?<EyeOff size={17}/>:<Eye size={17}/>}</button></div>
    <PartPreview part={part}/>
    <div className="mt-3 flex flex-wrap items-center gap-2"><span className="rounded-md bg-blue-50 px-2 py-1 text-xs font-bold text-blue-800">{part.id}</span><Badge text={part.status}/></div>
    <h3 className="mt-2 text-[17px] leading-tight font-bold tracking-tight">{part.name}</h3>
    <p className="mt-2 text-sm leading-relaxed text-muted">{part.description}</p>
    <dl className="mt-3 grid gap-2.5 border-t border-line pt-3 text-sm">
      {([[Layers3,'Category',part.category],[MapPin,'Installation location',part.location],[CircuitBoard,'Connection type',part.connection]] as const).map(([Icon,title,value])=><div key={title} className="flex items-start gap-2.5"><Icon size={15} className="mt-0.5 shrink-0 text-muted"/><div><dt className="text-muted">{title}</dt><dd className="mt-0.5 font-semibold">{value}</dd></div></div>)}
    </dl>
    <label className="mt-3 block border-t border-line pt-3 text-sm font-semibold">Installation status<CustomSelect value={part.status} onChange={e=>onStatus(e.target.value as Part['status'])} className={`${input} mt-1.5`} title="Sample status only; not hardware verification">{statuses.map(s=><option key={s}>{s}</option>)}</CustomSelect></label>
    <button type="button" onClick={onEdit} className={`${button} mt-2 w-full`}><Pencil size={15}/>Edit component</button>
  </aside>
}

const branches=[['HW-003','HW-002'],['HW-004'],['HW-005'],['HW-006'],['HW-008'],['HW-009'],['HW-010']]
export function ConnectionDiagram({parts,onSelect,pins,onPin}:{parts:Part[];onSelect:(id:string)=>void;pins:Record<string,string>;onPin:(id:string,v:string)=>void}){
  return <section className={`${card} p-5 sm:p-7`}><h2 className="text-lg font-bold">Electrical architecture</h2><p className="mt-1 text-sm text-muted">Conceptual signal flow. GPIO and wiring are unverified and intentionally unassigned by default.</p>
    <div className="mt-6 rounded-xl border border-line bg-[#eff5fd] bg-[radial-gradient(#bdcde3_0.8px,transparent_0.8px)] bg-size-[16px_16px] p-4 sm:p-6">
      <button type="button" className={primary} onClick={()=>onSelect('HW-001')}><Cpu size={17}/>{parts[0].name}</button>
      <ul className="ml-5 border-l-2 border-blue-300 py-2 pl-5">{branches.map(ids=><li key={ids[0]} className="relative flex flex-wrap items-center gap-2 py-2 before:absolute before:top-1/2 before:-left-5 before:w-5 before:border-t-2 before:border-blue-300">{ids.map((id,i)=><div key={id} className="flex items-center gap-2">{i>0&&<ChevronRight size={17} className="text-brand"/>}<button type="button" className={button} onClick={()=>onSelect(id)}>{parts.find(p=>p.id===id)?.name}</button></div>)}<input value={pins[ids[0]]??''} onChange={e=>onPin(ids[0],e.target.value)} aria-label={`Draft pin assignment for ${parts.find(p=>p.id===ids[0])?.name}`} placeholder="Enter your pin assignment" className={`${input} w-32`}/></li>)}</ul>
    </div>
  </section>
}

export default function HardwareArchitecture({device}:{device?:{state:string;online:boolean;name:string}}){
  const [parts,setParts]=useState(initialParts),[selected,setSelected]=useState('HW-001'),[query,setQuery]=useState(''),[category,setCategory]=useState('All categories')
  const [view,setView]=useState<View>('Exploded'),[tab,setTab]=useState<Tab>('3D Assembly'),[hidden,setHidden]=useState<string[]>([]),[edit,setEdit]=useState(false)
  const [modelUrl,setModelUrl]=useState<string>(),[modelName,setModelName]=useState(''),[modelError,setModelError]=useState(''),[pins,setPins]=useState<Record<string,string>>({})
  const upload=useRef<HTMLInputElement>(null)
  useEffect(()=>()=>{if(modelUrl)URL.revokeObjectURL(modelUrl)},[modelUrl])
  const filtered=parts.filter(p=>(category==='All categories'||p.category===category)&&`${p.id} ${p.name} ${p.location}`.toLowerCase().includes(query.trim().toLowerCase()))
  const part=parts.find(p=>p.id===selected)??parts[0]
  const names=useMemo(()=>Object.fromEntries(parts.map(p=>[p.id,p.name])),[parts])
  const update=(id:string,delta:Partial<Part>)=>setParts(old=>old.map(p=>p.id===id?{...p,...delta}:p))
  const selectAndShow=(id:string)=>{setSelected(id);setTab('3D Assembly')}
  const save=(e:FormEvent<HTMLFormElement>)=>{e.preventDefault();const data=new FormData(e.currentTarget);update(part.id,{name:String(data.get('name')).trim()||part.name,location:String(data.get('location')).trim(),connection:String(data.get('connection')).trim(),description:String(data.get('description')).trim(),quantity:Number(data.get('quantity')),category:data.get('category') as Part['category']});setEdit(false)}
  const filters=<ListFilters {...{query,setQuery,category,setCategory}}/>
  return <>
    <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
      <div><div className="mb-2 flex items-center gap-2 text-xs font-bold tracking-[.13em] text-blue-700 uppercase"><span className="grid size-6 place-items-center rounded-md bg-blue-100"><Layers3 size={14}/></span>Device Engineering</div>
        <h1 className="text-3xl leading-tight font-extrabold tracking-[-.045em] text-[#14213d] sm:text-[34px]">Hardware Architecture</h1>
        <p className="mt-1.5 text-sm leading-relaxed text-muted">Explore the MediMate dispenser, inspect components, and track installation.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2.5"><span className="inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900"><span className="size-1.5 rounded-full bg-amber-600"/>Simulation mode</span>
        <input ref={upload} type="file" accept=".glb,.gltf" aria-label="Import model file" className="hidden" onChange={e=>{const file=e.target.files?.[0];if(!file)return;if(!/\.(glb|gltf)$/i.test(file.name)){setModelError('Choose a GLB or self-contained GLTF file.');return}setModelError('');setModelName(file.name);setModelUrl(URL.createObjectURL(file));e.target.value=''}}/>
        <button type="button" className={button} onClick={()=>upload.current?.click()}><FileUp size={16} className="text-brand"/>Import model</button>
      </div>
    </div>
    {modelError&&<p role="alert" className="mb-3 text-sm text-red-800">{modelError}</p>}
    {modelName&&<div className="mb-3 flex flex-wrap items-center gap-2 text-sm text-muted"><span>{modelName} · Named nodes such as HW-001 link to the component inventory.</span><button type="button" className={button} onClick={()=>{setModelUrl(undefined);setModelName('')}}>Restore reference model</button></div>}
    <nav aria-label="Hardware workspace views" className="mb-4 flex flex-wrap items-center gap-x-5 border-b border-line">
      {tabs.map(([name,Icon])=><button type="button" key={name} aria-current={tab===name?'page':undefined} onClick={()=>setTab(name)} className={`flex min-h-12 items-center gap-2 border-b-2 px-1 text-sm font-semibold ${tab===name?'border-brand text-brand':'border-transparent text-muted hover:text-ink'}`}><Icon size={16}/>{name}</button>)}
    </nav>
    {tab==='3D Assembly'&&<div className="grid min-w-0 items-stretch gap-3.5 lg:grid-cols-[210px_minmax(0,1fr)_238px] xl:grid-cols-[224px_minmax(0,1fr)_258px]">
      <ComponentList parts={filtered} total={parts.length} selected={selected} onSelect={setSelected} filters={filters}/>
      <HardwareViewer {...{view,setView,selected,hidden,modelUrl,names}} onSelect={setSelected}/>
      <ComponentDetails part={part} hidden={hidden.includes(part.id)} toggleHidden={()=>setHidden(old=>old.includes(part.id)?old.filter(id=>id!==part.id):[...old,part.id])} onEdit={()=>setEdit(true)} onStatus={status=>update(part.id,{status})}/>
    </div>}
    {tab==='Component Inventory'&&<section className={`${card} overflow-hidden`}><div className="flex flex-wrap items-start justify-between gap-4 p-4"><div><h2 className="font-bold">Component inventory</h2><p className="mt-1 text-sm text-muted">{filtered.length} of {parts.length} components · Sample installation records</p></div><div className="w-full sm:w-56">{filters}</div></div><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-muted"><tr>{['ID','Component name','Category','Qty','Installation location','Connection type','Installation status','Actions'].map(s=><th key={s} className="px-3 py-3 font-semibold">{s}</th>)}</tr></thead><tbody>{filtered.map(p=><tr key={p.id} className="border-t border-line"><td className="whitespace-nowrap px-3 py-2">{p.id}</td><td className="px-3 py-2 font-semibold">{p.name}</td><td className="px-3 py-2">{p.category}</td><td className="px-3 py-2">{p.quantity}</td><td className="px-3 py-2">{p.location}</td><td className="px-3 py-2">{p.connection}</td><td className="px-3 py-2"><CustomSelect className={input} aria-label={`Status for ${p.name}`} value={p.status} onChange={e=>update(p.id,{status:e.target.value as Part['status']})}>{statuses.map(s=><option key={s}>{s}</option>)}</CustomSelect></td><td className="px-3 py-2"><div className="flex gap-1"><button type="button" className={button} onClick={()=>selectAndShow(p.id)} title={`View ${p.name}`} aria-label={`View ${p.name}`}><Eye size={15}/></button><button type="button" className={button} title={`Edit ${p.name}`} aria-label={`Edit ${p.name}`} onClick={()=>{setSelected(p.id);setEdit(true)}}><Pencil size={15}/></button></div></td></tr>)}</tbody></table>{!filtered.length&&<p className="p-5 text-sm text-muted">No matching components.</p>}</div></section>}
    {tab==='Connection Diagram'&&<ConnectionDiagram parts={parts} onSelect={selectAndShow} pins={pins} onPin={(id,v)=>setPins(old=>({...old,[id]:v}))}/>}
    <div className="mt-4 grid gap-3.5 md:grid-cols-2"><InstallationProgress parts={parts}/><DeviceStatus {...device}/></div>
    <PouchMonitoring />
    <p className="mt-4 flex items-start gap-2 text-sm text-muted"><BatteryCharging size={16} className="mt-0.5 shrink-0 text-brand"/>Reference geometry and sample statuses are for demonstration only. They do not confirm physical installation or connectivity.</p>
    {edit&&<Modal title={`Edit ${part.name}`} onClose={()=>setEdit(false)}><form className="grid gap-4" onSubmit={save}><Field title="Component name"><input required name="name" className={input} defaultValue={part.name} placeholder="Enter your component name"/></Field><div className="grid grid-cols-2 gap-3"><Field title="Category"><CustomSelect name="category" className={input} defaultValue={part.category}>{categories.map(c=><option key={c}>{c}</option>)}</CustomSelect></Field><Field title="Quantity"><input required type="number" name="quantity" min="1" className={input} defaultValue={part.quantity} placeholder="Enter your quantity"/></Field></div><Field title="Installation location"><input required name="location" className={input} defaultValue={part.location} placeholder="Enter your installation location"/></Field><Field title="Connection type"><input required name="connection" className={input} defaultValue={part.connection} placeholder="Enter your connection type"/></Field><Field title="Function"><textarea required name="description" className={`${input} py-2`} defaultValue={part.description} placeholder="Enter your description"/></Field><div className="flex justify-end gap-2"><button type="button" className={button} onClick={()=>setEdit(false)}>Cancel</button><button type="submit" className={primary}><Check size={16}/>Save changes</button></div></form></Modal>}
  </>
}

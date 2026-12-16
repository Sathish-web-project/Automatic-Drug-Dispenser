import { useEffect, useRef, useState, type FormEvent } from 'react'
import { BarChart3, Bell, CalendarDays, ChevronDown, ChevronRight, ExternalLink, History, LayoutDashboard, LogOut, Menu, Pill, Search, Settings, Smartphone, Users, X, Boxes } from 'lucide-react'
import HardwareArchitecture from './HardwareArchitecture'
import UserManagement from './UserManagement'
import { AuthPage, Logo, PublicPage, usePlatform, WorkspacePage } from './Platform'
import { button } from './ui'

const groups=[
  {name:'Workspace',items:[['Dashboard',LayoutDashboard],['Patients',Users],['Medicines',Pill],['Medicine Schedule',CalendarDays]]},
  {name:'Device management',items:[['Devices',Smartphone],['Hardware Architecture',Boxes],['Dispensing History',History]]},
  {name:'Insights',items:[['Notifications',Bell],['Reports',BarChart3],['User Management',Users],['Settings',Settings]]},
] as const
const names=groups.flatMap(g=>g.items.map(([name])=>name))
const publicPages=['Home','Login']
const slug=(s:string)=>s.toLowerCase().replaceAll(' ','-')
const getPage=()=>[...names,...publicPages].find(p=>slug(p)===location.hash.slice(1).split('/')[0])??'Hardware Architecture'

export default function App(){
  const s=usePlatform()
  const [page,setPage]=useState(getPage),[mobile,setMobile]=useState(false),[search,setSearch]=useState(''),[query,setQuery]=useState(''),[profile,setProfile]=useState(false)
  const panel=useRef<HTMLDialogElement>(null),menu=useRef<HTMLButtonElement>(null),searchRef=useRef<HTMLInputElement>(null)
  const unread=s.notices.filter(n=>!n.read).length
  const go=(p:string,q='')=>{location.hash=slug(p);setPage(p);setQuery(q);setSearch('');setMobile(false);setProfile(false);window.scrollTo({top:0})}
  useEffect(()=>{const handler=()=>{setPage(previous=>{const next=getPage();if(next!==previous)setQuery('');return next});setMobile(false);setProfile(false)};window.addEventListener('hashchange',handler);return()=>window.removeEventListener('hashchange',handler)},[])
  useEffect(()=>{document.title=`${page} · SmartDose`},[page])
  useEffect(()=>{const dialog=panel.current;if(mobile){dialog?.showModal()}else if(dialog?.open){dialog.close();menu.current?.focus()}},[mobile])
  useEffect(()=>{const key=(e:KeyboardEvent)=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'&&searchRef.current){e.preventDefault();searchRef.current.focus()}};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)},[])
  const results=search.trim()?[
    ...names.filter(n=>n.toLowerCase().includes(search.trim().toLowerCase())).map(n=>({label:n,page:n,q:''})),
    ...(s.role==='Demo viewer'?[]:s.patients.filter(p=>p.name.toLowerCase().includes(search.trim().toLowerCase())).map(p=>({label:p.name,page:'Patients',q:p.name}))),
    ...s.meds.filter(m=>m.name.toLowerCase().includes(search.trim().toLowerCase())).map(m=>({label:m.name,page:'Medicines',q:m.name})),
  ].slice(0,7):[]
  const submit=(e:FormEvent)=>{e.preventDefault();if(results[0])go(results[0].page,results[0].q)}
  const initials=s.profile.trim().split(/\s+/).slice(0,2).map(n=>n[0]).join('').toUpperCase()||'AM'
  const navigation=<>
    <div className="flex h-[68px] items-center justify-between gap-3 border-b border-line px-5"><Logo onClick={()=>go('Home')}/><button type="button" aria-label="Close navigation" className="grid size-11 place-items-center rounded-lg hover:bg-blue-50 lg:hidden" onClick={()=>setMobile(false)}><X size={20}/></button></div>
    <nav aria-label="Workspace navigation" className="flex-1 overflow-auto px-3.5 pt-4 pb-3">
      {groups.map(group=><div key={group.name} className="mb-4"><p className="mb-1.5 px-3 text-xs font-bold tracking-[.08em] text-muted uppercase">{group.name}</p>{group.items.map(([name,Icon])=>{
        const active=page===name
        return <button type="button" key={name} onClick={()=>go(name)} aria-current={active?'page':undefined} className={`mb-0.5 flex min-h-11 w-full items-center gap-2.5 rounded-lg border px-2.5 text-left text-sm font-semibold ${active?'border-blue-100 bg-blue-50 text-blue-700':'border-transparent text-muted hover:bg-slate-50 hover:text-ink'}`}><Icon size={17} className="shrink-0"/><span className="flex-1 leading-tight">{name}</span>{name==='Notifications'&&unread>0&&<span className="rounded-md bg-blue-100 px-1.5 py-0.5 text-xs font-bold text-blue-800">{unread}</span>}</button>
      })}</div>)}
    </nav>
    <div className="border-t border-line p-3.5"><button type="button" className="flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm font-semibold text-muted hover:bg-slate-50" onClick={()=>go('Home')}><ExternalLink size={17}/>Public website</button><button type="button" className="flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm font-semibold text-muted hover:bg-slate-50" onClick={()=>go('Login')}><LogOut size={17}/>Log out</button></div>
  </>
  const publicView=publicPages.includes(page)
  return <>
    <div hidden={publicView} className="min-h-screen">
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-[220px] flex-col border-r border-line bg-white lg:flex xl:w-[232px]">{navigation}</aside>
      <dialog ref={panel} aria-label="Workspace navigation" onCancel={e=>{e.preventDefault();setMobile(false)}} onClick={e=>{if(e.target===e.currentTarget)setMobile(false)}} className="fixed inset-y-0 left-0 h-dvh max-h-none w-[min(86vw,280px)] max-w-none bg-white text-ink backdrop:bg-slate-950/35"><div className="flex h-full flex-col">{navigation}</div></dialog>
      <div className="min-w-0 lg:ml-[220px] xl:ml-[232px]">
        <header className="relative z-20 flex min-h-[68px] flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-line bg-white px-4 py-2.5 sm:flex-nowrap sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5"><button type="button" ref={menu} className="grid size-11 shrink-0 place-items-center rounded-lg border border-line text-muted lg:hidden" aria-label="Open navigation" onClick={()=>setMobile(true)}><Menu size={20}/></button><span className="hidden whitespace-nowrap text-sm font-medium text-muted md:inline">Workspace</span><ChevronRight size={14} className="hidden shrink-0 text-muted md:block"/><span className="text-sm font-bold leading-tight">{page}</span></div>
          <div className="flex shrink-0 items-center gap-2">
            <form onSubmit={submit} role="search" className="relative hidden md:block">
              <label className="flex min-h-11 w-48 items-center gap-2 rounded-lg border border-line bg-workspace px-3 xl:w-56"><Search size={16} className="shrink-0 text-muted"/><input ref={searchRef} value={search} onChange={e=>setSearch(e.target.value)} onKeyDown={e=>{if(e.key==='Escape')setSearch('')}} className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted" placeholder="Search workspace…" aria-label="Search workspace"/><kbd className="rounded border border-line bg-white px-1 text-xs text-muted">⌘ K</kbd></label>
              {search.trim()&&<div className="absolute top-full right-0 mt-2 w-64 rounded-lg border border-line bg-white p-1.5 shadow-lg">{results.length?results.map(item=><button type="button" key={`${item.page}/${item.label}`} className="block min-h-11 w-full rounded-md px-2 text-left text-sm hover:bg-blue-50" onClick={()=>go(item.page,item.q)}>{item.label}</button>):<p className="p-3 text-sm text-muted">No matching results.</p>}</div>}
            </form>
            <button type="button" aria-label={`Notifications, ${unread} unread`} className="relative grid size-11 place-items-center rounded-lg text-muted hover:bg-blue-50" onClick={()=>go('Notifications')}><Bell size={19}/>{unread>0&&<span className="absolute top-2 right-2 size-2 rounded-full border border-white bg-brand"/>}</button>
            <div className="relative border-l border-line pl-2"><button type="button" className="flex min-h-11 items-center gap-2 rounded-lg px-1.5 hover:bg-blue-50" aria-expanded={profile} onKeyDown={e=>{if(e.key==='Escape')setProfile(false)}} aria-label="Profile menu" onClick={()=>setProfile(!profile)}><span className="grid size-8 place-items-center rounded-full bg-[#e6edfe] text-xs font-bold text-blue-800">{initials}</span><span className="hidden text-left sm:block"><span className="block max-w-28 truncate text-sm leading-tight font-bold">{s.profile}</span><span className="block text-xs text-muted">{s.role}</span></span><ChevronDown size={14} className="text-muted"/></button>
              {profile&&<div className="absolute top-full right-0 mt-2 grid w-36 rounded-lg border border-line bg-white p-1.5 shadow-lg"><button type="button" className={button} onClick={()=>go('Settings')}>Settings</button><button type="button" className={`${button} mt-1`} onClick={()=>go('Login')}>Log out</button></div>}
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-[1600px] px-4 py-5 sm:px-6 sm:py-6">
          <div hidden={page!=='Hardware Architecture'}><HardwareArchitecture device={{state:s.deviceState,online:s.online,name:s.deviceName}}/></div>
          {page==='User Management'&&<UserManagement/>}
          {!publicView&&page!=='Hardware Architecture'&&page!=='User Management'&&<WorkspacePage {...{page,s,query}} navigate={go}/>}
        </main>
      </div>
    </div>
    {page==='Home'?<PublicPage navigate={go}/>:publicView?<AuthPage page={page} key={page} navigate={go} onSignIn={s.setProfile}/>:null}
  </>
}

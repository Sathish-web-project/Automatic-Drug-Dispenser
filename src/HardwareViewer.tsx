import { Component, Suspense, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react'
import { Canvas, createPortal, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { ContactShadows, Html, OrbitControls, RoundedBox, useGLTF } from '@react-three/drei'
import { Box, Eye, EyeOff, Maximize, Minimize, Minus, Mouse, Plus, RotateCcw, ScanLine } from 'lucide-react'
import { Box3, Color, Group, MathUtils, Mesh, MeshStandardMaterial, Vector3, type Object3D } from 'three'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { initialParts, views, type View } from './hardware'

type Vec = [number, number, number]
type Shape = { p: Vec; s: Vec; c: string; kind?: 'cyl' | 'glass' | 'ball'; r?: Vec }
const white = '#edf3fa', silver = '#aebfd0', dark = '#243348', blue = '#2b62da', green = '#1b827c'
const box = (p: Vec, s: Vec, c = white): Shape => ({p,s,c})
const cyl = (p: Vec, radius: number, h: number, c = silver, r?: Vec): Shape => ({p,s:[radius,h,radius],c,kind:'cyl',r})
const board = (w: number, h: number, c = green): Shape[] => [
  box([0,0,0],[w,.045,h],c),box([0,.038,0],[w*.49,.045,h*.39],dark), box([0,.04,h*.42],[w*.38,.07,.12],silver),
  ...Array.from({length:6},(_,i)=> [-1,1].map(side=>box([side*w*.42,.04,(i-2.5)*h*.13],[.05,.05,.044],'#dcb26b'))).flat(),
]
const pieces: {p: Vec; explode: Vec; shapes: Shape[]; label?: string}[] = [
  {p:[.67,.54,.34],explode:[1.88,-.04,.75],shapes:board(.61,.58,blue),label:'ESP32 controller'},
  {p:[0,.8,-.06],explode:[-1.84,-.12,.45],shapes:[box([0,0,0],[.74,.52,.72],dark),box([0,.25,0],[.78,.12,.77],silver),cyl([0,.39,0],.105,.22)],label:'Stepper motor'},
  {p:[-.66,.48,.21],explode:[-1.05,-.2,.85],shapes:board(.53,.52,'#5472b5')},
  {p:[-.18,3.48,1.09],explode:[-.84,.38,1.03],shapes:[box([0,0,0],[1.69,.76,.14],dark),box([0,0,.079],[1.52,.61,.026],'#142a53'),box([-.48,.19,.097],[.29,.035,.013],'#b4cceb'), ...[-.47,0,.47].flatMap((x,i)=>[box([x,-.035,.097],[.26,.22,.02],['#3979eb','#138e9f','#5b71cf'][i]),box([x,-.201,.098],[.19,.022,.013],'#cad9f1'),box([x,-.035,.11],[.10,.045,.01],white)])],label:'TFT display'},
  {p:[.66,1.05,.78],explode:[.94,.02,.95],shapes:[...board(.25,.27),cyl([0,.04,.08],.055,.17,dark,[Math.PI/2,0,0])]},
  {p:[.92,3.5,.99],explode:[.8,.43,.65],shapes:[cyl([0,0,0],.14,.12,dark,[Math.PI/2,0,0]),cyl([0,0,.067],.035,.012,silver,[Math.PI/2,0,0])]},
  {p:[.67,.42,-.66],explode:[1.24,-.2,-.72],shapes:[box([0,0,0],[.78,.36,.66],silver),...Array.from({length:5},(_,i)=>box([0,.185,(i-2)*.103],[.58,.011,.032],dark))]},
  {p:[-.52,.58,-.54],explode:[-1.46,-.03,-.43],shapes:[...board(.36,.31),cyl([0,.049,0],.10,.037,silver)]},
  {p:[.72,.78,.49],explode:[1.28,.0,.35],shapes:[box([0,0,0],[.42,.31,.36],blue),cyl([0,.19,0],.13,.08)]},
  {p:[-1.02,1.3,.19],explode:[-.6,.19,.49],shapes:[box([0,0,0],[.18,.14,.22],dark),box([0,.08,.04],[.09,.035,.25],silver)]},
  {p:[0,.27,.72],explode:[.1,-.16,1.03],shapes:[box([0,0,0],[.54,.085,.18],silver),box([0,.047,0],[.23,.02,.11],green)]},
  {p:[-.65,.38,-.64],explode:[-1.06,-.2,-.76],shapes:[box([0,0,0],[.67,.31,.58],'#516787'),...[-.14,.14].map(x=>box([x,.162,0],[.15,.015,.43],'#7896b9'))]},
  {p:[0,.34,.15],explode:[0,-.05,.52],shapes:board(1.38,.72)},
  {p:[.99,.69,-.32],explode:[1.69,.15,-.36],shapes:[...Array.from({length:4},(_,i)=>[box([i*.05,0,0],[.025,.025,.53],['#ed6666','#e3a751','#6194e7',dark][i]),box([i*.05,.13,-.25],[.025,.27,.026],['#ed6666','#e3a751','#6194e7',dark][i])]).flat()]},
  {p:[0,0,0],explode:[.18,.02,-.29],shapes:[box([0,.35,-.09],[2.67,.62,2.23]),box([0,3.46,-.1],[2.67,.83,2.21]),box([0,2.04,-1.09],[2.61,2.26,.21],'#c3d0df'),box([-1.24,2.02,-.08],[.19,2.27,2.15],'#e5edf6'),box([1.24,2.02,-.34],[.19,2.27,1.65],'#e7eef7'),box([0,3.055,1.015],[2.38,.045,.06],'#5da3f5'),...[-1,1].flatMap(x=>[-.83,.76].map(z=>box([x,.022,z],[.27,.13,.29],dark))), ...Array.from({length:5},(_,i)=>box([0,3.56-i*.078,-1.218],[.78,.026,.035],dark))]},
  {p:[0,1.94,1.03],explode:[-1.25,.12,.82],shapes:[{p:[0,0,0],s:[2.4,2.1,.052],c:'#8abde9',kind:'glass'}, ...[-1.19,1.19].map(x=>box([x,0,0],[.052,2.1,.066],silver)), ...[-1.044,1.044].map(y=>box([0,y,0],[2.39,.052,.066],silver)),box([1.04,.02,.09],[.09,.34,.08],silver)]},
  {p:[0,1.53,-.03],explode:[.05,.59,1.03],shapes:[cyl([0,0,0],1.065,.16,'#8fa8c2'),cyl([0,.092,0],1.02,.045,white),cyl([0,.15,0],.25,.13,blue)],label:'Medicine carousel'},
  {p:[0,1.69,-.03],explode:[.05,.72,1.03],shapes:Array.from({length:8},(_,i)=>{
    const a = i*Math.PI/4, x=Math.sin(a)*.73,z=Math.cos(a)*.73
    return [cyl([x,.31,z],.233,.61,'#d5e2ef'),cyl([x,.637,z],.248,.108,white),cyl([x,.09,z],.241,.15,['#4079e4','#58adba','#e8a557','#7b93d7'][i%4])]
  }).flat()},
  {p:[0,1.98,-.03],explode:[-.2,.63,-.24],shapes:[cyl([0,0,0],.105,1.72,silver),cyl([0,.83,0],.21,.13,dark)]},
  {p:[0,2.72,-.03],explode:[.38,.84,-.54],shapes:[cyl([0,0,0],.225,.11),cyl([0,.09,0],.149,.085,dark)]},
  {p:[0,1.15,.66],explode:[.65,.07,.91],shapes:[box([0,0,0],[.62,.12,.46],silver),box([0,.09,-.16],[.58,.14,.13],white)]},
  {p:[0,.34,1.12],explode:[.18,-.19,1.06],shapes:[box([0,0,0],[1.22,.12,.76],silver),box([0,.07,.07],[1.04,.04,.53],'#dce8f4'),...[-.57,.57].map(x=>box([x,.1,0],[.09,.23,.74],white)),box([0,.08,.37],[1.2,.17,.09],white)],label:'Collection tray'},
  {p:[0,.58,-.05],explode:[-.54,-.09,-.42],shapes:[box([0,0,0],[.94,.09,.84],silver),...[-.4,.4].map(x=>box([x,.11,0],[.09,.21,.79],dark))]},
  {p:[-1.18,1.95,1.07],explode:[-1.52,.13,.86],shapes:[-.56,.56].map(y=>cyl([0,y,0],.09,.27,silver))},
  {p:[0,.72,-.49],explode:[.44,-.01,-.79],shapes:[-.55,.55].flatMap(x=>[-.24,.24].map(z=>cyl([x,0,z],.074,.12,silver)))},
]
type ModelProps = {view: View; selected: string; hidden: string[]; onSelect: (id:string)=>void; labels: boolean; reduced: boolean; names?: Record<string,string>}

function ModelPart({piece,index,view,selected,hidden,onSelect,labels,reduced,names}:ModelProps & {piece:typeof pieces[number];index:number}) {
  const id = initialParts[index].id, active = id === selected
  const ref = useRef<Group>(null)
  const target = useMemo(()=>new Vector3(...piece.p),[piece])
  useFrame((_,dt)=>{
    if(!ref.current) return
    const exploded = view === 'Exploded'
    target.set(...piece.p)
    if(exploded) target.add(new Vector3(...piece.explode))
    ref.current.position.lerp(target,reduced ? 1 : 1-Math.exp(-dt*7))
  })
  if(hidden.includes(id) || (view === 'Internal' && [14,15,23].includes(index))) return null
  const click = (e:ThreeEvent<MouseEvent>)=>{e.stopPropagation();onSelect(id)}
  const label = names?.[id] ?? initialParts[index].name
  return <group ref={ref} position={piece.p}>
    {piece.shapes.map((s,i)=>{
      const color = active ? new Color(s.c).lerp(new Color('#3777ff'),.55) : s.c
      const material = <meshStandardMaterial color={color} roughness={s.kind==='glass' ? .23 : .42} metalness={.12} transparent={s.kind==='glass'} opacity={s.kind==='glass' ? .14 : 1} depthWrite={s.kind!=='glass'} emissive={active ? '#1648bb' : '#000000'} emissiveIntensity={active ? .24 : 0}/>
      return s.kind === 'cyl' ? <mesh key={i} position={s.p} rotation={s.r} onClick={click}><cylinderGeometry args={[s.s[0],s.s[2],s.s[1],40]}/>{material}</mesh> :
        <RoundedBox key={i} position={s.p} args={s.s} radius={Math.min(...s.s)*.36} smoothness={3} onClick={click}>{material}</RoundedBox>
    })}
    {view === 'Exploded' && labels && piece.label && <Html position={[0,index===16?.34:index===3?.51:.35,0]} center style={{pointerEvents:'none',zIndex:1}} zIndexRange={[5,1]}>
      <span className={`relative block whitespace-nowrap rounded-md border px-2 py-1 text-xs font-semibold shadow-sm before:absolute before:top-full before:left-1/2 before:h-3 before:w-px before:bg-blue-400 ${active?'border-blue-200 bg-blue-600 text-white':'border-blue-200 bg-white text-blue-800'}`}>{piece.label === initialParts[index].name ? label : piece.label}</span>
    </Html>}
  </group>
}

function ImportedModel({url,view,selected,hidden,onSelect,reduced,labels,names}:ModelProps & {url:string}) {
  const {scene}=useGLTF(url)
  const {root,parts}=useMemo(()=>{
    const root=clone(scene)
    const parts: {node:Object3D;id:string;base:Vector3;materials:MeshStandardMaterial[];colors:Color[];offset:Vector3;label: Vector3}[]=[]
    root.traverse(node=>{
      const id=String(node.userData.componentId ?? node.name.match(/HW[-_]?\d{3}/i)?.[0] ?? '').toUpperCase().replace(/^HW[-_]?/,'HW-')
      if(!initialParts.some(p=>p.id===id)) return
      const materials:MeshStandardMaterial[]=[]
      node.traverse(child=>{
        if(!(child instanceof Mesh))return
        const mats=(Array.isArray(child.material)?child.material:[child.material]).map(m=>m.clone())
        child.material=Array.isArray(child.material)?mats:mats[0]
        materials.push(...mats.filter((m):m is MeshStandardMaterial=>m instanceof MeshStandardMaterial))
      })
      const offset=node.userData.explodeOffset as Vec | undefined
      const bounds = new Box3().setFromObject(node)
      const label = node.worldToLocal(bounds.getCenter(new Vector3()).setY(bounds.max.y))
      parts.push({node,id,base:node.position.clone(),materials,colors:materials.map(m=>m.emissive.clone()),offset:offset ? new Vector3(...offset) : node.position.clone().multiplyScalar(.4),label})
    })
    const bounds=new Box3().setFromObject(root), size=bounds.getSize(new Vector3()), scale=3.85/(Math.max(size.x,size.y,size.z)||1)
    root.scale.multiplyScalar(scale)
    const center=bounds.getCenter(new Vector3()).multiplyScalar(scale)
    root.position.multiplyScalar(scale).add(new Vector3(-center.x,-bounds.min.y*scale,-center.z))
    return {root,parts}
  },[scene])
  useFrame((_,dt)=>{
    for(const p of parts){
      p.node.visible=!hidden.includes(p.id) && !(view==='Internal' && ['HW-015','HW-016'].includes(p.id))
      const factor=reduced?1:1-Math.exp(-dt*7)
      p.node.position.set(...(['x','y','z'] as const).map(axis=>MathUtils.lerp(p.node.position[axis],p.base[axis]+(view==='Exploded'?p.offset[axis]:0),factor)) as Vec)
      p.materials.forEach((m,i)=>m.emissive.copy(p.id===selected?new Color('#245acb'):p.colors[i]))
    }
  })
  return <primitive object={root} onClick={(e:ThreeEvent<MouseEvent>)=>{
    let hit:Object3D|null=e.object
    while(hit){const match=parts.find(p=>p.node===hit);if(match){e.stopPropagation();onSelect(match.id);return}hit=hit.parent}
  }}>{view==='Exploded'&&labels&&parts.filter(p=>!hidden.includes(p.id)&&['HW-001','HW-002','HW-004','HW-017','HW-022',selected].includes(p.id)).map(p=>createPortal(<Html position={p.label} center zIndexRange={[5,1]} style={{pointerEvents:'none'}}><span className="relative block whitespace-nowrap rounded-md border border-blue-200 bg-white px-2 py-1 text-xs font-semibold text-blue-800 shadow-sm before:absolute before:top-full before:left-1/2 before:h-3 before:w-px before:bg-blue-400">{names?.[p.id]??initialParts.find(part=>part.id===p.id)?.name}</span></Html>,p.node))}</primitive>
}

function CameraRig({view,action,reduced,spinning}:{view:View;action:{type:string;key:number};reduced:boolean;spinning:boolean}) {
  const ref=useRef<ComponentRef<typeof OrbitControls>>(null), {camera,size}=useThree()
  const desired=useRef<{p:Vector3;t:Vector3}|null>(null)
  useEffect(()=>{
    const p: Record<View,Vec>={Assembled:[6.4,4.7,9],Front:[0,2.15,10],Rear:[0,2.25,-10],Side:[10,2.25,0],Internal:[5.4,4.65,9],Exploded:[6.1,5.1,10]}
    const t=new Vector3(0,view==='Exploded'?2.03:1.94,0)
    const destination=new Vector3(...p[view])
    desired.current={p:destination,t}
    if('zoom' in camera){camera.zoom=Math.min(size.width/(view==='Exploded'?7.3:5.7),size.height/(view==='Exploded'?5.45:4.65));camera.updateProjectionMatrix()}
  },[view,camera,size.width,size.height])
  useEffect(()=>{
    if(action.type==='reset'){
      const controls=ref.current
      if(!controls)return
      const p:Record<View,Vec>={Assembled:[6.4,4.7,9],Front:[0,2.15,10],Rear:[0,2.25,-10],Side:[10,2.25,0],Internal:[5.4,4.65,9],Exploded:[6.1,5.1,10]}
      desired.current={p:new Vector3(...p[view]),t:new Vector3(0,view==='Exploded'?2.03:1.94,0)}
      if('zoom' in camera){camera.zoom=Math.min(size.width/(view==='Exploded'?7.3:5.7),size.height/(view==='Exploded'?5.45:4.65));camera.updateProjectionMatrix()}
    }else if(action.type==='in'||action.type==='out'){
      if('zoom' in camera){camera.zoom=MathUtils.clamp(Number(camera.zoom)*(action.type==='in'?1.19:1/1.19),25,350);camera.updateProjectionMatrix()}
    }
  },[action,camera,view,size.width,size.height])
  useFrame((_,dt)=>{
    if(!desired.current||!ref.current)return
    const {p,t}=desired.current, f=reduced?1:1-Math.exp(-dt*11)
    camera.position.lerp(p,f);ref.current.target.lerp(t,f);ref.current.update()
    if(camera.position.distanceTo(p)<.025){camera.position.copy(p);ref.current.target.copy(t);ref.current.update();desired.current=null}
  })
  return <OrbitControls ref={ref} makeDefault enableDamping={!reduced} autoRotate={spinning&&!reduced} autoRotateSpeed={.75} minZoom={25} maxZoom={350} onStart={()=>{desired.current=null}}/>
}

class ViewerBoundary extends Component<{children:ReactNode;fallback:ReactNode},{failed:boolean}> {
  state={failed:false}
  static getDerivedStateFromError(){return {failed:true}}
  render(){return this.state.failed?this.props.fallback:this.props.children}
}

export default function HardwareViewer(props: Omit<ModelProps,'labels'|'reduced'> & {setView:(v:View)=>void;modelUrl?:string;compact?:boolean}) {
  const {view,setView,modelUrl,compact}=props
  const [labels,setLabels]=useState(true),[spin,setSpin]=useState(false),[full,setFull]=useState(false)
  const [reduced,setReduced]=useState(()=>matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [action,setAction]=useState({type:'',key:0})
  const holder=useRef<HTMLDivElement>(null)
  useEffect(()=>{const media=matchMedia('(prefers-reduced-motion: reduce)');const change=()=>setReduced(media.matches);media.addEventListener('change',change);return()=>media.removeEventListener('change',change)},[])
  useEffect(()=>{const change=()=>setFull(document.fullscreenElement===holder.current);document.addEventListener('fullscreenchange',change);return()=>document.removeEventListener('fullscreenchange',change)},[])
  const operate=(type:string)=>setAction(a=>({type,key:a.key+1}))
  const tool='grid size-11 place-items-center text-slate-600 hover:bg-blue-50 hover:text-brand'
  const modelProps={...props,reduced,labels}
  const fallback=<div className="absolute inset-0 grid place-items-center p-12 text-center text-sm text-muted">The 3D model could not be displayed. Component details are available in the inventory.</div>
  return <section ref={holder} className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-white shadow-[0_1px_2px_#17203307]">
    <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-2.5">
      <div className="flex min-w-0 items-center gap-2.5"><Box size={18} className="shrink-0 text-brand"/><h2 className="text-sm font-bold">3D Hardware Viewer</h2></div>
      <button type="button" className={`${tool} rounded-md`} title={full?'Exit fullscreen':'Fullscreen'} aria-label={full?'Exit fullscreen':'Fullscreen'} onClick={()=>{if(full)void document.exitFullscreen().catch(()=>{});else void holder.current?.requestFullscreen().catch(()=>{})}}>{full?<Minimize size={17}/>:<Maximize size={17}/>}</button>
    </div>
    <div className={`relative isolate flex-1 overflow-hidden bg-[#edf3fb] bg-[radial-gradient(#bdcde3_0.85px,transparent_0.85px)] bg-size-[17px_17px] ${compact?'min-h-[340px]':'min-h-[370px] xl:min-h-[420px]'}`}>
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,#f8fbff70_10%,transparent_80%)]"/>
      <div className="pointer-events-none absolute top-4 left-4 z-10 flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700"><span className="size-1.5 rounded-full bg-brand"/>{modelUrl?'Imported model':'Reference model'}</div>
      <div className="absolute inset-0">
        <ViewerBoundary key={modelUrl??'reference'} fallback={fallback}>
          <Canvas aria-label="Interactive three-dimensional dispenser model" orthographic camera={{position:[6.1,5.1,10],zoom:70,near:.1,far:100}} dpr={[1,1.75]} gl={{antialias:true}} fallback={fallback}>
            <ambientLight intensity={1.55}/><directionalLight position={[-4,7,7]} intensity={2.7}/><directionalLight position={[4,3,-5]} intensity={1.65} color="#acc9ff"/>
            <Suspense fallback={<Html center><span className="whitespace-nowrap rounded bg-white p-2 text-sm">Loading model…</span></Html>}>
              {modelUrl?<ImportedModel url={modelUrl} {...modelProps}/>:pieces.map((piece,index)=><ModelPart key={index} index={index} piece={piece} {...modelProps}/>)}
            </Suspense>
            <ContactShadows position={[0,-.22,0]} scale={11} opacity={.25} blur={2.8} far={5} resolution={256} frames={reduced?1:Infinity}/>
            <CameraRig view={view} action={action} reduced={reduced} spinning={spin}/>
          </Canvas>
        </ViewerBoundary>
      </div>
      <div className="absolute right-3 top-4 z-10 divide-y divide-line overflow-hidden rounded-lg border border-line bg-white shadow-sm">
        {([['in','Zoom in',Plus],['out','Zoom out',Minus],['reset','Reset camera',RotateCcw]] as const).map(([id,label,Icon])=><button type="button" key={id} title={label} aria-label={label} className={tool} onClick={()=>operate(id)}><Icon size={17}/></button>)}
        <button type="button" className={tool} title="Toggle part labels" aria-label="Toggle part labels" aria-pressed={labels} onClick={()=>setLabels(!labels)}>{labels?<Eye size={17}/>:<EyeOff size={17}/>}</button>
        <button type="button" className={`${tool} ${spin?'bg-blue-50 text-brand':''}`} title="Auto rotate" aria-label="Auto rotate" aria-pressed={spin&&!reduced} disabled={reduced} onClick={()=>setSpin(!spin)}><ScanLine size={17}/></button>
      </div>
      <div className="pointer-events-none absolute bottom-3 left-4 flex max-w-[75%] items-center gap-2 rounded-md bg-white/90 px-2.5 py-1.5 text-xs font-medium text-slate-700"><Mouse size={14}/> Drag to rotate · Scroll to zoom · Right-drag to pan</div>
    </div>
    <div className="flex flex-wrap gap-1.5 border-t border-line bg-white px-3 py-2.5" aria-label="Camera views">
      {views.map(mode=><button type="button" key={mode} aria-pressed={view===mode} onClick={()=>setView(mode)} className={`min-h-11 rounded-md px-2.5 text-sm font-semibold ${view===mode?'bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-200':'text-muted hover:bg-slate-100'}`}>{mode}</button>)}
    </div>
  </section>
}

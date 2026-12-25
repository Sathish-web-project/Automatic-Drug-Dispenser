import { Component, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Canvas, createPortal, useFrame, type ThreeEvent } from '@react-three/fiber'
import { ContactShadows, Html, useGLTF } from '@react-three/drei'
import StudioEnvironment from './components/StudioEnvironment'
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  Eye,
  EyeOff,
  Layers,
  Maximize,
  Minimize,
  Minus,
  Mouse,
  PackageCheck,
  Play,
  Plus,
  RotateCcw,
  ScanLine,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { ACESFilmicToneMapping, Box3, Color, MathUtils, Mesh, MeshStandardMaterial, Vector3, type Object3D } from 'three'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import DispenserModel from './DispenserModel'
import CameraController from './dispenser/CameraController'
import { ROW_1_MODES, ROW_2_MODES, type AnimationMode } from './dispenser/types'
import { initialParts, views, type View } from './hardware'

type Vec = [number, number, number]
type ModelProps = {
  view: View
  selected: string
  hidden: string[]
  onSelect: (id: string) => void
  labels: boolean
  reduced: boolean
  names?: Record<string, string>
}

const ALARM_STORAGE_KEY = 'medimate_continuous_alarm_state'
const DEADLINE_STORAGE_KEY = 'medimate_collection_deadline'

function ImportedModel({ url, view, selected, hidden, onSelect, reduced, labels, names }: ModelProps & { url: string }) {
  const { scene } = useGLTF(url)
  const { root, parts } = useMemo(() => {
    const root = clone(scene)
    const parts: { node: Object3D; id: string; base: Vector3; materials: MeshStandardMaterial[]; colors: Color[]; offset: Vector3; label: Vector3 }[] = []
    root.traverse((node) => {
      const id = String(node.userData.componentId ?? node.name.match(/HW[-_]?\d{3}/i)?.[0] ?? '').toUpperCase().replace(/^HW[-_]?/, 'HW-')
      if (!initialParts.some((p) => p.id === id)) return
      const materials: MeshStandardMaterial[] = []
      node.traverse((child) => {
        if (!(child instanceof Mesh)) return
        const mats = (Array.isArray(child.material) ? child.material : [child.material]).map((m) => m.clone())
        child.material = Array.isArray(child.material) ? mats : mats[0]
        materials.push(...mats.filter((m): m is MeshStandardMaterial => m instanceof MeshStandardMaterial))
      })
      const offset = node.userData.explodeOffset as Vec | undefined
      const bounds = new Box3().setFromObject(node)
      const label = node.worldToLocal(bounds.getCenter(new Vector3()).setY(bounds.max.y))
      parts.push({ node, id, base: node.position.clone(), materials, colors: materials.map((m) => m.emissive.clone()), offset: offset ? new Vector3(...offset) : node.position.clone().multiplyScalar(0.4), label })
    })
    const bounds = new Box3().setFromObject(root), size = bounds.getSize(new Vector3()), scale = 3.85 / (Math.max(size.x, size.y, size.z) || 1)
    root.scale.multiplyScalar(scale)
    const center = bounds.getCenter(new Vector3()).multiplyScalar(scale)
    root.position.multiplyScalar(scale).add(new Vector3(-center.x, -bounds.min.y * scale, -center.z))
    return { root, parts }
  }, [scene])
  useFrame((_, dt) => {
    for (const p of parts) {
      p.node.visible = !hidden.includes(p.id) && !(view === 'Internal' && ['HW-015', 'HW-016'].includes(p.id))
      const factor = reduced ? 1 : 1 - Math.exp(-dt * 7)
      p.node.position.set(...(['x', 'y', 'z'] as const).map((axis) => MathUtils.lerp(p.node.position[axis], p.base[axis] + (view === 'Exploded' ? p.offset[axis] : 0), factor)) as Vec)
      p.materials.forEach((m, i) => m.emissive.copy(p.id === selected ? new Color('#245acb') : p.colors[i]))
    }
  })
  return (
    <primitive
      object={root}
      onClick={(e: ThreeEvent<MouseEvent>) => {
        let hit: Object3D | null = e.object
        while (hit) {
          const match = parts.find((p) => p.node === hit)
          if (match) { e.stopPropagation(); onSelect(match.id); return }
          hit = hit.parent
        }
      }}
    >
      {view === 'Exploded' && labels && parts.filter((p) => !hidden.includes(p.id) && ['HW-001', 'HW-002', 'HW-004', 'HW-017', 'HW-022', selected].includes(p.id)).map((p) =>
        createPortal(
          <Html position={p.label} center zIndexRange={[5, 1]} style={{ pointerEvents: 'none' }}>
            <span className="relative block whitespace-nowrap rounded-md border border-blue-200 bg-white px-2 py-1 text-xs font-semibold text-blue-800 shadow-sm">{names?.[p.id] ?? initialParts.find((part) => part.id === p.id)?.name}</span>
          </Html>,
          p.node
        )
      )}
    </primitive>
  )
}

class ViewerBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() { return this.state.failed ? this.props.fallback : this.props.children }
}

export default function HardwareViewer(props: Omit<ModelProps, 'labels' | 'reduced'> & { setView: (v: View) => void; modelUrl?: string; compact?: boolean }) {
  const { view, setView, modelUrl, compact } = props
  const [labels, setLabels] = useState(true)
  const [spin, setSpin] = useState(false)
  const [full, setFull] = useState(false)
  const [animationMode, setAnimationMode] = useState<AnimationMode>(() => {
    try {
      const saved = localStorage.getItem(ALARM_STORAGE_KEY)
      if (saved) {
        const parsed = JSON.parse(saved) as { active?: boolean }
        if (parsed.active) return 'Continuous Emergency Alarm'
      }
    } catch { /* ignore */ }
    return 'Product Introduction'
  })
  const [screenActive, setScreenActive] = useState(false)
  const [transparentShell, setTransparentShell] = useState(false)
  const [explodedFactor, setExplodedFactor] = useState(1)
  const [sensorCollected, setSensorCollected] = useState(false)
  const [alarmMuted, setAlarmMuted] = useState(false)
  const [audioError, setAudioError] = useState(false)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [reduced, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [action, setAction] = useState({ type: '', key: 0 })
  const holder = useRef<HTMLDivElement>(null)
  const alarmAudioRef = useRef<HTMLAudioElement | null>(null)

  const [deadlineMs, setDeadlineMs] = useState<number>(() => {
    try {
      const stored = Number(localStorage.getItem(DEADLINE_STORAGE_KEY))
      if (stored && stored > Date.now()) return stored
    } catch { /* ignore */ }
    const fresh = Date.now() + 300_000
    try { localStorage.setItem(DEADLINE_STORAGE_KEY, String(fresh)) } catch { /* ignore */ }
    return fresh
  })

  const [alarmStartedAt, setAlarmStartedAt] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(ALARM_STORAGE_KEY)
      if (saved) {
        const parsed = JSON.parse(saved) as { active?: boolean; startedAt?: number }
        if (parsed.active && parsed.startedAt) return parsed.startedAt
      }
    } catch { /* ignore */ }
    return Date.now()
  })

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)')
    const change = () => setReduced(media.matches)
    media.addEventListener('change', change)
    return () => media.removeEventListener('change', change)
  }, [])

  useEffect(() => {
    const change = () => setFull(document.fullscreenElement === holder.current)
    document.addEventListener('fullscreenchange', change)
    return () => document.removeEventListener('fullscreenchange', change)
  }, [])

  // Persist Continuous Emergency Alarm across page refresh
  useEffect(() => {
    const active = animationMode === 'Continuous Emergency Alarm' && !sensorCollected
    try {
      localStorage.setItem(ALARM_STORAGE_KEY, JSON.stringify({ active, startedAt: alarmStartedAt }))
    } catch { /* ignore */ }
  }, [animationMode, sensorCollected, alarmStartedAt])

  // Continuous uploaded MP3 emergency alarm playback (ONLY stops on sensor-confirmed pouch removal)
  useEffect(() => {
    const isAlarm = animationMode === 'Continuous Emergency Alarm' && !sensorCollected
    if (!isAlarm || alarmMuted || reduced) {
      if (alarmAudioRef.current) {
        alarmAudioRef.current.pause()
        alarmAudioRef.current.currentTime = 0
        alarmAudioRef.current = null
      }
      return
    }
    if (alarmAudioRef.current) return
    const audio = new Audio('/emergency-alarm.mp3')
    audio.loop = true
    alarmAudioRef.current = audio
    void audio.play().then(() => setAudioError(false)).catch(() => setAudioError(true))
    return () => {
      audio.pause()
      audio.currentTime = 0
      alarmAudioRef.current = null
    }
  }, [animationMode, sensorCollected, alarmMuted, reduced])

  const selectMode = (mode: AnimationMode) => {
    setAnimationMode(mode)
    if (mode === 'Continuous Emergency Alarm') {
      setSensorCollected(false)
      setAlarmStartedAt(Date.now())
    } else if (mode === 'Collection Countdown') {
      const next = Date.now() + 299_000
      setDeadlineMs(next)
      try { localStorage.setItem(DEADLINE_STORAGE_KEY, String(next)) } catch { /* ignore */ }
    }
    if (mode === 'Exploded Assembly') setExplodedFactor(1)
  }

  const handleSensorPouchRemoval = () => {
    setSensorCollected(true)
    if (alarmAudioRef.current) {
      alarmAudioRef.current.pause()
      alarmAudioRef.current.currentTime = 0
      alarmAudioRef.current = null
    }
  }

  const countdownSeconds = Math.max(0, Math.floor((deadlineMs - nowMs) / 1000))
  const overdueSeconds = Math.max(0, Math.floor((nowMs - alarmStartedAt) / 1000))
  const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`

  const operate = (type: string) => setAction((a) => ({ type, key: a.key + 1 }))
  const tool = 'grid size-11 place-items-center text-slate-600 hover:bg-blue-50 hover:text-brand'
  const modelProps = { ...props, reduced, labels }
  const fallback = <div className="absolute inset-0 grid place-items-center p-12 text-center text-sm text-muted">The 3D model could not be displayed. Component details are available in the inventory.</div>

  const renderBtn = (mode: AnimationMode) => {
    const active = animationMode === mode
    const isAlarmBtn = mode === 'Continuous Emergency Alarm'
    return (
      <button
        key={mode}
        type="button"
        onClick={() => selectMode(mode)}
        className={`whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
          active
            ? isAlarmBtn
              ? 'bg-red-600 text-white shadow-xs'
              : 'bg-brand text-white shadow-xs'
            : 'bg-white text-slate-700 ring-1 ring-inset ring-slate-200 hover:bg-blue-50'
        }`}
      >
        {mode}
      </button>
    )
  }

  return (
    <section ref={holder} className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-white shadow-[0_1px_2px_#17203307]">
      <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <Box size={18} className="shrink-0 text-brand" />
          <h2 className="text-sm font-bold">3D Hardware Viewer</h2>
        </div>
        <button
          type="button"
          className={`${tool} rounded-md`}
          title={full ? 'Exit Full Screen' : 'View Full Screen'}
          aria-label={full ? 'Exit Full Screen' : 'View Full Screen'}
          onClick={() => { if (full) void document.exitFullscreen().catch(() => {}); else void holder.current?.requestFullscreen().catch(() => {}) }}
        >
          {full ? <Minimize size={17} /> : <Maximize size={17} />}
        </button>
      </div>

      {/* Exact 2-Row Animation Navigation */}
      {!modelUrl && (
        <div className="space-y-1.5 border-b border-line bg-slate-50/75 px-3 py-2.5" aria-label="3D Animations">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:thin]">
            <span className="mr-1 flex shrink-0 items-center gap-1 text-xs font-bold tracking-wider text-muted uppercase">
              <Play size={12} className="text-brand" />Animate:
            </span>
            {ROW_1_MODES.map(renderBtn)}
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:thin]">
            {ROW_2_MODES.map(renderBtn)}
          </div>
        </div>
      )}

      <div className={`relative isolate flex-1 overflow-hidden bg-[#edf3fb] bg-[radial-gradient(#bdcde3_0.85px,transparent_0.85px)] bg-size-[17px_17px] ${compact ? 'min-h-[360px]' : 'min-h-[410px] xl:min-h-[470px]'}`}>
        {/* Top-left Status & Emergency Alarm Overlay */}
        <div className="pointer-events-none absolute top-3.5 left-3.5 z-10 flex flex-col gap-2">
          <div className="flex items-center gap-1.5 self-start rounded-md border border-slate-200 bg-white/95 px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-xs">
            <span className={`size-2 rounded-full ${animationMode === 'Continuous Emergency Alarm' && !sensorCollected ? 'animate-ping bg-red-600' : 'bg-brand'}`} />
            {modelUrl ? 'Imported model' : animationMode}
          </div>

          {animationMode === 'Continuous Emergency Alarm' && !sensorCollected && (
            <div className="pointer-events-auto flex flex-col gap-1.5 rounded-lg border border-red-200 bg-red-50/95 p-2.5 text-xs text-red-900 shadow-sm">
              <div className="flex items-center gap-1.5 font-bold">
                <AlertTriangle size={14} className="text-red-600" />
                EMERGENCY ALARM ACTIVE · Overdue {fmt(overdueSeconds)}
              </div>
              <span className="text-[11px] font-medium text-red-800">
                Patient Collection Pending · MP3 Looping Continuously
              </span>
              {audioError && (
                <span className="text-[11px] font-semibold text-red-700">
                  Browser blocked autoplay — click Unmute or interact to hear MP3.
                </span>
              )}
              <button
                type="button"
                onClick={handleSensorPouchRemoval}
                className="mt-0.5 inline-flex items-center justify-center gap-1.5 rounded-md bg-emerald-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
              >
                <PackageCheck size={14} /> Simulate Pouch Sensor Removal
              </button>
            </div>
          )}

          {animationMode === 'Continuous Emergency Alarm' && sensorCollected && (
            <div className="pointer-events-auto flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/95 px-3 py-2 text-xs font-bold text-emerald-900 shadow-xs">
              <CheckCircle2 size={15} className="text-emerald-600" />
              Medicine Pouch Collected Successfully · Alarm STOPPED
            </div>
          )}

          {animationMode === 'Exploded Assembly' && (
            <div className="pointer-events-auto flex items-center gap-2 rounded-lg border border-blue-200 bg-white/95 px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-xs">
              <span>Assembly:</span>
              <button
                type="button"
                onClick={() => setExplodedFactor(explodedFactor > 0.5 ? 0 : 1)}
                className="rounded bg-blue-50 px-2 py-0.5 font-bold text-blue-700 hover:bg-blue-100"
              >
                {explodedFactor > 0.5 ? 'Collapse' : 'Expand'}
              </button>
            </div>
          )}
        </div>

        <div className="absolute inset-0">
          <ViewerBoundary key={modelUrl ?? 'reference'} fallback={fallback}>
            <Canvas
              shadows
              aria-label="Interactive three-dimensional dispenser model"
              orthographic
              camera={{ position: [4.2, 3.1, 6.8], zoom: 75, near: 0.1, far: 100 }}
              dpr={[1, 2]}
              gl={{ antialias: true, toneMapping: ACESFilmicToneMapping, toneMappingExposure: 1.06 }}
              fallback={fallback}
            >
              <ambientLight intensity={0.45} />
              <directionalLight position={[-4.5, 9, 7]} intensity={2.1} castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0004} />
              <directionalLight position={[6, 5, -6]} intensity={1.25} color="#dbeafe" />
              <pointLight position={[-3, 2, 4]} intensity={0.45} color="#fff7ed" />
              <StudioEnvironment intensity={0.78} />
              <Suspense fallback={<Html center><span className="whitespace-nowrap rounded bg-white p-2 text-sm">Loading model…</span></Html>}>
                {modelUrl ? (
                  <ImportedModel url={modelUrl} {...modelProps} />
                ) : (
                  <DispenserModel
                    {...modelProps}
                    animationMode={animationMode}
                    screenActive={screenActive}
                    transparentShell={transparentShell}
                    explodedFactor={explodedFactor}
                    sensorCollected={sensorCollected}
                    countdownSeconds={countdownSeconds}
                    overdueSeconds={overdueSeconds}
                    onScreenClick={() => setScreenActive((s) => !s)}
                    onPouchClick={animationMode === 'Continuous Emergency Alarm' ? handleSensorPouchRemoval : undefined}
                  />
                )}
              </Suspense>
              <ContactShadows position={[0, -0.02, 0]} scale={10} opacity={0.32} blur={2.4} far={5} resolution={256} frames={reduced ? 1 : Infinity} />
              <CameraController view={view} action={action} reduced={reduced} spinning={spin} animationMode={animationMode} />
            </Canvas>
          </ViewerBoundary>
        </div>

        <div className="absolute right-3 top-4 z-10 divide-y divide-line overflow-hidden rounded-lg border border-line bg-white shadow-sm">
          {([['in', 'Zoom in', Plus], ['out', 'Zoom out', Minus], ['reset', 'Reset camera', RotateCcw]] as const).map(([id, label, Icon]) => (
            <button type="button" key={id} title={label} aria-label={label} className={tool} onClick={() => operate(id)}><Icon size={17} /></button>
          ))}
          <button type="button" className={tool} title="Toggle part labels" aria-label="Toggle part labels" aria-pressed={labels} onClick={() => setLabels(!labels)}>{labels ? <Eye size={17} /> : <EyeOff size={17} />}</button>
          <button type="button" className={`${tool} ${transparentShell ? 'bg-blue-50 text-brand' : ''}`} title="Transparent enclosure" aria-label="Transparent enclosure" aria-pressed={transparentShell} onClick={() => setTransparentShell(!transparentShell)}><Layers size={17} /></button>
          <button type="button" className={`${tool} ${alarmMuted ? 'text-slate-400' : 'text-brand'}`} title={alarmMuted ? 'Unmute alarm' : 'Mute alarm'} aria-label={alarmMuted ? 'Unmute alarm' : 'Mute alarm'} aria-pressed={!alarmMuted} onClick={() => { setAlarmMuted(!alarmMuted); setAudioError(false) }}>{alarmMuted ? <VolumeX size={17} /> : <Volume2 size={17} />}</button>
          <button type="button" className={`${tool} ${spin ? 'bg-blue-50 text-brand' : ''}`} title="Auto rotate" aria-label="Auto rotate" aria-pressed={spin && !reduced} disabled={reduced} onClick={() => setSpin(!spin)}><ScanLine size={17} /></button>
        </div>

        <div className="pointer-events-none absolute bottom-3 left-4 flex max-w-[75%] items-center gap-2 rounded-md bg-white/90 px-2.5 py-1.5 text-xs font-medium text-slate-700">
          <Mouse size={14} /> Drag to rotate · Scroll to zoom · Click screen for reminder
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 border-t border-line bg-white px-3 py-2.5" aria-label="Camera views">
        {views.map((mode) => (
          <button
            type="button"
            key={mode}
            aria-pressed={view === mode}
            onClick={() => { setAnimationMode('Idle'); setView(mode) }}
            className={`min-h-11 rounded-md px-2.5 text-sm font-semibold ${view === mode ? 'bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-200' : 'text-muted hover:bg-slate-100'}`}
          >
            {mode}
          </button>
        ))}
      </div>
    </section>
  )
}

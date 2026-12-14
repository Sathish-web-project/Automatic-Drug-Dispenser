import { Component, Suspense, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react'
import { Canvas, createPortal, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { ContactShadows, Environment, Html, OrbitControls, useGLTF } from '@react-three/drei'
import { Box, Eye, EyeOff, Layers, Maximize, Minimize, Minus, Mouse, Play, Plus, RotateCcw, ScanLine, Volume2, VolumeX } from 'lucide-react'
import { ACESFilmicToneMapping, Box3, Color, MathUtils, Mesh, MeshStandardMaterial, Vector3, type Object3D } from 'three'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import DispenserModel, { type AnimationMode } from './DispenserModel'
import { initialParts, views, type View } from './hardware'

type Vec = [number, number, number]
type ModelProps = { view: View; selected: string; hidden: string[]; onSelect: (id: string) => void; labels: boolean; reduced: boolean; names?: Record<string, string> }

const ANIMATION_MODES: AnimationMode[] = [
  'Idle',
  'Product Introduction',
  'Medicine Dispensing',
  'Pouch Positioning',
  'Medicine Inside Pouch',
  'Pouch Hanging',
  'Collection Countdown',
  'Patient Collection',
  'Collection Confirmed',
  'Collection Overdue',
  'Emergency Alarm',
  'Hardware Showcase',
  'Exploded Assembly',
  'Internal Mechanism',
]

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

function CameraRig({ view, action, reduced, spinning, animationMode }: { view: View; action: { type: string; key: number }; reduced: boolean; spinning: boolean; animationMode: AnimationMode }) {
  const ref = useRef<ComponentRef<typeof OrbitControls>>(null)
  const { camera, size } = useThree()
  const desired = useRef<{ p: Vector3; t: Vector3 } | null>(null)

  useEffect(() => {
    const p: Record<View, Vec> = {
      Assembled: [4.2, 3.1, 6.8],
      Front: [0, 2.0, 7.6],
      Rear: [0, 2.0, -7.6],
      'Left Side': [-7.6, 2.0, 0],
      'Right Side': [7.6, 2.0, 0],
      Top: [0, 8.2, 0.01],
      Internal: [3.8, 2.6, 6.2],
      Exploded: [5.0, 3.6, 8.2],
    }
    const t = new Vector3(0, 1.9, 0)
    desired.current = { p: new Vector3(...p[view]), t }
    if ('zoom' in camera) {
      camera.zoom = Math.min(size.width / (view === 'Exploded' ? 7.0 : 5.4), size.height / (view === 'Exploded' ? 5.2 : 4.5))
      camera.updateProjectionMatrix()
    }
  }, [view, camera, size.width, size.height])

  useEffect(() => {
    if (action.type === 'reset') {
      const p: Record<View, Vec> = {
        Assembled: [4.2, 3.1, 6.8],
        Front: [0, 2.0, 7.6],
        Rear: [0, 2.0, -7.6],
        'Left Side': [-7.6, 2.0, 0],
        'Right Side': [7.6, 2.0, 0],
        Top: [0, 8.2, 0.01],
        Internal: [3.8, 2.6, 6.2],
        Exploded: [5.0, 3.6, 8.2],
      }
      desired.current = { p: new Vector3(...p[view]), t: new Vector3(0, 1.9, 0) }
    } else if (action.type === 'in' || action.type === 'out') {
      if ('zoom' in camera) {
        camera.zoom = MathUtils.clamp(Number(camera.zoom) * (action.type === 'in' ? 1.19 : 1 / 1.19), 25, 350)
        camera.updateProjectionMatrix()
      }
    }
  }, [action, camera, view])

  useFrame((state, dt) => {
    if (!ref.current) return
    if (animationMode === 'Hardware Showcase' && !reduced) {
      const cycle = (state.clock.elapsedTime * 0.14) % 1
      let targetPos: Vector3
      let targetLook: Vector3
      if (cycle < 0.33) {
        // Zoom to touchscreen
        targetPos = new Vector3(-0.3, 3.55, 3.6)
        targetLook = new Vector3(-0.15, 3.35, 0.9)
      } else if (cycle < 0.66) {
        // Zoom to transparent medicine compartment & carousel
        targetPos = new Vector3(1.6, 2.1, 3.8)
        targetLook = new Vector3(0, 1.75, 0.2)
      } else {
        // Complete front-facing product view
        targetPos = new Vector3(0, 2.0, 7.4)
        targetLook = new Vector3(0, 1.9, 0)
      }
      const f = 1 - Math.exp(-dt * 2.5)
      camera.position.lerp(targetPos, f)
      ref.current.target.lerp(targetLook, f)
      ref.current.update()
      return
    }

    if (animationMode === 'Collection Countdown' || animationMode === 'Emergency Alarm') {
      if (!reduced) {
        const f = 1 - Math.exp(-dt * 3)
        camera.position.lerp(new Vector3(-0.2, 3.2, 4.8), f)
        ref.current.target.lerp(new Vector3(-0.1, 2.2, 0.9), f)
        ref.current.update()
        return
      }
    }

    if (animationMode === 'Medicine Dispensing' && !reduced) {
      const f = 1 - Math.exp(-dt * 3)
      camera.position.lerp(new Vector3(0.9, 1.75, 5.4), f)
      ref.current.target.lerp(new Vector3(0, 1.35, 0.4), f)
      ref.current.update()
      return
    }

    if (!desired.current) return
    const { p, t } = desired.current, f = reduced ? 1 : 1 - Math.exp(-dt * 11)
    camera.position.lerp(p, f)
    ref.current.target.lerp(t, f)
    ref.current.update()
    if (camera.position.distanceTo(p) < 0.025) {
      camera.position.copy(p)
      ref.current.target.copy(t)
      ref.current.update()
      desired.current = null
    }
  })

  return (
    <OrbitControls
      ref={ref}
      makeDefault
      enableDamping={!reduced}
      autoRotate={spinning && !reduced && animationMode === 'Idle'}
      autoRotateSpeed={0.75}
      minZoom={25}
      maxZoom={350}
      onStart={() => { desired.current = null }}
    />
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
  const [animationMode, setAnimationMode] = useState<AnimationMode>('Product Introduction')
  const [screenActive, setScreenActive] = useState(false)
  const [transparentShell, setTransparentShell] = useState(false)
  const [alarmMuted, setAlarmMuted] = useState(false)
  const [reduced, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [action, setAction] = useState({ type: '', key: 0 })
  const holder = useRef<HTMLDivElement>(null)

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

  // Default audible emergency alarm using Web Audio API
  useEffect(() => {
    if (animationMode !== 'Emergency Alarm' || alarmMuted || reduced) return
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const beep = () => {
      if (ctx.state === 'suspended') void ctx.resume()
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(880, ctx.currentTime)
      osc.frequency.setValueAtTime(660, ctx.currentTime + 0.16)
      gain.gain.setValueAtTime(0.08, ctx.currentTime)
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.32)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start()
      osc.stop(ctx.currentTime + 0.34)
    }
    beep()
    const interval = setInterval(beep, 900)
    return () => {
      clearInterval(interval)
      void ctx.close()
    }
  }, [animationMode, alarmMuted, reduced])

  const operate = (type: string) => setAction((a) => ({ type, key: a.key + 1 }))
  const tool = 'grid size-11 place-items-center text-slate-600 hover:bg-blue-50 hover:text-brand'
  const modelProps = { ...props, reduced, labels }
  const fallback = <div className="absolute inset-0 grid place-items-center p-12 text-center text-sm text-muted">The 3D model could not be displayed. Component details are available in the inventory.</div>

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
          title={full ? 'Exit fullscreen' : 'Fullscreen'}
          aria-label={full ? 'Exit fullscreen' : 'Fullscreen'}
          onClick={() => { if (full) void document.exitFullscreen().catch(() => {}); else void holder.current?.requestFullscreen().catch(() => {}) }}
        >
          {full ? <Minimize size={17} /> : <Maximize size={17} />}
        </button>
      </div>

      {/* Animation Mode Selector */}
      {!modelUrl && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-line bg-slate-50/70 px-3 py-2" aria-label="3D Animations">
          <span className="mr-1 flex items-center gap-1 text-xs font-bold text-muted uppercase tracking-wider"><Play size={12} className="text-brand" />Animate:</span>
          {ANIMATION_MODES.map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setAnimationMode(mode)}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                animationMode === mode
                  ? 'bg-brand text-white shadow-xs'
                  : 'bg-white text-slate-700 ring-1 ring-inset ring-slate-200 hover:bg-blue-50'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>
      )}

      <div className={`relative isolate flex-1 overflow-hidden bg-[#edf3fb] bg-[radial-gradient(#bdcde3_0.85px,transparent_0.85px)] bg-size-[17px_17px] ${compact ? 'min-h-[340px]' : 'min-h-[390px] xl:min-h-[450px]'}`}>
        <div className="pointer-events-none absolute top-4 left-4 z-10 flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700">
          <span className="size-1.5 rounded-full bg-brand" />
          {modelUrl ? 'Imported model' : animationMode}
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
              <Environment preset="studio" environmentIntensity={0.75} />
              <Suspense fallback={<Html center><span className="whitespace-nowrap rounded bg-white p-2 text-sm">Loading model…</span></Html>}>
                {modelUrl ? (
                  <ImportedModel url={modelUrl} {...modelProps} />
                ) : (
                  <DispenserModel
                    {...modelProps}
                    animationMode={animationMode}
                    screenActive={screenActive}
                    transparentShell={transparentShell}
                    onScreenClick={() => setScreenActive((s) => !s)}
                  />
                )}
              </Suspense>
              <ContactShadows position={[0, -0.02, 0]} scale={10} opacity={0.32} blur={2.4} far={5} resolution={256} frames={reduced ? 1 : Infinity} />
              <CameraRig view={view} action={action} reduced={reduced} spinning={spin} animationMode={animationMode} />
            </Canvas>
          </ViewerBoundary>
        </div>

        <div className="absolute right-3 top-4 z-10 divide-y divide-line overflow-hidden rounded-lg border border-line bg-white shadow-sm">
          {([['in', 'Zoom in', Plus], ['out', 'Zoom out', Minus], ['reset', 'Reset camera', RotateCcw]] as const).map(([id, label, Icon]) => (
            <button type="button" key={id} title={label} aria-label={label} className={tool} onClick={() => operate(id)}><Icon size={17} /></button>
          ))}
          <button type="button" className={tool} title="Toggle part labels" aria-label="Toggle part labels" aria-pressed={labels} onClick={() => setLabels(!labels)}>{labels ? <Eye size={17} /> : <EyeOff size={17} />}</button>
          <button type="button" className={`${tool} ${transparentShell ? 'bg-blue-50 text-brand' : ''}`} title="Transparent enclosure" aria-label="Transparent enclosure" aria-pressed={transparentShell} onClick={() => setTransparentShell(!transparentShell)}><Layers size={17} /></button>
          <button type="button" className={`${tool} ${alarmMuted ? 'text-slate-400' : 'text-brand'}`} title={alarmMuted ? 'Unmute alarm' : 'Mute alarm'} aria-label={alarmMuted ? 'Unmute alarm' : 'Mute alarm'} aria-pressed={!alarmMuted} onClick={() => setAlarmMuted(!alarmMuted)}>{alarmMuted ? <VolumeX size={17} /> : <Volume2 size={17} />}</button>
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

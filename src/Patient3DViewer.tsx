import { Component, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Canvas } from '@react-three/fiber'
import { ContactShadows, Html } from '@react-three/drei'
import { ACESFilmicToneMapping } from 'three'
import {
  BellRing,
  Eye,
  EyeOff,
  Layers,
  Maximize2,
  Minimize2,
  Minus,
  Mouse,
  Plus,
  RotateCcw,
  ScanLine,
  Volume2,
  VolumeX,
} from 'lucide-react'
import DispenserModel, { type AnimationMode } from './DispenserModel'
import CameraController from './dispenser/CameraController'
import StudioEnvironment from './components/StudioEnvironment'
import type { View } from './hardware'
import type { CollectionStatus } from './api'

const VIEW_BUTTONS: readonly View[] = ['Assembled', 'Front', 'Rear', 'Left Side', 'Right Side', 'Top', 'Internal', 'Exploded']

class ModelBoundary extends Component<{ fallback: ReactNode; resetKey?: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidUpdate(prevProps: { resetKey?: string }) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.failed) {
      this.setState({ failed: false })
    }
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

function mapStatusToAnimation(status: CollectionStatus | undefined, alarmActive: boolean): AnimationMode {
  if (alarmActive || status === 'MISSED') return 'Continuous Emergency Alarm'
  if (status === 'PENDING_COLLECTION') return 'Collection Overdue'
  if (status === 'WAITING_FOR_COLLECTION') return 'Collection Countdown'
  if (status === 'DISPENSING' || status === 'DISPENSED') return 'Medicine Dispensing'
  if (status === 'COLLECTED_ON_TIME' || status === 'COLLECTED_LATE') return 'Collection Confirmed'
  return 'Idle'
}

export default function Patient3DViewer({
  patientId,
  patientName,
  deviceId,
  collectionStatus,
  alarmActive,
  countdownSeconds,
  overdueSeconds,
  muted,
  onToggleMute,
  onPouchClick,
}: {
  patientId: string
  patientName: string
  deviceId: string | null | undefined
  collectionStatus: CollectionStatus | undefined
  alarmActive: boolean
  countdownSeconds: number
  overdueSeconds: number
  muted: boolean
  onToggleMute: () => void
  onPouchClick?: () => void
}) {
  const containerRef = useRef<HTMLElement>(null)
  const [view, setView] = useState<View>('Assembled')
  const [selected, setSelected] = useState('HW-015')
  const [labels, setLabels] = useState(false)
  const [transparentShell, setTransparentShell] = useState(false)
  const [spin, setSpin] = useState(false)
  const [action, setAction] = useState({ type: 'reset', key: 0 })
  const [reduced, setReduced] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [isFallbackFullscreen, setIsFallbackFullscreen] = useState(false)

  const activeFullscreen = isFullscreen || isFallbackFullscreen

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    setReduced(mq.matches)
    const onChange = () => setReduced(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  // Sync with genuine Browser Fullscreen API events & trigger crisp camera refit
  useEffect(() => {
    const handleFsChange = () => {
      const fsActive = Boolean(document.fullscreenElement && document.fullscreenElement === containerRef.current)
      setIsFullscreen(fsActive)
      if (!fsActive) setIsFallbackFullscreen(false)
      // Give browser layout 1 frame to settle before refitting camera/renderer
      requestAnimationFrame(() => {
        window.dispatchEvent(new Event('resize'))
        setAction((a) => ({ type: 'reset', key: a.key + 1 }))
      })
    }
    document.addEventListener('fullscreenchange', handleFsChange)
    document.addEventListener('webkitfullscreenchange', handleFsChange)
    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange)
      document.removeEventListener('webkitfullscreenchange', handleFsChange)
    }
  }, [])

  // ESC key support for fallback full-viewport mode (browser handles native fullscreen ESC)
  useEffect(() => {
    if (!isFallbackFullscreen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsFallbackFullscreen(false)
        requestAnimationFrame(() => {
          window.dispatchEvent(new Event('resize'))
          setAction((a) => ({ type: 'reset', key: a.key + 1 }))
        })
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isFallbackFullscreen])

  // Prevent background page scroll in fallback fullscreen mode
  useEffect(() => {
    if (!isFallbackFullscreen) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [isFallbackFullscreen])

  const enterFullscreen = useCallback(async () => {
    const el = containerRef.current
    if (!el) return
    if (el.requestFullscreen) {
      try {
        await el.requestFullscreen()
        return
      } catch {
        // Browser denied native fullscreen (e.g., restricted iframe) — use full-viewport fallback
      }
    }
    setIsFallbackFullscreen(true)
    requestAnimationFrame(() => {
      window.dispatchEvent(new Event('resize'))
      setAction((a) => ({ type: 'reset', key: a.key + 1 }))
    })
  }, [])

  const exitFullscreen = useCallback(async () => {
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen()
      } catch {
        // ignore
      }
    }
    setIsFallbackFullscreen(false)
    requestAnimationFrame(() => {
      window.dispatchEvent(new Event('resize'))
      setAction((a) => ({ type: 'reset', key: a.key + 1 }))
    })
  }, [])

  const toggleFullscreen = useCallback(() => {
    if (activeFullscreen) void exitFullscreen()
    else void enterFullscreen()
  }, [activeFullscreen, enterFullscreen, exitFullscreen])

  const animationMode = mapStatusToAnimation(collectionStatus, alarmActive)
  const isCollected = collectionStatus === 'COLLECTED_ON_TIME' || collectionStatus === 'COLLECTED_LATE'
  const tool =
    'grid size-10 place-items-center text-slate-600 transition-colors hover:bg-blue-50 hover:text-[#2563EB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2563EB]/40'

  const fallback = (
    <div className="grid h-full place-items-center p-8 text-center text-sm text-muted">
      Unable to initialize 3D WebGL view for {deviceId || 'this dispenser'}. Live telemetry remains active in the panels.
    </div>
  )

  return (
    <section
      ref={containerRef}
      key={`${patientId}:${deviceId || 'unassigned'}`}
      className={`flex flex-col overflow-hidden bg-white transition-all duration-200 ${
        activeFullscreen
          ? 'fixed inset-0 z-50 h-dvh w-screen rounded-none border-0'
          : `w-full rounded-xl border shadow-sm ${
              alarmActive ? 'border-red-400 ring-2 ring-red-200' : 'border-line'
            }`
      }`}
    >
      {/* Normal Mode Header */}
      {!activeFullscreen && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5 ${
            alarmActive ? 'border-red-200 bg-red-50' : 'border-line bg-white'
          }`}
        >
          <div className="min-w-0">
            <p className="truncate text-xs font-bold tracking-wider text-muted uppercase">
              Dedicated 3D Unit · {deviceId || 'No Device Assigned'}
            </p>
            <p className="truncate text-sm font-bold text-ink">{patientName}</p>
          </div>
          <div className="flex items-center gap-2">
            {alarmActive && (
              <span className="inline-flex animate-pulse items-center gap-1.5 rounded-full bg-red-600 px-2.5 py-1 text-xs font-bold text-white">
                <BellRing size={13} /> ALARM ACTIVE
              </span>
            )}
            <span className="rounded-md bg-blue-50 px-2 py-1 text-xs font-bold text-blue-800">{animationMode}</span>
            <button
              type="button"
              onClick={toggleFullscreen}
              title="View Full Screen"
              aria-label="View Full Screen"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50/70 px-2.5 text-xs font-bold text-[#2563EB] transition hover:bg-[#2563EB] hover:text-white"
            >
              <Maximize2 size={14} />
              <span className="hidden sm:inline">Full Screen</span>
            </button>
          </div>
        </div>
      )}

      {/* Main 3D Canvas Stage (preserved single WebGL renderer across normal & fullscreen) */}
      <div
        className={`relative w-full overflow-hidden ${
          activeFullscreen
            ? 'flex-1 bg-[radial-gradient(ellipse_at_center,#f8fbff_0%,#e8f0fa_65%,#dbe6f5_100%)]'
            : 'h-[460px] sm:h-[520px] lg:h-[540px] bg-gradient-to-b from-[#f1f6fe] to-[#e6eef9]'
        }`}
      >
        {/* Fullscreen Floating Top Bar */}
        {activeFullscreen && (
          <div className="pointer-events-none absolute top-4 right-4 left-4 z-20 flex flex-wrap items-center justify-between gap-2">
            <div className="pointer-events-auto flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white/92 px-4 py-2.5 shadow-lg backdrop-blur">
              <div className="min-w-0">
                <p className="truncate text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                  MediMate 3D Hardware · {deviceId || 'Unassigned'}
                </p>
                <p className="truncate text-sm font-extrabold text-[#14213d]">{patientName}</p>
              </div>
              <span
                className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                  alarmActive ? 'animate-pulse bg-red-600 text-white' : 'bg-blue-50 text-blue-800'
                }`}
              >
                {alarmActive ? 'ALARM ACTIVE' : animationMode}
              </span>
            </div>

            <button
              type="button"
              onClick={toggleFullscreen}
              title="Exit Full Screen (Esc)"
              aria-label="Exit Full Screen"
              className="pointer-events-auto inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200/90 bg-white/95 px-4 text-xs font-bold text-[#14213d] shadow-lg backdrop-blur transition hover:border-blue-300 hover:bg-[#2563EB] hover:text-white"
            >
              <Minimize2 size={15} />
              <span>Exit Full Screen</span>
              <kbd className="hidden rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 sm:inline">
                ESC
              </kbd>
            </button>
          </div>
        )}

        <div className="absolute inset-0">
          <ModelBoundary resetKey={`${patientId}:${deviceId || 'unassigned'}:${view}`} fallback={fallback}>
            <Canvas
              shadows
              aria-label={`Independent 3D MediMate hardware for ${patientName}`}
              orthographic
              camera={{ position: [4.2, 3.1, 6.8], zoom: 88, near: 0.1, far: 100 }}
              dpr={[1, 2]}
              resize={{ debounce: 50 }}
              gl={{ antialias: true, toneMapping: ACESFilmicToneMapping, toneMappingExposure: 1.06 }}
              fallback={fallback}
            >
              <ambientLight intensity={0.5} />
              <directionalLight position={[-4.5, 9, 7]} intensity={2.1} castShadow shadow-mapSize={[1024, 1024]} shadow-bias={-0.0004} />
              <directionalLight position={[6, 5, -6]} intensity={1.2} color="#dbeafe" />
              <StudioEnvironment intensity={0.78} />
              <Suspense
                fallback={
                  <Html center>
                    <span className="whitespace-nowrap rounded bg-white px-3 py-1.5 text-xs font-semibold shadow">
                      Loading 3D unit…
                    </span>
                  </Html>
                }
              >
                <DispenserModel
                  view={view}
                  selected={selected}
                  hidden={[]}
                  onSelect={setSelected}
                  labels={labels}
                  reduced={reduced}
                  animationMode={animationMode}
                  screenActive={collectionStatus === 'WAITING_FOR_COLLECTION' || collectionStatus === 'PENDING_COLLECTION' || alarmActive}
                  transparentShell={transparentShell}
                  explodedFactor={1}
                  sensorCollected={isCollected}
                  countdownSeconds={countdownSeconds}
                  overdueSeconds={overdueSeconds}
                  onPouchClick={onPouchClick}
                />
              </Suspense>
              <ContactShadows position={[0, -0.02, 0]} scale={10} opacity={0.32} blur={2.4} far={5} resolution={256} frames={reduced ? 1 : Infinity} />
              <CameraController view={view} action={action} reduced={reduced} spinning={spin} animationMode={animationMode} />
            </Canvas>
          </ModelBoundary>
        </div>

        {/* Right Floating Vertical Control Toolbar */}
        <div
          className={`absolute right-3 z-20 divide-y divide-line overflow-hidden rounded-xl border border-slate-200/90 bg-white/95 shadow-md backdrop-blur ${
            activeFullscreen ? 'top-1/2 -translate-y-1/2' : 'top-3'
          }`}
        >
          <button
            type="button"
            title={activeFullscreen ? 'Exit Full Screen (Esc)' : 'View Full Screen'}
            aria-label={activeFullscreen ? 'Exit Full Screen' : 'View Full Screen'}
            className={`${tool} ${activeFullscreen ? 'bg-blue-50 text-[#2563EB]' : ''}`}
            onClick={toggleFullscreen}
          >
            {activeFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
          <button type="button" title="Zoom In" aria-label="Zoom In" className={tool} onClick={() => setAction((a) => ({ type: 'in', key: a.key + 1 }))}>
            <Plus size={16} />
          </button>
          <button type="button" title="Zoom Out" aria-label="Zoom Out" className={tool} onClick={() => setAction((a) => ({ type: 'out', key: a.key + 1 }))}>
            <Minus size={16} />
          </button>
          <button type="button" title="Reset View" aria-label="Reset View" className={tool} onClick={() => setAction((a) => ({ type: 'reset', key: a.key + 1 }))}>
            <RotateCcw size={16} />
          </button>
          <button
            type="button"
            title="Rotate Model"
            aria-label="Rotate Model"
            aria-pressed={spin}
            className={`${tool} ${spin ? 'bg-blue-50 text-[#2563EB]' : ''}`}
            onClick={() => setSpin((v) => !v)}
          >
            <ScanLine size={16} />
          </button>
          <button
            type="button"
            title={labels ? 'Hide Component Labels' : 'Show Component Labels'}
            aria-label="Toggle component labels"
            aria-pressed={labels}
            className={`${tool} ${labels ? 'bg-blue-50 text-[#2563EB]' : ''}`}
            onClick={() => setLabels((v) => !v)}
          >
            {labels ? <Eye size={16} /> : <EyeOff size={16} />}
          </button>
          <button
            type="button"
            title="Transparent Enclosure"
            aria-label="Transparent enclosure"
            aria-pressed={transparentShell}
            className={`${tool} ${transparentShell ? 'bg-blue-50 text-[#2563EB]' : ''}`}
            onClick={() => setTransparentShell((v) => !v)}
          >
            <Layers size={16} />
          </button>
          <button
            type="button"
            title={muted ? 'Unmute Voice & Alarm Audio' : 'Mute Voice & Alarm Audio'}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            className={`${tool} ${muted ? 'text-slate-400' : 'text-[#2563EB]'}`}
            onClick={onToggleMute}
          >
            {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
        </div>

        {/* Fullscreen Bottom Floating View Dock */}
        {activeFullscreen ? (
          <div className="pointer-events-none absolute right-4 bottom-4 left-4 z-20 flex flex-col items-center gap-2">
            <div className="pointer-events-auto flex max-w-full items-center gap-1 overflow-x-auto rounded-2xl border border-slate-200/90 bg-white/95 p-1.5 shadow-lg backdrop-blur">
              {VIEW_BUTTONS.map((mode) => (
                <button
                  key={mode}
                  type="button"
                  title={`${mode} View`}
                  onClick={() => setView(mode)}
                  className={`min-h-9 shrink-0 whitespace-nowrap rounded-xl px-3 text-xs font-bold transition ${
                    view === mode
                      ? 'bg-[#2563EB] text-white shadow-xs'
                      : 'text-slate-600 hover:bg-blue-50 hover:text-[#2563EB]'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
            <div className="hidden items-center gap-2 rounded-full bg-white/85 px-3 py-1 text-[11px] font-medium text-slate-600 shadow-xs backdrop-blur sm:flex">
              <Mouse size={12} /> Drag to rotate · Scroll to zoom · Right-drag to pan · Press ESC to exit
            </div>
          </div>
        ) : (
          <div className="pointer-events-none absolute bottom-3 left-3 hidden items-center gap-2 rounded-md bg-white/90 px-2.5 py-1 text-xs font-medium text-slate-700 shadow-xs sm:flex">
            <Mouse size={13} /> Instance: {patientId} · Drag to rotate · Scroll to zoom · Click pouch to simulate removal
          </div>
        )}
      </div>

      {/* Normal Mode Camera Views Strip — single clean horizontal row */}
      {!activeFullscreen && (
        <div className="flex items-center justify-between gap-0.5 overflow-x-auto border-t border-line bg-white px-2 py-2">
          {VIEW_BUTTONS.map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setView(mode)}
              className={`min-h-8 shrink-0 whitespace-nowrap rounded-lg px-2 text-[11px] font-semibold transition ${
                view === mode ? 'bg-[#EFF6FF] text-[#2563EB] ring-1 ring-blue-200' : 'text-muted hover:bg-slate-100 hover:text-ink'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>
      )}
    </section>
  )
}

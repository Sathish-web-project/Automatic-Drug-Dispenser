import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { Html, RoundedBox } from '@react-three/drei'
import { CanvasTexture, Color, Group, MathUtils, Mesh, MeshStandardMaterial, SRGBColorSpace } from 'three'
import { MedicinePouch, PouchHolder, PouchSensor } from './dispenser/MedicinePouchAssembly'
import TouchscreenDisplay from './dispenser/TouchscreenDisplay'
import type { AnimationMode, DispenserModelProps, ScreenContent } from './dispenser/types'
import { formatISTTime } from './utils/istTime'

export type { AnimationMode, DispenserModelProps }

const WHITE_ABS = '#f3f5f8'
const LIGHT_GREY = '#cfd6e0'
const DARK_GREY = '#222b38'
const SILVER = '#b8c3d0'
const ORANGE_BTN = '#f97316'

const CONTAINER_ANGLES = [-0.92, -0.46, 0, 0.46, 0.92]
const PILL_PALETTES: Array<{ a: string; b: string; capsule: boolean }> = [
  { a: '#facc15', b: '#facc15', capsule: false },
  { a: '#dc2626', b: '#f8fafc', capsule: true },
  { a: '#2563eb', b: '#f8fafc', capsule: true },
  { a: '#f8fafc', b: '#e2e8f0', capsule: false },
  { a: '#eab308', b: '#fef08a', capsule: true },
]

function formatMMSS(sec: number) {
  const s = Math.max(0, Math.floor(sec))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

export default function DispenserModel({
  view,
  selected,
  hidden,
  onSelect,
  labels,
  reduced,
  names,
  animationMode,
  screenActive,
  transparentShell = false,
  explodedFactor = 1,
  sensorCollected = false,
  countdownSeconds = 299,
  overdueSeconds = 15,
  onScreenClick,
  onPouchClick,
}: DispenserModelProps) {
  const rootRef = useRef<Group>(null)
  const carouselRef = useRef<Group>(null)
  const gateRef = useRef<Mesh>(null)
  const pouchRef = useRef<Group>(null)
  const pillRef = useRef<Group>(null)
  const ledMatRef = useRef<MeshStandardMaterial>(null)

  const modeStartRef = useRef(0)
  const prevModeRef = useRef<AnimationMode>(animationMode)
  const explodeProgress = useRef(0)
  const lastExplodeSync = useRef(0)
  const [explodeRender, setExplodeRender] = useState(0)

  const [pouchVisible, setPouchVisible] = useState(false)
  const [pouchCapsules, setPouchCapsules] = useState(0)
  const [sensorColor, setSensorColor] = useState('#10b981')
  const [introHighlight, setIntroHighlight] = useState<string>('')
  const screenContentRef = useRef<ScreenContent>({ mode: 'idle', timeText: '9:30 AM' })

  const isExploded = view === 'Exploded' || animationMode === 'Exploded Assembly'
  const isInternal = view === 'Internal' || animationMode === 'Internal Mechanism'

  const select = (id: string) => (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    onSelect(id)
  }

  const matProps = (id: string, baseColor: string, roughness = 0.38, metalness = 0.06, forceHighlight = false) => {
    const active = selected === id || forceHighlight
    const isShell = id === 'HW-015' && (transparentShell || animationMode === 'Internal Mechanism')
    return {
      color: active ? new Color(baseColor).lerp(new Color('#3b82f6'), 0.45) : baseColor,
      roughness: isShell ? 0.12 : roughness,
      metalness,
      transparent: isShell,
      opacity: isShell ? 0.18 : 1,
      depthWrite: !isShell,
      emissive: active ? '#1d4ed8' : '#000000',
      emissiveIntensity: active ? 0.28 : 0,
    }
  }

  const { ledTex, ledCanvas, ledCtx } = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 16
    const ctx = canvas.getContext('2d')!
    const tex = new CanvasTexture(canvas)
    tex.colorSpace = SRGBColorSpace
    return { ledTex: tex, ledCanvas: canvas, ledCtx: ctx }
  }, [])

  useEffect(() => () => ledTex.dispose(), [ledTex])

  useFrame((state, dt) => {
    const now = state.clock.elapsedTime
    if (prevModeRef.current !== animationMode) {
      prevModeRef.current = animationMode
      modeStartRef.current = now
    }
    const elapsed = now - modeStartRef.current

    // Smooth Exploded progress (syncs quantized React value so all JSX ex(...) positions always update cleanly)
    const targetExplode = isExploded ? explodedFactor : 0
    if (reduced) {
      explodeProgress.current = targetExplode
    } else {
      explodeProgress.current = MathUtils.lerp(explodeProgress.current, targetExplode, 1 - Math.exp(-dt * 8))
      if (Math.abs(explodeProgress.current - targetExplode) < 0.004) {
        explodeProgress.current = targetExplode
      }
    }
    if (
      Math.abs(explodeProgress.current - lastExplodeSync.current) > 0.004 ||
      (explodeProgress.current === targetExplode && lastExplodeSync.current !== targetExplode)
    ) {
      lastExplodeSync.current = explodeProgress.current
      setExplodeRender(explodeProgress.current)
    }

    // Root rotation (Product Introduction & Hardware Showcase)
    if (rootRef.current) {
      if (animationMode === 'Product Introduction' && !reduced) {
        if (elapsed < 3.5) {
          rootRef.current.rotation.y = (elapsed / 3.5) * Math.PI * 0.45
        } else {
          rootRef.current.rotation.y = MathUtils.lerp(rootRef.current.rotation.y, 0, 1 - Math.exp(-dt * 3))
        }
      } else if (animationMode === 'Hardware Showcase' && !reduced) {
        rootRef.current.rotation.y = Math.sin(elapsed * 0.45) * 0.55
      } else {
        rootRef.current.rotation.y = MathUtils.lerp(rootRef.current.rotation.y, 0, reduced ? 1 : 1 - Math.exp(-dt * 5))
      }
    }

    // Determine exact mode behavior
    let nextPouchVisible = false
    let nextPouchCapsules = 0
    let nextSensorColor = '#10b981'
    let nextIntro = ''
    const istNow = `${formatISTTime(Date.now())} IST`
    let nextScreen: ScreenContent = {
      mode: 'idle',
      timeText: istNow,
      highlightReminder: screenActive,
    }

    // Default capsule / carousel / gate states
    let carouselAngle = 0
    let gateOpen = 0
    let showFallingPill = false
    let pillY = 1.48
    let pillZ = 0.65

    if (animationMode === 'Product Introduction') {
      nextPouchVisible = true
      nextPouchCapsules = 2
      if (elapsed < 3) nextIntro = 'Smart Automatic Dispenser'
      else if (elapsed < 5.5) nextIntro = 'Interactive Medical Touchscreen'
      else if (elapsed < 8) nextIntro = '5-Slot Rotary Medicine Carousel'
      else if (elapsed < 10.5) nextIntro = 'Hanging Pouch Collection System'
      else nextIntro = 'RGB Status LED & Audio Alert'
    } else if (animationMode === 'Medicine Dispensing') {
      // STRICT: Capsules only, NO pouch!
      nextPouchVisible = false
      const cyc = (elapsed * 0.35) % 1
      if (cyc < 0.25) {
        carouselAngle = MathUtils.lerp(0, 0.32, cyc / 0.25)
      } else if (cyc < 0.72) {
        carouselAngle = 0.32
        gateOpen = 0.24
        showFallingPill = true
        const drop = (cyc - 0.25) / 0.47
        pillY = MathUtils.lerp(1.52, 0.85, drop * drop)
        pillZ = MathUtils.lerp(0.55, 0.94, drop)
      } else {
        carouselAngle = MathUtils.lerp(0.32, 0, (cyc - 0.72) / 0.28)
      }
    } else if (animationMode === 'Pouch Positioning') {
      // STRICT: Empty pouch only, NO capsules!
      nextPouchVisible = true
      nextPouchCapsules = 0
      nextScreen = { ...nextScreen, mode: 'positioned' }
      if (pouchRef.current) {
        const move = MathUtils.clamp(elapsed / 2.2, 0, 1)
        const ease = 1 - Math.pow(1 - move, 3)
        pouchRef.current.position.set(0, MathUtils.lerp(0.35, 0.8, ease), MathUtils.lerp(1.45, 1.06, ease))
      }
    } else if (animationMode === 'Medicine Inside Pouch') {
      // STRICT: Filled pouch stationary, NO dispensing, NO removal!
      nextPouchVisible = true
      nextPouchCapsules = 3
      nextScreen = { ...nextScreen, mode: 'ready', countdownText: formatMMSS(countdownSeconds) }
      if (pouchRef.current) pouchRef.current.position.set(0, 0.8, 1.06)
    } else if (animationMode === 'Pouch Hanging') {
      // STEP 1 (0..2s): Empty pouch onto holder
      // STEP 2 (2..5.5s): Capsules drop from outlet into same pouch
      // STEP 3+ (5.5s+): Filled pouch hangs stationary waiting for patient
      nextPouchVisible = true
      if (elapsed < 2.0) {
        nextPouchCapsules = 0
        nextIntro = 'Step 1: Empty Pouch Positioned'
        if (pouchRef.current) {
          const ease = 1 - Math.pow(1 - elapsed / 2.0, 3)
          pouchRef.current.position.set(0, MathUtils.lerp(0.4, 0.8, ease), MathUtils.lerp(1.4, 1.06, ease))
        }
      } else if (elapsed < 5.5) {
        if (pouchRef.current) pouchRef.current.position.set(0, 0.8, 1.06)
        nextIntro = 'Step 2: Dispensing Capsules into Pouch'
        carouselAngle = 0.22
        gateOpen = 0.22
        const local = elapsed - 2.0
        const capIdx = local < 1.75 ? 0 : 1
        const sub = (local % 1.75) / 1.75
        showFallingPill = sub < 0.85
        pillY = MathUtils.lerp(1.46, 0.78, Math.min(1, sub / 0.85))
        pillZ = MathUtils.lerp(0.68, 1.04, Math.min(1, sub / 0.85))
        nextPouchCapsules = capIdx + (sub > 0.82 ? 1 : 0)
      } else {
        if (pouchRef.current) pouchRef.current.position.set(0, 0.8, 1.06)
        nextPouchCapsules = 2
        nextIntro = 'Step 3: Ready — Waiting for Collection'
        nextScreen = { ...nextScreen, mode: 'ready', countdownText: formatMMSS(countdownSeconds) }
      }
    } else if (animationMode === 'Collection Countdown') {
      nextPouchVisible = true
      nextPouchCapsules = 2
      if (pouchRef.current) pouchRef.current.position.set(0, 0.8, 1.06)
      nextScreen = { mode: 'countdown', timeText: '9:30 AM', countdownText: formatMMSS(countdownSeconds) }
    } else if (animationMode === 'Patient Collection') {
      nextPouchCapsules = 2
      if (elapsed < 1.6) {
        nextPouchVisible = true
        nextSensorColor = '#3b82f6'
        if (pouchRef.current) pouchRef.current.position.set(0, 0.8, 1.06)
        nextScreen = { ...nextScreen, mode: 'ready', countdownText: formatMMSS(countdownSeconds) }
      } else if (elapsed < 3.6) {
        nextPouchVisible = true
        nextSensorColor = '#22c55e'
        const pull = (elapsed - 1.6) / 2.0
        if (pouchRef.current) {
          pouchRef.current.position.set(0, 0.8 + pull * 0.08, 1.06 + pull * 0.85)
        }
        nextScreen = { mode: 'thankyou', timeText: '9:30 AM' }
      } else {
        nextPouchVisible = false
        nextSensorColor = '#22c55e'
        nextScreen = { mode: 'thankyou', timeText: '9:30 AM' }
      }
    } else if (animationMode === 'Collection Confirmed') {
      nextPouchVisible = false
      nextSensorColor = '#22c55e'
      nextScreen = { mode: 'confirmed', timeText: '9:30 AM' }
    } else if (animationMode === 'Collection Overdue') {
      nextPouchVisible = true
      nextPouchCapsules = 2
      nextSensorColor = '#ef4444'
      if (pouchRef.current) pouchRef.current.position.set(0, 0.8, 1.06)
      nextScreen = { mode: 'overdue', timeText: '9:30 AM', overdueText: formatMMSS(overdueSeconds) }
    } else if (animationMode === 'Continuous Emergency Alarm') {
      if (sensorCollected) {
        nextPouchVisible = false
        nextSensorColor = '#22c55e'
        nextScreen = { mode: 'confirmed', timeText: '9:30 AM' }
      } else {
        nextPouchVisible = true
        nextPouchCapsules = 2
        nextSensorColor = Math.sin(now * 8) > 0 ? '#ef4444' : '#7f1d1d'
        if (pouchRef.current) pouchRef.current.position.set(0, 0.8, 1.06)
        nextScreen = { mode: 'alarm', timeText: '9:30 AM', overdueText: formatMMSS(overdueSeconds) }
      }
    } else if (animationMode === 'Internal Mechanism') {
      nextPouchVisible = true
      nextPouchCapsules = 2
      const cyc = (elapsed * 0.35) % 1
      carouselAngle = Math.sin(elapsed * 0.7) * 0.35
      showFallingPill = cyc > 0.25 && cyc < 0.75
      const drop = (cyc - 0.25) / 0.5
      pillY = MathUtils.lerp(1.48, 0.82, drop)
      pillZ = MathUtils.lerp(0.6, 1.02, drop)
    } else if (animationMode === 'Hardware Showcase' || animationMode === 'Exploded Assembly') {
      nextPouchVisible = true
      nextPouchCapsules = 2
      if (pouchRef.current) pouchRef.current.position.set(0, 0.8, 1.06)
    }

    if (carouselRef.current) {
      carouselRef.current.rotation.y = MathUtils.lerp(carouselRef.current.rotation.y, carouselAngle, dt * 5)
    }
    if (gateRef.current) {
      gateRef.current.position.x = MathUtils.lerp(gateRef.current.position.x, gateOpen, dt * 8)
    }
    if (pillRef.current) {
      pillRef.current.visible = showFallingPill && !reduced
      pillRef.current.position.set(0, pillY, pillZ)
      pillRef.current.rotation.set(now * 4, now * 3, 0)
    }

    // Update LED strip
    const isEmergency =
      animationMode === 'Collection Overdue' ||
      (animationMode === 'Continuous Emergency Alarm' && !sensorCollected)
    const isSuccess =
      animationMode === 'Patient Collection' ||
      animationMode === 'Collection Confirmed' ||
      (animationMode === 'Continuous Emergency Alarm' && sensorCollected)
    const shift = (now * 0.18) % 1
    const grad = ledCtx.createLinearGradient(0, 0, ledCanvas.width, 0)
    const stops = isEmergency
      ? ['#dc2626', '#ef4444', '#991b1b', '#dc2626']
      : isSuccess
        ? ['#16a34a', '#22c55e', '#10b981', '#16a34a']
        : ['#3b82f6', '#06b6d4', '#10b981', '#8b5cf6', '#3b82f6']
    stops.forEach((c, idx) => grad.addColorStop(((idx / (stops.length - 1)) + shift) % 1, c))
    ledCtx.fillStyle = grad
    ledCtx.fillRect(0, 0, ledCanvas.width, ledCanvas.height)
    ledTex.needsUpdate = true
    if (ledMatRef.current) {
      ledMatRef.current.emissiveIntensity = isEmergency ? 1.6 + Math.sin(now * 11) * 0.9 : 1.2
    }

    // Sync refs & state only when changed
    if (nextPouchVisible !== pouchVisible) setPouchVisible(nextPouchVisible)
    if (nextPouchCapsules !== pouchCapsules) setPouchCapsules(nextPouchCapsules)
    if (nextSensorColor !== sensorColor) setSensorColor(nextSensorColor)
    if (nextIntro !== introHighlight) setIntroHighlight(nextIntro)
    screenContentRef.current = nextScreen
  })

  const show = (id: string) => !hidden.includes(id)
  const ep = explodeRender
  const ex = (x: number, y: number, z: number): [number, number, number] => [x * ep, y * ep, z * ep]
  const showLabels = labels && (isExploded || isInternal)
  const partLabel = (id: string, fallback: string, pos: [number, number, number]) =>
    showLabels ? (
      <Html position={pos} center zIndexRange={[5, 1]} style={{ pointerEvents: 'none' }}>
        <span
          className={`whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] font-semibold shadow-sm ${
            selected === id ? 'border-blue-600 bg-blue-600 text-white' : 'border-blue-200 bg-white/95 text-blue-900'
          }`}
        >
          {names?.[id] ?? fallback}
        </span>
      </Html>
    ) : null

  return (
    <group ref={rootRef} position={[0, 0, 0]}>
      {/* Intro / Workflow Floating Callout */}
      {introHighlight && (
        <Html position={[0, 4.15, 0.2]} center zIndexRange={[6, 1]} style={{ pointerEvents: 'none' }}>
          <span className="whitespace-nowrap rounded-full border border-blue-200 bg-white/95 px-3 py-1 text-xs font-bold text-blue-800 shadow-sm">
            {introHighlight}
          </span>
        </Html>
      )}

      {/* OUTER ENCLOSURE (HW-015) */}
      {show('HW-015') && view !== 'Internal' && (
        <group position={ex(0, 0, -0.45)}>
          <RoundedBox position={[0, 0.36, -0.05]} args={[2.56, 0.64, 2.08]} radius={0.22} smoothness={4} castShadow receiveShadow onClick={select('HW-015')}>
            <meshPhysicalMaterial {...matProps('HW-015', WHITE_ABS, 0.32, 0.04)} clearcoat={0.28} clearcoatRoughness={0.35} />
          </RoundedBox>
          <mesh position={[0, 0.69, -0.05]}>
            <boxGeometry args={[2.52, 0.015, 2.02]} />
            <meshStandardMaterial color="#cbd5e1" roughness={0.6} />
          </mesh>
          <RoundedBox position={[0, 3.38, -0.08]} args={[2.56, 0.86, 2.04]} radius={0.26} smoothness={4} castShadow receiveShadow onClick={select('HW-015')}>
            <meshPhysicalMaterial {...matProps('HW-015', WHITE_ABS, 0.34, 0.04)} clearcoat={0.25} />
          </RoundedBox>
          <RoundedBox position={[0, 1.92, -0.92]} args={[2.54, 2.65, 0.38]} radius={0.18} smoothness={4} castShadow receiveShadow onClick={select('HW-015')}>
            <meshPhysicalMaterial {...matProps('HW-015', WHITE_ABS, 0.36, 0.04)} />
          </RoundedBox>
          <RoundedBox position={[-1.16, 1.92, -0.14]} args={[0.24, 2.45, 1.82]} radius={0.1} smoothness={3} castShadow receiveShadow onClick={select('HW-015')}>
            <meshPhysicalMaterial {...matProps('HW-015', WHITE_ABS, 0.36, 0.04)} />
          </RoundedBox>
          <RoundedBox position={[1.16, 1.92, -0.14]} args={[0.24, 2.45, 1.82]} radius={0.1} smoothness={3} castShadow receiveShadow onClick={select('HW-015')}>
            <meshPhysicalMaterial {...matProps('HW-015', WHITE_ABS, 0.36, 0.04)} />
          </RoundedBox>

          {/* Rubber feet */}
          {([-0.92, 0.92] as const).flatMap((x) =>
            ([-0.78, 0.72] as const).map((z) => (
              <mesh key={`${x}-${z}`} position={[x, 0.04, z]} castShadow>
                <cylinderGeometry args={[0.13, 0.14, 0.08, 24]} />
                <meshStandardMaterial color={DARK_GREY} roughness={0.85} />
              </mesh>
            ))
          )}
          {/* Rear vents & power connector */}
          {Array.from({ length: 5 }, (_, i) => (
            <mesh key={i} position={[0, 3.22 - i * 0.075, -1.115]}>
              <boxGeometry args={[0.76, 0.028, 0.02]} />
              <meshStandardMaterial color={DARK_GREY} roughness={0.7} />
            </mesh>
          ))}
          <RoundedBox position={[0, 1.15, -1.11]} args={[1.38, 0.72, 0.02]} radius={0.04} smoothness={2}>
            <meshStandardMaterial color="#e5eaf0" roughness={0.45} />
          </RoundedBox>
          <group position={[0, 0.34, -1.09]}>
            <RoundedBox args={[0.34, 0.22, 0.04]} radius={0.03} smoothness={2}>
              <meshStandardMaterial color={DARK_GREY} roughness={0.6} />
            </RoundedBox>
          </group>
        </group>
      )}

      {/* DIGITAL TOUCHSCREEN (HW-004) */}
      {show('HW-004') && (
        <TouchscreenDisplay
          position={[ex(-0.15, 0.35, 0.9)[0] - 0.16, 3.4 + ex(0, 0.35, 0)[1], 0.95 + ex(0, 0, 0.9)[2]]}
          contentRef={screenContentRef}
          emissiveIntensity={animationMode === 'Continuous Emergency Alarm' && !sensorCollected ? 1.0 : 0.8}
          onClick={(e) => {
            select('HW-004')(e)
            onScreenClick?.()
          }}
        >
          {partLabel('HW-004', 'TFT LCD Display', [0, 0.48, 0])}
        </TouchscreenDisplay>
      )}

      {/* RGB LED STATUS STRIP */}
      {show('HW-004') && (
        <mesh position={[-0.16, 2.98 + ex(0, 0.25, 0)[1], 0.96 + ex(0, 0, 0.85)[2]]}>
          <boxGeometry args={[1.52, 0.042, 0.04]} />
          <meshStandardMaterial ref={ledMatRef} map={ledTex} emissiveMap={ledTex} emissive="#ffffff" emissiveIntensity={1.25} roughness={0.2} />
        </mesh>
      )}

      {/* SPEAKER GRILLE & WIRELESS INDICATOR (HW-006) */}
      {show('HW-006') && (
        <group position={[0.88 + ex(0.6, 0.3, 0.6)[0], 3.42, 0.95 + ex(0, 0, 0.6)[2]]} onClick={select('HW-006')}>
          {[
            [0, 0], [0.06, 0], [-0.06, 0], [0, 0.06], [0, -0.06],
            [0.045, 0.045], [-0.045, 0.045], [0.045, -0.045], [-0.045, -0.045],
          ].map(([dx, dy], i) => (
            <mesh key={i} position={[dx, dy + 0.1, 0]}>
              <circleGeometry args={[0.014, 12]} />
              <meshStandardMaterial color={DARK_GREY} />
            </mesh>
          ))}
          <mesh position={[0, -0.14, 0]}>
            <circleGeometry args={[0.018, 12]} />
            <meshStandardMaterial color={DARK_GREY} />
          </mesh>
          {([-1, 1] as const).map((side) => (
            <mesh key={side} position={[side * 0.055, -0.14, 0]}>
              <ringGeometry args={[0.032, 0.042, 16, 1, side > 0 ? -0.8 : Math.PI - 0.8, 1.6]} />
              <meshStandardMaterial color={DARK_GREY} />
            </mesh>
          ))}
          {partLabel('HW-006', 'Buzzer & Speaker', [0, 0.3, 0])}
        </group>
      )}

      {/* TRANSPARENT FRONT COMPARTMENT DOOR & HINGES (HW-016) */}
      {show('HW-016') && !isInternal && (
        <group position={ex(-0.95, 0.1, 0.85)}>
          <RoundedBox position={[0, 1.92, 0.92]} args={[2.18, 1.84, 0.05]} radius={0.14} smoothness={3} onClick={select('HW-016')}>
            <meshPhysicalMaterial color="#eef6ff" transparent opacity={0.24} roughness={0.05} clearcoat={1} ior={1.49} reflectivity={0.95} depthWrite={false} />
          </RoundedBox>
          {([1.42, 2.42] as const).map((hy, i) => (
            <mesh key={i} position={[-1.08, hy, 0.92]} castShadow>
              <cylinderGeometry args={[0.055, 0.055, 0.22, 20]} />
              <meshStandardMaterial color={SILVER} metalness={0.65} roughness={0.25} />
            </mesh>
          ))}
          {partLabel('HW-016', 'Transparent Front Door', [-0.6, 2.95, 0.95])}
        </group>
      )}

      {/* CENTRAL ROTATING MECHANISM & 5 MEDICINE CONTAINERS */}
      <group ref={carouselRef} position={[0, 1.24 + ex(0, 0.45, 0.75)[1], 0.05 + ex(0, 0, 0.75)[2]]}>
        {show('HW-019') && (
          <group>
            <mesh position={[0, 0.82, 0]} castShadow onClick={select('HW-019')}>
              <cylinderGeometry args={[0.12, 0.12, 1.64, 32]} />
              <meshStandardMaterial {...matProps('HW-019', LIGHT_GREY, 0.3, 0.15)} />
            </mesh>
            {partLabel('HW-019', 'Central Rotating Shaft', [0, 1.45, 0])}
          </group>
        )}
        {show('HW-017') && (
          <group>
            <mesh position={[0, 0, 0]} receiveShadow castShadow onClick={select('HW-017')}>
              <cylinderGeometry args={[0.96, 0.98, 0.12, 48]} />
              <meshStandardMaterial {...matProps('HW-017', WHITE_ABS, 0.35, 0.08)} />
            </mesh>
            {partLabel('HW-017', 'Rotating Medicine Carousel', [0.85, 0.15, 0.5])}
          </group>
        )}
        {show('HW-018') &&
          CONTAINER_ANGLES.map((angle, idx) => {
            const r = 0.66
            const cx = Math.sin(angle) * r
            const cz = Math.cos(angle) * r
            const palette = PILL_PALETTES[idx]
            const highlightSlot = animationMode === 'Medicine Dispensing' && idx === 2
            return (
              <group key={idx} position={[cx, 0.36, cz]} rotation={[0, angle, 0]} onClick={select('HW-018')}>
                <RoundedBox args={[0.32, 0.56, 0.32]} radius={0.05} smoothness={3}>
                  <meshPhysicalMaterial
                    color={highlightSlot ? '#93c5fd' : '#eef6ff'}
                    transparent
                    opacity={highlightSlot ? 0.55 : 0.34}
                    roughness={0.12}
                    depthWrite={false}
                  />
                </RoundedBox>
                <RoundedBox position={[0, 0.31, 0]} args={[0.34, 0.09, 0.34]} radius={0.03} smoothness={2} castShadow>
                  <meshStandardMaterial {...matProps('HW-018', WHITE_ABS, 0.32, 0.05, highlightSlot)} />
                </RoundedBox>
                {Array.from({ length: 8 }, (_, pIdx) => {
                  const px = ((pIdx % 2) - 0.5) * 0.11
                  const py = -0.18 + Math.floor(pIdx / 2) * 0.09
                  const pz = (((pIdx + idx) % 2) - 0.5) * 0.09
                  return palette.capsule ? (
                    <group key={pIdx} position={[px, py, pz]} rotation={[0.4 * pIdx, 0.6 * idx, 0.8]}>
                      <mesh position={[0, 0.018, 0]}>
                        <capsuleGeometry args={[0.032, 0.024, 8, 14]} />
                        <meshPhysicalMaterial color={palette.a} roughness={0.16} clearcoat={0.85} />
                      </mesh>
                      <mesh position={[0, -0.018, 0]}>
                        <capsuleGeometry args={[0.031, 0.024, 8, 14]} />
                        <meshPhysicalMaterial color={palette.b} roughness={0.16} clearcoat={0.85} />
                      </mesh>
                    </group>
                  ) : (
                    <mesh key={pIdx} position={[px, py, pz]} rotation={[Math.PI / 2, 0.3 * pIdx, 0]}>
                      <cylinderGeometry args={[0.042, 0.042, 0.028, 16]} />
                      <meshStandardMaterial color={palette.a} roughness={0.3} />
                    </mesh>
                  )
                })}
              </group>
            )
          })}
      </group>

      {/* ANIMATED DISPENSING CAPSULE */}
      <group ref={pillRef} visible={false}>
        <mesh position={[0, 0.018, 0]} castShadow>
          <capsuleGeometry args={[0.034, 0.025, 8, 14]} />
          <meshPhysicalMaterial color="#2563eb" roughness={0.15} clearcoat={0.85} />
        </mesh>
        <mesh position={[0, -0.018, 0]} castShadow>
          <capsuleGeometry args={[0.033, 0.025, 8, 14]} />
          <meshPhysicalMaterial color="#f8fafc" roughness={0.15} clearcoat={0.85} />
        </mesh>
      </group>

      {/* POUCH HOLDER, DISPENSING OUTLET, IR SENSOR & HANGING POUCH */}
      <group position={[-0.08 + ex(0, -0.1, 0.85)[0], ex(0, -0.1, 0.85)[1], ex(0, -0.1, 0.85)[2]]}>
        <PouchHolder highlight={animationMode === 'Pouch Positioning' || animationMode === 'Pouch Hanging'} />
        <PouchSensor
          statusColor={sensorColor}
          highlight={animationMode === 'Patient Collection' || animationMode === 'Internal Mechanism'}
        />
        <MedicinePouch
          ref={pouchRef}
          visible={pouchVisible}
          capsuleCount={pouchCapsules}
          highlight={animationMode === 'Medicine Inside Pouch' || animationMode === 'Pouch Hanging'}
          onClick={onPouchClick}
        />
        {partLabel('HW-022', 'Hanging Pouch & Holder', [0.35, 0.88, 1.1])}
      </group>

      {/* LOWER COLLECTION BASE (HW-022) */}
      {show('HW-022') && (
        <group position={[-0.08, 0.36 + ex(0, -0.25, 0.9)[1], 0.98 + ex(0, 0, 0.9)[2]]} onClick={select('HW-022')}>
          <RoundedBox args={[1.08, 0.24, 0.44]} radius={0.06} smoothness={3} castShadow receiveShadow>
            <meshStandardMaterial {...matProps('HW-022', LIGHT_GREY, 0.35, 0.1)} />
          </RoundedBox>
          <mesh position={[0, 0.08, 0.04]}>
            <boxGeometry args={[0.88, 0.1, 0.28]} />
            <meshStandardMaterial color={DARK_GREY} roughness={0.7} />
          </mesh>
        </group>
      )}

      {/* INTERNAL ELECTRONICS & MECHANICAL COMPONENTS */}
      {show('HW-013') && (
        <group position={[0, 0.52 + ex(0, -0.2, 0.4)[1], -0.15 + ex(0, 0, 0.4)[2]]} onClick={select('HW-013')}>
          <RoundedBox args={[1.42, 0.05, 0.82]} radius={0.02} smoothness={2} castShadow>
            <meshStandardMaterial {...matProps('HW-013', '#1b827c', 0.4, 0.15)} />
          </RoundedBox>
        </group>
      )}
      {show('HW-001') && (
        <group position={[0.52 + ex(1.2, 0, 0.5)[0], 0.62, 0.18 + ex(0, 0, 0.5)[2]]} onClick={select('HW-001')}>
          <RoundedBox args={[0.48, 0.045, 0.52]} radius={0.015} smoothness={2}>
            <meshStandardMaterial {...matProps('HW-001', '#2563eb', 0.35, 0.2)} />
          </RoundedBox>
          <mesh position={[0, 0.04, -0.08]}>
            <boxGeometry args={[0.24, 0.04, 0.22]} />
            <meshStandardMaterial color={SILVER} metalness={0.7} roughness={0.25} />
          </mesh>
          {partLabel('HW-001', 'ESP32 Board', [0, 0.22, 0])}
        </group>
      )}
      {show('HW-003') && (
        <group position={[-0.55 + ex(-1.1, 0, 0.4)[0], 0.62, 0.14 + ex(0, 0, 0.4)[2]]} onClick={select('HW-003')}>
          <RoundedBox args={[0.42, 0.045, 0.42]} radius={0.015} smoothness={2}>
            <meshStandardMaterial {...matProps('HW-003', '#4f46e5', 0.35, 0.2)} />
          </RoundedBox>
          <mesh position={[0, 0.045, 0]}>
            <boxGeometry args={[0.16, 0.05, 0.16]} />
            <meshStandardMaterial color={DARK_GREY} />
          </mesh>
          {partLabel('HW-003', 'Motor Driver', [0, 0.22, 0])}
        </group>
      )}
      {show('HW-002') && (
        <group position={[0, 0.88 + ex(-1.2, 0.1, 0)[1], 0.05]} onClick={select('HW-002')}>
          <RoundedBox args={[0.56, 0.38, 0.56]} radius={0.04} smoothness={2} castShadow>
            <meshStandardMaterial {...matProps('HW-002', DARK_GREY, 0.4, 0.35)} />
          </RoundedBox>
          <mesh position={[0, 0.23, 0]}>
            <cylinderGeometry args={[0.08, 0.08, 0.14, 20]} />
            <meshStandardMaterial color={SILVER} metalness={0.75} roughness={0.25} />
          </mesh>
          {partLabel('HW-002', 'Stepper Motor', [0, 0.34, 0.25])}
        </group>
      )}
      {show('HW-023') && (
        <group position={[0, 0.66, 0.05]} onClick={select('HW-023')}>
          <RoundedBox args={[0.76, 0.07, 0.72]} radius={0.02} smoothness={2}>
            <meshStandardMaterial {...matProps('HW-023', SILVER, 0.35, 0.4)} />
          </RoundedBox>
        </group>
      )}
      {show('HW-007') && (
        <group position={[0.48 + ex(0.9, 0, -0.6)[0], 0.58, -0.58 + ex(0, 0, -0.6)[2]]} onClick={select('HW-007')}>
          <RoundedBox args={[0.62, 0.28, 0.48]} radius={0.03} smoothness={2}>
            <meshStandardMaterial {...matProps('HW-007', SILVER, 0.35, 0.55)} />
          </RoundedBox>
        </group>
      )}
      {show('HW-012') && (
        <group position={[-0.48 + ex(-0.9, 0, -0.6)[0], 0.56, -0.58 + ex(0, 0, -0.6)[2]]} onClick={select('HW-012')}>
          <RoundedBox args={[0.58, 0.24, 0.44]} radius={0.03} smoothness={2}>
            <meshStandardMaterial {...matProps('HW-012', '#334155', 0.45, 0.2)} />
          </RoundedBox>
        </group>
      )}
      {show('HW-008') && (
        <mesh position={[-0.45, 0.64, -0.25]} onClick={select('HW-008')}>
          <boxGeometry args={[0.26, 0.04, 0.22]} />
          <meshStandardMaterial {...matProps('HW-008', '#15803d', 0.4, 0.15)} />
        </mesh>
      )}
      {show('HW-005') && (
        <mesh position={[0.35, 0.96, 0.62]} onClick={select('HW-005')}>
          <boxGeometry args={[0.16, 0.1, 0.16]} />
          <meshStandardMaterial {...matProps('HW-005', '#0f766e', 0.35, 0.2)} />
        </mesh>
      )}
      {show('HW-009') && (
        <mesh position={[0.48, 0.84, 0.42]} onClick={select('HW-009')}>
          <boxGeometry args={[0.28, 0.22, 0.24]} />
          <meshStandardMaterial {...matProps('HW-009', '#1d4ed8', 0.35, 0.2)} />
        </mesh>
      )}
      {show('HW-010') && (
        <mesh position={[-0.78, 1.18, 0.15]} onClick={select('HW-010')}>
          <boxGeometry args={[0.14, 0.1, 0.18]} />
          <meshStandardMaterial {...matProps('HW-010', DARK_GREY, 0.5, 0.2)} />
        </mesh>
      )}
      {show('HW-011') && (
        <mesh position={[-0.08, 0.22, 0.86]} onClick={select('HW-011')}>
          <boxGeometry args={[0.46, 0.06, 0.18]} />
          <meshStandardMaterial {...matProps('HW-011', SILVER, 0.35, 0.5)} />
        </mesh>
      )}
      {show('HW-021') && (
        <mesh ref={gateRef} position={[0, 1.08, 0.56]} onClick={select('HW-021')}>
          <boxGeometry args={[0.48, 0.08, 0.36]} />
          <meshStandardMaterial {...matProps('HW-021', SILVER, 0.3, 0.3)} />
        </mesh>
      )}
      {show('HW-020') &&
        ([1.18, 2.74] as const).map((by, i) => (
          <mesh key={i} position={[0, by, 0.05]} onClick={select('HW-020')}>
            <cylinderGeometry args={[0.18, 0.18, 0.08, 24]} />
            <meshStandardMaterial {...matProps('HW-020', SILVER, 0.2, 0.8)} />
          </mesh>
        ))}
      {show('HW-014') &&
        (['#ef4444', '#f59e0b', '#3b82f6', DARK_GREY] as const).map((wc, i) => (
          <mesh key={i} position={[0.72 + i * 0.04, 0.65, -0.22]} onClick={select('HW-014')}>
            <boxGeometry args={[0.025, 0.025, 0.52]} />
            <meshStandardMaterial {...matProps('HW-014', wc, 0.5, 0.1)} />
          </mesh>
        ))}

      {/* ORANGE PHYSICAL CONTROL BUTTON */}
      <group position={[0.86, 0.36, 0.99]}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.105, 0.105, 0.03, 24]} />
          <meshStandardMaterial color={LIGHT_GREY} roughness={0.4} />
        </mesh>
        <mesh position={[0, 0, 0.018]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.078, 0.078, 0.035, 24]} />
          <meshStandardMaterial color={ORANGE_BTN} roughness={0.18} metalness={0.05} />
        </mesh>
      </group>
    </group>
  )
}

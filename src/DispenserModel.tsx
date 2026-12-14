import { useEffect, useMemo, useRef } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { Html, RoundedBox } from '@react-three/drei'
import {
  CanvasTexture,
  Color,
  Group,
  LinearFilter,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  SRGBColorSpace,
  Vector3,
} from 'three'
import { initialParts, type View } from './hardware'

export type AnimationMode =
  | 'Idle'
  | 'Product Introduction'
  | 'Medicine Dispensing'
  | 'Pouch Positioning'
  | 'Medicine Inside Pouch'
  | 'Pouch Hanging'
  | 'Collection Countdown'
  | 'Patient Collection'
  | 'Collection Confirmed'
  | 'Collection Overdue'
  | 'Emergency Alarm'
  | 'Continuous Emergency Alarm'
  | 'Hardware Showcase'
  | 'Exploded Assembly'
  | 'Internal Mechanism'

export type DispenserModelProps = {
  view: View
  selected: string
  hidden: string[]
  onSelect: (id: string) => void
  labels: boolean
  reduced: boolean
  names?: Record<string, string>
  animationMode: AnimationMode
  screenActive: boolean
  transparentShell?: boolean
  onScreenClick?: () => void
}

const WHITE_ABS = '#f3f5f8'
const LIGHT_GREY = '#cfd6e0'
const DARK_GREY = '#222b38'
const SILVER = '#b8c3d0'
const ORANGE_BTN = '#f97316'

// 5 medicine containers arranged in the front-facing circular arc
const CONTAINER_ANGLES = [-0.92, -0.46, 0, 0.46, 0.92]
const PILL_PALETTES: Array<{ a: string; b: string; capsule: boolean }> = [
  { a: '#facc15', b: '#facc15', capsule: false }, // Yellow tablets
  { a: '#dc2626', b: '#f8fafc', capsule: true },  // Red & white capsules
  { a: '#2563eb', b: '#f8fafc', capsule: true },  // Blue & white capsules
  { a: '#f8fafc', b: '#e2e8f0', capsule: false }, // White tablets
  { a: '#eab308', b: '#fef08a', capsule: true },  // Yellow/gold capsules
]

function drawTouchscreen(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  opts: {
    activeIcon: number
    showReminder: boolean
    screenGlow: number
    timeText: string
    bannerText?: string
    bannerColor?: string
  }
) {
  // Background
  const bg = ctx.createLinearGradient(0, 0, 0, h)
  bg.addColorStop(0, '#0b1936')
  bg.addColorStop(1, '#091228')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, w, h)

  // Top status bar
  ctx.fillStyle = '#e2ecff'
  ctx.font = 'bold 26px system-ui, -apple-system, sans-serif'
  ctx.textAlign = 'left'
  ctx.fillText(opts.timeText, 28, 42)

  // Wi-Fi icon (top right)
  ctx.save()
  ctx.translate(w - 46, 38)
  ctx.strokeStyle = '#93c5fd'
  ctx.lineWidth = 3
  ctx.lineCap = 'round'
  for (let r = 6; r <= 18; r += 6) {
    ctx.beginPath()
    ctx.arc(0, 4, r, -Math.PI * 0.78, -Math.PI * 0.22)
    ctx.stroke()
  }
  ctx.fillStyle = '#93c5fd'
  ctx.beginPath()
  ctx.arc(0, 5, 2.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  // 3 App Icons: Medicine, Schedule, Settings
  const icons = [
    { label: 'Medicine', color: '#2563eb', accent: '#60a5fa' },
    { label: 'Schedule', color: '#ea580c', accent: '#fb923c' },
    { label: 'Settings', color: '#1d4ed8', accent: '#93c5fd' },
  ]
  const cardW = 112
  const cardH = 98
  const gap = 26
  const startX = (w - (cardW * 3 + gap * 2)) / 2
  const y = 78

  icons.forEach((ic, i) => {
    const x = startX + i * (cardW + gap)
    const isSelected = opts.activeIcon === i
    const scale = isSelected ? 1.06 : 1

    ctx.save()
    ctx.translate(x + cardW / 2, y + cardH / 2)
    ctx.scale(scale, scale)

    // Rounded square tile
    const rx = -cardW / 2
    const ry = -cardH / 2
    const r = 18
    ctx.beginPath()
    ctx.roundRect(rx, ry, cardW, cardH, r)
    ctx.fillStyle = isSelected ? ic.accent : ic.color
    ctx.fill()
    if (isSelected) {
      ctx.lineWidth = 3
      ctx.strokeStyle = '#ffffff'
      ctx.stroke()
    }

    // Icon glyph
    ctx.fillStyle = '#ffffff'
    ctx.strokeStyle = '#ffffff'
    if (i === 0) {
      // Pill / capsule
      ctx.save()
      ctx.rotate(-Math.PI / 4)
      ctx.beginPath()
      ctx.roundRect(-22, -10, 44, 20, 10)
      ctx.fill()
      ctx.fillStyle = '#bfdbfe'
      ctx.beginPath()
      ctx.roundRect(0, -10, 22, 20, [0, 10, 10, 0])
      ctx.fill()
      ctx.restore()
    } else if (i === 1) {
      // Calendar
      ctx.lineWidth = 3.5
      ctx.beginPath()
      ctx.roundRect(-20, -18, 40, 36, 6)
      ctx.stroke()
      ctx.fillRect(-20, -10, 40, 4)
      ctx.fillRect(-10, -24, 5, 8)
      ctx.fillRect(5, -24, 5, 8)
    } else {
      // Settings gear
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.arc(0, 0, 12, 0, Math.PI * 2)
      ctx.stroke()
      for (let a = 0; a < 8; a++) {
        ctx.save()
        ctx.rotate((a * Math.PI) / 4)
        ctx.fillRect(-3.5, -22, 7, 8)
        ctx.restore()
      }
    }
    ctx.restore()

    // Label
    ctx.fillStyle = isSelected ? '#ffffff' : '#cbd5e1'
    ctx.font = '600 20px system-ui, -apple-system, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(ic.label, x + cardW / 2, y + cardH + 28)
  })

  // Next Medicine Reminder / Pouch Status banner
  if (opts.showReminder || opts.bannerText) {
    ctx.save()
    ctx.beginPath()
    ctx.roundRect(26, h - 62, w - 52, 46, 12)
    ctx.fillStyle = opts.bannerColor || 'rgba(37, 99, 235, 0.92)'
    ctx.fill()
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 2
    ctx.stroke()

    ctx.fillStyle = '#ffffff'
    ctx.font = 'bold 16px system-ui, -apple-system, sans-serif'
    ctx.textAlign = 'left'
    ctx.fillText(opts.bannerText || 'Next Dose: Amoxicillin 500mg • 10:00 AM', 42, h - 33)
    ctx.restore()
  } else {
    ctx.fillStyle = '#64748b'
    ctx.font = '500 16px system-ui, -apple-system, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('Next Medicine Reminder: 10:00 AM • Ready', w / 2, h - 22)
  }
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
  onScreenClick,
}: DispenserModelProps) {
  const rootRef = useRef<Group>(null)
  const carouselRef = useRef<Group>(null)
  const pouchRef = useRef<Group>(null)
  const pillRef = useRef<Mesh>(null)
  const trayMatRef = useRef<MeshStandardMaterial>(null)
  const ledMatRef = useRef<MeshStandardMaterial>(null)
  const screenMatRef = useRef<MeshStandardMaterial>(null)

  const isExploded = view === 'Exploded' || animationMode === 'Exploded Assembly'
  const isInternal = view === 'Internal' || animationMode === 'Internal Mechanism'

  const select = (id: string) => (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    onSelect(id)
  }

  const matProps = (id: string, baseColor: string, roughness = 0.38, metalness = 0.06) => {
    const active = selected === id
    const isShell = id === 'HW-015' && transparentShell
    return {
      color: active ? new Color(baseColor).lerp(new Color('#3b82f6'), 0.45) : baseColor,
      roughness: isShell ? 0.12 : roughness,
      metalness,
      transparent: isShell,
      opacity: isShell ? 0.22 : 1,
      depthWrite: !isShell,
      emissive: active ? '#1d4ed8' : '#000000',
      emissiveIntensity: active ? 0.25 : 0,
    }
  }

  // Dynamic Touchscreen CanvasTexture
  const { screenTex, screenCanvas, screenCtx } = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 288
    const ctx = canvas.getContext('2d')!
    drawTouchscreen(ctx, 512, 288, {
      activeIcon: -1,
      showReminder: false,
      screenGlow: 1,
      timeText: '9:30 AM',
    })
    const tex = new CanvasTexture(canvas)
    tex.colorSpace = SRGBColorSpace
    tex.minFilter = LinearFilter
    return { screenTex: tex, screenCanvas: canvas, screenCtx: ctx }
  }, [])

  // Dynamic RGB LED Gradient CanvasTexture
  const { ledTex, ledCanvas, ledCtx } = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 16
    const ctx = canvas.getContext('2d')!
    const tex = new CanvasTexture(canvas)
    tex.colorSpace = SRGBColorSpace
    return { ledTex: tex, ledCanvas: canvas, ledCtx: ctx }
  }, [])

  useEffect(() => {
    return () => {
      screenTex.dispose()
      ledTex.dispose()
    }
  }, [screenTex, ledTex])

  // Animation loop for all 5 modes
  useFrame((state, dt) => {
    const t = state.clock.elapsedTime

    // 1. Product Introduction: smooth 360 rotation
    if (rootRef.current) {
      if (animationMode === 'Product Introduction' && !reduced) {
        rootRef.current.rotation.y += dt * 0.45
      } else {
        rootRef.current.rotation.y = MathUtils.lerp(
          rootRef.current.rotation.y,
          0,
          reduced ? 1 : 1 - Math.exp(-dt * 5)
        )
      }
    }

    // 2. Medicine Dispensing: carousel rotation + pill drop + tray glow
    if (carouselRef.current) {
      if (animationMode === 'Medicine Dispensing' && !reduced) {
        carouselRef.current.rotation.y = Math.sin(t * 0.6) * 0.46
      } else {
        carouselRef.current.rotation.y = MathUtils.lerp(
          carouselRef.current.rotation.y,
          0,
          reduced ? 1 : 1 - Math.exp(-dt * 4)
        )
      }
    }

    if (pillRef.current) {
      if (animationMode === 'Medicine Dispensing' && !reduced) {
        const cycle = (t * 0.55) % 1
        pillRef.current.visible = cycle > 0.15 && cycle < 0.85
        const fall = MathUtils.clamp((cycle - 0.2) / 0.5, 0, 1)
        const eased = fall * fall
        pillRef.current.position.set(0, MathUtils.lerp(1.42, 0.36, eased), MathUtils.lerp(0.62, 1.05, eased))
        pillRef.current.rotation.set(t * 4, t * 3, 0)
      } else {
        pillRef.current.visible = false
      }
    }

    if (trayMatRef.current) {
      if (animationMode === 'Medicine Dispensing' && !reduced) {
        const cycle = (t * 0.55) % 1
        const glow = cycle > 0.68 && cycle < 0.95 ? Math.sin(((cycle - 0.68) / 0.27) * Math.PI) : 0
        trayMatRef.current.emissive.set('#38bdf8')
        trayMatRef.current.emissiveIntensity = glow * 0.85
      } else {
        trayMatRef.current.emissiveIntensity = MathUtils.lerp(trayMatRef.current.emissiveIntensity, 0, dt * 6)
      }
    }

    // 3. RGB LED Indicators (Emergency Red / Confirmed Green / Normal Gradient)
    const isEmergency =
      animationMode === 'Emergency Alarm' ||
      animationMode === 'Continuous Emergency Alarm' ||
      animationMode === 'Collection Overdue'
    const isConfirmed = animationMode === 'Collection Confirmed'
    const shift = (t * 0.18) % 1
    const grad = ledCtx.createLinearGradient(0, 0, ledCanvas.width, 0)
    const stops = isEmergency
      ? ['#dc2626', '#ef4444', '#b91c1c', '#dc2626']
      : isConfirmed
        ? ['#16a34a', '#22c55e', '#10b981', '#16a34a']
        : ['#3b82f6', '#06b6d4', '#10b981', '#8b5cf6', '#3b82f6']
    stops.forEach((c, idx) => {
      grad.addColorStop(((idx / (stops.length - 1)) + shift) % 1, c)
    })
    ledCtx.fillStyle = grad
    ledCtx.fillRect(0, 0, ledCanvas.width, ledCanvas.height)
    ledTex.needsUpdate = true

    if (ledMatRef.current) {
      const pulse = isEmergency
        ? 1.6 + Math.sin(t * 10) * 0.9
        : animationMode === 'Medicine Dispensing'
          ? 1.4 + Math.sin(t * 4) * 0.5
          : 1.15
      ledMatRef.current.emissiveIntensity = pulse
    }

    // 4. Hanging Pouch Animation (Patient Collection / Confirmed)
    if (pouchRef.current) {
      if (animationMode === 'Patient Collection' && !reduced) {
        const pull = (Math.sin(t * 1.5) * 0.5 + 0.5) * 0.55
        pouchRef.current.position.z = 1.06 + pull
        pouchRef.current.position.y = 0.82 - pull * 0.15
      } else {
        pouchRef.current.position.z = MathUtils.lerp(pouchRef.current.position.z, 1.06, dt * 6)
        pouchRef.current.position.y = MathUtils.lerp(pouchRef.current.position.y, 0.82, dt * 6)
      }
      pouchRef.current.visible = animationMode !== 'Collection Confirmed'
    }

    // 5. Touchscreen Interaction & Pouch Status
    let bannerText: string | undefined
    let bannerColor: string | undefined
    if (isEmergency) {
      bannerText = 'OVERDUE! Please collect your medicine pouch.'
      bannerColor = 'rgba(220, 38, 38, 0.95)'
    } else if (isConfirmed) {
      bannerText = 'Pouch Collected • Sensor Confirmed'
      bannerColor = 'rgba(22, 163, 74, 0.95)'
    } else if (animationMode === 'Collection Countdown') {
      const secs = Math.max(0, 300 - Math.floor(t % 300))
      const mm = String(Math.floor(secs / 60)).padStart(2, '0')
      const ss = String(secs % 60).padStart(2, '0')
      bannerText = `Collect Pouch: ${mm}:${ss} • Amoxicillin 500mg`
      bannerColor = 'rgba(217, 119, 6, 0.95)'
    }

    const showReminder = screenActive || Boolean(bannerText)
    drawTouchscreen(screenCtx, screenCanvas.width, screenCanvas.height, {
      activeIcon: -1,
      showReminder,
      screenGlow: 1,
      timeText: '9:30 AM',
      bannerText,
      bannerColor,
    })
    screenTex.needsUpdate = true

    if (screenMatRef.current) {
      screenMatRef.current.emissiveIntensity = isEmergency ? 1.0 : 0.78
    }
  })

  const show = (id: string) => !hidden.includes(id)
  const ex = (x: number, y: number, z: number): [number, number, number] =>
    isExploded ? [x, y, z] : [0, 0, 0]
  const showLabels = labels && (isExploded || isInternal)
  const partLabel = (id: string, fallback: string, pos: [number, number, number]) =>
    showLabels ? (
      <Html position={pos} center zIndexRange={[5, 1]} style={{ pointerEvents: 'none' }}>
        <span
          className={`whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] font-semibold shadow-sm ${
            selected === id
              ? 'border-blue-600 bg-blue-600 text-white'
              : 'border-blue-200 bg-white/95 text-blue-900'
          }`}
        >
          {names?.[id] ?? fallback}
        </span>
      </Html>
    ) : null

  return (
    <group ref={rootRef} position={[0, 0, 0]}>
      {/* OUTER ENCLOSURE (HW-015) */}
      {show('HW-015') && !isInternal && (
        <group position={ex(0, 0, -0.35)}>
          {/* Base plinth */}
          <RoundedBox
            position={[0, 0.36, -0.05]}
            args={[2.56, 0.64, 2.08]}
            radius={0.22}
            smoothness={4}
            castShadow
            receiveShadow
            onClick={select('HW-015')}
          >
            <meshPhysicalMaterial {...matProps('HW-015', WHITE_ABS, 0.32, 0.04)} clearcoat={0.28} clearcoatRoughness={0.35} />
          </RoundedBox>

          {/* Subtle horizontal panel seam groove */}
          <mesh position={[0, 0.69, -0.05]}>
            <boxGeometry args={[2.52, 0.015, 2.02]} />
            <meshStandardMaterial color="#cbd5e1" roughness={0.6} />
          </mesh>

          {/* Upper head housing */}
          <RoundedBox
            position={[0, 3.38, -0.08]}
            args={[2.56, 0.86, 2.04]}
            radius={0.26}
            smoothness={4}
            castShadow
            receiveShadow
            onClick={select('HW-015')}
          >
            <meshStandardMaterial {...matProps('HW-015', WHITE_ABS, 0.34, 0.04)} />
          </RoundedBox>

          {/* Rear body wall */}
          <RoundedBox
            position={[0, 1.92, -0.92]}
            args={[2.54, 2.65, 0.38]}
            radius={0.18}
            smoothness={4}
            castShadow
            receiveShadow
            onClick={select('HW-015')}
          >
            <meshStandardMaterial {...matProps('HW-015', WHITE_ABS, 0.36, 0.04)} />
          </RoundedBox>

          {/* Left & Right side walls framing the compartment */}
          <RoundedBox
            position={[-1.16, 1.92, -0.14]}
            args={[0.24, 2.45, 1.82]}
            radius={0.1}
            smoothness={3}
            castShadow
            receiveShadow
            onClick={select('HW-015')}
          >
            <meshStandardMaterial {...matProps('HW-015', WHITE_ABS, 0.36, 0.04)} />
          </RoundedBox>
          <RoundedBox
            position={[1.16, 1.92, -0.14]}
            args={[0.24, 2.45, 1.82]}
            radius={0.1}
            smoothness={3}
            castShadow
            receiveShadow
            onClick={select('HW-015')}
          >
            <meshStandardMaterial {...matProps('HW-015', WHITE_ABS, 0.36, 0.04)} />
          </RoundedBox>

          {/* 4 Rubber feet */}
          {([-0.92, 0.92] as const).flatMap((x) =>
            ([-0.78, 0.72] as const).map((z) => (
              <mesh key={`${x}-${z}`} position={[x, 0.04, z]} castShadow>
                <cylinderGeometry args={[0.13, 0.14, 0.08, 24]} />
                <meshStandardMaterial color={DARK_GREY} roughness={0.85} />
              </mesh>
            ))
          )}

          {/* Rear ventilation slots (5 louvers) */}
          {Array.from({ length: 5 }, (_, i) => (
            <mesh key={i} position={[0, 3.22 - i * 0.075, -1.115]}>
              <boxGeometry args={[0.76, 0.028, 0.02]} />
              <meshStandardMaterial color={DARK_GREY} roughness={0.7} />
            </mesh>
          ))}

          {/* Rear access panel seam */}
          <RoundedBox position={[0, 1.15, -1.11]} args={[1.38, 0.72, 0.02]} radius={0.04} smoothness={2}>
            <meshStandardMaterial color="#e5eaf0" roughness={0.45} />
          </RoundedBox>

          {/* Rear IEC C14 Power Connector */}
          <group position={[0, 0.34, -1.09]}>
            <RoundedBox args={[0.34, 0.22, 0.04]} radius={0.03} smoothness={2}>
              <meshStandardMaterial color={DARK_GREY} roughness={0.6} />
            </RoundedBox>
            {([-0.08, 0, 0.08] as const).map((px, idx) => (
              <mesh key={idx} position={[px, idx === 1 ? 0.03 : -0.02, -0.02]}>
                <boxGeometry args={[0.025, 0.055, 0.02]} />
                <meshStandardMaterial color={SILVER} metalness={0.7} roughness={0.25} />
              </mesh>
            ))}
          </group>
        </group>
      )}

      {/* DIGITAL TOUCHSCREEN (HW-004) */}
      {show('HW-004') && (
        <group position={[ex(-0.15, 0.35, 0.9)[0] - 0.16, 3.4 + ex(0, 0.35, 0)[1], 0.95 + ex(0, 0, 0.9)[2]]}>
          {/* Glossy black glass bezel */}
          <RoundedBox
            args={[1.56, 0.68, 0.06]}
            radius={0.06}
            smoothness={3}
            onClick={(e) => {
              select('HW-004')(e)
              onScreenClick?.()
            }}
          >
            <meshStandardMaterial color="#0b1120" roughness={0.08} metalness={0.2} />
          </RoundedBox>
          {/* Active illuminated display */}
          <mesh
            position={[0, 0, 0.032]}
            onClick={(e) => {
              select('HW-004')(e)
              onScreenClick?.()
            }}
          >
            <planeGeometry args={[1.44, 0.58]} />
            <meshStandardMaterial
              ref={screenMatRef}
              map={screenTex}
              emissiveMap={screenTex}
              emissive="#ffffff"
              emissiveIntensity={0.78}
              roughness={0.12}
            />
          </mesh>
          {partLabel('HW-004', 'TFT LCD Display', [0, 0.48, 0])}
        </group>
      )}

      {/* RGB LED STATUS STRIP */}
      {show('HW-004') && (
        <mesh position={[-0.16, 2.98, 0.96]}>
          <boxGeometry args={[1.52, 0.042, 0.04]} />
          <meshStandardMaterial
            ref={ledMatRef}
            map={ledTex}
            emissiveMap={ledTex}
            emissive="#ffffff"
            emissiveIntensity={1.25}
            roughness={0.2}
          />
        </mesh>
      )}

      {/* SPEAKER GRILLE & WIRELESS INDICATOR (HW-006) */}
      {show('HW-006') && (
        <group position={[0.88 + ex(0.6, 0.3, 0.6)[0], 3.42, 0.95 + ex(0, 0, 0.6)[2]]} onClick={select('HW-006')}>
          {/* Speaker dot-matrix */}
          {[
            [0, 0],
            [0.06, 0],
            [-0.06, 0],
            [0, 0.06],
            [0, -0.06],
            [0.045, 0.045],
            [-0.045, 0.045],
            [0.045, -0.045],
            [-0.045, -0.045],
          ].map(([dx, dy], i) => (
            <mesh key={i} position={[dx, dy + 0.1, 0]}>
              <circleGeometry args={[0.014, 12]} />
              <meshStandardMaterial color={DARK_GREY} />
            </mesh>
          ))}
          {/* Wireless ((•)) indicator */}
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
          <RoundedBox
            position={[0, 1.92, 0.92]}
            args={[2.18, 1.84, 0.05]}
            radius={0.14}
            smoothness={3}
            onClick={select('HW-016')}
          >
            <meshPhysicalMaterial
              color="#eef6ff"
              transparent
              opacity={0.26}
              roughness={0.05}
              metalness={0.04}
              clearcoat={1}
              clearcoatRoughness={0.05}
              ior={1.49}
              reflectivity={0.95}
              depthWrite={false}
            />
          </RoundedBox>
          {/* Left-side metallic hinge knuckles */}
          {([1.42, 2.42] as const).map((hy, i) => (
            <mesh key={i} position={[-1.08, hy, 0.92]} castShadow>
              <cylinderGeometry args={[0.055, 0.055, 0.22, 20]} />
              <meshStandardMaterial color={SILVER} metalness={0.65} roughness={0.25} />
            </mesh>
          ))}
          {partLabel('HW-016', 'Transparent Front Door', [-0.6, 2.95, 0.95])}
        </group>
      )}

      {/* CENTRAL ROTATING MECHANISM & 5 MEDICINE CONTAINERS (HW-017, HW-018) */}
      <group ref={carouselRef} position={[0, 1.24 + ex(0, 0.4, 0.8)[1], 0.05 + ex(0, 0, 0.8)[2]]}>
        {/* Central vertical shaft */}
        {show('HW-019') && (
          <group>
            <mesh position={[0, 0.82, 0]} castShadow onClick={select('HW-019')}>
              <cylinderGeometry args={[0.12, 0.12, 1.64, 32]} />
              <meshStandardMaterial {...matProps('HW-019', LIGHT_GREY, 0.3, 0.15)} />
            </mesh>
            {partLabel('HW-019', 'Central Rotating Shaft', [0, 1.45, 0])}
          </group>
        )}

        {/* Circular carousel base */}
        {show('HW-017') && (
          <group>
            <mesh position={[0, 0, 0]} receiveShadow castShadow onClick={select('HW-017')}>
              <cylinderGeometry args={[0.96, 0.98, 0.12, 48]} />
              <meshStandardMaterial {...matProps('HW-017', WHITE_ABS, 0.35, 0.08)} />
            </mesh>
            {partLabel('HW-017', 'Rotating Medicine Carousel', [0.85, 0.15, 0.5])}
          </group>
        )}

        {/* 5 Individual Transparent Medicine Containers */}
        {show('HW-018') &&
          CONTAINER_ANGLES.map((angle, idx) => {
            const r = 0.66
            const cx = Math.sin(angle) * r
            const cz = Math.cos(angle) * r
            const palette = PILL_PALETTES[idx]
            return (
              <group key={idx} position={[cx, 0.36, cz]} rotation={[0, angle, 0]} onClick={select('HW-018')}>
                {/* Transparent container body */}
                <RoundedBox args={[0.32, 0.56, 0.32]} radius={0.05} smoothness={3}>
                  <meshPhysicalMaterial
                    color="#eef6ff"
                    transparent
                    opacity={0.34}
                    roughness={0.12}
                    depthWrite={false}
                  />
                </RoundedBox>
                {/* White snap-on lid */}
                <RoundedBox position={[0, 0.31, 0]} args={[0.34, 0.09, 0.34]} radius={0.03} smoothness={2} castShadow>
                  <meshStandardMaterial color={WHITE_ABS} roughness={0.32} />
                </RoundedBox>
                {/* Pills / capsules inside */}
                {Array.from({ length: 8 }, (_, pIdx) => {
                  const px = ((pIdx % 2) - 0.5) * 0.11
                  const py = -0.18 + Math.floor(pIdx / 2) * 0.09
                  const pz = (((pIdx + idx) % 2) - 0.5) * 0.09
                  return palette.capsule ? (
                    <group key={pIdx} position={[px, py, pz]} rotation={[0.4 * pIdx, 0.6 * idx, 0.8]}>
                      <mesh position={[0, 0.018, 0]}>
                        <capsuleGeometry args={[0.032, 0.024, 8, 14]} />
                        <meshPhysicalMaterial color={palette.a} roughness={0.16} clearcoat={0.85} clearcoatRoughness={0.12} />
                      </mesh>
                      <mesh position={[0, -0.018, 0]}>
                        <capsuleGeometry args={[0.031, 0.024, 8, 14]} />
                        <meshPhysicalMaterial color={palette.b} roughness={0.16} clearcoat={0.85} clearcoatRoughness={0.12} />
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

      {/* ANIMATED DISPENSING PILL */}
      <mesh ref={pillRef} visible={false} castShadow>
        <capsuleGeometry args={[0.045, 0.055, 8, 16]} />
        <meshStandardMaterial color="#2563eb" roughness={0.22} />
      </mesh>

      {/* HANGING MEDICINE POUCH & HOLDER */}
      <group position={[-0.08, 0, 0]}>
        {/* Dedicated Pouch-Hanging Holder & Dispensing Outlet */}
        <mesh position={[0, 1.08, 1.02]} castShadow>
          <boxGeometry args={[0.38, 0.06, 0.16]} />
          <meshStandardMaterial color={SILVER} metalness={0.65} roughness={0.25} />
        </mesh>
        {/* Pouch Detection IR Sensor */}
        <mesh position={[0.24, 0.96, 1.04]}>
          <boxGeometry args={[0.06, 0.08, 0.06]} />
          <meshStandardMaterial color="#0f766e" roughness={0.35} />
        </mesh>
        {/* Transparent Disposable Medicine Pouch */}
        <group ref={pouchRef} position={[0, 0.82, 1.06]}>
          <RoundedBox args={[0.32, 0.42, 0.08]} radius={0.03} smoothness={2}>
            <meshPhysicalMaterial
              color="#f0f9ff"
              transparent
              opacity={0.42}
              roughness={0.12}
              clearcoat={0.9}
              depthWrite={false}
            />
          </RoundedBox>
          {/* Pills inside the hanging pouch */}
          <mesh position={[-0.04, -0.08, 0]} rotation={[0.3, 0.5, 0.8]}>
            <capsuleGeometry args={[0.028, 0.032, 6, 12]} />
            <meshPhysicalMaterial color="#2563eb" roughness={0.18} clearcoat={0.8} />
          </mesh>
          <mesh position={[0.05, -0.1, 0.01]} rotation={[0.8, 0.2, 0.4]}>
            <capsuleGeometry args={[0.026, 0.028, 6, 12]} />
            <meshPhysicalMaterial color="#dc2626" roughness={0.18} clearcoat={0.8} />
          </mesh>
        </group>
      </group>

      {/* MEDICINE COLLECTION TRAY (HW-022) */}
      {show('HW-022') && (
        <group position={[-0.08, 0.36 + ex(0, -0.2, 0.9)[1], 0.98 + ex(0, 0, 0.9)[2]]} onClick={select('HW-022')}>
          <RoundedBox args={[1.08, 0.24, 0.44]} radius={0.06} smoothness={3} castShadow receiveShadow>
            <meshStandardMaterial ref={trayMatRef} {...matProps('HW-022', LIGHT_GREY, 0.35, 0.1)} />
          </RoundedBox>
          {/* Dark recessed chute */}
          <mesh position={[0, 0.08, 0.04]}>
            <boxGeometry args={[0.88, 0.1, 0.28]} />
            <meshStandardMaterial color={DARK_GREY} roughness={0.7} />
          </mesh>
          {partLabel('HW-022', 'Medicine Collection Tray', [0, 0.28, 0.2])}
        </group>
      )}

      {/* INTERNAL ELECTRONICS & MECHANICAL COMPONENTS (visible in Internal, Exploded, and mounted inside Assembled) */}
      {/* HW-013: Main PCB (Base electronics bay) */}
      {show('HW-013') && (
        <group position={[0, 0.52 + ex(0, -0.15, 0.4)[1], -0.15 + ex(0, 0, 0.4)[2]]} onClick={select('HW-013')}>
          <RoundedBox args={[1.42, 0.05, 0.82]} radius={0.02} smoothness={2} castShadow>
            <meshStandardMaterial {...matProps('HW-013', '#1b827c', 0.4, 0.15)} />
          </RoundedBox>
        </group>
      )}

      {/* HW-001: ESP32 Development Board (Lower electronics bay) */}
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

      {/* HW-003: Motor Driver (Lower electronics bay) */}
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

      {/* HW-002: Stepper Motor & HW-023: Motor Mount (Below carousel) */}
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

      {/* HW-007: Power Supply & HW-012: Battery Backup (Rear electronics bay) */}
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

      {/* HW-008: RTC Module, HW-005: IR Sensor, HW-009: Servo Motor, HW-010: Limit Switch, HW-011: Weight Sensor, HW-021: Dispensing Gate */}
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
        <mesh position={[0, 1.08, 0.56]} onClick={select('HW-021')}>
          <boxGeometry args={[0.48, 0.08, 0.36]} />
          <meshStandardMaterial {...matProps('HW-021', SILVER, 0.3, 0.3)} />
        </mesh>
      )}

      {/* HW-020: Bearings & HW-014: Connecting Wires */}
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

import { useEffect, useMemo, useRef } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { RoundedBox } from '@react-three/drei'
import { CanvasTexture, LinearFilter, MeshStandardMaterial, SRGBColorSpace } from 'three'
import type { ScreenContent } from './types'

export function renderScreenCanvas(ctx: CanvasRenderingContext2D, w: number, h: number, s: ScreenContent) {
  const isEmergency = s.mode === 'overdue' || s.mode === 'alarm'
  const isSuccess = s.mode === 'thankyou' || s.mode === 'confirmed'
  const isCountdown = s.mode === 'countdown' || s.mode === 'ready'

  // Background gradient
  const bg = ctx.createLinearGradient(0, 0, 0, h)
  if (isEmergency) {
    bg.addColorStop(0, '#450a0a')
    bg.addColorStop(1, '#1c0606')
  } else if (isSuccess) {
    bg.addColorStop(0, '#052e16')
    bg.addColorStop(1, '#041f11')
  } else {
    bg.addColorStop(0, '#0b1936')
    bg.addColorStop(1, '#091228')
  }
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, w, h)

  // Top bar: Time + Wi-Fi
  ctx.fillStyle = '#e2ecff'
  ctx.font = 'bold 24px system-ui, -apple-system, sans-serif'
  ctx.textAlign = 'left'
  ctx.fillText(s.timeText, 24, 38)

  ctx.save()
  ctx.translate(w - 42, 34)
  ctx.strokeStyle = isEmergency ? '#fca5a5' : isSuccess ? '#86efac' : '#93c5fd'
  ctx.lineWidth = 2.8
  ctx.lineCap = 'round'
  for (let r = 6; r <= 16; r += 5) {
    ctx.beginPath()
    ctx.arc(0, 4, r, -Math.PI * 0.78, -Math.PI * 0.22)
    ctx.stroke()
  }
  ctx.fillStyle = isEmergency ? '#fca5a5' : isSuccess ? '#86efac' : '#93c5fd'
  ctx.beginPath()
  ctx.arc(0, 5, 2.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  if (s.mode === 'idle') {
    const icons = [
      { label: 'Medicine', color: '#2563eb', accent: '#60a5fa' },
      { label: 'Schedule', color: '#ea580c', accent: '#fb923c' },
      { label: 'Settings', color: '#1d4ed8', accent: '#93c5fd' },
    ]
    const cardW = 110
    const cardH = 94
    const gap = 26
    const startX = (w - (cardW * 3 + gap * 2)) / 2
    const y = 72

    icons.forEach((ic, i) => {
      const x = startX + i * (cardW + gap)
      const isSel = s.activeIcon === i
      ctx.save()
      ctx.translate(x + cardW / 2, y + cardH / 2)
      if (isSel) ctx.scale(1.06, 1.06)
      ctx.beginPath()
      ctx.roundRect(-cardW / 2, -cardH / 2, cardW, cardH, 16)
      ctx.fillStyle = isSel ? ic.accent : ic.color
      ctx.fill()

      ctx.fillStyle = '#ffffff'
      ctx.strokeStyle = '#ffffff'
      if (i === 0) {
        ctx.save()
        ctx.rotate(-Math.PI / 4)
        ctx.beginPath()
        ctx.roundRect(-20, -9, 40, 18, 9)
        ctx.fill()
        ctx.fillStyle = '#bfdbfe'
        ctx.beginPath()
        ctx.roundRect(0, -9, 20, 18, [0, 9, 9, 0])
        ctx.fill()
        ctx.restore()
      } else if (i === 1) {
        ctx.lineWidth = 3.2
        ctx.beginPath()
        ctx.roundRect(-18, -16, 36, 32, 6)
        ctx.stroke()
        ctx.fillRect(-18, -8, 36, 4)
      } else {
        ctx.lineWidth = 3.8
        ctx.beginPath()
        ctx.arc(0, 0, 11, 0, Math.PI * 2)
        ctx.stroke()
        for (let a = 0; a < 8; a++) {
          ctx.save()
          ctx.rotate((a * Math.PI) / 4)
          ctx.fillRect(-3, -20, 6, 7)
          ctx.restore()
        }
      }
      ctx.restore()

      ctx.fillStyle = '#cbd5e1'
      ctx.font = '600 18px system-ui, -apple-system, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText(ic.label, x + cardW / 2, y + cardH + 25)
    })

    if (s.highlightReminder) {
      ctx.beginPath()
      ctx.roundRect(24, h - 56, w - 48, 42, 10)
      ctx.fillStyle = 'rgba(37, 99, 235, 0.94)'
      ctx.fill()
      ctx.fillStyle = '#ffffff'
      ctx.font = 'bold 16px system-ui, -apple-system, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText('Next Medicine Reminder: Amoxicillin 500mg • 10:00 AM', w / 2, h - 30)
    } else {
      ctx.fillStyle = '#94a3b8'
      ctx.font = '500 15px system-ui, -apple-system, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText('Next Medicine Reminder: 10:00 AM • Ready', w / 2, h - 22)
    }
    return
  }

  if (s.mode === 'positioned') {
    ctx.fillStyle = '#60a5fa'
    ctx.font = 'bold 24px system-ui, -apple-system, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('EMPTY POUCH POSITIONED', w / 2, 110)
    ctx.fillStyle = '#e2e8f0'
    ctx.font = '500 18px system-ui, -apple-system, sans-serif'
    ctx.fillText('Hanging vertically at collection point', w / 2, 148)
    ctx.fillStyle = '#93c5fd'
    ctx.font = '600 16px system-ui, -apple-system, sans-serif'
    ctx.fillText('Ready for Scheduled Medicine Dispensing', w / 2, 195)
    return
  }

  if (isCountdown) {
    ctx.fillStyle = s.mode === 'ready' ? '#38bdf8' : '#60a5fa'
    ctx.font = 'bold 20px system-ui, -apple-system, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(s.mode === 'ready' ? 'YOUR MEDICINE IS READY!' : 'MEDICINE READY FOR COLLECTION', w / 2, 80)

    ctx.fillStyle = '#ffffff'
    ctx.font = 'bold 46px ui-monospace, monospace'
    ctx.fillText(s.countdownText || '04:59', w / 2, 144)

    ctx.fillStyle = '#cbd5e1'
    ctx.font = '600 16px system-ui, -apple-system, sans-serif'
    ctx.fillText('Amoxicillin 500mg • 1 Capsule • Scheduled 09:00 AM', w / 2, 186)

    ctx.beginPath()
    ctx.roundRect(42, h - 56, w - 84, 38, 10)
    ctx.fillStyle = 'rgba(37, 99, 235, 0.85)'
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.font = 'bold 16px system-ui, -apple-system, sans-serif'
    ctx.fillText('Please collect your medicine pouch • Deadline 09:05 AM', w / 2, h - 32)
    return
  }

  if (isSuccess) {
    ctx.fillStyle = '#4ade80'
    ctx.font = 'bold 23px system-ui, -apple-system, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(s.mode === 'thankyou' ? 'THANK YOU!' : 'MEDICINE COLLECTED SUCCESSFULLY!', w / 2, 92)

    ctx.fillStyle = '#f0fdf4'
    ctx.font = '500 16px system-ui, -apple-system, sans-serif'
    ctx.fillText(
      s.mode === 'thankyou'
        ? 'Thank you for collecting your medicine on time.'
        : 'Thank you for collecting your medicine at the scheduled time.',
      w / 2,
      134
    )
    ctx.fillStyle = '#bbf7d0'
    ctx.font = '500 15px system-ui, -apple-system, sans-serif'
    ctx.fillText('Please follow your prescribed medication schedule.', w / 2, 168)

    ctx.beginPath()
    ctx.roundRect(64, h - 58, w - 128, 38, 10)
    ctx.fillStyle = 'rgba(22, 163, 74, 0.92)'
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.font = 'bold 15px system-ui, -apple-system, sans-serif'
    ctx.fillText('Status: COLLECTED ON TIME • Sensor Confirmed', w / 2, h - 33)
    return
  }

  // Overdue / Continuous Emergency Alarm
  ctx.fillStyle = '#f87171'
  ctx.font = 'bold 23px system-ui, -apple-system, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('MEDICINE COLLECTION OVERDUE!', w / 2, 82)

  ctx.fillStyle = '#fee2e2'
  ctx.font = '500 15px system-ui, -apple-system, sans-serif'
  ctx.fillText('Your scheduled medicine pouch has not been collected.', w / 2, 118)
  ctx.fillText('Please collect your medicine pouch immediately.', w / 2, 144)

  ctx.fillStyle = '#fca5a5'
  ctx.font = 'bold 16px system-ui, -apple-system, sans-serif'
  ctx.fillText(
    `Amoxicillin 500mg • Overdue ${s.overdueText || '00:15'} • Status: OVERDUE`,
    w / 2,
    182
  )

  ctx.beginPath()
  ctx.roundRect(36, h - 56, w - 72, 38, 10)
  ctx.fillStyle = '#dc2626'
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.font = 'bold 15px system-ui, -apple-system, sans-serif'
  ctx.fillText(
    s.mode === 'alarm'
      ? 'EMERGENCY ALARM ACTIVE • Remove Pouch to Stop'
      : 'WAITING FOR COLLECTION • Alarm Triggered',
    w / 2,
    h - 32
  )
}

type Props = {
  position: [number, number, number]
  contentRef: React.MutableRefObject<ScreenContent>
  emissiveIntensity: number
  onClick: (e: ThreeEvent<MouseEvent>) => void
  children?: React.ReactNode
}

export default function TouchscreenDisplay({ position, contentRef, emissiveIntensity, onClick, children }: Props) {
  const matRef = useRef<MeshStandardMaterial>(null)

  const { tex, canvas, ctx } = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = 512
    c.height = 288
    const context = c.getContext('2d')!
    const t = new CanvasTexture(c)
    t.colorSpace = SRGBColorSpace
    t.minFilter = LinearFilter
    return { tex: t, canvas: c, ctx: context }
  }, [])

  useEffect(() => () => tex.dispose(), [tex])

  useFrame(() => {
    renderScreenCanvas(ctx, canvas.width, canvas.height, contentRef.current)
    tex.needsUpdate = true
    if (matRef.current) matRef.current.emissiveIntensity = emissiveIntensity
  })

  return (
    <group position={position}>
      <RoundedBox args={[1.56, 0.68, 0.06]} radius={0.06} smoothness={3} onClick={onClick}>
        <meshStandardMaterial color="#0b1120" roughness={0.08} metalness={0.2} />
      </RoundedBox>
      <mesh position={[0, 0, 0.032]} onClick={onClick}>
        <planeGeometry args={[1.44, 0.58]} />
        <meshStandardMaterial
          ref={matRef}
          map={tex}
          emissiveMap={tex}
          emissive="#ffffff"
          emissiveIntensity={emissiveIntensity}
          roughness={0.12}
        />
      </mesh>
      {children}
    </group>
  )
}

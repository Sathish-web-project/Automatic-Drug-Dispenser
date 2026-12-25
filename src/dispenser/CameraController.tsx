import { useEffect, useRef, type ComponentRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { MathUtils, Vector3 } from 'three'
import type { View } from '../hardware'
import type { AnimationMode } from './types'

type Vec = [number, number, number]

const VIEW_POS: Record<View, Vec> = {
  Assembled: [4.2, 3.1, 6.8],
  Front: [0, 2.0, 7.6],
  Rear: [0, 2.0, -7.6],
  'Left Side': [-7.6, 2.0, 0],
  'Right Side': [7.6, 2.0, 0],
  Top: [0, 8.2, 0.01],
  Internal: [3.8, 2.6, 6.2],
  Exploded: [5.2, 3.6, 8.6],
}

export default function CameraController({
  view,
  action,
  reduced,
  spinning,
  animationMode,
}: {
  view: View
  action: { type: string; key: number }
  reduced: boolean
  spinning: boolean
  animationMode: AnimationMode
}) {
  const ref = useRef<ComponentRef<typeof OrbitControls>>(null)
  const { camera, size } = useThree()
  const desired = useRef<{ p: Vector3; t: Vector3 } | null>(null)
  const modeStartRef = useRef(0)
  const prevModeRef = useRef<AnimationMode>(animationMode)

  useEffect(() => {
    const t = new Vector3(0, 1.9, 0)
    const pos = VIEW_POS[view] ?? VIEW_POS.Assembled
    desired.current = { p: new Vector3(...pos), t }
    if ('zoom' in camera) {
      const divisorW = view === 'Exploded' ? 7.6 : 5.6
      const divisorH = view === 'Exploded' ? 6.2 : 4.85
      camera.zoom = MathUtils.clamp(Math.min(size.width / divisorW, size.height / divisorH), 42, 220)
      camera.updateProjectionMatrix()
    }
  }, [view, camera, size.width, size.height])

  useEffect(() => {
    if (action.type === 'reset') {
      const pos = VIEW_POS[view] ?? VIEW_POS.Assembled
      desired.current = { p: new Vector3(...pos), t: new Vector3(0, 1.9, 0) }
      if ('zoom' in camera) {
        const divisorW = view === 'Exploded' ? 7.6 : 5.6
        const divisorH = view === 'Exploded' ? 6.2 : 4.85
        camera.zoom = MathUtils.clamp(Math.min(size.width / divisorW, size.height / divisorH), 42, 220)
        camera.updateProjectionMatrix()
      }
    } else if (action.type === 'in' || action.type === 'out') {
      if ('zoom' in camera) {
        camera.zoom = MathUtils.clamp(Number(camera.zoom) * (action.type === 'in' ? 1.19 : 1 / 1.19), 25, 350)
        camera.updateProjectionMatrix()
      }
    }
  }, [action, camera, view, size.width, size.height])

  useFrame((state, dt) => {
    if (!ref.current) return
    if (prevModeRef.current !== animationMode) {
      prevModeRef.current = animationMode
      modeStartRef.current = state.clock.elapsedTime
      desired.current = null
    }
    const elapsed = state.clock.elapsedTime - modeStartRef.current

    if (!reduced && animationMode !== 'Idle') {
      let targetPos: Vector3 | null = null
      let targetLook: Vector3 | null = null

      if (animationMode === 'Product Introduction') {
        if (elapsed < 4) {
          targetPos = new Vector3(3.8, 3.0, 6.4)
          targetLook = new Vector3(0, 2.0, 0)
        } else if (elapsed < 7.5) {
          targetPos = new Vector3(-0.3, 3.5, 4.4)
          targetLook = new Vector3(-0.15, 3.35, 0.9)
        } else if (elapsed < 11) {
          targetPos = new Vector3(1.5, 2.0, 4.6)
          targetLook = new Vector3(0, 1.55, 0.4)
        } else {
          targetPos = new Vector3(0, 2.0, 7.6)
          targetLook = new Vector3(0, 1.9, 0)
        }
      } else if (animationMode === 'Medicine Dispensing') {
        targetPos = new Vector3(0.85, 1.75, 5.1)
        targetLook = new Vector3(0, 1.35, 0.45)
      } else if (animationMode === 'Pouch Positioning' || animationMode === 'Medicine Inside Pouch') {
        targetPos = new Vector3(0.65, 1.1, 4.6)
        targetLook = new Vector3(-0.08, 0.88, 1.02)
      } else if (animationMode === 'Pouch Hanging') {
        if (elapsed < 5.5) {
          targetPos = new Vector3(0.75, 1.35, 5.0)
          targetLook = new Vector3(-0.05, 1.05, 0.85)
        } else {
          targetPos = new Vector3(0.2, 2.15, 6.2)
          targetLook = new Vector3(-0.08, 1.95, 0.9)
        }
      } else if (
        animationMode === 'Collection Countdown' ||
        animationMode === 'Patient Collection' ||
        animationMode === 'Collection Confirmed' ||
        animationMode === 'Collection Overdue' ||
        animationMode === 'Continuous Emergency Alarm'
      ) {
        targetPos = new Vector3(0.15, 2.25, 6.0)
        targetLook = new Vector3(-0.08, 2.0, 0.95)
      } else if (animationMode === 'Hardware Showcase') {
        const cycle = (elapsed * 0.1) % 1
        if (cycle < 0.25) {
          targetPos = new Vector3(0, 2.0, 7.5)
          targetLook = new Vector3(0, 1.9, 0)
        } else if (cycle < 0.5) {
          targetPos = new Vector3(-0.3, 3.55, 3.8)
          targetLook = new Vector3(-0.15, 3.35, 0.9)
        } else if (cycle < 0.75) {
          targetPos = new Vector3(1.5, 1.85, 4.2)
          targetLook = new Vector3(0, 1.5, 0.35)
        } else {
          targetPos = new Vector3(0.6, 1.15, 4.5)
          targetLook = new Vector3(-0.08, 0.9, 1.0)
        }
      } else if (animationMode === 'Exploded Assembly') {
        targetPos = new Vector3(5.0, 3.5, 8.4)
        targetLook = new Vector3(0, 1.95, 0)
      } else if (animationMode === 'Internal Mechanism') {
        targetPos = new Vector3(3.4, 2.4, 5.8)
        targetLook = new Vector3(0, 1.65, 0.15)
      }

      if (targetPos && targetLook && desired.current === null) {
        const f = 1 - Math.exp(-dt * 2.8)
        camera.position.lerp(targetPos, f)
        ref.current.target.lerp(targetLook, f)
        ref.current.update()
        return
      }
    }

    if (!desired.current) return
    const { p, t } = desired.current
    const f = reduced ? 1 : 1 - Math.exp(-dt * 11)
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
      onStart={() => {
        desired.current = null
      }}
    />
  )
}

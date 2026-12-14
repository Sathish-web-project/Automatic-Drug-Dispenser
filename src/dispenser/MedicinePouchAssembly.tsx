import { forwardRef } from 'react'
import { RoundedBox } from '@react-three/drei'
import type { Group } from 'three'

const SILVER = '#b8c3d0'
const DARK_GREY = '#222b38'

export function PouchHolder({
  position = [0, 0, 0] as [number, number, number],
  highlight = false,
}: {
  position?: [number, number, number]
  highlight?: boolean
}) {
  return (
    <group position={position}>
      {/* Dispensing Outlet Funnel above pouch */}
      <mesh position={[0, 1.15, 0.94]} castShadow>
        <cylinderGeometry args={[0.11, 0.08, 0.14, 24]} />
        <meshStandardMaterial
          color={highlight ? '#3b82f6' : SILVER}
          metalness={0.55}
          roughness={0.25}
          emissive={highlight ? '#1d4ed8' : '#000000'}
          emissiveIntensity={highlight ? 0.35 : 0}
        />
      </mesh>
      {/* Dedicated Pouch-Hanging Holder Rail */}
      <RoundedBox position={[0, 1.04, 1.02]} args={[0.42, 0.055, 0.16]} radius={0.015} smoothness={2} castShadow>
        <meshStandardMaterial
          color={highlight ? '#60a5fa' : SILVER}
          metalness={0.65}
          roughness={0.22}
          emissive={highlight ? '#2563eb' : '#000000'}
          emissiveIntensity={highlight ? 0.3 : 0}
        />
      </RoundedBox>
      {/* Hanging Hook Pin */}
      <mesh position={[0, 1.01, 1.06]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.022, 0.022, 0.08, 16]} />
        <meshStandardMaterial color={DARK_GREY} metalness={0.5} roughness={0.3} />
      </mesh>
    </group>
  )
}

export function PouchSensor({
  position = [0.25, 0.96, 1.04] as [number, number, number],
  statusColor = '#10b981',
  highlight = false,
}: {
  position?: [number, number, number]
  statusColor?: string
  highlight?: boolean
}) {
  return (
    <group position={position}>
      <RoundedBox args={[0.07, 0.1, 0.07]} radius={0.012} smoothness={2}>
        <meshStandardMaterial
          color={highlight ? '#0d9488' : '#0f766e'}
          roughness={0.35}
          emissive={highlight ? '#14b8a6' : '#000000'}
          emissiveIntensity={highlight ? 0.4 : 0}
        />
      </RoundedBox>
      {/* IR Emitter / Status LED */}
      <mesh position={[-0.02, 0.02, 0.036]}>
        <sphereGeometry args={[0.014, 12, 12]} />
        <meshStandardMaterial color={statusColor} emissive={statusColor} emissiveIntensity={1.5} />
      </mesh>
    </group>
  )
}

export const MedicinePouch = forwardRef<
  Group,
  {
    visible?: boolean
    capsuleCount?: number
    highlight?: boolean
    onClick?: () => void
  }
>(function MedicinePouch({ visible = true, capsuleCount = 0, highlight = false, onClick }, ref) {
  const capsules: Array<{ pos: [number, number, number]; rot: [number, number, number]; a: string; b: string }> = [
    { pos: [-0.048, -0.09, 0.008], rot: [0.35, 0.4, 0.85], a: '#2563eb', b: '#f8fafc' },
    { pos: [0.052, -0.105, -0.006], rot: [0.75, 0.25, -0.5], a: '#dc2626', b: '#f8fafc' },
    { pos: [0.002, -0.045, 0.01], rot: [0.2, 0.6, 1.1], a: '#eab308', b: '#fef08a' },
  ]

  return (
    <group ref={ref} position={[0, 0.8, 1.06]} visible={visible} onClick={onClick}>
      {/* Heat-sealed top header strip */}
      <RoundedBox position={[0, 0.19, 0]} args={[0.33, 0.055, 0.024]} radius={0.008} smoothness={2}>
        <meshPhysicalMaterial
          color={highlight ? '#bae6fd' : '#e0f2fe'}
          transparent
          opacity={0.62}
          roughness={0.18}
          clearcoat={0.8}
        />
      </RoundedBox>
      {/* Hanging hole ring */}
      <mesh position={[0, 0.195, 0.014]}>
        <torusGeometry args={[0.02, 0.005, 8, 20]} />
        <meshStandardMaterial color="#94a3b8" />
      </mesh>

      {/* Transparent disposable plastic pouch body */}
      <RoundedBox position={[0, -0.02, 0]} args={[0.33, 0.38, 0.085]} radius={0.032} smoothness={3}>
        <meshPhysicalMaterial
          color={highlight ? '#dbeafe' : '#f0f9ff'}
          transparent
          opacity={0.36}
          roughness={0.08}
          metalness={0.04}
          clearcoat={1}
          clearcoatRoughness={0.06}
          ior={1.45}
          reflectivity={0.9}
          depthWrite={false}
        />
      </RoundedBox>

      {/* Subtle side seam highlight edges */}
      {([-0.162, 0.162] as const).map((sx, i) => (
        <mesh key={i} position={[sx, -0.02, 0]}>
          <boxGeometry args={[0.008, 0.36, 0.02]} />
          <meshStandardMaterial color="#cbd5e1" transparent opacity={0.5} />
        </mesh>
      ))}

      {/* Realistic capsules inside pouch */}
      {capsules.slice(0, capsuleCount).map((c, idx) => (
        <group key={idx} position={c.pos} rotation={c.rot}>
          <mesh position={[0, 0.016, 0]} castShadow>
            <capsuleGeometry args={[0.026, 0.022, 8, 14]} />
            <meshPhysicalMaterial color={c.a} roughness={0.16} clearcoat={0.85} clearcoatRoughness={0.1} />
          </mesh>
          <mesh position={[0, -0.016, 0]} castShadow>
            <capsuleGeometry args={[0.025, 0.022, 8, 14]} />
            <meshPhysicalMaterial color={c.b} roughness={0.16} clearcoat={0.85} clearcoatRoughness={0.1} />
          </mesh>
        </group>
      ))}
    </group>
  )
})

import { Environment, Lightformer } from '@react-three/drei'

/**
 * 100% local, offline-safe procedural studio lighting environment.
 * Replaces drei's remote CDN HDR preset so 3D hardware models render reliably
 * with zero network dependency or Suspense failures.
 */
export default function StudioEnvironment({ intensity = 0.78 }: { intensity?: number }) {
  return (
    <Environment resolution={256} frames={1} environmentIntensity={intensity}>
      <Lightformer form="rect" intensity={2.2} position={[0, 8, 2]} rotation={[Math.PI / 2, 0, 0]} scale={[14, 10, 1]} color="#ffffff" />
      <Lightformer form="rect" intensity={1.6} position={[-8, 4, 6]} rotation={[0, Math.PI / 3, 0]} scale={[8, 6, 1]} color="#e0efff" />
      <Lightformer form="rect" intensity={1.3} position={[8, 3, -5]} rotation={[0, -Math.PI * 0.7, 0]} scale={[8, 6, 1]} color="#dbeafe" />
      <Lightformer form="ring" intensity={0.9} position={[0, -4, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={16} color="#f1f5f9" />
    </Environment>
  )
}

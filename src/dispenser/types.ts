import type { View } from '../hardware'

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
  | 'Continuous Emergency Alarm'
  | 'Hardware Showcase'
  | 'Exploded Assembly'
  | 'Internal Mechanism'

export const ROW_1_MODES: AnimationMode[] = [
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
]

export const ROW_2_MODES: AnimationMode[] = [
  'Continuous Emergency Alarm',
  'Hardware Showcase',
  'Exploded Assembly',
  'Internal Mechanism',
]

export type ScreenContent = {
  mode: 'idle' | 'positioned' | 'ready' | 'countdown' | 'thankyou' | 'confirmed' | 'overdue' | 'alarm'
  timeText: string
  countdownText?: string
  overdueText?: string
  activeIcon?: number
  highlightReminder?: boolean
}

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
  explodedFactor?: number
  sensorCollected?: boolean
  countdownSeconds?: number
  overdueSeconds?: number
  onScreenClick?: () => void
  onPouchClick?: () => void
}

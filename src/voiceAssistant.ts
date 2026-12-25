// MediMate Voice Assistant — deduplicates announcements per dispensing cycle stage

const spokenKeys = new Set<string>()

export function speakMediMate(message: string, dedupeKey?: string, muted = false): boolean {
  if (muted || typeof window === 'undefined' || !('speechSynthesis' in window)) return false
  if (dedupeKey && spokenKeys.has(dedupeKey)) return false
  if (dedupeKey) spokenKeys.add(dedupeKey)

  try {
    window.speechSynthesis.cancel()
    const utter = new SpeechSynthesisUtterance(message)
    utter.lang = 'en-IN'
    utter.rate = 0.96
    utter.pitch = 1.0
    window.speechSynthesis.speak(utter)
    return true
  } catch {
    return false
  }
}

export function stopMediMateVoice() {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
  try {
    window.speechSynthesis.cancel()
  } catch {
    // ignore
  }
}

export function resetVoiceKey(dedupeKey: string) {
  spokenKeys.delete(dedupeKey)
}

export const VOICE_PROMPTS = {
  READY: 'Your medicine is ready to take. Please collect your medicine pouch.',
  REMINDER_EXPIRED: 'Attention! Your medicine pouch is still waiting. Please collect it immediately.',
  EMERGENCY: 'Emergency alert! The medicine pouch has not been collected. Please collect it immediately.',
  SUCCESS: 'Thank you! Your medicine pouch has been collected successfully.',
} as const

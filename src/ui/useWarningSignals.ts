import { useEffect, useRef } from 'react'
import type { Alert } from '../core/types'
import type { Language } from './language'

export type SignalSettings = { sound: boolean; vibration: boolean; voice: boolean }
type Urgent = 'amber' | 'red'

const rank = { amber: 1, red: 2 }

export function vibrateWarning(device: Partial<Pick<Navigator, 'vibrate'>>, level: Urgent) {
  const pattern = level === 'red' ? [160, 75, 160, 75, 200] : [100, 60, 100]
  try {
    return device.vibrate?.(pattern) ?? false
  } catch {
    return false
  }
}

function beep(context: AudioContext, level: Urgent) {
  const notes = level === 'red' ? [760, 880, 1040] : [520, 660]
  const start = context.currentTime
  notes.forEach((frequency, index) => {
    const at = start + index * .145
    const oscillator = context.createOscillator()
    const volume = context.createGain()
    oscillator.type = 'sine'
    oscillator.frequency.value = frequency
    volume.gain.setValueAtTime(.001, at)
    volume.gain.exponentialRampToValueAtTime(.13, at + .015)
    volume.gain.exponentialRampToValueAtTime(.001, at + .115)
    oscillator.connect(volume).connect(context.destination)
    oscillator.start(at)
    oscillator.stop(at + .12)
  })
}

export function useWarningSignals(alerts: readonly Alert[], running: boolean, settings: SignalSettings, language: Language) {
  const audio = useRef<AudioContext | null>(null)
  const delivered = useRef(new Map<string, Urgent>())
  const canVibrate = typeof navigator.vibrate === 'function'

  function unlockSound(enabled = settings.sound) {
    if (!enabled || typeof AudioContext === 'undefined') return undefined
    audio.current ??= new AudioContext()
    return audio.current.resume()
  }

  function testSignals() {
    if (settings.sound) void unlockSound()?.then(() => {
      if (audio.current?.state === 'running') beep(audio.current, 'amber')
    }).catch(() => {})
    if (settings.vibration) vibrateWarning(navigator, 'amber')
  }

  useEffect(() => {
    if (!running) return
    const current = new Map<string, Urgent>()
    let next: Urgent | undefined
    for (const alert of alerts) {
      if (alert.level === 'green') continue
      current.set(alert.vehicleId, alert.level)
      const previous = delivered.current.get(alert.vehicleId)
      if ((!previous || rank[alert.level] > rank[previous]) && (!next || rank[alert.level] > rank[next])) {
        next = alert.level
      }
    }
    delivered.current = current
    if (!next) return
    if (settings.sound && audio.current?.state === 'running') beep(audio.current, next)
    if (settings.vibration) vibrateWarning(navigator, next)
    const speech = window.speechSynthesis
    if (!settings.voice || !speech || typeof SpeechSynthesisUtterance === 'undefined') return
    const voice = speech.getVoices().find(item => item.lang.toLowerCase().split('-')[0] === language)
    if (!voice) return
    const utterance = new SpeechSynthesisUtterance(language === 'hi' ? 'सावधान। आगे एक रुका हुआ वाहन है।' : 'Caution. Stopped vehicle ahead.')
    utterance.lang = voice.lang
    utterance.voice = voice
    speech.cancel()
    speech.speak(utterance)
  }, [alerts, running, settings, canVibrate, language])

  useEffect(() => {
    if (!settings.voice || !running) window.speechSynthesis?.cancel()
    if (canVibrate && (!settings.vibration || !running)) navigator.vibrate(0)
  }, [canVibrate, running, settings.vibration, settings.voice])

  useEffect(() => () => {
    window.speechSynthesis?.cancel()
    if (typeof navigator.vibrate === 'function') navigator.vibrate(0)
    if (audio.current) void audio.current.close().catch(() => {})
  }, [])

  return { canVibrate, unlockSound, testSignals }
}

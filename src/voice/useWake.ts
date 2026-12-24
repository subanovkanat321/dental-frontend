import { useEffect, useState, useSyncExternalStore } from 'react'

import { isTalking, onWakeChange, setWakeEnabled, startWake, wakeAvailable, wakeEnabled } from './wake'

export function useWakeSetting(): boolean {
  return useSyncExternalStore(onWakeChange, wakeEnabled)
}

export function useTalking(): boolean {
  return useSyncExternalStore(onWakeChange, isTalking)
}

/** Есть ли вызов голосом на этом устройстве и сервере. */
export function useWakeAvailable(): boolean {
  const [available, setAvailable] = useState(false)
  useEffect(() => {
    let alive = true
    void wakeAvailable().then((a) => { if (alive) setAvailable(a) })
    return () => { alive = false }
  }, [])
  return available
}

function useVisible(): boolean {
  return useSyncExternalStore(
    (l) => {
      document.addEventListener('visibilitychange', l)
      return () => document.removeEventListener('visibilitychange', l)
    },
    () => document.visibilityState !== 'hidden',
  )
}

/**
 * Ждём «Альтрон», пока включено, приложение на виду и микрофон не занят разговором. Возвращает, слушаем ли сейчас (для значка).
 * Свернули или заблокировали — микрофон отпущен; вернулись — слушаем снова.
 */
export function useWake(busy: boolean, onWake: () => void): boolean {
  const enabled = useWakeSetting()
  const visible = useVisible()
  const listening = enabled && visible && !busy
  useEffect(() => {
    if (!listening) return
    return startWake(onWake, (why) => {
      // Микрофон не разрешили — не спрашиваем снова на каждом экране
      if (why === 'denied') setWakeEnabled(false)
    })
  }, [listening, onWake])
  return listening
}

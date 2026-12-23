import { useEffect } from 'react'

/**
 * Не гасить экран, пока `on` (Wake Lock там, где он есть; нет — ничего страшного): таймер чистки зубов, разговор с
 * «Альтроном» — руки заняты, экран трогать некому. Отпускаем, как только `on` снят или экран закрыли.
 */
export function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on) return
    let lock: { release(): Promise<void> } | null = null
    let gone = false
    const nav = navigator as Navigator & { wakeLock?: { request(type: 'screen'): Promise<{ release(): Promise<void> }> } }
    nav.wakeLock?.request('screen').then((l) => {
      if (gone) void l.release().catch(() => {})
      else lock = l
    }).catch(() => {})
    return () => {
      gone = true
      void lock?.release().catch(() => {})
    }
  }, [on])
}

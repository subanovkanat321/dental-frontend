import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { nativePermission, registerNativePush, rememberNativeConnected } from '../native/push'
import { permission, pushSupport, subscribeThisDevice } from './push'

export type PushView = Schemas['PushControllerPushView']

/** Ответ GET /api/push в кэше: его читают «Настройки → Уведомления» и окно после установки (PushPrompt). */
export const PUSH_KEY = ['push'] as const

/**
 * «Включить уведомления в приложение» — одно действие для «Настроек → Уведомления» и окна после
 * установки: разрешение браузера → подписать это устройство → канал APP на сервере.
 * `enable` вызывать прямо из нажатия: Notification.requestPermission браузер разрешает только по
 * жесту пользователя, поэтому он — первым делом, до любых других await.
 * В приложении из магазина (ADR 0010) — то же, но разрешение и токен даёт телефон (src/native/push.ts), а токен
 * уходит на POST /api/push/app-token; ключ браузера (publicKey) там не нужен.
 */
export function useEnablePush() {
  const client = useQueryClient()
  const [allowed, setAllowed] = useState<NotificationPermission>(permission)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const native = pushSupport() === 'native'

  // Разрешение телефона узнаём у самого телефона (в WebView браузерного Notification нет)
  useEffect(() => {
    if (!native) return
    let alive = true
    void nativePermission().then((p) => { if (alive) setAllowed(p) })
    return () => { alive = false }
  }, [native])

  const enableNative = async (): Promise<boolean> => {
    setError(null)
    setBusy(true)
    try {
      const token = await registerNativePush()
      if (token === 'denied') {
        setAllowed('denied')
        return false
      }
      setAllowed('granted')
      await unwrap(api.POST('/api/push/app-token', { body: token }))
      rememberNativeConnected(true)
      client.setQueryData(PUSH_KEY, await unwrap(api.PUT('/api/push/channel', { body: { channel: 'APP' } })))
      return true
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Не получилось подключить уведомления. Проверьте интернет и попробуйте ещё раз.')
      return false
    } finally {
      setBusy(false)
    }
  }

  /** true — подключили (кэш PUSH_KEY уже с каналом APP); false — отказ браузера или ошибка (`error`). */
  const enable = async (publicKey: string | null): Promise<boolean> => {
    if (native) return enableNative()
    if (!publicKey) return false
    setError(null)
    const answer = await Notification.requestPermission()
    setAllowed(answer)
    if (answer !== 'granted') return false
    setBusy(true)
    try {
      const subscription = await subscribeThisDevice(publicKey)
      await unwrap(api.POST('/api/push/subscribe', { body: subscription }))
      client.setQueryData(PUSH_KEY, await unwrap(api.PUT('/api/push/channel', { body: { channel: 'APP' } })))
      return true
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Не получилось подключить уведомления. Обновите страницу и попробуйте ещё раз.')
      return false
    } finally {
      setBusy(false)
    }
  }

  return { enable, allowed, busy, error, setError }
}

import { api, unwrap, type Schemas } from '../api/client'
import { registerNativePush, nativePermission } from '../native/push'
import { currentSubscription, pushSupport, subscribeThisDevice } from '../pwa/push'

/**
 * Уведомления пациенту на телефон (бэкенд — PatientPushController, V464): подписка этого браузера или токен приложения
 * Tish из магазина — на `/api/patient/push/*`. Отдельно от сотрудников (`/api/push`): у пациента нет выбора канала —
 * бот пишет как прежде, push приходит дополнительно, если включён на этом устройстве.
 *
 * Браузерную подписку при «Выключить» не удаляем у браузера, а только с сервера: в том же браузере её может держать и
 * CRM сотрудника (один сайт — один service worker). В localStorage — только метка «приложение подключено» (не ПДн, не токен).
 */
export type PatientPushView = Schemas['PatientPushControllerPatientPushView']

const APP_KEY = 'tish.app.ppush'

function appConnected(): boolean {
  try {
    return localStorage.getItem(APP_KEY) === '1'
  } catch {
    return false
  }
}

function rememberApp(on: boolean): void {
  try {
    if (on) localStorage.setItem(APP_KEY, '1')
    else localStorage.removeItem(APP_KEY)
  } catch {
    // хранилище закрыто — просто не запомним
  }
}

/** Состояние на сервере и «получает ли это устройство». Адрес подписки — в теле POST, не в URL. */
export async function pushStatus(): Promise<PatientPushView> {
  if (pushSupport() === 'native') {
    const view = await unwrap(api.POST('/api/patient/push/status', { body: {} }))
    return { ...view, here: appConnected() && (await nativePermission()) === 'granted' }
  }
  const subscription = await currentSubscription()
  return unwrap(api.POST('/api/patient/push/status', { body: { endpoint: subscription?.endpoint } }))
}

/**
 * Включить на этом устройстве. Вызывать прямо из нажатия: разрешение браузер спрашивает только по жесту, поэтому
 * Notification.requestPermission — первым делом. @return 'denied' — человек (или настройки) запретили уведомления
 */
export async function enablePush(view: PatientPushView): Promise<PatientPushView | 'denied'> {
  if (pushSupport() === 'native') {
    const token = await registerNativePush()
    if (token === 'denied') return 'denied'
    const saved = await unwrap(api.POST('/api/patient/push/app-token', { body: token }))
    rememberApp(true)
    return saved
  }
  if (!view.publicKey) throw new Error('уведомления на сервере выключены')
  const answer = await Notification.requestPermission()
  if (answer !== 'granted') return 'denied'
  const subscription = await subscribeThisDevice(view.publicKey)
  return unwrap(api.POST('/api/patient/push/subscribe', { body: subscription }))
}

/** Выключить на этом устройстве (и перед «Выйти»: следующий человек на этом телефоне не получит чужих уведомлений). */
export async function disablePush(): Promise<PatientPushView | null> {
  if (pushSupport() === 'native') {
    if (!appConnected()) return null
    rememberApp(false)
    const token = await registerNativePush()
    if (token === 'denied') return null
    return unwrap(api.POST('/api/patient/push/unsubscribe', { body: { token: token.token } }))
  }
  const subscription = await currentSubscription()
  if (!subscription) return null
  return unwrap(api.POST('/api/patient/push/unsubscribe', { body: { endpoint: subscription.endpoint } }))
}

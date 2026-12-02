import { nativePlatform } from './native'

/**
 * Уведомления в приложение из магазина (FCM, ADR 0010) — со стороны телефона: разрешение и токен устройства через
 * @capacitor/push-notifications (грузится только в приложении). Токен получает бэкенд (POST /api/push/app-token).
 *
 * Пока только Android: токен iPhone — от Apple (APNs), а сервер шлёт через FCM. Чтобы iPhone дал токен FCM, в приложение
 * нужно добавить Firebase (GoogleService-Info.plist от владельца) — docs/APPS.md, «Уведомления на iPhone».
 */
export const IOS_PUSH_READY = false

/** Приложение может подключить свои уведомления (платформа готова; включён ли FCM на сервере — PushView.nativePush). */
export function nativePushSupported(): boolean {
  const platform = nativePlatform()
  return platform === 'android' || (platform === 'ios' && IOS_PUSH_READY)
}

/** В приложении для iPhone, где уведомления ещё не подключены: подсказка «пока в Telegram». */
export function nativePushLater(): boolean {
  return nativePlatform() === 'ios' && !IOS_PUSH_READY
}

/** Метка «это устройство подключено» — не ПДн и не токен: по ней «Уведомления» показывают «Работает ✓». */
const CONNECTED_KEY = 'tish.app.push'

export function nativeConnected(): boolean {
  try {
    return localStorage.getItem(CONNECTED_KEY) === '1'
  } catch {
    return false
  }
}

export function rememberNativeConnected(on: boolean): void {
  try {
    if (on) localStorage.setItem(CONNECTED_KEY, '1')
    else localStorage.removeItem(CONNECTED_KEY)
  } catch {
    // хранилище закрыто — просто не запомним
  }
}

async function plugin() {
  return (await import('@capacitor/push-notifications')).PushNotifications
}

/** Разрешение телефона на уведомления в виде браузерного: granted / denied / default (ещё не спрашивали). */
export async function nativePermission(): Promise<NotificationPermission> {
  try {
    const state = (await (await plugin()).checkPermissions()).receive
    return state === 'granted' ? 'granted' : state === 'denied' ? 'denied' : 'default'
  } catch {
    return 'default'
  }
}

export type AppToken = { token: string; platform: 'ANDROID' | 'IOS' }

/**
 * Спросить разрешение (если ещё не спрашивали) и получить токен устройства. Отказ — 'denied' вместо токена.
 * Токен приходит событием registration; не пришёл за 15 секунд — ошибка (нет Google Play Services, нет сети).
 */
export async function registerNativePush(): Promise<AppToken | 'denied'> {
  const push = await plugin()
  let state = (await push.checkPermissions()).receive
  if (state === 'prompt' || state === 'prompt-with-rationale') state = (await push.requestPermissions()).receive
  if (state !== 'granted') return 'denied'
  const platform = nativePlatform() === 'ios' ? 'IOS' : 'ANDROID'
  const handles: Promise<{ remove: () => Promise<void> }>[] = []
  try {
    const token = await new Promise<string>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('нет токена уведомлений')), 15_000)
      const done = () => window.clearTimeout(timer)
      handles.push(push.addListener('registration', ({ value }) => { done(); resolve(value) }))
      handles.push(push.addListener('registrationError', ({ error }) => { done(); reject(new Error(error)) }))
      push.register().catch((e: unknown) => { done(); reject(e instanceof Error ? e : new Error(String(e))) })
    })
    return { token, platform }
  } finally {
    // Слушатели — на один раз: при следующем подключении не копятся
    for (const handle of handles) void handle.then((h) => h.remove()).catch(() => {})
  }
}

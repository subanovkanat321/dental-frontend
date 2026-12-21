import { App } from '@capacitor/app'
import { PushNotifications } from '@capacitor/push-notifications'
import { StatusBar, Style } from '@capacitor/status-bar'

import { api } from '../api/client'
import { startLock } from './appLock'
import { nativePlatform, sameSitePath } from './native'
import { installNativeShare } from './share'
import { nativeConnected, nativePermission, nativePushSupported, registerNativePush, rememberNativeConnected } from './push'

/** Ссылку, с которой приложение запустили, открываем один раз: дальше страницы перезагружаются, а запуск тот же. */
const LAUNCH_KEY = 'tish.app.launchUrl'

/**
 * Нативная часть приложения из магазина (ADR 0010): свой кусочек кода, только в приложении.
 * - «Назад» Android: история страницы (карточки и окна CRM кладут в неё свои шаги, lib/back.ts); дальше некуда —
 *   приложение сворачивается, а не закрывается: открыли снова — та же страница без загрузки.
 * - Ссылки https://tish.kg/… (App Links, Universal Links) и нажатие на уведомление — открыть этот адрес здесь.
 * - Полоса статуса на iPhone — светлый текст на фирменном цвете (Android — SystemBars в capacitor.config.ts).
 * - Токен уведомлений меняется (переустановка, Google обновил) — при запуске отдаём серверу свежий.
 * Внешние ссылки (wa.me, tel:, карты, Telegram) Capacitor сам открывает вне приложения: в WebView остаётся только tish.kg.
 */
export function start(): void {
  void App.addListener('backButton', ({ canGoBack }) => {
    if (canGoBack) window.history.back()
    else void App.minimizeApp()
  })
  void App.addListener('appUrlOpen', ({ url }) => open(url))
  // Блокировка по Face ID / отпечатку — если сотрудник включил её в «Моём профиле» (appLock.ts)
  startLock((listener) => App.addListener('appStateChange', listener))
  // «Поделиться» и «Скачать» файлом — системное окно телефона (share.ts)
  installNativeShare()
  void App.getLaunchUrl().then((launch) => {
    if (!launch?.url || alreadyOpened(launch.url)) return
    open(launch.url)
  }).catch(() => {})
  if (nativePlatform() === 'ios') void StatusBar.setStyle({ style: Style.Dark }).catch(() => {})
  if (nativePushSupported()) {
    void PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => {
      const url = (notification.data as { url?: unknown } | undefined)?.url
      if (typeof url === 'string') open(url)
    })
    void refreshToken()
  }
}

/** Открыть адрес нашего сайта в приложении; уже на нём — ничего. */
function open(url: string): void {
  const path = sameSitePath(url)
  if (!path || path === `${window.location.pathname}${window.location.search}${window.location.hash}`) return
  window.location.assign(path)
}

function alreadyOpened(url: string): boolean {
  try {
    if (sessionStorage.getItem(LAUNCH_KEY) === url) return true
    sessionStorage.setItem(LAUNCH_KEY, url)
  } catch {
    // нет хранилища — откроем, повторов не будет: getLaunchUrl на iOS после первого раза пуст
  }
  return false
}

/** Устройство подключали и разрешение есть — тихо обновить токен на сервере. Не вошли (401) — не страшно. */
async function refreshToken(): Promise<void> {
  if (!nativeConnected()) return
  if ((await nativePermission()) !== 'granted') {
    rememberNativeConnected(false)
    return
  }
  try {
    const token = await registerNativePush()
    if (token !== 'denied') await api.POST('/api/push/app-token', { body: token })
  } catch {
    // нет сети или Google Play Services — попробуем при следующем запуске
  }
}

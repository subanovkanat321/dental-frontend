/**
 * CRM внутри Telegram (ADR 0002 бэкенда): та же CRM открывается из бота как Mini App. Тогда вход —
 * подписанная Telegram строка initData (заголовок `Authorization: tma …`, как у старого Mini App),
 * а не cookie сайта. SDK — официальный telegram-web-app.js из index.html; вне Telegram initData пуста.
 */

import type { MouseEvent } from 'react'

import { nav, openOut, outKind } from './outLinks'
import { isLoginPath } from './route'
import { askTelegram, telegramHears } from './telegramBridge'

type BackButton = { show(): void; hide(): void; onClick(cb: () => void): void; offClick(cb: () => void): void }

type MainButton = {
  setText(text: string): void
  show(): void
  hide(): void
  enable(): void
  disable(): void
  showProgress(leaveActive?: boolean): void
  hideProgress(): void
  onClick(cb: () => void): void
  offClick(cb: () => void): void
}

type WebApp = {
  initData: string
  initDataUnsafe?: { user?: { language_code?: string } }
  MainButton?: MainButton
  HapticFeedback?: { notificationOccurred(type: 'success' | 'warning' | 'error'): void; impactOccurred?(style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft'): void; selectionChanged?(): void }
  /** try_browser — открыть сразу во внешнем браузере (Android: chrome); на iPhone Telegram открывает свой */
  openLink?(url: string, options?: { try_browser?: string; try_instant_view?: boolean }): void
  /** t.me-ссылка внутри Telegram (например, «поделиться»), без браузера */
  openTelegramLink?(url: string): void
  /** ios, android, tdesktop, macos, weba… — где открыт Mini App */
  platform?: string
  requestContact?(callback: (shared: boolean) => void): void
  /** Версия Bot API клиента не ниже: requestContact — с 6.9 */
  isVersionAtLeast?(version: string): boolean
  ready(): void
  close?(): void
  expand(): void
  /** Bot API 7.7: свайп по окну больше не сворачивает Mini App */
  disableVerticalSwipes?(): void
  enableVerticalSwipes?(): void
  /** Bot API 7.7: false — свайпы окна выключены (startTelegram выключает их сразу) */
  isVerticalSwipesEnabled?: boolean
  colorScheme?: string
  onEvent?(event: string, cb: () => void): void
  setHeaderColor?(color: string): void
  setBackgroundColor?(color: string): void
  BackButton?: BackButton
  /** Спросить «закрыть?», когда Mini App закрывают с несохранёнными правками (Bot API 6.2) */
  enableClosingConfirmation?(): void
  disableClosingConfirmation?(): void
  /** Bot API 8.0: геопозиция через Telegram (в Mini App браузерная геолокация на части телефонов не работает) */
  LocationManager?: LocationManager
}

/** Геопозиция Telegram (Bot API 8.0): сначала init, потом getLocation; null — пользователь не разрешил. */
export type LocationManager = {
  isInited?: boolean
  isLocationAvailable?: boolean
  init(cb?: () => void): void
  getLocation(cb: (data: { latitude: number; longitude: number } | null) => void): void
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: WebApp
      /** Сам мостик скрипта Telegram: сырые команды и ответы (lib/telegramBridge) */
      WebView?: { onEvent?(event: string, cb: () => void): void; postEvent?(event: string): void }
    }
  }
}

/** Telegram Mini App, если CRM открыта из бота; иначе null (браузер, тесты). */
export function telegram(): WebApp | null {
  const app = window.Telegram?.WebApp
  return app && app.initData ? app : null
}

/** Подпись для входа на ноутбуке (`npm run dev`) — см. startDevLogin. */
let devInitData = ''

/** Заголовок входа для запросов: в Telegram — подпись initData, в браузере — ничего (cookie). */
export function authHeaders(): Record<string, string> {
  const initData = telegram()?.initData || devInitData
  return initData ? { Authorization: `tma ${initData}` } : {}
}

/**
 * Только `npm run dev`: вход без Telegram. Виджет «Войти через Telegram» на localhost не работает,
 * поэтому подпись берём у бэкенда — `/dev/init-data` есть лишь в его профиле local (на проде 404)
 * и подписывает первого из ALLOWED_TELEGRAM_IDS (по умолчанию 1 — админ клиники №1). Бэкенд не в
 * local — ответ не 200, остаётся обычный вход. В сборке (`npm run build`) этого кода нет: вызов —
 * под `import.meta.env.DEV`.
 */
export async function startDevLogin(): Promise<void> {
  if (telegram() || isLoginPath()) return
  try {
    const response = await fetch('/dev/init-data')
    if (response.ok) devInitData = (await response.text()).trim()
  } catch {
    // бэкенд не запущен — экран «Нет связи с сервером» скажет сам
  }
}

/** Сообщить Telegram, что CRM готова: на весь экран, шапка в цвет тёмного меню. */
export function startTelegram(): void {
  const app = telegram()
  if (!app) return
  askTelegram()
  app.ready()
  app.expand()
  // Свайп вниз/вверх в Telegram сворачивает Mini App и тянет всё окно: при прокрутке «плыло» нижнее
  // меню. Свайпы окна выключаем (Bot API 7.7) — прокрутка остаётся обычной; старый Telegram — пропустит
  // Метода нет (клиент старше 7.7) или SDK ругается на версию — пропускаем: остальное важнее.
  // В таких клиентах от случайного «закрыть» страхует enableClosingConfirmation у панелей выбора (lib/unsaved)
  if (!app.isVersionAtLeast || app.isVersionAtLeast('7.7')) {
    try {
      app.disableVerticalSwipes?.()
    } catch {
      // старый клиент
    }
  }
  app.setHeaderColor?.('#0F2A30')
  document.body.classList.add('in-telegram')
}

let swipeHolds = 0
let swipesWereOn = false

/**
 * Пока открыт барабан времени (layout/Wheel) — свайп по окну не сворачивает и не закрывает Mini App
 * (Bot API 7.7). Возвращает «отпустить»: последний отпустивший включает свайпы обратно, только если они
 * были включены до нас — выключенные в startTelegram так и остаются выключенными. Вне Telegram, в старом
 * клиенте (до 7.7) — ничего; там страхует enableClosingConfirmation (lib/unsaved).
 */
export function holdVerticalSwipes(): () => void {
  const app = telegram()
  if (!app?.disableVerticalSwipes || (app.isVersionAtLeast && !app.isVersionAtLeast('7.7'))) return () => {}
  if (swipeHolds++ === 0) {
    swipesWereOn = app.isVerticalSwipesEnabled !== false
    try {
      app.disableVerticalSwipes()
    } catch {
      // SDK ругается на версию — пропускаем
    }
  }
  let released = false
  return () => {
    if (released) return
    released = true
    if (--swipeHolds === 0 && swipesWereOn) {
      try {
        app.enableVerticalSwipes?.()
      } catch {
        // старый клиент
      }
    }
  }
}

/**
 * Внешняя ссылка: в Telegram — его браузером (Mini App не уходит со страницы), иначе — новая вкладка. Telegram страницу не
 * слышит (lib/telegramBridge) — тоже новая вкладка: её он откроет сам. Звонок, SMS, почта, WhatsApp и Telegram — по общему
 * правилу lib/outLinks: у каждого места, где открыта страница, свой способ их открыть.
 */
export function openLink(rawUrl: string): void {
  const url = rawUrl.trim()
  const kind = outKind(url)
  // Ссылки приходят и из данных клиник: открываем только обычные (javascript:, data:, чужие intent: и прочее — нет)
  if (!kind && !/^https?:/i.test(url)) return
  if (kind && openOut({ kind, url })) return
  const app = telegramHears() ? telegram() : null
  if (app?.openLink) app.openLink(url)
  else if (kind && kind !== 'whatsapp' && kind !== 'telegram') nav.go(url)
  else window.open(url, '_blank', 'noopener')
}

/** Нажатие на ссылку в Telegram (окно бота): открываем её сами (openLink). Вне Telegram — обычная ссылка. */
export function inTelegram(url: string): (e: MouseEvent) => void {
  return (e: MouseEvent) => {
    if (!telegram()) return
    e.preventDefault()
    openLink(url)
  }
}

/** Лёгкая вибрация в Telegram: успех, предупреждение, ошибка. Вне Telegram — ничего. */
export function haptic(type: 'success' | 'warning' | 'error'): void {
  telegram()?.HapticFeedback?.notificationOccurred(type)
}

/** Короткий «тук» в Telegram — смена шага без слов (таймер чистки: следующая четверть). Вне Telegram — ничего. */
export function hapticTap(): void {
  telegram()?.HapticFeedback?.impactOccurred?.('medium')
}

/**
 * Еле заметный «тик» выбора — палец провёл по следующему зубу на «Дуге». В Telegram — selectionChanged,
 * в браузере телефона — короткая вибрация (где она есть: Android; iPhone в Safari не вибрирует). На компьютере — ничего.
 */
export function hapticTick(): void {
  const h = telegram()?.HapticFeedback
  if (h?.selectionChanged) {
    h.selectionChanged()
    return
  }
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(6)
  } catch {
    /* вибрация запрещена — без неё */
  }
}

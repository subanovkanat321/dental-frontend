import { inAppBrowser } from './inAppBrowser'
import { formatPhone } from './phone'
import { telegramHears } from './telegramBridge'
import { isAndroid, isWhatsAppIntent, plainWhatsApp, preferredWhatsApp, whatsappParts, whatsappScheme } from './whatsappApp'

/**
 * Ссылки «наружу»: звонок, SMS, почта, WhatsApp, Telegram и календарь. Страницу Tish открывают в разных местах, и одна и та же ссылка
 * ведёт себя там по-разному (владелец 2026-12-28: «кнопки позвонить, написать в тг, в вотсап не работают»):
 *
 * — окно бота (Mini App): tel: не открывает звонилку, а wa.me грузится прямо в окне — открываем через сам Telegram; не слышит
 *   он страницу (lib/telegramBridge) — новой вкладкой: её Telegram отдаёт звонилке, WhatsApp, чату или браузеру сам;
 * — встроенный браузер Telegram (обычная ссылка из чата). Подписи бота там нет, и страница считала себя обычным браузером;
 *   узнаём его по мостику TelegramWebviewProxy. На iPhone wa.me открывается там страницей, а не чатом, — зовём приложение сразу;
 * — обычный браузер — ссылка работает сама; только на Android с двумя WhatsApp открываем выбранный (whatsappApp.ts).
 *
 * Правило одно на все страницы (startOutLinks): новую ссылку «позвонить» отдельно учить не надо. Ушёл человек в другое
 * приложение или нет, видно по странице: осталась на экране — OutLinkHint покажет номер и «Скопировать», чтобы он не застрял.
 */
export type OutKind = 'call' | 'sms' | 'mail' | 'whatsapp' | 'telegram' | 'calendar'

export type OutLink = { kind: OutKind; url: string }

declare global {
  interface Window {
    /** Мостик Telegram: есть и в окне бота, и во встроенном браузере */
    TelegramWebviewProxy?: unknown
  }
}

const SCHEMES = new Map<string, OutKind>([['tel', 'call'], ['sms', 'sms'], ['mailto', 'mail'], ['whatsapp', 'whatsapp'], ['tg', 'telegram'], ['webcal', 'calendar']])
const HOSTS = new Map<string, OutKind>([['wa.me', 'whatsapp'], ['api.whatsapp.com', 'whatsapp'], ['t.me', 'telegram'], ['telegram.me', 'telegram']])

/** Что откроет ссылка вне Tish; обычная страница, пустая или незнакомая ссылка — null. */
export function outKind(url: string): OutKind | null {
  if (isWhatsAppIntent(url)) return 'whatsapp'
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(url)?.[1]?.toLowerCase() ?? ''
  if (scheme !== 'https' && scheme !== 'http') return SCHEMES.get(scheme) ?? null
  try {
    return HOSTS.get(new URL(url).hostname) ?? null
  } catch {
    return null
  }
}

/** Что в ссылке после схемы: «кому» и остальное — sms:+996…?&body=… */
function partsOf(url: string): { to: string; query: URLSearchParams } {
  const rest = url.replace(/^[a-z]+:/i, '')
  const at = rest.indexOf('?')
  return at < 0 ? { to: rest, query: new URLSearchParams() } : { to: rest.slice(0, at), query: new URLSearchParams(rest.slice(at + 1)) }
}

const digitsOf = (text: string) => text.replace(/\D/g, '')

/** Где открыта страница: окно бота, встроенный браузер Telegram или обычный браузер. */
export function place(): 'miniapp' | 'telegram' | 'browser' {
  const app = window.Telegram?.WebApp
  // Без подписи окно бота выдаёт себя платформой: скрипт Telegram получает её только в нём (иначе — unknown)
  if (app && (app.initData || (app.platform && app.platform !== 'unknown'))) return 'miniapp'
  return window.TelegramWebviewProxy ? 'telegram' : 'browser'
}

/** iPad с настольным адресом браузера тоже считаем: пальцем управляют только им. */
const isApple = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1)

/** Переход в этом же окне. Отдельно — чтобы тесты видели адрес: переходов у jsdom нет. */
export const nav = { go(url: string): void { window.location.href = url } }

/**
 * Своя страница /call.html в браузере телефона: там звонилка, «Сообщения», почта, календарь и выбранный WhatsApp открываются.
 * Номер и текст — во фрагменте адреса: на сервер и в его логи он не уходит.
 */
function callPage({ kind, url }: OutLink): string {
  const { to, query } = partsOf(url)
  const wa = kind === 'whatsapp' ? whatsappParts(url) : null
  const target = wa ? new URLSearchParams({ wa: wa.phone, text: wa.text, app: url.includes('com.whatsapp.w4b') ? 'business' : 'personal' })
    : kind === 'sms' ? new URLSearchParams({ sms: digitsOf(to), body: query.get('body') ?? '' })
      : kind === 'mail' ? new URLSearchParams({ mail: to })
        : kind === 'calendar' ? new URLSearchParams({ cal: to.replace(/^\/\/[^/]*/, '') })
          : digitsOf(to)
  return `${window.location.origin}/call.html${document.documentElement.lang === 'ky' ? '?lang=ky' : ''}#${target}`
}

/** Окно бота, а Telegram страницу не слышит: команд нет — открываем новой вкладкой, дальше ссылку ведёт он сам. */
function openWithoutCommands(link: OutLink): void {
  const { kind, url } = link
  // На Android звонилка открывается и простым переходом — без пустой вкладки
  if (kind === 'call' && isAndroid()) {
    nav.go(url)
    return
  }
  const chosen = kind === 'whatsapp' ? preferredWhatsApp(url) : url
  // Номер и почту iPhone отдаёт звонилке и «Почте» прямо из новой вкладки; остальному нужна страница в браузере
  const direct = kind === 'telegram' || (kind === 'whatsapp' && !isWhatsAppIntent(chosen)) || ((kind === 'call' || kind === 'mail') && isApple())
  window.open(direct ? plainWhatsApp(url) : callPage({ kind, url: chosen }), '_blank', 'noopener')
}

/** Открыть так, как умеет место, где открыта страница. false — обычный переход по ссылке сработает сам. */
export function openOut(link: OutLink): boolean {
  watch(link)
  const { kind, url } = link
  const where = place()
  if (where === 'miniapp' && !telegramHears()) {
    openWithoutCommands(link)
    return true
  }
  const app = window.Telegram?.WebApp
  // Адрес tg:// openLink не примет — его обычной ссылкой поймает сам Telegram
  if (where === 'miniapp' && app?.openLink && !/^tg:/i.test(url)) {
    if (kind === 'telegram') {
      // Чат — внутри Telegram: openLink увёл бы на страницу t.me в браузере
      if (app.openTelegramLink && /^https?:\/\/t\.me\//i.test(url)) app.openTelegramLink(url)
      else app.openLink(url)
    } else if (kind === 'whatsapp') {
      // openLink принимает только http(s): выбранный WhatsApp (intent) — через свою страницу в браузере
      const chosen = preferredWhatsApp(url)
      app.openLink(isWhatsAppIntent(chosen) ? callPage({ kind, url: chosen }) : plainWhatsApp(url))
    } else {
      app.openLink(callPage(link))
    }
    return true
  }
  // WhatsApp: на iPhone во встроенном браузере — сразу приложение, на Android — то, что выбрано на этом телефоне
  const target = kind !== 'whatsapp' ? url : where === 'telegram' && isApple() ? whatsappScheme(url) ?? url : preferredWhatsApp(url)
  if (where === 'telegram' && (target !== url || !/^https?:/i.test(url))) nav.go(target)
  else if (target !== url) window.open(target, '_blank', 'noopener')
  else return false
  return true
}

/** Номер, имя или адрес из ссылки — показать и скопировать; в ссылке их нет («поделиться») — null. */
export function outTarget({ kind, url }: OutLink): { show: string; copy: string } | null {
  if (kind === 'telegram') {
    const name = /^https?:\/\/(?:t|telegram)\.me\/(\w{4,32})\/?$/i.exec(url)?.[1]
    return name ? { show: `@${name}`, copy: `@${name}` } : null
  }
  if (kind === 'calendar') return null
  const to = kind === 'whatsapp' ? whatsappParts(url)?.phone ?? '' : partsOf(url).to
  if (kind === 'mail') return to ? { show: to, copy: to } : null
  const digits = digitsOf(to)
  return digits ? { show: formatPhone(digits), copy: `+${digits}` } : null
}

/** Сколько ждём, пока телефон переключится на другое приложение. */
const LEAVE_MS = 1800

let timer: ReturnType<typeof setTimeout> | undefined
let listener: ((stuck: OutLink | null) => void) | null = null

/** Экран, который покажет «Не открылось?» (OutLinkHint). null — человек всё-таки ушёл или нажал другую ссылку. */
export function onStuck(next: (stuck: OutLink | null) => void): () => void {
  listener = next
  const left = () => {
    if (document.visibilityState !== 'hidden') return
    clearTimeout(timer)
    listener?.(null)
  }
  document.addEventListener('visibilitychange', left)
  return () => {
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', left)
    if (listener === next) listener = null
  }
}

const onPhone = () => window.matchMedia?.('(pointer: coarse)').matches ?? false

/**
 * Где переход может сорваться: внутри чужого приложения — любой (кроме чата Telegram из окна бота: его открывает сам Telegram,
 * а окно при этом может остаться на экране), на компьютере — звонок и SMS (звонить нечем).
 */
function mayStick(kind: OutKind): boolean {
  if (kind === 'telegram' && place() === 'miniapp' && telegramHears()) return false
  return place() !== 'browser' || inAppBrowser() !== null || ((kind === 'call' || kind === 'sms') && !onPhone())
}

function watch(link: OutLink): void {
  if (!listener) return
  clearTimeout(timer)
  listener(null)
  if (!mayStick(link.kind)) return
  timer = setTimeout(() => {
    // На компьютере другое окно страницу не прячет, но забирает у неё ввод
    const away = document.visibilityState === 'hidden' || (!onPhone() && !document.hasFocus())
    if (!away) listener?.(link)
  }, LEAVE_MS)
}

/** Одно правило на всю страницу: обычные ссылки (a href) на звонок и мессенджеры. Свой обработчик у ссылки — главнее. */
export function startOutLinks(): () => void {
  const onClick = (e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    const link = e.target instanceof Element ? e.target.closest('a[href]') : null
    // data-plain — «открыть на сайте WhatsApp» в самой подсказке: туда — как есть
    if (!link || link.hasAttribute('data-plain')) return
    const url = link.getAttribute('href')!.trim()
    const kind = outKind(url)
    if (kind && openOut({ kind, url })) e.preventDefault()
  }
  document.addEventListener('click', onClick)
  return () => document.removeEventListener('click', onClick)
}

/**
 * Какой WhatsApp открывать на этом телефоне (владелец 2026-12-02: на телефоне два WhatsApp — обычный и Business, ссылка
 * открывала «не тот»). Ссылку wa.me система отдаёт приложению «по умолчанию»; на Android можно назвать приложение прямо:
 * intent-ссылка с package (com.whatsapp — обычный, com.whatsapp.w4b — Business), а нет такого приложения — Chrome
 * откроет обычную wa.me (browser_fallback_url). На iPhone выбрать нельзя: ссылку забирает то приложение, что выбрала система.
 * Выбор — только этого устройства, в localStorage (личных данных там нет).
 */
export type WaApp = 'any' | 'personal' | 'business'

const KEY = 'tish.whatsapp.app'
const PACKAGE: Record<Exclude<WaApp, 'any'>, string> = { personal: 'com.whatsapp', business: 'com.whatsapp.w4b' }

export function isAndroid(): boolean {
  return typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent)
}

export function getWaApp(): WaApp {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'personal' || v === 'business' ? v : 'any'
  } catch {
    return 'any'
  }
}

export function setWaApp(app: WaApp): void {
  try {
    if (app === 'any') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, app)
  } catch { /* приватный режим — выбор не запомнится */ }
}

/** Наша ссылка в выбранный WhatsApp (её собирает preferredWhatsApp). Чужие intent:// открывают что угодно — их не берём. */
export function isWhatsAppIntent(url: string): boolean {
  return /^intent:\/\/send\/\?[^#]*#Intent;scheme=whatsapp;package=com\.whatsapp(\.w4b)?;/.test(url)
}

/** Обычный адрес той же ссылки: у intent-ссылки он лежит внутри, про запас; у остальных — они сами. */
export function plainWhatsApp(url: string): string {
  const spare = isWhatsAppIntent(url) ? /;S\.browser_fallback_url=([^;]+);/.exec(url)?.[1] : undefined
  return spare ? decodeURIComponent(spare) : url
}

/** Номер и текст из ссылки WhatsApp. Ссылка без номера («поделиться») — пустой номер; не WhatsApp или wa.me/message/… — null. */
export function whatsappParts(url: string): { phone: string; text: string } | null {
  let u: URL
  try { u = new URL(plainWhatsApp(url)) } catch { return null }
  const text = u.searchParams.get('text') ?? ''
  if (u.hostname === 'wa.me') {
    const path = u.pathname.replace(/^\/|\/$/g, '')
    return /^\+?\d*$/.test(path) ? { phone: path.replace(/\D/g, ''), text } : null
  }
  if (u.hostname === 'api.whatsapp.com' && u.pathname.startsWith('/send')) return { phone: (u.searchParams.get('phone') ?? '').replace(/\D/g, ''), text }
  return null
}

const query = ({ phone, text }: { phone: string; text: string }) => [phone && `phone=${phone}`, text && `text=${encodeURIComponent(text)}`].filter(Boolean).join('&')

/**
 * Ссылка WhatsApp (wa.me или api.whatsapp.com/send) — в выбранное приложение на Android. Другие ссылки, другие системы
 * и «как в системе» — без изменений.
 */
export function preferredWhatsApp(url: string, app: WaApp = getWaApp(), android: boolean = isAndroid()): string {
  if (!android || app === 'any') return url
  const parts = whatsappParts(url)
  if (!parts) return url
  return `intent://send/?${query(parts)}#Intent;scheme=whatsapp;package=${PACKAGE[app]};S.browser_fallback_url=${encodeURIComponent(plainWhatsApp(url))};end`
}

/** Прямая ссылка в приложение WhatsApp, мимо страницы wa.me. Открыть нечего (нет ни номера, ни текста) — null. */
export function whatsappScheme(url: string): string | null {
  const parts = whatsappParts(url)
  return parts && (parts.phone || parts.text) ? `whatsapp://send?${query(parts)}` : null
}

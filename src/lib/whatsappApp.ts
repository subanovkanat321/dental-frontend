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

/**
 * Ссылка WhatsApp (wa.me или api.whatsapp.com/send) — в выбранное приложение на Android. Другие ссылки, другие системы
 * и «как в системе» — без изменений.
 */
export function preferredWhatsApp(url: string, app: WaApp = getWaApp(), android: boolean = isAndroid()): string {
  if (!android || app === 'any') return url
  let u: URL
  try { u = new URL(url) } catch { return url }
  let phone: string | null
  if (u.hostname === 'wa.me') phone = u.pathname.replace(/\D/g, '')
  else if (u.hostname === 'api.whatsapp.com' && u.pathname.startsWith('/send')) phone = u.searchParams.get('phone')
  else return url
  const text = u.searchParams.get('text')
  const query = [phone ? `phone=${phone}` : null, text != null ? `text=${encodeURIComponent(text)}` : null].filter(Boolean).join('&')
  return `intent://send/?${query}#Intent;scheme=whatsapp;package=${PACKAGE[app]};S.browser_fallback_url=${encodeURIComponent(url)};end`
}

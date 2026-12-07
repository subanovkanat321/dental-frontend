import type { Schemas } from '../api/client'

export type SignupConfig = Schemas['WhatsAppSignupConfig']

/** Что вернуло окно Meta: одноразовый код (меняет на токен бэкенд — App Secret у фронта нет) и выбранный аккаунт и номер. */
export type SignupResult = { code: string; wabaId?: string; phoneNumberId?: string }

type LoginResponse = { authResponse?: { code?: string } | null }
type FacebookSdk = {
  init: (options: { appId: string; autoLogAppEvents: boolean; xfbml: boolean; version: string }) => void
  login: (callback: (response: LoginResponse) => void, options: Record<string, unknown>) => void
}

declare global {
  interface Window { FB?: FacebookSdk; fbAsyncInit?: () => void }
}

const SDK_URL = 'https://connect.facebook.net/en_US/sdk.js'

let loading: Promise<FacebookSdk> | null = null

/** Facebook JS SDK — только когда руководитель нажал «Подключить WhatsApp»: остальным страницам чужой скрипт не нужен. */
function sdk(config: SignupConfig): Promise<FacebookSdk> {
  if (window.FB) return Promise.resolve(init(window.FB, config))
  loading ??= new Promise<FacebookSdk>((resolve, reject) => {
    window.fbAsyncInit = () => (window.FB ? resolve(init(window.FB, config)) : reject(new Error('sdk')))
    const script = document.createElement('script')
    script.src = SDK_URL
    script.async = true
    script.crossOrigin = 'anonymous'
    script.onerror = () => { loading = null; reject(new Error('sdk')) }
    document.head.appendChild(script)
  })
  return loading
}

function init(fb: FacebookSdk, config: SignupConfig): FacebookSdk {
  fb.init({ appId: config.appId ?? '', autoLogAppEvents: true, xfbml: false, version: config.graphVersion ?? 'v23.0' })
  return fb
}

/** Версия Embedded Signup (Meta сняла v2 и v3 15.10.2026; v5 — с 20.10.2026: приложение WhatsApp Business включено само). */
export const ES_VERSION = 'v5'

/** Что сообщило окно Meta (session info, событие WA_EMBEDDED_SIGNUP). */
export type SessionInfo =
  | { kind: 'done'; wabaId?: string; phoneNumberId?: string; coexistence: boolean }
  | { kind: 'cancel'; step?: string }
  | { kind: 'error'; code?: string; message?: string }

/**
 * Событие окна Meta — только с домена facebook.com, чужие сообщения игнорируем. Готово: v5 — `messaging_account_ids`
 * (бывший WABA), `phone_number_id`, `is_on_biz_app`; v4 — `waba_id`. `FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING` (или
 * `is_on_biz_app`) — номер остался в приложении WhatsApp Business (coexistence): регистрировать его в Cloud API нельзя.
 * Закрыл окно — CANCEL со шагом, ошибка в окне — ERROR с кодом.
 */
export function sessionInfo(event: MessageEvent): SessionInfo | null {
  if (!/(^|\.)facebook\.com$/.test(safeHost(event.origin))) return null
  let data: unknown = event.data
  if (typeof data === 'string') {
    try { data = JSON.parse(data) } catch { return null }
  }
  const d = data as { type?: string; event?: string; data?: Record<string, unknown> } | null
  if (d?.type !== 'WA_EMBEDDED_SIGNUP' || typeof d.event !== 'string') return null
  const info = d.data ?? {}
  if (d.event.startsWith('FINISH')) {
    const accounts = Array.isArray(info.messaging_account_ids) ? info.messaging_account_ids : []
    return {
      kind: 'done',
      wabaId: str(info.waba_id) ?? str(accounts[0]),
      phoneNumberId: str(info.phone_number_id),
      coexistence: d.event === 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING' || info.is_on_biz_app === true,
    }
  }
  if (d.event === 'CANCEL') return { kind: 'cancel', step: str(info.current_step) }
  if (d.event === 'ERROR') return { kind: 'error', code: str(info.error_code), message: str(info.error_message) }
  return null
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v ? v : typeof v === 'number' ? String(v) : undefined
}

function safeHost(origin: string): string {
  try { return new URL(origin).hostname } catch { return '' }
}

/** Параметры FB.login: v5; без coexistence — отказ от онбординга приложения WhatsApp Business (в v5 он включён сам). */
export function loginOptions(config: SignupConfig, coexistence = true): Record<string, unknown> {
  return {
    config_id: config.configId,
    response_type: 'code',
    override_default_response_type: true,
    extras: {
      setup: {},
      version: ES_VERSION,
      ...(coexistence ? {} : { features: [{ name: 'whatsapp_business_app_onboarding', enabled: false }] }),
    },
  }
}

/** Итог окна: подключать (код и аккаунт), закрыл или ошибка — с готовым русским текстом. */
export type SignupOutcome =
  | ({ kind: 'done' } & SignupResult & { coexistence: boolean })
  | { kind: 'cancelled'; text: string }
  | { kind: 'failed'; text: string }

/** Русский текст для отмены и ошибки окна Meta (код — для поддержки; текст Meta по-английски, его не показываем). */
export function outcomeText(info: SessionInfo | null, code: string | null): string {
  if (info?.kind === 'error') {
    return `В окне Meta ошибка${info.code ? ` (код ${info.code})` : ''} — WhatsApp не подключён. Попробуйте ещё раз; повторится — `
      + 'напишите в поддержку Tish и назовите код.'
  }
  if (info?.kind === 'done' && !code) return 'Окно Meta закрыто на последнем шаге — нажмите там «Готово», иначе Tish не получит доступ. Подключите ещё раз.'
  if (info?.kind === 'done' && !info.wabaId) return 'Meta не прислала аккаунт WhatsApp — пройдите окно до конца и нажмите «Готово».'
  return 'Окно Meta закрыто — WhatsApp не подключён. Можно попробовать ещё раз.'
}

/**
 * Открыть окно Meta «Подключить WhatsApp» (ADR 0016 бэкенда), Embedded Signup v5. Номер можно оставить в приложении
 * WhatsApp Business (coexistence) — выбор в самом окне Meta, Tish узнаёт его из события. Номера и токены здесь не
 * логируем и не храним.
 */
export async function embeddedSignup(config: SignupConfig): Promise<SignupOutcome> {
  const fb = await sdk(config)
  let info: SessionInfo | null = null
  const listen = (event: MessageEvent) => {
    const next = sessionInfo(event)
    // «Готово» не затираем поздним CANCEL: закрыть окно на последнем шаге — это тоже готово (документация Meta)
    if (next && !(info?.kind === 'done' && next.kind === 'cancel')) info = next
  }
  window.addEventListener('message', listen)
  try {
    const code = await new Promise<string | null>((resolve) => {
      fb.login((response) => resolve(response.authResponse?.code ?? null), loginOptions(config))
    })
    // Событие окна с аккаунтом обычно приходит раньше кода; на всякий случай ждём его немного
    for (let i = 0; i < 20 && code && info == null; i++) await new Promise((r) => setTimeout(r, 150))
    const got = info as SessionInfo | null
    if (code && got?.kind === 'done' && got.wabaId) {
      return { kind: 'done', code, wabaId: got.wabaId, phoneNumberId: got.phoneNumberId, coexistence: got.coexistence }
    }
    const text = outcomeText(got, code)
    return got?.kind === 'error' || got?.kind === 'done' ? { kind: 'failed', text } : { kind: 'cancelled', text }
  }
  finally {
    window.removeEventListener('message', listen)
  }
}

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

/**
 * Событие окна Meta (Embedded Signup, sessionInfoVersion 3): на «Готово» — ID аккаунта WhatsApp (WABA) и номера. Только с
 * домена facebook.com; чужие сообщения окна игнорируем.
 */
export function sessionInfo(event: MessageEvent): { done: boolean; cancelled: boolean; wabaId?: string; phoneNumberId?: string } | null {
  if (!/(^|\.)facebook\.com$/.test(safeHost(event.origin))) return null
  let data: unknown = event.data
  if (typeof data === 'string') {
    try { data = JSON.parse(data) } catch { return null }
  }
  const d = data as { type?: string; event?: string; data?: { waba_id?: string; phone_number_id?: string } } | null
  if (d?.type !== 'WA_EMBEDDED_SIGNUP') return null
  const done = typeof d.event === 'string' && d.event.startsWith('FINISH')
  return { done, cancelled: d.event === 'CANCEL', wabaId: d.data?.waba_id, phoneNumberId: d.data?.phone_number_id }
}

function safeHost(origin: string): string {
  try { return new URL(origin).hostname } catch { return '' }
}

/**
 * Открыть окно Meta «Подключить WhatsApp» (ADR 0016 бэкенда). @param coexistence номер остаётся в приложении WhatsApp
 * Business на телефоне клиники. Отменил или закрыл окно — null. Номера и токены здесь не логируем и не храним.
 */
export async function embeddedSignup(config: SignupConfig, coexistence: boolean): Promise<SignupResult | null> {
  const fb = await sdk(config)
  let waba: string | undefined
  let phone: string | undefined
  const listen = (event: MessageEvent) => {
    const info = sessionInfo(event)
    if (info?.done) {
      waba = info.wabaId
      phone = info.phoneNumberId
    }
  }
  window.addEventListener('message', listen)
  try {
    const code = await new Promise<string | null>((resolve) => {
      fb.login((response) => resolve(response.authResponse?.code ?? null), {
        config_id: config.configId,
        response_type: 'code',
        override_default_response_type: true,
        extras: {
          setup: {},
          sessionInfoVersion: '3',
          ...(coexistence ? { featureType: 'whatsapp_business_app_onboarding' } : {}),
        },
      })
    })
    if (!code) return null
    // Событие окна с аккаунтом обычно приходит раньше кода; на всякий случай ждём его немного
    for (let i = 0; i < 20 && !waba; i++) await new Promise((r) => setTimeout(r, 150))
    return { code, wabaId: waba, phoneNumberId: phone }
  }
  finally {
    window.removeEventListener('message', listen)
  }
}

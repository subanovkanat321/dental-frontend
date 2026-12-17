/**
 * Вход по отпечатку / Face ID — passkey (WebAuthn, ADR 0018 бэкенда). Только стандартный navigator.credentials, без
 * библиотек: сервер отдаёт запрос JSON-строкой ({"publicKey": …}, двоичное — base64url), здесь двоичное превращаем в
 * байты, спрашиваем телефон и отдаём ответ обратно JSON-строкой. Отпечаток и лицо проверяет сам телефон — ни сайт, ни
 * сервер их не видят.
 * <p>
 * Где не работает — кнопок нет: старый браузер без WebAuthn, Telegram (Mini App открыт во встроенном браузере Telegram,
 * там passkey нет) и приложение Tish из магазина (WebView без разрешения на ключи сайта).
 */
import { isNativeApp } from '../native/native'
import { telegram } from './telegram'

/** Браузер умеет passkey и мы не внутри Telegram или приложения из магазина. */
export function passkeySupported(): boolean {
  try {
    if (telegram() || isNativeApp()) return false
    return typeof window.PublicKeyCredential === 'function' && typeof navigator.credentials?.create === 'function'
      && typeof navigator.credentials?.get === 'function' && window.isSecureContext !== false
  } catch {
    return false
  }
}

/** Где кнопки нет: Telegram, приложение из магазина, старый браузер. Ключи видно и удалить можно и там. */
export const UNSUPPORTED = 'Здесь добавить нельзя: откройте Tish в Safari или Chrome на телефоне (не в Telegram) или в браузере компьютера — там появится кнопка «Добавить».'

/** Название по умолчанию — что за устройство, человек может поправить («Ноутбук на ресепшене»). */
export function deviceName(userAgent = navigator.userAgent): string {
  const ua = userAgent.toLowerCase()
  if (ua.includes('iphone')) return 'iPhone'
  if (ua.includes('ipad')) return 'iPad'
  if (ua.includes('android')) return 'Android'
  if (ua.includes('mac os')) return 'Mac'
  if (ua.includes('windows')) return 'Компьютер Windows'
  return 'Мой телефон'
}

/** Человек закрыл окно телефона или время вышло — не ошибка, просто ничего не делаем. */
export class PasskeyCancelled extends Error {
  constructor() {
    super('Отменено')
    this.name = 'PasskeyCancelled'
  }
}

/** Этот телефон или компьютер уже добавлен (браузер сам узнал ключ из excludeCredentials). */
export const ALREADY_ADDED = 'Этот телефон или компьютер уже добавлен'

export function fromBase64Url(value: string): ArrayBuffer {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((value.length + 3) % 4)
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes.buffer
}

export function toBase64Url(buffer: ArrayBuffer | ArrayBufferView): string {
  const bytes = buffer instanceof ArrayBuffer ? new Uint8Array(buffer) : new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength)
  let binary = ''
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

type Descriptor = { type: 'public-key'; id: string; transports?: string[] }

/** Запрос «добавить ключ» от сервера → объект для navigator.credentials.create. */
export function creationOptions(json: string): CredentialCreationOptions {
  const { publicKey } = JSON.parse(json) as { publicKey: Record<string, unknown> & {
    challenge: string; user: { id: string; name: string; displayName: string }; excludeCredentials?: Descriptor[]
  } }
  return {
    publicKey: {
      ...publicKey,
      challenge: fromBase64Url(publicKey.challenge),
      user: { ...publicKey.user, id: fromBase64Url(publicKey.user.id) },
      excludeCredentials: (publicKey.excludeCredentials ?? []).map((c) => ({ ...c, id: fromBase64Url(c.id) })),
    } as unknown as PublicKeyCredentialCreationOptions,
  }
}

/** Запрос «войти» от сервера → объект для navigator.credentials.get. */
export function requestOptions(json: string): CredentialRequestOptions {
  const { publicKey } = JSON.parse(json) as { publicKey: Record<string, unknown> & { challenge: string; allowCredentials?: Descriptor[] } }
  return {
    publicKey: {
      ...publicKey,
      challenge: fromBase64Url(publicKey.challenge),
      allowCredentials: (publicKey.allowCredentials ?? []).map((c) => ({ ...c, id: fromBase64Url(c.id) })),
    } as unknown as PublicKeyCredentialRequestOptions,
  }
}

type AttestationResponse = AuthenticatorAttestationResponse & { getTransports?: () => string[] }

/** Ответ телефона на «добавить ключ» → JSON-строка для сервера. */
export function attestationJson(credential: PublicKeyCredential): string {
  const response = credential.response as AttestationResponse
  return JSON.stringify({
    type: 'public-key', id: credential.id, rawId: toBase64Url(credential.rawId),
    response: {
      attestationObject: toBase64Url(response.attestationObject),
      clientDataJSON: toBase64Url(response.clientDataJSON),
      transports: typeof response.getTransports === 'function' ? response.getTransports() : [],
    },
    clientExtensionResults: {},
  })
}

/** Ответ телефона на «войти» → JSON-строка для сервера. */
export function assertionJson(credential: PublicKeyCredential): string {
  const response = credential.response as AuthenticatorAssertionResponse
  return JSON.stringify({
    type: 'public-key', id: credential.id, rawId: toBase64Url(credential.rawId),
    response: {
      authenticatorData: toBase64Url(response.authenticatorData),
      clientDataJSON: toBase64Url(response.clientDataJSON),
      signature: toBase64Url(response.signature),
      userHandle: response.userHandle ? toBase64Url(response.userHandle) : null,
    },
    clientExtensionResults: {},
  })
}

/** Ошибку браузера — в понятный ответ: отмена — {@link PasskeyCancelled}, уже добавлен — текст. */
function explain(e: unknown): Error {
  const name = e instanceof DOMException || e instanceof Error ? e.name : ''
  if (name === 'NotAllowedError' || name === 'AbortError') return new PasskeyCancelled()
  if (name === 'InvalidStateError') return new Error(ALREADY_ADDED)
  if (name === 'SecurityError') return new Error('Этот адрес не подходит для входа по отпечатку — откройте Tish по обычной ссылке сайта')
  return new Error('Телефон или браузер не смог создать ключ. Попробуйте ещё раз или другой браузер')
}

/** Спросить телефон: создать ключ. */
export async function createPasskey(optionsJson: string): Promise<string> {
  let credential: Credential | null
  try {
    credential = await navigator.credentials.create(creationOptions(optionsJson))
  } catch (e) {
    throw explain(e)
  }
  if (!credential) throw new PasskeyCancelled()
  return attestationJson(credential as PublicKeyCredential)
}

/** Спросить телефон: подписать вход. */
export async function getPasskey(optionsJson: string): Promise<string> {
  let credential: Credential | null
  try {
    credential = await navigator.credentials.get(requestOptions(optionsJson))
  } catch (e) {
    throw explain(e)
  }
  if (!credential) throw new PasskeyCancelled()
  return assertionJson(credential as PublicKeyCredential)
}

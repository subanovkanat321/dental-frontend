/**
 * Клиника пришла со страницы своей лаборатории: по ссылке из WhatsApp (/l#c.<секрет>, token) или с открытой страницы (/lab/<код>,
 * code). Ждём в браузере, пока человек регистрируется или входит, — потом приложение предложит добавить эту лабораторию. Личных
 * данных в этом нет, срок — месяц.
 */
export type LabInviteRef = { token: string; code?: undefined } | { code: string; token?: undefined }

const KEY = 'lab.invite'
const MONTH_MS = 30 * 24 * 60 * 60_000

export function keepLabInvite(from: LabInviteRef, now = Date.now()): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...from, at: now }))
  } catch {
    // приватный режим — лабораторию добавят руками
  }
}

export function labInvite(now = Date.now()): LabInviteRef | null {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { token?: unknown; code?: unknown; at?: unknown } | null
    if (typeof kept?.at !== 'number' || now - kept.at >= MONTH_MS) return null
    if (typeof kept.token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(kept.token)) return { token: kept.token }
    return typeof kept.code === 'string' && /^[a-z0-9-]{1,60}$/.test(kept.code) ? { code: kept.code } : null
  } catch {
    return null
  }
}

export function dropLabInvite(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // приватный режим
  }
}

/**
 * Клиника пришла со страницы своей лаборатории (/l#c.<секрет>): секрет ждёт в браузере, пока человек регистрируется или входит, —
 * потом приложение предложит добавить эту лабораторию. Личных данных в нём нет, срок — месяц.
 */
const KEY = 'lab.invite'
const MONTH_MS = 30 * 24 * 60 * 60_000

export function keepLabInvite(token: string, now = Date.now()): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ token, at: now }))
  } catch {
    // приватный режим — лабораторию добавят руками
  }
}

export function labInvite(now = Date.now()): string | null {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { token?: unknown; at?: unknown } | null
    return typeof kept?.token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(kept.token) && typeof kept.at === 'number' && now - kept.at < MONTH_MS ? kept.token : null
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

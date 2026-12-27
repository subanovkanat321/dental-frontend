/** Секрет из /x#<секрет> (43 знака base64url); не похоже — null, без запроса. */
export function xrayToken(hash = window.location.hash): string | null {
  const token = hash.replace(/^#/, '')
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null
}

/** Секрет страницы клиники у лаборатории /l#c.<секрет>; не похоже — null. */
export function clientToken(hash = window.location.hash): string | null {
  return hash.startsWith('#c.') ? xrayToken(hash.slice(3)) : null
}

/**
 * Постоянная ссылка лаборатории /l#all.<секрет> — все наряды клиники; /l#all.<секрет>/12 — открыт наряд № 12 («Назад» телефона
 * возвращает к списку). Не похоже — null.
 */
export function boardLink(hash = window.location.hash): { token: string; number: number | null } | null {
  const [, token, number] = /^#all\.([^/]+)(?:\/(\d{1,9}))?$/.exec(hash) ?? []
  return token && xrayToken(token) ? { token, number: number ? Number(number) : null } : null
}

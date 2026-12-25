/** Секрет из /x#<секрет> (43 знака base64url); не похоже — null, без запроса. */
export function xrayToken(hash = window.location.hash): string | null {
  const token = hash.replace(/^#/, '')
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null
}

/** Секрет страницы клиники у лаборатории /l#c.<секрет>; не похоже — null. */
export function clientToken(hash = window.location.hash): string | null {
  return hash.startsWith('#c.') ? xrayToken(hash.slice(3)) : null
}

/** Секрет постоянной ссылки лаборатории /l#all.<секрет> — все наряды клиники; не похоже — null. */
export function boardToken(hash = window.location.hash): string | null {
  return hash.startsWith('#all.') ? xrayToken(hash.slice(5)) : null
}

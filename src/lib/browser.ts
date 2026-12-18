/** Версия Chrome/Edge (Chromium) из строки браузера; не Chromium — null. */
export function chromeMajor(ua: string): number | null {
  const m = /(?:Chrome|CriOS)\/(\d+)/.exec(ua)
  return m?.[1] ? Number(m[1]) : null
}

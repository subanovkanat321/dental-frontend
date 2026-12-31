/** Ссылка в тексте: http(s), до пробела или кавычки; хвостовая пунктуация («…сайт.», «(ссылка)») — не часть адреса. */
const LINK = /https?:\/\/[^\s<>"«»]+/g
const TAIL = /[.,;:!?)\]»”'…]+$/

/** Ролик Tish: файл в /video/ на нашем сервере (RUNBOOK §13а) — показываем плеером, а не ссылкой. */
const VIDEO_PATH = /^\/video\/[A-Za-z0-9][A-Za-z0-9._-]*\.mp4$/
const OUR_HOSTS = ['tish.kg', 'www.tish.kg']

export type Piece = { text: string } | { link: string }

/**
 * Ссылка на наш ролик → путь на этом же сайте («/video/02-zapis-pacienta.mp4»): плеер грузит файл со своего адреса —
 * так велит политика безопасности страницы (CSP: видео только со своего сайта). Чужая ссылка или не ролик — null.
 */
export function videoPath(link: string, host = typeof window === 'undefined' ? '' : window.location.hostname): string | null {
  try {
    const url = new URL(link)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    if (!OUR_HOSTS.includes(url.hostname) && url.hostname !== host) return null
    return VIDEO_PATH.test(url.pathname) ? url.pathname : null
  } catch {
    return null
  }
}

/**
 * Текст сообщения → куски «текст / ссылка» и ролики отдельно. Ссылка на ролик из текста убирается (вместо неё под
 * сообщением будет плеер), вместе с пустыми строками вокруг.
 */
export function splitMessage(text: string, host?: string): { pieces: Piece[]; videos: string[] } {
  const pieces: Piece[] = []
  const videos: string[] = []
  let at = 0
  const push = (s: string) => {
    if (!s) return
    const last = pieces.at(-1)
    if (last && 'text' in last) last.text += s
    else pieces.push({ text: s })
  }
  for (const m of text.matchAll(LINK)) {
    const link = m[0].replace(TAIL, '')
    const start = m.index
    push(text.slice(at, start))
    const video = videoPath(link, host)
    if (video) {
      if (!videos.includes(video)) videos.push(video)
    } else {
      pieces.push({ link })
    }
    at = start + link.length
  }
  push(text.slice(at))
  // Ролик убрали из текста — не оставляем висящих пустых строк в конце и трёх переносов подряд
  const first = pieces[0]
  const last = pieces.at(-1)
  if (videos.length > 0) {
    for (const p of pieces) if ('text' in p) p.text = p.text.replace(/\n{3,}/g, '\n\n')
    if (last && 'text' in last) last.text = last.text.replace(/\s+$/, '')
    if (first && 'text' in first) first.text = first.text.replace(/^\s+/, '')
  }
  return { pieces: pieces.filter((p) => !('text' in p) || p.text !== ''), videos }
}

/** Название закреплённого — первая непустая строка сообщения, не длиннее строки плашки. */
export function pinTitle(m: { text?: string }): string {
  const line = (m.text ?? '').split('\n').map((s) => s.trim()).find(Boolean) ?? 'Сообщение'
  return line.length > 90 ? `${line.slice(0, 89).trimEnd()}…` : line
}

/** Реакции в панели под сообщением — как на сервере (CommunityService.REACTIONS). */
export const REACTIONS = ['👍', '❤️', '🙏', '🔥', '😊']

/**
 * Похоже на данные пациента: номер телефона (9+ цифр подряд, можно с пробелами и дефисами) — перед отправкой
 * переспрашиваем. Не запрет: номер клиники или поставщика в «Работе и объявлениях» — нормально.
 */
export function looksLikePhone(text: string): boolean {
  return /(?:\+?\d[\s-]?){9,}/.test(text)
}

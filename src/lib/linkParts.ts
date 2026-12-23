/** Адрес в тексте: http(s)://… до пробела или кавычки. Знак препинания в конце — не часть адреса. */
const URL_RE = /https?:\/\/[^\s<>"'«»]+/g

export type LinkPart = { text: string; url?: string }

/** Текст по порядку: обычные куски и адреса. Другие схемы (javascript:, data:) адресами не считаются. */
export function linkParts(text: string): LinkPart[] {
  const parts: LinkPart[] = []
  let last = 0
  for (const found of text.matchAll(URL_RE)) {
    const url = found[0].replace(/[.,;:!?)\]]+$/, '')
    if (found.index > last) parts.push({ text: text.slice(last, found.index) })
    parts.push({ text: url, url })
    last = found.index + url.length
  }
  if (last < text.length) parts.push({ text: text.slice(last) })
  return parts
}

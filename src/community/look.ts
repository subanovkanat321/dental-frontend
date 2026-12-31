import type { CSSProperties } from 'react'

import type { Schemas } from '../api/client'
import { addDays, dateOf, timeOf, todayIn } from '../lib/time'

/** Вид сообщений «Сообщества» — общий у клиники (CommunityPage) и кабинета лаборатории (site/lab/LabCommunity). */
type Message = Schemas['CommunityServiceMessageView']

/** Старое сообщение команды — подписано не человеком, а «Команда Tish»: аватар — логотип, имени нет. */
export function oldTeam(m: Message): boolean {
  return m.platform && m.authorName === 'Команда Tish'
}

/** Подряд от одного человека — фото и имя только у первого, как в WhatsApp. */
export function sameAuthor(prev: Message | undefined, m: Message): boolean {
  return Boolean(prev && !prev.deleted && prev.authorName === m.authorName && prev.authorClinic === m.authorClinic
    && prev.platform === m.platform && prev.mine === m.mine)
}

export function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('')
}

/**
 * Свой цвет человека — оттенок по имени (один и тот же человек всегда одного цвета, как в WhatsApp): кружок и имя.
 * Насыщенность и яркость — в community.css, отдельно для светлой и тёмной темы.
 */
export function whoStyle(name: string): CSSProperties {
  let h = 0
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360
  return { '--who': h } as CSSProperties
}

/** Ответ или правка над полем: начало сообщения одной строкой. */
export function short(text: string): string {
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length > 60 ? `${line.slice(0, 59)}…` : line
}

/** Время в списке каналов: сегодня — часы, вчера — словом, раньше — дата. */
export function whenShort(at: string, yesterday = 'вчера', today = todayIn()): string {
  const day = dateOf(at)
  if (day === today) return timeOf(at)
  if (day === addDays(today, -1)) return yesterday
  return `${Number(day.slice(8))}.${day.slice(5, 7)}`
}

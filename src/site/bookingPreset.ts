import type { ServiceGroup } from '../clinic/services'
import { dateOf, timeOf } from '../lib/time'

/**
 * Готовый выбор из ссылки «Свободно сегодня» каталога: /c/<код>?service=<id>&doctor=<id>&at=<начало UTC>#book. Только id и
 * время — данных пациента в адресе нет. Не всё или не то — null: обычная запись с первого шага.
 */
export function presetFromUrl(search = window.location.search): { serviceId: number; doctorId: number; date: string; time: string } | null {
  const p = new URLSearchParams(search)
  const serviceId = Number(p.get('service'))
  const doctorId = Number(p.get('doctor'))
  const at = p.get('at') ?? ''
  if (!Number.isInteger(serviceId) || serviceId <= 0 || !Number.isInteger(doctorId) || doctorId <= 0) return null
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(\.\d+)?Z$/.test(at) || Number.isNaN(Date.parse(at))) return null
  return { serviceId, doctorId, date: dateOf(at), time: timeOf(at) }
}

/** Врач из ссылки «Записаться к врачу» профиля (/c/<код>?doctor=<id>#book): запись сразу к нему; нет или мусор — null. */
export function doctorFromUrl(search = window.location.search): number | null {
  const id = Number(new URLSearchParams(search).get('doctor'))
  return Number.isInteger(id) && id > 0 ? id : null
}

const GROUPS = ['EXAM', 'HYGIENE', 'THERAPY', 'SURGERY', 'PROSTHETICS', 'ORTHODONTICS', 'IMPLANTS', 'AESTHETICS', 'KIDS', 'XRAY'] as const

/** Раздел прайса из «Записаться» страницы услуги (/c/<код>?group=IMPLANTS#book): в записи сразу раскрыт он; не тот — null. */
export function groupFromUrl(search = window.location.search): (typeof GROUPS)[number] | null {
  const g = new URLSearchParams(search).get('group')
  return GROUPS.find((x) => x === g) ?? null
}

/**
 * «Записаться» в карточке раздела и нажатие на услугу в прайсе (как у olio.kg — сразу выбирает причину визита): запись на весь экран с этим
 * разделом — /c/<код>?group=<раздел>#book (WebBooking берёт раздел из адреса); «Назад» в браузере — снова страница.
 */
export function bookGroup(group: ServiceGroup) {
  window.history.pushState({ fromPage: true }, '', `${window.location.pathname}?group=${group}#book`)
  window.dispatchEvent(new HashChangeEvent('hashchange'))
  window.scrollTo?.({ top: 0 })
}

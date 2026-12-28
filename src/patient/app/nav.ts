import type { LineIconName } from '../../layout/LineIcon'
import { HOME, type PapersTab, type Screen } from './model'

/**
 * Разделы приложения пациента: меню слева на компьютере, «таблетка» внизу и «Ещё» на телефоне. Адрес экрана — после решётки
 * (#/visits, #/visit/55, #/family…): «Назад» телефона и браузера возвращает на прошлый экран, обновление страницы оставляет на
 * том же. В адресе только номера записей и планов: имён, телефонов и диагнозов там нет.
 */
export type Section = 'home' | 'visits' | 'family' | 'treatment' | 'papers' | 'bonuses' | 'care' | 'clinics' | 'profile'

/** Компьютер — меню слева; уже — телефон и планшет стоя: «таблетка» внизу. */
export const WIDE = '(min-width: 900px)'

/** tab — подпись в «таблетке», если полное название в неё не помещается (по-кыргызски «Кабыл алуулар»). */
export type SectionInfo = { key: Section; icon: LineIconName; label: string; tab?: string; hint: string; screen: Screen }

/** Порядок — как в меню; hint — подпись плитки в «Ещё». Цвет плитки — класс tone-<раздел> (app.css). */
export const SECTIONS: SectionInfo[] = [
  { key: 'home', icon: 'home', label: 'paHome', hint: '', screen: HOME },
  { key: 'visits', icon: 'visits', label: 'paVisits', tab: 'paVisitsTab', hint: 'paVisitsHint', screen: { name: 'visits' } },
  { key: 'family', icon: 'family', label: 'paFamily', hint: 'paFamilyHint', screen: { name: 'family' } },
  { key: 'treatment', icon: 'tooth', label: 'paTreatment', hint: 'paTreatmentHint', screen: { name: 'treatment' } },
  { key: 'papers', icon: 'receipt', label: 'paPapers', hint: 'paPapersHint', screen: { name: 'papers' } },
  { key: 'bonuses', icon: 'gift', label: 'paBonuses', hint: 'paBonusesHint', screen: { name: 'bonuses' } },
  { key: 'care', icon: 'care', label: 'paCare', hint: 'paCareHint', screen: { name: 'brush' } },
  { key: 'clinics', icon: 'clinics', label: 'paClinics', hint: 'paClinicsHint', screen: { name: 'clinics' } },
  { key: 'profile', icon: 'user', label: 'paProfile', hint: 'paProfileHint', screen: { name: 'profile' } },
]

/** К какому разделу относится экран — он и подсвечен в меню; запись и «Ещё» — ни к какому. */
export function sectionOf(s: Screen): Section | null {
  switch (s.name) {
    case 'home': return 'home'
    case 'visits': case 'booking': case 'ticket': case 'reschedule': return 'visits'
    case 'family': return 'family'
    case 'treatment': case 'plan': case 'teeth': return 'treatment'
    case 'papers': return 'papers'
    case 'bonuses': return 'bonuses'
    case 'brush': return 'care'
    case 'clinics': case 'clinic': case 'doctors': case 'find': case 'opinion': case 'news': return 'clinics'
    case 'profile': case 'privacy': return 'profile'
    case 'more': case 'book': return null
  }
}

/**
 * Экран внутри раздела — над ним видна строка «‹ Назад»: туда, откуда пришли, а открыли по ссылке — к этому экрану. null — сам
 * раздел (из него уходят меню) и запись: у мастера «Назад» свой, по шагам.
 */
export function parentOf(s: Screen): Screen | null {
  switch (s.name) {
    case 'family': return s.add ? { name: 'family' } : null
    case 'booking': return { name: 'visits' }
    case 'ticket': case 'reschedule': return { name: 'booking', id: s.id }
    case 'plan': case 'teeth': return { name: 'treatment' }
    case 'doctors': return { name: 'clinic' }
    case 'clinic': case 'find': case 'opinion': case 'news': return { name: 'clinics' }
    case 'privacy': return { name: 'profile' }
    default: return null
  }
}

const PLAIN = ['treatment', 'bonuses', 'brush', 'clinics', 'clinic', 'doctors', 'find', 'opinion', 'news', 'profile', 'privacy', 'more', 'teeth', 'book'] as const
const TABS: PapersTab[] = ['pay', 'rx', 'images', 'contracts']

/** Адрес экрана. Кого записываем и чьи приёмы смотрим — личное: в адрес не пишем. */
export function hashOf(s: Screen): string {
  switch (s.name) {
    case 'home': return '#/'
    case 'visits': return s.past ? '#/visits/past' : '#/visits'
    case 'booking': return `#/visit/${s.id}`
    case 'ticket': return `#/visit/${s.id}/ticket`
    case 'reschedule': return `#/visit/${s.id}/move`
    case 'family': return s.add ? '#/family/add' : '#/family'
    case 'plan': return s.id ? `#/plan/${s.id}` : '#/plan'
    case 'papers': return s.tab && s.tab !== 'pay' ? `#/papers/${s.tab}` : '#/papers'
    default: return `#/${s.name}`
  }
}

/** Экран по адресу; чужой адрес (раздел сотрудника, данные запуска Telegram) — null. */
export function screenOf(hash: string): Screen | null {
  const [name = '', a = '', b = ''] = hash.replace(/^#\/?/, '').split('/')
  if (!hash.startsWith('#/')) return null
  const id = /^\d{1,18}$/.test(a) ? Number(a) : undefined
  if (name === '') return HOME
  if (name === 'visits') return a === 'past' ? { name: 'visits', past: true } : { name: 'visits' }
  if (name === 'visit') return id == null ? { name: 'visits' } : { name: b === 'ticket' ? 'ticket' : b === 'move' ? 'reschedule' : 'booking', id }
  if (name === 'family') return a === 'add' ? { name: 'family', add: true } : { name: 'family' }
  if (name === 'plan') return id == null ? { name: 'plan' } : { name: 'plan', id }
  if (name === 'papers') return TABS.includes(a as PapersTab) ? { name: 'papers', tab: a as PapersTab } : { name: 'papers' }
  return (PLAIN as readonly string[]).includes(name) ? { name } as Screen : null
}

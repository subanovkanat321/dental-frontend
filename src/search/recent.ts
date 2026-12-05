import type { Schemas } from '../api/client'
import { isAssistant } from '../lib/roles'
import type { SearchItem } from './searchIndex'

type Me = Schemas['BookingViewsMe']

/**
 * «Недавние» в поиске по приложению: последние 5 экранов и действий, открытых через поиск, — на этом устройстве.
 * Храним только ключи экранов (`s:cash/salary`, `a:new-patient`, `h:kassa/rashody`) — без имён, номеров и самих
 * запросов: пациентов сюда не пишем никогда (ключ пациента сюда и не пройдёт — проверка формата ниже).
 */
export const RECENT_KEY = 'crm.search.recent'
const MAX = 5
const ID = /^[psmah]:[a-z0-9/-]{1,80}$/

export function loadRecent(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string' && ID.test(x)).slice(0, MAX) : []
  } catch {
    return []
  }
}

export function pushRecent(id: string): void {
  if (!ID.test(id)) return
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([id, ...loadRecent().filter((x) => x !== id)].slice(0, MAX)))
  } catch {
    // приватный режим — без «Недавних»
  }
}

/** Недавние, которые этой роли видны сейчас (права могли поменяться — чужого экрана не покажем). */
export function recentItems(index: SearchItem[]): SearchItem[] {
  const byId = new Map(index.map((i) => [i.id, i]))
  return loadRecent().flatMap((id) => byId.get(id) ?? [])
}

/** «Часто нужно» — первые дела роли; чего у роли нет, пропускаем. */
const POPULAR: Record<'admin' | 'reception' | 'doctor' | 'assistant' | 'platform', string[]> = {
  admin: ['a:new-appointment', 's:cash/salary', 's:cash/expenses', 's:clinic/staff', 's:clinic/services', 's:settings/messages/reminder', 's:clinic/hours'],
  reception: ['a:new-appointment', 's:patients/booked', 's:patients/calls', 'a:pay', 's:patients/waitlist', 's:clinic/hours', 'a:new-patient'],
  doctor: ['a:new-appointment', 's:patients/all', 's:cash/earnings', 'p:lab', 's:settings/visits/visit-templates', 's:patients/tasks', 's:clinic/hours'],
  assistant: ['p:schedule', 's:patients/all', 's:stock/materials', 'p:lab', 'p:learn', 's:patients/recall'],
  platform: ['s:platform/clinics', 's:platform/feedback', 's:platform/analytics', 's:platform/finance', 's:platform/mailing', 's:platform/health'],
}

export function popularItems(me: Me, index: SearchItem[], skip: string[], count = 6): SearchItem[] {
  const role = !me.doctor ? 'platform' : me.admin ? 'admin' : isAssistant(me) ? 'assistant' : me.reception ? 'reception' : 'doctor'
  const byId = new Map(index.map((i) => [i.id, i]))
  const picked = POPULAR[role].flatMap((id) => (skip.includes(id) ? [] : byId.get(id) ?? []))
  // Не хватило (роль без кассы, частная практика) — первые экраны меню
  for (const i of index) {
    if (picked.length >= count) break
    if (i.group === 'screen' && !skip.includes(i.id) && !picked.includes(i)) picked.push(i)
  }
  return picked.slice(0, count)
}

import { useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../api/client'
import { ageYears, yearsText } from '../lib/age'

export type FamilyOverview = Schemas['FamilyOverviewsOverview']
export type FamilyMember = Schemas['FamilyOverviewsMember']
export type FamilyRow = Schemas['FamilyOverviewsRow']

/**
 * Семья пациента целиком (GET /api/patients/{id}/family/overview): состав с записями и сроками осмотра, деньги семьи —
 * если сотрудник их видит. Не в семье — null. Ключ под ['family']: «Добавить родственника», «Убрать из семьи», оплата за
 * семью и аванс перечитывают и его.
 */
export function useFamilyOverview(patientId: number | null | undefined, enabled = true) {
  return useQuery({
    queryKey: ['family', 'overview', patientId],
    queryFn: async () => (await unwrap(api.GET('/api/patients/{id}/family/overview', { params: { path: { id: patientId! } } }))) ?? null,
    enabled: enabled && patientId != null,
    retry: false,
    staleTime: 30_000,
  })
}

/** Все семьи клиники строками — сегмент «Семьи» и значок семьи у строк «Пациентов». */
export function useFamilyRows(enabled = true) {
  return useQuery({
    queryKey: ['families', 'summary'],
    queryFn: () => unwrap(api.GET('/api/families/summary')),
    enabled,
    staleTime: 60_000,
  })
}

/** Имя для чипа: «Маматов Эмир» → «Эмир» (в клинике пишут «Фамилия Имя»); одно слово — оно и есть. */
export function firstName(fullName?: string): string {
  const words = (fullName ?? '').trim().split(/\s+/)
  return words[1] ?? words[0] ?? ''
}

/** Инициалы в кружок: «Маматов Эмир» → «ЭМ». */
export function initials(fullName?: string): string {
  const words = (fullName ?? '').trim().split(/\s+/).filter(Boolean)
  const [surname, name] = words
  return ((name?.[0] ?? '') + (surname?.[0] ?? '')).toUpperCase() || '?'
}

/** Ребёнок (до 18) — «9 лет» для чипа; взрослый или нет даты — null. */
export function kidAge(birthDate?: string): string | null {
  const years = ageYears(birthDate)
  return years != null && years < 18 ? yearsText(years) : null
}

/** «Семья Маматовых · 4» — подпись чипа в шапке карточки. */
export function familyChipText(f: Pick<FamilyOverview, 'name' | 'members'>): string {
  const n = f.members?.length ?? 0
  return `${f.name || 'Семья'}${n ? ` · ${n}` : ''}`
}

/** «4 человека», «2 человека», «5 человек». */
export function peopleText(n: number): string {
  const m10 = n % 10
  const m100 = n % 100
  return `${n} ${m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? 'человека' : 'человек'}`
}

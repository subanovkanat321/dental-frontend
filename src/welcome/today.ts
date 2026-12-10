import type { Schemas } from '../api/client'
import { plural } from '../lib/plural'

type Me = Schemas['BookingViewsMe']

/** «Доброе утро, Айгуль!» — первое слово имени из профиля; имени нет — «Доброе утро!». */
export function greeting(word: string, fullName?: string | null): string {
  const first = (fullName ?? '').trim().split(/\s+/)[0]
  return first ? `${word}, ${first}!` : `${word}!`
}

/**
 * Чьи приёмы считать в строке заставки: регистратура и руководитель — вся клиника (активные врачи), врач — свои.
 * Ассистент и сотрудник без кресла — ничьи (строки нет). Сервер всё равно отдаёт счёт только тем, кому видно расписание
 * врача (Staff.requireSeesSchedule).
 */
export function todayScope(me: Me): { kind: 'clinic' | 'own'; doctorIds: number[] } | null {
  if (!me.doctor || !me.clinic) return null
  if (me.reception || me.admin) {
    const ids = (me.doctors ?? []).filter((d) => d.active !== false && d.id != null).map((d) => d.id!)
    return ids.length ? { kind: 'clinic', doctorIds: ids } : null
  }
  if (me.doctorId != null && !(me.assistantOf?.length)) return { kind: 'own', doctorIds: [me.doctorId] }
  return null
}

/**
 * Строка под приветствием — только числа, без имён пациентов: «Сегодня у вас 8 приёмов» (врач), «Сегодня в клинике
 * 12 приёмов» (регистратура, руководитель). Свободный день врача — «Свободный день», пустой день клиники — ничего.
 * counts — записи на сегодня по врачам scope (как «N записей сегодня» в выборе врача), null — ещё не загрузились: строки нет.
 */
export function todayLine(kind: 'clinic' | 'own', counts: (number | null | undefined)[]): string | null {
  if (!counts.length || counts.some((c) => c == null)) return null
  const n = counts.reduce<number>((sum, c) => sum + (c ?? 0), 0)
  const visits = `${n} ${plural(n, 'приём', 'приёма', 'приёмов')}`
  if (kind === 'own') return n > 0 ? `Сегодня у вас ${visits}` : 'Свободный день'
  return n > 0 ? `Сегодня в клинике ${visits}` : null
}

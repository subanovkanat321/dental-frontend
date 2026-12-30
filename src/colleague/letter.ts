import type { Schemas } from '../api/client'

type Note = Schemas['VisitNoteView']

export const TO = ['Эндодонтист', 'Хирург', 'Пародонтолог', 'Ортопед', 'Ортодонт', 'Рентген, КТ'] as const
export type To = (typeof TO)[number]

/** О чём просим — чаще всего; одним нажатием, дальше врач правит. */
export const ASKS: Record<To, string[]> = {
  'Эндодонтист': ['Лечение каналов', 'Перелечивание каналов', 'Извлечь фрагмент инструмента', 'Закрыть перфорацию'],
  'Хирург': ['Удаление зуба', 'Удаление зуба мудрости', 'Имплантация', 'Резекция верхушки корня'],
  'Пародонтолог': ['Лечение пародонтита', 'Пластика десны', 'Консультация'],
  'Ортопед': ['Коронка', 'Протезирование', 'Консультация'],
  'Ортодонт': ['Консультация', 'Подготовка к протезированию'],
  'Рентген, КТ': ['КТ зуба', 'КТ челюсти', 'Панорамный снимок', 'Прицельный снимок'],
}

export type Draft = { diagnosis: string; done: string; tooth: string }

/** Заметка этого приёма, а без неё — последняя с диагнозом. */
export function noteFor(notes: Note[], appointmentId?: number): Note | undefined {
  const byTime = [...notes].sort((a, b) => Date.parse(b.startAt ?? '') - Date.parse(a.startAt ?? ''))
  return byTime.find((n) => n.appointmentId === appointmentId) ?? byTime.find((n) => n.sections?.diagnosisCodes?.length || n.sections?.diagnosis?.trim())
}

/** Диагноз, что сделано и зуб — из заметки: врач правит, а не набирает заново. */
export function draftOf(note: Note | undefined, teeth: number[]): Draft {
  const codes = note?.sections?.diagnosisCodes ?? []
  const own = teeth.length ? teeth : [...new Set(codes.flatMap((d) => (d.tooth != null ? [d.tooth] : [])))]
  const picked = codes.filter((d) => d.tooth == null || !own.length || own.includes(d.tooth))
  const diagnosis = [picked.map((d) => `${d.code}${d.title ? ` ${d.title}` : ''}${d.preliminary ? ' (предварительный)' : ''}`).join('; '), note?.sections?.diagnosis?.trim()]
    .filter(Boolean).join(' — ')
  return { diagnosis, done: note?.sections?.treatment?.trim() ?? '', tooth: own.join(', ') }
}

/** Строка в заметку приёма: куда и зачем направили. */
export function recordLine(to: To, tooth: string, ask: string): string {
  return `Направление: ${to.toLowerCase()}${tooth ? `, зуб ${tooth}` : ''}${ask ? ` — ${ask}` : ''}`
}

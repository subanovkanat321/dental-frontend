import type { Schemas } from '../api/client'

export type FileView = Schemas['PatientFilesView']
export type Angle = { code: string; name: string; tip: string }

/** Восемь ракурсов, которые снимают на каждом этапе ортодонтического лечения. Название ракурса — подпись фото в «Снимках и фото». */
export const ANGLES: Angle[] = [
  { code: 'face', name: 'Анфас', tip: 'Лицо прямо, губы спокойно сомкнуты, камера на уровне глаз' },
  { code: 'smile', name: 'Анфас с улыбкой', tip: 'То же место и свет, пациент улыбается' },
  { code: 'profile', name: 'Профиль', tip: 'Правая сторона лица, волосы за ухо, взгляд прямо' },
  { code: 'front', name: 'Зубы прямо', tip: 'Зубы сомкнуты, губы отведены, камера на уровне смыкания' },
  { code: 'right', name: 'Зубы справа', tip: 'Зубы сомкнуты, в кадре от резцов до шестёрки' },
  { code: 'left', name: 'Зубы слева', tip: 'Зубы сомкнуты, в кадре от резцов до шестёрки' },
  { code: 'upper', name: 'Верхняя дуга', tip: 'Через зеркало, вся дуга до последних моляров' },
  { code: 'lower', name: 'Нижняя дуга', tip: 'Через зеркало, язык поднят назад' },
]

const PREFIX = 'Фотопротокол: '
export const captionOf = (a: Angle) => PREFIX + a.name

/** Съёмка одного дня: код ракурса → фото (переснимали в тот же день — последнее). */
export type Shoot = { day: string; photos: Record<string, FileView> }

/** Съёмки из файлов пациента, новые сверху. Фото без даты и с чужой подписью не берём. */
export function shootsOf(files: readonly FileView[]): Shoot[] {
  const byDay = new Map<string, Record<string, FileView>>()
  for (const f of files) {
    const angle = f.kind === 'PHOTO' && f.takenOn ? ANGLES.find((a) => captionOf(a) === f.caption) : undefined
    if (!angle || !f.takenOn) continue
    const day = byDay.get(f.takenOn) ?? {}
    if (!day[angle.code] || day[angle.code]!.id < f.id) day[angle.code] = f
    byDay.set(f.takenOn, day)
  }
  return [...byDay].map(([day, photos]) => ({ day, photos })).sort((a, b) => b.day.localeCompare(a.day))
}

import type { Schemas } from '../api/client'

type Appointment = Schemas['AppointmentView']

/** Приём для подбора: когда и кто. Отменённые и «не пришёл» в подбор не идут ({@link visitsFor}). */
export type Visit = Pick<Appointment, 'id' | 'startAt' | 'endAt' | 'patient' | 'status'>

/** Фото из пачки: файл и время съёмки по EXIF («2026-12-07T14:03:22», местное), null — времени нет. */
export type Shot = { file: File; local: string | null }

/** Группа фото одного приёма; visit null — «Без приёма» (нет времени съёмки или приёма в это время). */
export type Group = { key: string; visit: Visit | null; shots: Shot[] }

/** Запас до начала и после конца приёма: фото «до» снимают, пока пациент садится, «после» — когда встаёт. */
export const MARGIN_MINUTES = 20

/** Бишкек — UTC+6 круглый год (летнего времени нет с 2005-го). */
const BISHKEK_OFFSET_MS = 6 * 3_600_000

/** «2026-12-07T14:03:22» по Бишкеку → момент (мс UTC). */
export function bishkekMs(local: string): number {
  return Date.parse(`${local}Z`) - BISHKEK_OFFSET_MS
}

/** Дата съёмки «2026-12-07» — по ней берём приёмы дня. */
export const dayOf = (local: string) => local.slice(0, 10)

/** Приёмы, к которым может относиться фото: был пациент, приём не отменён и пациент пришёл. */
export function visitsFor(list: Appointment[]): Visit[] {
  return list.filter((a) => a.patient && a.status !== 'CANCELLED' && a.status !== 'NO_SHOW')
}

/**
 * Приём, на котором снято фото: время съёмки внутри приёма ± {@link MARGIN_MINUTES}. Подходят несколько (запас
 * соседних приёмов перекрывается) — тот, внутри которого снято, иначе ближайший по времени. Не подошёл никто — null.
 */
export function visitAt(local: string, visits: Visit[], margin = MARGIN_MINUTES): Visit | null {
  const t = bishkekMs(local)
  const pad = margin * 60_000
  let best: Visit | null = null
  let bestGap = Infinity
  for (const v of visits) {
    const start = Date.parse(v.startAt)
    const end = Date.parse(v.endAt)
    if (t < start - pad || t > end + pad) continue
    const gap = t < start ? start - t : t > end ? t - end : 0
    if (gap < bestGap || (gap === bestGap && best && start > Date.parse(best.startAt))) {
      best = v
      bestGap = gap
    }
  }
  return best
}

/** Пачка фото → группы по приёмам (по времени приёма), «Без приёма» — последней. Внутри группы — по времени съёмки. */
export function groupShots(shots: Shot[], visits: Visit[]): Group[] {
  const groups = new Map<string, Group>()
  for (const shot of shots) {
    const visit = shot.local ? visitAt(shot.local, visits) : null
    const key = visit ? String(visit.id) : 'none'
    const group = groups.get(key) ?? { key, visit, shots: [] }
    group.shots.push(shot)
    groups.set(key, group)
  }
  const byTime = (a: Shot, b: Shot) => (a.local ?? '').localeCompare(b.local ?? '')
  return [...groups.values()]
    .map((g) => ({ ...g, shots: [...g.shots].sort(byTime) }))
    .sort((a, b) => (a.visit ? (b.visit ? a.visit.startAt.localeCompare(b.visit.startAt) : -1) : b.visit ? 1 : 0))
}

/** RAW с фотоаппарата: браузер его не покажет и не ужмёт. */
const RAW = /\.(cr2|cr3|nef|nrw|arw|srf|sr2|dng|raf|orf|rw2|pef|srw|x3f|3fr|iiq)$/i

export const isRaw = (f: File) => RAW.test(f.name)

/** Картинка, которую можно ужать и загрузить — как в «Снимках и фото». */
export const isPhoto = (f: File) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name)

export const RAW_TEXT = 'Это RAW — загрузите JPEG (в камере включите RAW+JPEG)'

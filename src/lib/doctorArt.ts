/**
 * Рисунок вместо фото врача (сайт клиники, страница услуги, CRM «Для пациентов»): пока врач не загрузил фото, на сайте —
 * нарисованный портрет в белом халате, а не стоковое фото чужого человека (оно выглядело бы как выдуманный врач). Вариант
 * выбирается по врачу детерминированно — один и тот же врач всегда с тем же рисунком, у соседей по странице — разные.
 */
export type ArtGender = 'f' | 'm' | 'x'

export const FEMALE_HAIR = ['long', 'bun', 'bob', 'scarf'] as const
export const MALE_HAIR = ['short', 'quiff', 'beard', 'glasses'] as const
export type ArtHair = (typeof FEMALE_HAIR)[number] | (typeof MALE_HAIR)[number]

export type DoctorArtSpec = { gender: ArtGender; hair: ArtHair; skin: number; hairColor: number }

/** Число вариантов цвета кожи и волос в рисунке (DoctorArt). */
export const SKINS = 3
export const HAIR_COLORS = 4

/**
 * Пол по окончанию фамилии или отчества — только чтобы выбрать причёску рисунка: «-ова», «-евна», «кызы» — женский;
 * «-ов», «-ович», «уулу» — мужской; не понять (одно имя) — 'x', рисунок из всех вариантов.
 */
export function guessGender(fullName: string): ArtGender {
  const words = fullName.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (words.some((w) => w === 'кызы' || /(ова|ева|ёва|ина|ына|овна|евна|ична|инична|ская)$/.test(w))) return 'f'
  if (words.some((w) => w === 'уулу' || /(ов|ев|ёв|ин|ын|ович|евич|ич|ский)$/.test(w))) return 'm'
  return 'x'
}

/** FNV-1a: короткий устойчивый хеш строки (одинаковый в любом браузере). */
export function hashSeed(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

/** Что нужно рисунку от врача: id, имя и выбор «мужчина / женщина» (V313, artGender: m, f; null — по фамилии). */
export type ArtDoctor = { id?: number | null; fullName?: string | null; artGender?: string | null }

/** Выбранный вручную пол рисунка (m, f) — или угаданный по фамилии, если не выбран. */
export function artGenderOf(doc: ArtDoctor): ArtGender {
  return doc.artGender === 'm' || doc.artGender === 'f' ? doc.artGender : guessGender(doc.fullName ?? '')
}

/** Вариант рисунка для врача: по id (есть) или по имени — детерминированно; пол — выбранный врачом или по фамилии. */
export function doctorArt(doc: ArtDoctor): DoctorArtSpec {
  const name = doc.fullName ?? ''
  const gender = artGenderOf(doc)
  const h = hashSeed(doc.id != null ? `doctor-${doc.id}` : name)
  const pool: readonly ArtHair[] = gender === 'f' ? FEMALE_HAIR : gender === 'm' ? MALE_HAIR : [...FEMALE_HAIR, ...MALE_HAIR]
  return { gender, hair: pool[h % pool.length]!, skin: (h >>> 4) % SKINS, hairColor: (h >>> 8) % HAIR_COLORS }
}

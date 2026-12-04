/**
 * Фото-примеры для сайта клиники (/c/<код>): пока клиника не загрузила ни одного своего фото, первый экран, «О клинике» и
 * галерея показывают общие фото стоматологии (кабинеты и оборудование без пациентов, Wikimedia Commons — источники и
 * лицензии в public/samples/CREDITS.html), чтобы сайт не выглядел пустым. Честно: на каждом — плашка «Фото-пример», в alt —
 * «Пример фото стоматологии», заголовок галереи не говорит «наша клиника».
 *
 * Правило: есть хоть одно своё фото — на сайте только свои (примеры не смешиваем со своими: иначе пациент не поймёт, где
 * настоящая клиника); своих нет — все примеры. В CRM («Мой сайт», «Фото клиники») — подсказка загрузить свои.
 */
export type SitePhoto = { id: number | string; url: string; caption?: string | null; srcSet?: string; sample?: boolean }

type Lang = 'ru' | 'ky' | 'en'

type Sample = { key: string; ru: string; ky: string; en: string }

/** Порядок важен: первое — в первом экране, второе и третье — в «О клинике», дальше — галерея. */
export const SAMPLES: Sample[] = [
  { key: 'kabinet', ru: 'Кабинет лечения', ky: 'Дарылоо кабинети', en: 'Treatment room' },
  { key: 'kreslo', ru: 'Стоматологическое кресло', ky: 'Стоматологиялык кресло', en: 'Dental chair' },
  { key: 'instrumenty', ru: 'Инструменты', ky: 'Аспаптар', en: 'Instruments' },
  { key: 'rentgen', ru: 'Рентген и 3D-снимки', ky: 'Рентген жана 3D-сүрөттөр', en: 'X-ray and 3D scans' },
  { key: 'kabinet-2', ru: 'Кабинет врача', ky: 'Дарыгердин кабинети', en: 'Dentist’s office' },
  { key: 'sterilizaciya', ru: 'Стерилизация', ky: 'Стерилизация', en: 'Sterilization' },
  { key: 'detskij-ugolok', ru: 'Детский уголок', ky: 'Балдар бурчу', en: 'Kids’ corner' },
]

export const SAMPLE_TEXTS = {
  ru: { badge: 'Фото-пример', alt: 'Пример фото стоматологии' },
  ky: { badge: 'Сүрөт-мисал', alt: 'Стоматологиянын сүрөт-мисалы' },
  en: { badge: 'Sample photo', alt: 'Sample dental photo' },
} as const

/** Адрес файла примера: 1200 px (основной) и 600 px (телефон, srcset). */
export function sampleUrl(key: string, width: 600 | 1200 = 1200): string {
  return `${import.meta.env.BASE_URL}samples/${key}-${width}.webp`
}

/** Все фото-примеры на языке страницы; детской клинике детский уголок — вторым (попадает в «О клинике»). */
export function samplePhotos(lang: Lang, kids = false): SitePhoto[] {
  const list = kids ? [SAMPLES[0]!, SAMPLES.find((s) => s.key === 'detskij-ugolok')!, ...SAMPLES.slice(1).filter((s) => s.key !== 'detskij-ugolok')] : SAMPLES
  return list.map((s) => ({
    id: `sample-${s.key}`, url: sampleUrl(s.key), srcSet: `${sampleUrl(s.key, 600)} 600w, ${sampleUrl(s.key)} 1200w`, caption: s[lang], sample: true,
  }))
}

/** Фото для сайта по правилу выше: свои (хоть одно) — только свои; нет — примеры. */
export function sitePhotos(own: { id: number; url: string; caption?: string | null }[] | null | undefined, lang: Lang, kids = false): { photos: SitePhoto[]; sample: boolean } {
  return own?.length ? { photos: own, sample: false } : { photos: samplePhotos(lang, kids), sample: true }
}

/** alt фото: у примера — «Пример фото стоматологии: Кабинет лечения»; у своего — подпись клиники или запасной текст. */
export function photoAlt(p: SitePhoto, lang: Lang, fallback = ''): string {
  if (p.sample) return `${SAMPLE_TEXTS[lang].alt}: ${p.caption ?? ''}`.replace(/: $/, '')
  return p.caption ?? fallback
}

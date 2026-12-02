import type { Schemas } from '../api/client'

/**
 * Страница клиники как её собственный сайт (V291 бэкенда): что есть в клинике, возраст детей и методики врача, подсказки
 * частых вопросов. Одни слова для «Настройки → О клинике», карточки врача, страницы клиники и каталога.
 */
export type Amenity = Schemas['ClinicProfile']['amenities'][number]

export type AmenityInfo = { code: Amenity; icon: string; ru: string; ky: string; hint?: string }

/** Галочки «Что есть в клинике» — порядок бейджей на странице (как ClinicAmenity бэкенда). */
export const AMENITIES: AmenityInfo[] = [
  { code: 'ANESTHESIA', icon: '😴', ru: 'Лечение под наркозом', ky: 'Наркоз менен дарылоо' },
  { code: 'SEDATION', icon: '💤', ru: 'Седация (во сне)', ky: 'Седация (уйку менен)' },
  { code: 'XRAY_CT', icon: '🩻', ru: 'Свой рентген / КТ на месте', ky: 'Өз рентгени / КТ ушул жерде', hint: 'никуда ехать не нужно' },
  { code: 'MICROSCOPE', icon: '🔬', ru: 'Микроскоп', ky: 'Микроскоп' },
  { code: 'SCANNER_3D', icon: '📐', ru: '3D-сканер (без слепков)', ky: '3D-сканер (калыпсыз)' },
  { code: 'KIDS_ZONE', icon: '🧸', ru: 'Детская зона', ky: 'Балдар бурчу' },
  { code: 'PARKING', icon: '🅿️', ru: 'Парковка', ky: 'Унаа токтотуучу жай' },
  { code: 'CARD', icon: '💳', ru: 'Оплата картой', ky: 'Карта менен төлөө' },
  { code: 'QR', icon: '📱', ru: 'Оплата QR', ky: 'QR менен төлөө' },
  { code: 'INSURANCE', icon: '🛡', ru: 'Работаем с ДМС и страховыми', ky: 'ДМС жана камсыздандыруу менен иштейбиз' },
]

/** Способы оплаты — отдельной строкой в «Как добраться и контакты». */
export const PAYMENT_AMENITIES: Amenity[] = ['CARD', 'QR', 'INSURANCE']

/** «Принимает детей с …»: значение поля врача; 18 — детей не принимает. */
export const CHILDREN_FROM: { value: number; ru: string; ky: string }[] = [
  { value: 18, ru: 'Не принимает детей', ky: 'Балдарды кабыл албайт' },
  { value: 0, ru: 'С первых месяцев (0+)', ky: 'Алгачкы айлардан (0+)' },
  { value: 1, ru: 'С 1 года', ky: '1 жаштан' },
  { value: 3, ru: 'С 3 лет', ky: '3 жаштан' },
  { value: 6, ru: 'С 6 лет', ky: '6 жаштан' },
  { value: 12, ru: 'С 12 лет', ky: '12 жаштан' },
]

/** Бейдж у врача: «👶 Дети с 3 лет», «👶 Дети с первых месяцев»; не принимает или не указано — null. */
export function childrenBadge(from: number | null | undefined, lang: 'ru' | 'ky' = 'ru'): string | null {
  if (from == null || from >= 18) return null
  if (lang === 'ky') return from === 0 ? '👶 Балдар алгачкы айлардан' : `👶 Балдар ${from} жаштан`
  return from === 0 ? '👶 Дети с первых месяцев' : `👶 Дети с ${from} ${from === 1 ? 'года' : 'лет'}`
}

/** Методики — выбор из списка; можно добавить свою. */
export const METHOD_SUGGESTIONS = [
  'All-on-4', 'MARPE', 'Элайнеры', 'Брекеты', 'Микроскоп', 'Работа под наркозом', 'Имплантация', 'Протезирование на имплантах',
  'Лечение каналов под микроскопом',
]

type Faq = Schemas['ClinicProfileFaq']

/**
 * Слоган и частые вопросы на странице клиники на языке страницы. Свои тексты клиники — как есть; не написала — стандартные с
 * сервера (defaults, ClinicSiteDefaults бэкенда: честные общие тексты из её данных, ru и ky); убрала нарочно — null и [].
 * Ответ без defaults (бэкенд старее) — как раньше: свой слоган или fallback.
 */
export function siteTexts(d: { profile?: { slogan?: string; faq: Faq[] }; defaults?: Schemas['ClinicPageControllerDefaults'] },
  lang: 'ru' | 'ky', fallback: string | null = null): { slogan: string | null; faq: Faq[] } {
  const std = d.defaults
  return {
    slogan: std?.slogan ? std[lang].slogan : d.profile?.slogan ?? (std ? null : fallback),
    faq: std?.faq ? std[lang].faq : d.profile?.faq ?? [],
  }
}

/** Подсказки-шаблоны частых вопросов: вопрос подставляется, ответ клиника пишет сама (a — только пример в поле). */
export const FAQ_TEMPLATES: { q: string; a: string }[] = [
  { q: 'Будет ли больно?', a: 'Лечим с современной анестезией — большинство пациентов ничего не чувствуют.' },
  { q: 'Нужно ли есть перед приёмом?', a: 'Да, лучше поесть за 1–2 часа до приёма: после анестезии 2 часа нельзя есть.' },
  { q: 'Есть ли рассрочка?', a: 'Да, на лечение от 20 000 сом — без переплаты, расскажем на консультации.' },
  { q: 'Можно ли с ребёнком?', a: 'Да, принимаем детей. Возьмите любимую игрушку — так спокойнее.' },
  { q: 'Сколько стоит консультация?', a: 'Консультация — 500 сом, при лечении в тот же день бесплатно.' },
]

/** Лет работы: «Работаем с 2012» → 14; не указан или будущий год — null. */
export function yearsSince(year: number | null | undefined, now = new Date()): number | null {
  if (!year) return null
  const n = now.getFullYear() - year
  return n >= 1 ? n : null
}

/** «год / года / лет». */
export function yearsWord(n: number): string {
  const mod100 = n % 100
  const mod10 = n % 10
  if (mod100 >= 11 && mod100 <= 14) return 'лет'
  return mod10 === 1 ? 'год' : mod10 >= 2 && mod10 <= 4 ? 'года' : 'лет'
}

/**
 * Title страницы клиники — как у сайта клиники и как в &lt;title&gt; от nginx (SeoController.clinicTitle бэкенда):
 * «Стоматология «Улыбка» в Бишкеке — врачи, цены, онлайн-запись».
 */
export function clinicTitle(name: string, city?: string | null): string {
  const lower = name.toLowerCase()
  const who = lower.includes('стоматолог') || lower.includes('клиник') || lower.includes('дент') ? name : `Стоматология «${name}»`
  const where = !city ? '' : CITY_IN[city] ? ` ${CITY_IN[city]}` : `, ${city}`
  return `${who}${where} — врачи, цены, онлайн-запись`
}

const CITY_IN: Record<string, string> = {
  Бишкек: 'в Бишкеке', Ош: 'в Оше', 'Джалал-Абад': 'в Джалал-Абаде', Каракол: 'в Караколе', Токмок: 'в Токмоке', Нарын: 'в Нарыне',
  Талас: 'в Таласе', Баткен: 'в Баткене',
}

const WEEK = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY']
const SHORT: Record<'ru' | 'ky', string[]> = {
  ru: ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'],
  ky: ['дш', 'шш', 'шр', 'бш', 'жм', 'иш', 'жк'],
}

/** «пн–сб», «пн–пт, вс», «ежедневно»: рабочие дни клиники коротко, подряд идущие — диапазоном. */
export function daysText(days: string[], lang: 'ru' | 'ky' = 'ru'): string {
  const on = WEEK.map((d) => days.includes(d))
  if (on.every(Boolean)) return lang === 'ru' ? 'ежедневно' : 'күн сайын'
  const parts: string[] = []
  for (let i = 0; i < 7; i++) {
    if (!on[i]) continue
    let j = i
    while (j + 1 < 7 && on[j + 1]) j++
    parts.push(j - i >= 2 ? `${SHORT[lang][i]}–${SHORT[lang][j]}` : j > i ? `${SHORT[lang][i]}, ${SHORT[lang][j]}` : SHORT[lang][i]!)
    i = j
  }
  return parts.join(', ')
}

/** «пн–сб 9:00–19:00» — часы клиники одной строкой; нет часов — null. */
export function hoursLine(hours: { days: string[]; start: string; end: string } | null | undefined, lang: 'ru' | 'ky' = 'ru'): string | null {
  if (!hours?.days.length) return null
  const t = (s: string) => s.slice(0, 5).replace(/^0/, '')
  return `${daysText(hours.days, lang)} ${t(hours.start)}–${t(hours.end)}`
}

/**
 * «О клинике», когда клиника своего текста не написала: честный автотекст только из её данных — город и адрес, сколько
 * врачей, часы, онлайн-запись. Без выдуманных заслуг.
 */
export function autoAbout(d: { city?: string | null; address?: string | null; doctors: unknown[]; hours?: { days: string[]; start: string; end: string } | null;
  bookingUrl?: string | null; telegramUrl?: string | null }, lang: 'ru' | 'ky' = 'ru'): string | null {
  const where = d.address ?? d.city ?? null
  const n = d.doctors.length
  const hours = hoursLine(d.hours, lang)
  const online = Boolean(d.bookingUrl || d.telegramUrl)
  if (lang === 'ky') {
    const facts = [n ? `${n} дарыгер` : null, hours ? `иш убактысы: ${hours}` : null, online ? 'онлайн жазылуу' : null].filter(Boolean)
    if (!where && !facts.length) return null
    return `Стоматология${where ? `, ${where}` : ''}${facts.length ? `: ${facts.join(', ')}` : ''}.`
  }
  const doctorsWord = n % 10 === 1 && n % 100 !== 11 ? 'врач' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'врача' : 'врачей'
  const facts = [n ? `${n} ${doctorsWord}` : null, hours ? `работаем ${hours}` : null, online ? 'запись онлайн' : null].filter(Boolean)
  if (!where && !facts.length) return null
  const city = d.city && !(d.address ?? '').toLowerCase().includes(d.city.toLowerCase()) ? ` в ${d.city === 'Бишкек' ? 'Бишкеке' : d.city}` : ''
  return `Стоматология${city}${d.address ? `, ${d.address}` : ''}${facts.length ? `: ${facts.join(', ')}` : ''}.`
}

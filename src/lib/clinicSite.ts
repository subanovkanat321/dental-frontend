import type { Schemas } from '../api/client'
import { waLink } from './phone'

/** Язык публичных страниц: ru, ky и en (Mini App — только ru и ky). */
type SiteLang = 'ru' | 'ky' | 'en'

/**
 * Страница клиники как её собственный сайт (V291 бэкенда): что есть в клинике, возраст детей и методики врача, подсказки
 * частых вопросов. Одни слова для «Настройки → О клинике», карточки врача, страницы клиники и каталога.
 */
export type Amenity = Schemas['ClinicProfile']['amenities'][number]

export type AmenityInfo = { code: Amenity; icon: string; ru: string; ky: string; en: string; hint?: string }

/** Галочки «Что есть в клинике» — порядок бейджей на странице (как ClinicAmenity бэкенда). */
export const AMENITIES: AmenityInfo[] = [
  { code: 'ANESTHESIA', icon: '😴', ru: 'Лечение под наркозом', ky: 'Наркоз менен дарылоо', en: 'Treatment under general anesthesia' },
  { code: 'SEDATION', icon: '💤', ru: 'Седация (во сне)', ky: 'Седация (уйку менен)', en: 'Sedation (sleep dentistry)' },
  { code: 'XRAY_CT', icon: '🩻', ru: 'Свой рентген / КТ на месте', ky: 'Өз рентгени / КТ ушул жерде', en: 'Own X-ray / CT on site', hint: 'никуда ехать не нужно' },
  { code: 'MICROSCOPE', icon: '🔬', ru: 'Микроскоп', ky: 'Микроскоп', en: 'Microscope' },
  { code: 'SCANNER_3D', icon: '📐', ru: '3D-сканер (без слепков)', ky: '3D-сканер (калыпсыз)', en: '3D scanner (no impressions)' },
  { code: 'KIDS_ZONE', icon: '🧸', ru: 'Детская зона', ky: 'Балдар бурчу', en: 'Kids’ area' },
  { code: 'PARKING', icon: '🅿️', ru: 'Парковка', ky: 'Унаа токтотуучу жай', en: 'Parking' },
  { code: 'CARD', icon: '💳', ru: 'Оплата картой', ky: 'Карта менен төлөө', en: 'Card payment' },
  { code: 'QR', icon: '📱', ru: 'Оплата QR', ky: 'QR менен төлөө', en: 'QR payment' },
  { code: 'INSURANCE', icon: '🛡', ru: 'Работаем с ДМС и страховыми', ky: 'ДМС жана камсыздандыруу менен иштейбиз', en: 'Health insurance accepted' },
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
export function childrenBadge(from: number | null | undefined, lang: SiteLang = 'ru'): string | null {
  if (from == null || from >= 18) return null
  if (lang === 'en') return from === 0 ? '👶 Children from birth' : `👶 Children from ${from}`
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
  page: SiteLang, fallback: string | null = null): { slogan: string | null; faq: Faq[] } {
  // Стандартные тексты присылает сервер только на ru и ky — на English странице берём русские (тексты бэкенда не переводим)
  const lang = page === 'en' ? 'ru' : page
  const std = d.defaults
  return {
    slogan: std?.slogan ? std[lang].slogan : d.profile?.slogan ?? (std ? null : fallback),
    faq: std?.faq ? std[lang].faq : d.profile?.faq ?? [],
  }
}

/**
 * «О клинике» на языке страницы: свой текст клиники; не написала — стандартный с сервера (defaults[lang].about, ClinicSiteDefaults
 * бэкенда: один из 4 вариантов, выбранный по коду клиники); ответ без defaults (бэкенд старее) — автотекст из данных.
 */
export function siteAbout(d: Parameters<typeof autoAbout>[0] & { profile?: { about?: string }; defaults?: Schemas['ClinicPageControllerDefaults'] },
  page: SiteLang): string | null {
  const lang = page === 'en' ? 'ru' : page
  const std = d.defaults
  if (std?.about && std[lang].about) return std[lang].about
  return d.profile?.about ?? autoAbout(d, page)
}

/**
 * «Другой вариант» в CRM: следующий из вариантов стандартного текста по кругу; current не из списка — первый.
 */
export function nextVariant(variants: readonly string[], current: string): string {
  if (!variants.length) return current
  const i = variants.indexOf(current)
  return variants[(i + 1) % variants.length]!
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
 * Название в кавычках: «Улыбка» → «Улыбка»; уже с кавычками — как есть (2026-12-18: было «в «Стоматология «Демо»»»).
 * Так же делает SeoController.quoted бэкенда — для &lt;title&gt; и описания от nginx.
 */
export function quoted(name: string): string {
  return /[«»"“”]/.test(name) ? name : `«${name}»`
}

/**
 * Title страницы клиники — как у сайта клиники и как в &lt;title&gt; от nginx (SeoController.clinicTitle бэкенда):
 * «Стоматология «Улыбка» в Бишкеке — врачи, цены, онлайн-запись».
 */
export function clinicTitle(name: string, city?: string | null, lang: 'ru' | 'ky' | 'en' = 'ru'): string {
  // Выбрали «Кыр» или «Eng» — заголовок вкладки на том же языке (2026-12-18); поисковик видит русский от nginx
  if (lang === 'ky') return `${name}${city ? `, ${city}` : ''} — дарыгерлер, баалар, онлайн жазылуу`
  if (lang === 'en') return `${name}${city ? `, ${city}` : ''} — doctors, prices, online booking`
  const lower = name.toLowerCase()
  const who = lower.includes('стоматолог') || lower.includes('клиник') || lower.includes('дент') ? name : `Стоматология «${name}»`
  return `${who}${inCity(city)} — врачи, цены, онлайн-запись`
}

/** « в Бишкеке», «, Кант» (как склонять — не знаем); города нет — пусто. */
export function inCity(city?: string | null): string {
  return !city ? '' : CITY_IN[city] ? ` ${CITY_IN[city]}` : `, ${city}`
}

const CITY_IN: Record<string, string> = {
  Бишкек: 'в Бишкеке', Ош: 'в Оше', 'Джалал-Абад': 'в Джалал-Абаде', Каракол: 'в Караколе', Токмок: 'в Токмоке', Нарын: 'в Нарыне',
  Талас: 'в Таласе', Баткен: 'в Баткене',
}

const WEEK = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY']
const SHORT: Record<SiteLang, string[]> = {
  ru: ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'],
  en: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
  ky: ['дш', 'шш', 'шр', 'бш', 'жм', 'иш', 'жк'],
}

/** «пн–сб», «пн–пт, вс», «ежедневно»: рабочие дни клиники коротко, подряд идущие — диапазоном. */
export function daysText(days: string[], lang: SiteLang = 'ru'): string {
  const on = WEEK.map((d) => days.includes(d))
  if (on.every(Boolean)) return lang === 'ru' ? 'ежедневно' : lang === 'en' ? 'daily' : 'күн сайын'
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

/**
 * Часы клиники короткими строками, как на визитке: «Пн–Сб: 09:00–19:00», «Вс: выходной». Подряд идущие дни одного вида
 * (рабочие или выходные) — одной строкой; все семь рабочих — «Ежедневно». time у выходных — null. Нет часов — пусто.
 */
export function hoursGroups(hours: { days: string[]; start: string; end: string } | null | undefined, lang: SiteLang = 'ru',
  now = new Date()): { days: string; time: string | null; today: boolean }[] {
  if (!hours?.days.length) return []
  const time = `${hours.start.slice(0, 5)}–${hours.end.slice(0, 5)}`
  const on = WEEK.map((d) => hours.days.includes(d))
  // «Ежедневно» — одна строка, подсвечивать «сегодня» в ней незачем
  if (on.every(Boolean)) return [{ days: lang === 'ru' ? 'Ежедневно' : lang === 'en' ? 'Daily' : 'Күн сайын', time, today: false }]
  const today = bishkekNow(now).day
  const name = (i: number) => SHORT[lang][i]!.charAt(0).toUpperCase() + SHORT[lang][i]!.slice(1)
  const out: { days: string; time: string | null; today: boolean }[] = []
  for (let i = 0; i < 7; i++) {
    let j = i
    while (j + 1 < 7 && on[j + 1] === on[i]) j++
    out.push({ days: j - i >= 2 ? `${name(i)}–${name(j)}` : j > i ? `${name(i)}, ${name(j)}` : name(i), time: on[i] ? time : null, today: today >= i && today <= j })
    i = j
  }
  return out
}

/** «пн–сб 9:00–19:00» — часы клиники одной строкой; нет часов — null. */
export function hoursLine(hours: { days: string[]; start: string; end: string } | null | undefined, lang: SiteLang = 'ru'): string | null {
  if (!hours?.days.length) return null
  const t = (s: string) => s.slice(0, 5).replace(/^0/, '')
  return `${daysText(hours.days, lang)} ${t(hours.start)}–${t(hours.end)}`
}

/**
 * «О клинике», когда клиника своего текста не написала: честный автотекст только из её данных — город и адрес, сколько
 * врачей, часы, онлайн-запись. Без выдуманных заслуг.
 */
export function autoAbout(d: { city?: string | null; address?: string | null; doctors: unknown[]; hours?: { days: string[]; start: string; end: string } | null;
  bookingUrl?: string | null; telegramUrl?: string | null }, lang: SiteLang = 'ru'): string | null {
  const where = d.address ?? d.city ?? null
  const n = d.doctors.length
  const hours = hoursLine(d.hours, lang)
  const online = Boolean(d.bookingUrl || d.telegramUrl)
  if (lang === 'en') {
    const facts = [n ? `${n} ${n === 1 ? 'dentist' : 'dentists'}` : null, hours ? `open ${hours}` : null, online ? 'online booking' : null].filter(Boolean)
    if (!where && !facts.length) return null
    return `Dental clinic${where ? `, ${where}` : ''}${facts.length ? `: ${facts.join(', ')}` : ''}.`
  }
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

/** Открыта ли клиника сейчас (по Бишкеку): «Сейчас открыто до 18:00» или когда откроется — «завтра в 9:00», «в понедельник в 9:00». */
export type OpenState =
  | { open: true; until: string }
  | { open: false; day: 'today' | 'tomorrow' | number; at: string }

const BISHKEK_PARTS = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Bishkek', weekday: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

/** Индекс дня недели (0 — понедельник) и минуты от полуночи по Бишкеку. */
export function bishkekNow(now = new Date()): { day: number; minutes: number } {
  const parts = Object.fromEntries(BISHKEK_PARTS.formatToParts(now).map((p) => [p.type, p.value]))
  const day = WEEK.indexOf(String(parts.weekday).toUpperCase())
  return { day, minutes: Number(parts.hour) * 60 + Number(parts.minute) }
}

/**
 * Сейчас открыто или когда откроется — по часам клиники (рабочие дни, начало и конец). Нет часов — null. day у закрытой:
 * 'today' (ещё не открылась), 'tomorrow' или индекс дня недели (0 — понедельник) следующего рабочего дня.
 */
export function openState(hours: { days: string[]; start: string; end: string } | null | undefined, now = new Date()): OpenState | null {
  if (!hours?.days.length) return null
  const mins = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5))
  const t = (s: string) => s.slice(0, 5).replace(/^0/, '')
  const start = mins(hours.start)
  const end = mins(hours.end)
  const { day, minutes } = bishkekNow(now)
  const works = (i: number) => hours.days.includes(WEEK[(i + 7) % 7]!)
  if (works(day) && minutes >= start && minutes < end) return { open: true, until: t(hours.end) }
  if (works(day) && minutes < start) return { open: false, day: 'today', at: t(hours.start) }
  for (let k = 1; k <= 7; k++) {
    if (works(day + k)) return { open: false, day: k === 1 ? 'tomorrow' : (day + k) % 7, at: t(hours.start) }
  }
  return null
}

const DAY_ACC: Record<SiteLang, string[]> = {
  en: ['on Monday', 'on Tuesday', 'on Wednesday', 'on Thursday', 'on Friday', 'on Saturday', 'on Sunday'],
  ru: ['в понедельник', 'во вторник', 'в среду', 'в четверг', 'в пятницу', 'в субботу', 'в воскресенье'],
  ky: ['дүйшөмбүдө', 'шейшембиде', 'шаршембиде', 'бейшембиде', 'жумада', 'ишембиде', 'жекшембиде'],
}

/** «Сейчас открыто до 18:00» / «Закрыто · откроемся завтра в 9:00»; нет часов — null. */
export function openText(state: OpenState | null, lang: SiteLang = 'ru'): string | null {
  if (!state) return null
  if (lang === 'en') {
    if (state.open) return `Open now until ${state.until}`
    const when = state.day === 'today' ? 'today' : state.day === 'tomorrow' ? 'tomorrow' : DAY_ACC.en[state.day]
    return `Closed · opens ${when} at ${state.at}`
  }
  if (state.open) return lang === 'ru' ? `Сейчас открыто до ${state.until}` : `Азыр ачык, ${state.until} чейин`
  const when = state.day === 'today' ? (lang === 'ru' ? 'сегодня' : 'бүгүн') : state.day === 'tomorrow' ? (lang === 'ru' ? 'завтра' : 'эртең') : DAY_ACC[lang][state.day]
  return lang === 'ru' ? `Закрыто · откроемся ${when} в ${state.at}` : `Жабык · ${when} саат ${state.at} ачылабыз`
}

/**
 * Сколько отзывов с каждой оценкой — полоски 5★…1★ над отзывами: [5, 4, 3, 2, 1] → число. Считает только присланные отзывы
 * (последние с согласием пациента), поэтому подпись у полосок — «по последним N отзывам».
 */
export function starCounts(reviews: { rating: number }[] | null | undefined): { stars: number; count: number }[] {
  const list = reviews ?? []
  return [5, 4, 3, 2, 1].map((stars) => ({ stars, count: list.filter((r) => Math.round(r.rating) === stars).length }))
}

/**
 * Популярные услуги — первыми на сайте клиники, пока список свёрнут: осмотр и консультация (с них начинают), затем по
 * первой услуге каждого раздела по кругу (в разделе — порядок прайса клиники), пока не наберётся limit. Без цены — в конце.
 */
export function popularServices<S extends { group?: string | null; priceSom?: number | null }>(services: S[], order: readonly string[], limit = 8): S[] {
  const out: S[] = []
  const take = (list: S[]) => {
    const byGroup = order.map((g) => list.filter((s) => (s.group ?? 'OTHER') === g && !out.includes(s))).filter((l) => l.length)
    out.push(...(byGroup.find((l) => l[0]?.group === 'EXAM') ?? []).slice(0, Math.max(0, Math.min(2, limit - out.length))))
    const rest = byGroup.map((l) => l.filter((s) => !out.includes(s)))
    for (let round = 0; out.length < limit && rest.some((l) => l.length > round); round++) {
      for (const l of rest) {
        if (out.length >= limit) break
        const s = l[round]
        if (s) out.push(s)
      }
    }
  }
  take(services.filter((s) => s.priceSom != null))
  if (out.length < limit) take(services.filter((s) => s.priceSom == null))
  return out
}

/** WhatsApp клиники с готовым текстом «Здравствуйте, <клиника>! Хочу записаться на приём» — виджет «Связаться» и подвал; номера нет — null. */
export function clinicWaLink(whatsapp: string | null | undefined, name: string, page: SiteLang = 'ru'): string | null {
  if (!whatsapp) return null
  // Сообщение читает администратор клиники — с English страницы пишем по-русски
  const lang = page === 'en' ? 'ru' : page
  const text = lang === 'ru' ? `Здравствуйте, ${name}! Пишу с tish.kg. Хочу записаться на приём` : `Саламатсызбы, ${name}! tish.kg сайтынан жазып жатам. Кабыл алууга жазылгым келет`
  return waLink(whatsapp, text)
}

/** Слова-«род занятий» в названии: монограмма берёт букву не из них, а из имени клиники. */
const GENERIC_WORDS = /^(стоматолог\S*|клиник\S*|центр\S*|семейн\S*|детск\S*|dental|dent|clinic|центр|медицинск\S*|кабинет\S*|лаборатор\S*|зуботехническ\S*|lab|laboratory|студи\S*|ооо|осоо|ип)$/i

/**
 * Буква монограммы рядом с названием на первом экране (своего логотипа у клиники нет): первая буква имени клиники без
 * «Стоматологическая клиника»: «Стоматологическая клиника Ак-Тиш Премиум» → «А», «Улыбка» → «У». Одни общие слова — первая буква.
 */
export function brandInitial(name: string): string {
  const words = name.replace(/[«»"“”„'()]/g, ' ').trim().split(/\s+/).filter(Boolean)
  const word = words.find((w) => !GENERIC_WORDS.test(w)) ?? words[0] ?? 'T'
  return (word.match(/\p{L}|\d/u)?.[0] ?? 'T').toUpperCase()
}

/** Слоган на две части для акцента: до « — » — основная мысль, после — выделенный хвост; без тире — tail null. */
export function sloganParts(slogan: string): { lead: string; tail: string | null } {
  const i = slogan.indexOf(' — ')
  return i > 0 ? { lead: slogan.slice(0, i), tail: slogan.slice(i + 3) } : { lead: slogan, tail: null }
}

/** Длина названия для размера шрифта: короткое — крупно, длинное — мельче, чтобы ложилось в 2 строки. */
export function nameSize(name: string): 's' | 'm' | 'l' {
  const n = name.trim().length
  return n > 26 ? 'l' : n > 16 ? 'm' : 's'
}

/** «Айгерим Тестова Бакытовна» → «Айгерим Т.»: врач на первом экране — коротко. */
export function doctorShort(fullName: string): string {
  const [first, last] = fullName.trim().split(/\s+/)
  return last ? `${first} ${last.charAt(0)}.` : (first ?? '')
}

type SiteColor = NonNullable<Schemas['ClinicProfile']['siteColor']>
type Audience = NonNullable<Schemas['ClinicProfile']['audience']>

/** Класс палитры сайта клиники (V305/V310 бэкенда): бирюзовый — без класса, синий и детский — свои токены в clinicSite.css. */
export function siteColorClass(color: SiteColor | null | undefined): string {
  return color === 'BLUE' ? 'site-color-blue' : color === 'KIDS' ? 'site-color-kids' : ''
}

/** То же с пробелом впереди — для className корня страницы; бирюзовый — пусто. */
export function siteColorSuffix(color: SiteColor | null | undefined): string {
  const c = siteColorClass(color)
  return c ? ` ${c}` : ''
}

/** Профиль клиники (V310): нет в ответе (старый бэкенд) — «взрослая и детская». */
export function audienceOf(profile: { audience?: Audience | null } | null | undefined): Audience {
  return profile?.audience ?? 'MIXED'
}

/**
 * С какого возраста принимают детей — самый младший возраст у врачей (0–12); 18 и «не указано» — не в счёт. Взрослая клиника —
 * null: о детях на сайте ни слова (V310).
 */
export function kidsFrom(d: { doctors: { childrenFrom?: number | null }[]; profile?: { audience?: Audience | null } | null }): number | null {
  if (audienceOf(d.profile) === 'ADULTS') return null
  const ages = d.doctors.map((x) => x.childrenFrom).filter((a): a is number => a != null && a < 18)
  return ages.length ? Math.min(...ages) : null
}

/**
 * Адрес встраиваемой карты клиники — виджет Яндекс Карт (без ключа API; хост yandex.ru разрешён в CSP frame-src nginx):
 * центр и метка — точка клиники, масштаб 16 (видны соседние улицы). В адресе только координаты клиники — ничего о посетителе.
 */
export function clinicMapSrc(lat: number, lon: number): string {
  const ll = `${lon.toFixed(6)},${lat.toFixed(6)}`
  return `https://yandex.ru/map-widget/v1/?ll=${ll}&z=16&pt=${ll},pm2rdm&lang=ru_RU`
}

import { distanceKm, kmText, type GeoPoint } from './catalogFilter'
import { cityName } from './clinicSearch'
import { languageName } from './doctorLanguages'
import { plural } from './plural'
import { timeOf, todayIn, dateOf } from './time'

/**
 * «Подобрать клинику» на главной tish.kg и в каталоге /clinics (2026-12-02, владелец: «крутые штучки, которых нет в 2ГИС и
 * Instagram»): одна кнопка — один ответ. «Дешевле всего», «Лучшая оценка», «Ближе всего», «Свободно сегодня», «Вечером»,
 * «В выходные», «Рассрочка», «Детский врач», языки — и у каждой клиники строка «почему она здесь». Только показ: цены,
 * оценки, часы и свободное время присылает сервер (/web/clinics, /web/free-today); фронт их сравнивает и объясняет.
 * Где пациент — только в памяти страницы (lib/nearMe), на сервер не уходит.
 */
export type PresetKey = 'cheap' | 'rating' | 'near' | 'today' | 'evening' | 'weekend' | 'installments' | 'kids' | 'ky' | 'en'

export const PRESETS: readonly PresetKey[] = ['cheap', 'rating', 'near', 'today', 'evening', 'weekend', 'installments', 'kids', 'ky', 'en']

type Lang = 'ru' | 'ky' | 'en'

/** Что нужно от клиники каталога (DirectoryControllerClinic). */
export type PickClinic = {
  name?: string | null
  pageUrl: string
  city?: string | null
  address?: string | null
  services?: { name: string; priceSom?: number | null; group?: string | null; topics?: string[] | null }[] | null
  rating?: { average?: number | null; count?: number | null } | null
  openNow?: boolean | null
  weekends?: boolean | null
  evenings?: boolean | null
  kids?: boolean | null
  /** профиль клиники (V310 бэкенда): KIDS — «Детская клиника» в «почему здесь» */
  audience?: 'MIXED' | 'KIDS' | 'ADULTS' | null
  installments?: boolean | null
  verified?: boolean | null
  lat?: number | null
  lon?: number | null
  doctors: { languages?: string[] | null }[]
}

/** Ближайшее свободное окно клиники (из /web/free-today): когда и ссылка на запись сразу на это время. */
export type FreeSlot = { startAt: string; bookingUrl: string }

/**
 * Оценка «по-честному» (байесовское среднее) плюс правило: клиника, где отзывов меньше {@link FEW_REVIEWS}, не выше клиник, где
 * их достаточно.: к оценкам клиники добавляем {@link PRIOR} «средних» оценок каталога. У клиники
 * с 5 отзывами по 5,0 итог ниже, чем у клиники с 80 отзывами по 4,8: мало отзывов — мало уверенности.
 */
export const PRIOR = 10

/** Меньше — пишем «мало отзывов». */
export const FEW_REVIEWS = 10

export function bayes(average: number, count: number, mean: number, prior = PRIOR): number {
  return (prior * mean + average * count) / (prior + count)
}

/** Средняя оценка каталога (по всем оценкам, не по клиникам); оценок нет — 4,5. */
export function catalogMean(clinics: PickClinic[]): number {
  let sum = 0
  let n = 0
  for (const c of clinics) {
    if (c.rating?.average != null && c.rating.count) {
      sum += c.rating.average * c.rating.count
      n += c.rating.count
    }
  }
  return n ? sum / n : 4.5
}

/** Цена «от» клиники по теме страницы цен (как таблица /prices: только цены больше нуля). */
export function topicPrice(c: PickClinic, topic: string): number | null {
  const prices = (c.services ?? []).filter((s) => s.topics?.includes(topic) && s.priceSom != null && s.priceSom > 0).map((s) => s.priceSom!)
  return prices.length ? Math.min(...prices) : null
}

/** Цена «входа» без выбранной услуги — консультация или осмотр («Консультация стоматолога» страниц цен). */
export const ENTRY_TOPIC = 'konsultaciya-stomatologa'

/** «в Бишкеке» / «Бишкекте». */
const CITY_IN: Record<string, [string, string]> = {
  Бишкек: ['в Бишкеке', 'Бишкекте'], Ош: ['в Оше', 'Ошто'], 'Джалал-Абад': ['в Джалал-Абаде', 'Жалал-Абадда'],
  Каракол: ['в Караколе', 'Караколдо'], Токмок: ['в Токмоке', 'Токмокто'], 'Кара-Балта': ['в Кара-Балте', 'Кара-Балтада'],
  Нарын: ['в Нарыне', 'Нарында'], Талас: ['в Таласе', 'Таласта'], Баткен: ['в Баткене', 'Баткенде'],
  'Чолпон-Ата': ['в Чолпон-Ате', 'Чолпон-Атада'], Кант: ['в Канте', 'Кантта'], Балыкчы: ['в Балыкчы', 'Балыкчыда'],
  Узген: ['в Узгене', 'Өзгөндө'], 'Кара-Суу': ['в Кара-Суу', 'Кара-Сууда'], 'Кызыл-Кия': ['в Кызыл-Кие', 'Кызыл-Кыяда'],
  'Майлуу-Суу': ['в Майлуу-Суу', 'Майлуу-Сууда'], 'Таш-Кумыр': ['в Таш-Кумыре', 'Таш-Көмүрдө'], 'Кара-Куль': ['в Кара-Куле', 'Кара-Көлдө'],
  Сокулук: ['в Сокулуке', 'Сокулукта'], Беловодское: ['в Беловодском', 'Петровкада'],
}

/** «в Бишкеке», «Бишкекте»; без города — «в каталоге» / «каталогдо». */
export function cityIn(city: string | null | undefined, lang: Lang): string {
  if (!city) return lang === 'ky' ? 'каталогдо' : lang === 'en' ? 'in the catalog' : 'в каталоге'
  if (lang === 'en') return `in ${cityName(city, 'en')}`
  return CITY_IN[city]?.[lang === 'ky' ? 1 : 0] ?? (lang === 'ky' ? `${city} шаарында` : `в г. ${city}`)
}

const som = (n: number) => new Intl.NumberFormat('ru-RU').format(n)
const one = (n: number) => new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(n)

/** «по 1 проверенному отзыву», «по 37 проверенным отзывам». */
const byReviews = (n: number) => `по ${n} ${plural(n, 'проверенному отзыву', 'проверенным отзывам', 'проверенным отзывам')}`

export const PICK_TEXTS = {
  ru: {
    presets: {
      cheap: 'Дешевле всего', rating: 'Лучшая оценка', near: 'Ближе всего', today: 'Свободно сегодня', evening: 'Вечером',
      weekend: 'В выходные', installments: 'Рассрочка', kids: 'Детский врач', ky: 'Кыргызча', en: 'English',
    } satisfies Record<PresetKey, string>,
    price: (what: string, n: number) => `${what} — от ${som(n)} сом`,
    cheapest: (where: string) => `дешевле всех ${where}`,
    cheapestTie: (where: string) => `самая низкая цена ${where}`,
    rating: (avg: number, n: number) => `★ ${one(avg)} ${byReviews(n)}`,
    few: (avg: number, n: number) => `★ ${one(avg)} · мало отзывов (${n})`,
    best: (where: string) => `лучшая оценка ${where}`,
    away: (km: string) => `${km} от вас`,
    today: (time: string) => `Сегодня свободно в ${time}`,
    tomorrow: (time: string) => `Завтра свободно в ${time}`,
    evening: 'Принимают до 19:00 и позже',
    weekend: 'Работают в субботу или воскресенье',
    installments: 'Есть рассрочка',
    kids: 'Принимают детей',
    kidsClinic: 'Детская клиника — лечат только детей',
    speaks: (language: string) => `Врач говорит: ${language}`,
    verified: '✓ Проверена Tish',
    openNow: 'Открыто сейчас',
    entry: 'Консультация',
  },
  ky: {
    presets: {
      cheap: 'Эң арзан', rating: 'Эң жакшы баа', near: 'Эң жакын', today: 'Бүгүн бош', evening: 'Кечинде',
      weekend: 'Дем алышта', installments: 'Бөлүп төлөө', kids: 'Балдар дарыгери', ky: 'Кыргызча', en: 'English',
    } satisfies Record<PresetKey, string>,
    price: (what: string, n: number) => `${what} — ${som(n)} сомдон`,
    cheapest: (where: string) => `${where} эң арзан`,
    cheapestTie: (where: string) => `${where} эң төмөнкү баа`,
    rating: (avg: number, n: number) => `★ ${one(avg)} — ${n} текшерилген пикир боюнча`,
    few: (avg: number, n: number) => `★ ${one(avg)} · пикир аз (${n})`,
    best: (where: string) => `${where} эң жакшы баа`,
    away: (km: string) => `сизден ${km}`,
    today: (time: string) => `Бүгүн ${time} бош`,
    tomorrow: (time: string) => `Эртең ${time} бош`,
    evening: '19:00гө чейин жана кечирээк кабыл алышат',
    weekend: 'Ишемби же жекшембиде иштейт',
    installments: 'Бөлүп төлөө бар',
    kids: 'Балдарды кабыл алышат',
    kidsClinic: 'Балдар клиникасы — балдарды гана дарылашат',
    speaks: (language: string) => `Дарыгер сүйлөйт: ${language}`,
    verified: '✓ Tish текшерген',
    openNow: 'Азыр ачык',
    entry: 'Консультация',
  },
  en: {
    presets: {
      cheap: 'Cheapest', rating: 'Top rated', near: 'Nearest', today: 'Free today', evening: 'Evenings',
      weekend: 'Weekends', installments: 'Installments', kids: 'Kids’ dentist', ky: 'Kyrgyz', en: 'English',
    } satisfies Record<PresetKey, string>,
    price: (what: string, n: number) => `${what} — from ${new Intl.NumberFormat('en-GB').format(n)} som`,
    cheapest: (where: string) => `cheapest ${where}`,
    cheapestTie: (where: string) => `lowest price ${where}`,
    rating: (avg: number, n: number) => `★ ${avg.toFixed(1)} from ${n} verified ${n === 1 ? 'review' : 'reviews'}`,
    few: (avg: number, n: number) => `★ ${avg.toFixed(1)} · few reviews (${n})`,
    best: (where: string) => `top rated ${where}`,
    away: (km: string) => `${km} from you`,
    today: (time: string) => `Free today at ${time}`,
    tomorrow: (time: string) => `Free tomorrow at ${time}`,
    evening: 'Open until 7 pm or later',
    weekend: 'Open on Saturday or Sunday',
    installments: 'Installments available',
    kids: 'Sees children',
    kidsClinic: 'Children’s clinic — treats children only',
    speaks: (language: string) => `The dentist speaks ${language}`,
    verified: '✓ Verified by Tish',
    openNow: 'Open now',
    entry: 'Consultation',
  },
}

/**
 * Оценка клиники строкой: «★ 5,0 по 18 проверенным отзывам», меньше {@link FEW_REVIEWS} — «★ 4,6 · мало отзывов (5)»;
 * оценок нет — null. Та же строка в подборке и на карточке клиники главной.
 */
export function ratingLine(rating: PickClinic['rating'], lang: Lang): string | null {
  const avg = rating?.average
  const count = rating?.count ?? 0
  if (avg == null || count <= 0) return null
  const t = PICK_TEXTS[lang]
  return count < FEW_REVIEWS ? t.few(avg, count) : t.rating(avg, count)
}

/** Почему клиника в подборке: главная причина (выделена) и ещё одна-две. */
export type Reason = { text: string; main?: boolean }

export type PickRow<C extends PickClinic> = { c: C; reasons: Reason[]; price: number | null; score: number | null; km: number | null; free: FreeSlot | null }

export type PickInput<C extends PickClinic> = {
  clinics: C[]
  preset: PresetKey | null
  /** выбранная услуга — тема страницы цен; null — без услуги */
  topic: string | null
  /** «Лечение кариеса» — как назвать услугу в строке цены */
  topicLabel?: string
  city: string
  lang: Lang
  near?: GeoPoint | null
  /** окна «Свободно сегодня» по pageUrl клиники */
  free?: Map<string, FreeSlot>
  /** «Ближе всего» без геопозиции: слова района или улицы — по адресу */
  district?: string
  /** «сейчас» — для тестов */
  now?: Date
}

const hasLang = (c: PickClinic, code: string) => c.doctors.some((d) => d.languages?.includes(code))

/** Подходит ли клиника под кнопку-фильтр (у «сортировок» — все, кроме тех, где нечем сравнить). */
function fits(c: PickClinic, preset: PresetKey | null, x: { price: number | null; score: number | null; km: number | null; free: FreeSlot | null; district: boolean }): boolean {
  switch (preset) {
    case 'cheap': return x.price != null
    case 'rating': return x.score != null
    case 'near': return x.km != null || x.district
    case 'today': return x.free != null
    case 'evening': return Boolean(c.evenings)
    case 'weekend': return Boolean(c.weekends)
    case 'installments': return Boolean(c.installments)
    case 'kids': return Boolean(c.kids)
    case 'ky': case 'en': return hasLang(c, preset)
    default: return true
  }
}

const words = (s: string) => s.toLowerCase().replaceAll('ё', 'е').split(/[\s,.]+/).filter((w) => w.length >= 3)

/**
 * Подборка: только клиники выбранного города (пусто — все), с услугой — только те, где она есть в прайсе; затем кнопка —
 * фильтр и порядок; у каждой — «почему здесь». Без кнопки — сначала с лучшей оценкой «по-честному», потом дешевле.
 */
export function pickClinics<C extends PickClinic>(input: PickInput<C>): PickRow<C>[] {
  const { clinics, preset, topic, city, lang, near = null, free = new Map(), district = '' } = input
  const t = PICK_TEXTS[lang]
  const inCity = clinics.filter((c) => !city || c.city === city)
  const mean = catalogMean(inCity)
  const priceTopic = topic ?? (preset === 'cheap' ? ENTRY_TOPIC : null)
  const priceLabel = topic ? input.topicLabel ?? '' : t.entry
  const want = words(district)
  const rows = inCity.map((c) => {
    const price = priceTopic ? topicPrice(c, priceTopic) : null
    const avg = c.rating?.average
    const count = c.rating?.count ?? 0
    const score = avg != null && count > 0 ? bayes(avg, count, mean) : null
    const km = near && c.lat != null && c.lon != null ? distanceKm(near, { lat: c.lat, lon: c.lon }) : null
    const address = (c.address ?? '').toLowerCase().replaceAll('ё', 'е')
    const inDistrict = want.length > 0 && want.every((w) => address.includes(w))
    return { c, price, score, km, free: free.get(c.pageUrl) ?? null, district: inDistrict }
  })
    .filter((r) => !topic || r.price != null || (r.c.services ?? []).some((s) => s.topics?.includes(topic)))
    .filter((r) => fits(r.c, preset, r))
  // Мало отзывов (меньше FEW_REVIEWS) — после клиник, где их достаточно, даже при высокой средней; внутри — байесовская оценка
  const few = (r: { c: PickClinic; score: number | null }) => Number(r.score != null && (r.c.rating?.count ?? 0) < FEW_REVIEWS)
  const byScore = (a: { c: PickClinic; score: number | null }, b: { c: PickClinic; score: number | null }) =>
    few(a) - few(b) || (b.score ?? -1) - (a.score ?? -1)
  const byPrice = (a: { price: number | null }, b: { price: number | null }) => (a.price ?? Infinity) - (b.price ?? Infinity)
  rows.sort((a, b) => {
    switch (preset) {
      case 'cheap': return byPrice(a, b) || byScore(a, b)
      case 'rating': return byScore(a, b) || byPrice(a, b)
      case 'near': return (a.km ?? Infinity) - (b.km ?? Infinity) || byScore(a, b)
      case 'today': return a.free!.startAt.localeCompare(b.free!.startAt) || byScore(a, b)
      default: return byScore(a, b) || byPrice(a, b)
    }
  })
  const where = cityIn(city, lang)
  const prices = rows.map((r) => r.price).filter((p): p is number => p != null)
  const minPrice = prices.length ? Math.min(...prices) : null
  const atMin = prices.filter((p) => p === minPrice).length
  const top = rows[0]
  const topScore = top && !few(top) ? top.score : undefined
  const today = todayIn(input.now)
  return rows.map((r, i) => {
    const reasons: Reason[] = []
    const priceText = r.price != null && priceLabel
      ? t.price(priceLabel, r.price) + (prices.length > 1 && r.price === minPrice ? `, ${atMin === 1 ? t.cheapest(where) : t.cheapestTie(where)}` : '')
      : null
    const ratingText = r.score != null && r.c.rating?.average != null
      ? ratingLine(r.c.rating, lang)!
        + (preset === 'rating' && i === 0 && rows.length > 1 && r.score === topScore ? ` — ${t.best(where)}` : '')
      : null
    const main = ((): string | null => {
      switch (preset) {
        case 'cheap': return priceText
        case 'rating': return ratingText
        case 'near': return r.km != null ? t.away(kmText(r.km)) : `📍 ${r.c.address ?? ''}`
        case 'today': return dateOf(r.free!.startAt) === today ? t.today(timeOf(r.free!.startAt)) : t.tomorrow(timeOf(r.free!.startAt))
        case 'evening': return t.evening
        case 'weekend': return t.weekend
        case 'installments': return t.installments
        case 'kids': return r.c.audience === 'KIDS' ? t.kidsClinic : t.kids
        case 'ky': case 'en': return t.speaks(languageName(preset, lang))
        default: return null
      }
    })()
    if (main) reasons.push({ text: main, main: true })
    if (priceText && preset !== 'cheap') reasons.push({ text: priceText })
    if (ratingText && preset !== 'rating') reasons.push({ text: ratingText })
    if (preset !== 'near' && r.km != null) reasons.push({ text: t.away(kmText(r.km)) })
    return { c: r.c, reasons, price: r.price, score: r.score, km: r.km, free: r.free }
  })
}

/** Короткие названия услуг для чипов и строки цены (тема страницы цен → ru, ky); порядок — по спросу. */
export const TOPIC_LABELS: [string, string, string][] = [
  ['lechenie-kariesa', 'Кариес и пломба', 'Кариес, пломба'],
  ['chistka-zubov', 'Чистка зубов', 'Тиш тазалоо'],
  ['udalenie-zuba', 'Удаление зуба', 'Тиш жулдуруу'],
  ['lechenie-kanalov', 'Лечение каналов', 'Каналдарды дарылоо'],
  ['implantaciya', 'Имплантация', 'Имплантация'],
  ['all-on-4', 'All-on-4', 'All-on-4'],
  ['brekety', 'Брекеты', 'Брекеттер'],
  ['detskiy-stomatolog', 'Детский врач', 'Балдар дарыгери'],
  ['koronka-na-zub', 'Коронка', 'Таажы (коронка)'],
  ['udalenie-zuba-mudrosti', 'Зуб мудрости', 'Акыл тиш'],
  ['otbelivanie-zubov', 'Отбеливание', 'Агартуу'],
  ['viniry', 'Виниры', 'Винирлер'],
  ['snimok-zuba', 'Снимок и КТ', 'Сүрөт жана КТ'],
  ['konsultaciya-stomatologa', 'Консультация', 'Консультация'],
]

/** Те же названия на English (страницы с ?lang=en). */
const TOPIC_LABELS_EN: Record<string, string> = {
  'lechenie-kariesa': 'Cavity and filling', 'chistka-zubov': 'Teeth cleaning', 'udalenie-zuba': 'Tooth extraction',
  'lechenie-kanalov': 'Root canal', implantaciya: 'Implants', brekety: 'Braces', 'detskiy-stomatolog': 'Kids’ dentist',
  'koronka-na-zub': 'Crown', 'udalenie-zuba-mudrosti': 'Wisdom tooth', 'otbelivanie-zubov': 'Whitening', viniry: 'Veneers',
  'snimok-zuba': 'X-ray and CT', 'konsultaciya-stomatologa': 'Consultation', 'all-on-4': 'All-on-4',
}

/** Короткое название услуги на языке страницы; неизвестная — как есть. */
export const topicLabel = (slug: string, lang: Lang) =>
  (lang === 'en' ? TOPIC_LABELS_EN[slug] : TOPIC_LABELS.find(([s]) => s === slug)?.[lang === 'ky' ? 2 : 1]) ?? slug

/** Ссылка «Все клиники с этим фильтром» в каталог /clinics (тот же адрес фильтров, что у каталога). */
export function catalogLink(preset: PresetKey | null, query: string): string {
  const p = new URLSearchParams()
  if (query) p.set('q', query)
  const flag: Partial<Record<PresetKey, string>> = { weekend: 'weekend', kids: 'kids', installments: 'installments', ky: 'ky', en: 'en' }
  if (preset && flag[preset]) p.set(flag[preset]!, '1')
  const s = p.toString()
  return s ? `/clinics?${s}` : '/clinics'
}

/** Кнопка имеет смысл: хоть одна клиника города под неё подходит (у «Ближе» — точки на карте или адреса). */
export function presetAvailable(preset: PresetKey, clinics: PickClinic[], free: Map<string, FreeSlot>): boolean {
  switch (preset) {
    case 'cheap': case 'near': return clinics.length > 1
    case 'rating': return clinics.some((c) => c.rating?.average != null)
    case 'today': return clinics.some((c) => free.has(c.pageUrl))
    case 'evening': return clinics.some((c) => c.evenings)
    case 'weekend': return clinics.some((c) => c.weekends)
    case 'installments': return clinics.some((c) => c.installments)
    case 'kids': return clinics.some((c) => c.kids)
    case 'ky': case 'en': return clinics.some((c) => hasLang(c, preset))
  }
}

/** Какое условие подборки ослабили, когда точно под выбор ничего нет. */
export type Relaxed = 'preset' | 'topic' | 'both' | 'city'

/**
 * Подборка без пустого ответа (2026-12-04, владелец: «нажимаю — ничего не происходит»): точно под выбор ничего нет —
 * ослабляем по одному условию и говорим какое: сначала кнопку «Что важнее», потом услугу, потом обе, потом город.
 * В каталоге нет вообще ничего — пусто и relaxed null.
 */
export function pickRelaxed<C extends PickClinic>(input: PickInput<C>): { rows: PickRow<C>[]; relaxed: Relaxed | null } {
  const exact = pickClinics(input)
  if (exact.length || (!input.preset && !input.topic && !input.city)) return { rows: exact, relaxed: null }
  const tries: [Relaxed, Partial<PickInput<C>>][] = []
  if (input.preset) tries.push(['preset', { preset: null }])
  if (input.topic) tries.push(['topic', { topic: null }])
  if (input.preset && input.topic) tries.push(['both', { preset: null, topic: null }])
  if (input.city) tries.push(['city', { city: '' }], ['city', { city: '', preset: null, topic: null }])
  for (const [relaxed, change] of tries) {
    const rows = pickClinics({ ...input, ...change })
    if (rows.length) return { rows, relaxed }
  }
  return { rows: [], relaxed: null }
}

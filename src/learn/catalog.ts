/**
 * Темы презентаций «📖 Показать пациенту» — лёгкий список для основного бандла: адрес темы,
 * название, значок (только в списке тем CRM — на слайдах его нет) и слова, по которым тема
 * подбирается к услуге приёма. Сами слайды и рисунки —
 * в отдельном чанке (topics.tsx, Presentation.tsx). slug и порядок — как LessonTopic бэкенда.
 */
export type Lang = 'ru' | 'ky'
export type L = Record<Lang, string>

export type TopicSlug = 'caries' | 'canals' | 'extraction' | 'hygiene' | 'filling' | 'crown' | 'implant' | 'whitening' | 'gums' | 'kids' | 'braces'
  | 'veneers' | 'bone' | 'dentures' | 'bruxism'
/** Когда лечение каналов пошло не по плану: врач открывает сам в карточке приёма; на сайте клиники и в «Для пациента» их нет */
export type MishapSlug = 'broken-file' | 'perforation' | 'retreatment' | 'after-canals'
export type AnyTopic = TopicSlug | MishapSlug

export type TopicInfo = { slug: AnyTopic; emoji: string; title: L }

export const TOPICS: (TopicInfo & { slug: TopicSlug })[] = [
  { slug: 'caries', emoji: '🦷', title: { ru: 'Кариес', ky: 'Кариес' } },
  { slug: 'canals', emoji: '🔬', title: { ru: 'Пульпит и лечение каналов', ky: 'Пульпит жана каналдарды дарылоо' } },
  { slug: 'extraction', emoji: '🩹', title: { ru: 'Удаление зуба и зуб мудрости', ky: 'Тиш жулуу жана акыл тиш' } },
  { slug: 'hygiene', emoji: '✨', title: { ru: 'Профессиональная чистка', ky: 'Кесипкөй тазалоо' } },
  { slug: 'filling', emoji: '🧩', title: { ru: 'Пломба и вкладка', ky: 'Пломба жана вкладка' } },
  { slug: 'crown', emoji: '👑', title: { ru: 'Коронка', ky: 'Коронка' } },
  { slug: 'implant', emoji: '🔩', title: { ru: 'Имплант', ky: 'Имплант' } },
  { slug: 'whitening', emoji: '💎', title: { ru: 'Отбеливание', ky: 'Агартуу' } },
  { slug: 'gums', emoji: '🌸', title: { ru: 'Дёсны: гингивит и пародонтит', ky: 'Бүйлө: гингивит жана пародонтит' } },
  { slug: 'kids', emoji: '🧸', title: { ru: 'Детские зубы и герметизация', ky: 'Балдардын тиштери жана герметизация' } },
  { slug: 'braces', emoji: '😁', title: { ru: 'Брекеты и элайнеры', ky: 'Брекеттер жана элайнерлер' } },
  { slug: 'veneers', emoji: '🌟', title: { ru: 'Виниры', ky: 'Винирлер' } },
  { slug: 'bone', emoji: '🧱', title: { ru: 'Наращивание кости и синус-лифтинг', ky: 'Сөөк өстүрүү жана синус-лифтинг' } },
  { slug: 'dentures', emoji: '🌉', title: { ru: 'Мост и съёмный протез', ky: 'Көпүрө жана чечилме протез' } },
  { slug: 'bruxism', emoji: '🌙', title: { ru: 'Скрежет зубами и ночная капа', ky: 'Тиш кычыратуу жана түнкү капа' } },
]

/**
 * Объяснить осложнение (2026-12-30, владелец: «да добавь»). record — черновик строки в заметку приёма: что объяснили пациенту;
 * «…» врач дописывает сам, без его «Сохранить» ничего не записывается.
 */
export const MISHAPS: (TopicInfo & { slug: MishapSlug; record: string })[] = [
  { slug: 'broken-file', emoji: '🔧', title: { ru: 'Кончик инструмента остался в канале', ky: 'Аспаптын учу каналда калды' },
    record: 'Пациенту объяснено: в канале остался фрагмент инструмента (зуб …, канал …). Показан снимок. Обсуждены варианты: извлечь, пройти рядом, оставить под наблюдением, направить к эндодонтисту. Решение: … Контрольный снимок: …' },
  { slug: 'perforation', emoji: '🕳️', title: { ru: 'Отверстие в стенке корня', ky: 'Тамырдын дубалындагы тешик' },
    record: 'Пациенту объяснено: перфорация (зуб …, место …). Обсуждены варианты: закрыть отверстие, направить к эндодонтисту, удалить зуб; прогноз. Решение: … Контрольный снимок: …' },
  { slug: 'retreatment', emoji: '🔁', title: { ru: 'Перелечивание каналов', ky: 'Каналдарды кайра дарылоо' },
    record: 'Пациенту объяснено: зубу … нужно повторное лечение каналов, причина: … Обсуждены варианты: перелечить, операция на верхушке корня, удалить, наблюдать; возможные осложнения и прогноз. Решение: …' },
  { slug: 'after-canals', emoji: '🩹', title: { ru: 'Болит после лечения каналов', ky: 'Каналды дарылагандан кийин ооруйт' },
    record: 'Пациенту объяснено, что после лечения каналов (зуб …) боль при накусывании возможна несколько дней и когда сразу обращаться: отёк, температура, боль усиливается. Назначения: …' },
]

/**
 * Слова в названии услуги → тема. Порядок важен: сначала узкие («имплант», «детск»), потом общие —
 * «Лечение каналов» не станет «Кариесом», «Детская пломба» — «Детскими зубами».
 */
const MATCH: [TopicSlug, string[]][] = [
  ['bone', ['синус', 'костная пласт', 'костной пласт', 'костный материал', 'наращивание кост', 'костная регенерац']],
  ['bruxism', ['скрежет', 'бруксизм', 'ночная кап']],
  ['veneers', ['винир', 'люминир']],
  ['implant', ['имплант']],
  ['braces', ['брекет', 'элайнер', 'ортодонт', 'ретейнер']],
  ['kids', ['детск', 'молочн', 'фиссур', 'герметиз', 'ребён', 'ребен']],
  ['canals', ['канал', 'пульпит', 'эндодонт', 'периодонтит', 'депульп']],
  ['extraction', ['удален', 'удалит', 'мудрост', 'экстракц']],
  ['whitening', ['отбел']],
  ['hygiene', ['чистк', 'гигиен', 'камн', 'air flow', 'airflow', 'эйр флоу', 'скейл']],
  ['gums', ['дёсн', 'десн', 'гингив', 'пародонт', 'кюретаж']],
  ['dentures', ['мостовидн', 'съёмный протез', 'съемный протез', 'бюгел', 'протез']],
  ['crown', ['коронк', 'металлокерам', 'циркон', 'e.max']],
  ['caries', ['кариес']],
  ['filling', ['пломб', 'вкладк', 'реставрац']],
]

/** Тема к услуге приёма по словам названия; не нашлось — null (врач выберет сам). */
export function topicForService(name?: string | null): TopicSlug | null {
  const n = (name ?? '').toLowerCase()
  if (!n) return null
  return MATCH.find(([, keys]) => keys.some((k) => n.includes(k)))?.[0] ?? null
}

export function topicInfo(slug: string | null | undefined): TopicInfo | undefined {
  return [...TOPICS, ...MISHAPS].find((t) => t.slug === slug)
}

/** Ссылка на тему без входа: название клиники и «Записаться» по её коду, язык пациента. Без имени и диагноза. */
export function lessonUrl(origin: string, slug: TopicSlug, clinicCode?: string | null, lang: Lang = 'ru'): string {
  const params = new URLSearchParams()
  if (clinicCode) params.set('c', clinicCode)
  if (lang === 'ky') params.set('lang', 'ky')
  const query = params.toString()
  return `${origin}/learn/${slug}${query ? `?${query}` : ''}`
}

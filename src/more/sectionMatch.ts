import type { Schemas } from '../api/client'
import type { Page } from '../lib/route'
import type { Tip } from '../tips/catalog'

type News = Schemas['TishNewsControllerItem']

/** Главы руководства (site/guide/content.ts) разделов нижнего меню: совет «Подробнее» оттуда — совет этого раздела. */
const GUIDE_CHAPTER: Partial<Record<Page, string>> = { patients: 'pacienty', cash: 'kassa', stock: 'sklad' }

/**
 * Совет — про этот раздел: «Показать» ведёт в него (#/cash/…) или «Подробнее» — в его главу руководства. Страница раздела
 * телефона (layout/SectionHub.tsx) показывает только такие.
 */
export function tipInSection(tip: Tip, section: Page): boolean {
  const a = tip.action
  if ('show' in a) return a.show === section || a.show.startsWith(`${section}/`)
  const chapter = GUIDE_CHAPTER[section]
  return 'guide' in a && chapter != null && a.guide.startsWith(`${chapter}/`)
}

/**
 * Слова раздела в новостях Tish — с начала слова, без учёта регистра: «бот» — да, «работа» — нет. Просто и предсказуемо:
 * новость про кассу почти всегда говорит «касса», «оплата», «долг»… в заголовке. «Пациент» — не слово раздела: оно есть
 * почти в каждой новости («QR на оплату — пациент платит с телефона» — про кассу).
 */
const NEWS_WORDS: Partial<Record<Page, string[]>> = {
  patients: ['позвать', 'позовите', 'план', 'бот', 'день рождения', 'дни рождения', 'именин', 'лист ожидания', 'напомин', 'вопрос', 'задач', 'оценк'],
  cash: ['касс', 'оплат', 'qr', 'долг', 'должник', 'рассроч', 'зарплат', 'выручк', 'цель месяца', 'расход', 'заработ', 'аналитик', 'чистыми'],
  stock: ['склад', 'материал', 'поставк', 'заказ поставщ', 'остатк', 'списан'],
}

/** Новость — про этот раздел: в заголовке есть слово раздела. */
export function newsInSection(news: News, section: Page): boolean {
  const words = NEWS_WORDS[section]
  if (!words || !news.title) return false
  const title = news.title.toLowerCase()
  return words.some((w) => new RegExp(`(^|[^а-яёa-z0-9])${w}`, 'u').test(title))
}

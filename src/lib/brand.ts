import { formatPhone, waLink } from './phone'

/** Instagram Tish (платформы, не клиники): видео-инструкции, советы, новости. Один адрес на всё приложение. */
export const TISH_INSTAGRAM = 'https://www.instagram.com/tish.app.kg/'
/** Бот Tish в Telegram — запись пациентов и вход сотрудников (в JSON-LD главной — sameAs, index.html). */
export const TISH_BOT = 'https://t.me/dental_stom_bot'
/** Канал Tish в Telegram для стоматологов: новости и советы (подвал главной, контакты /about, sameAs в index.html). */
export const TISH_CHANNEL = 'https://t.me/+tYKBuv9OgZ40YTky'
export const TISH_INSTAGRAM_NAME = '@tish.app.kg'

/**
 * Оффер для клиник — одной фразой везде (/go, /start, /join, /about, подписи Instagram). С 2026-11-25 Tish бесплатный
 * для всех (владелец: «сделаем везде открытым и бесплатным»): не «попробовать», а сразу «начать» — пробного срока нет.
 */
export const OFFER = 'Начать'

/** Что Tish бесплатный — одной строкой для сайта (/join, /about, /tour). Без цен, сроков и «договоримся об условиях». */
export const FREE_LINE = 'Tish бесплатный: всё приложение, без ограничений, пробного срока и оплаты.'

/**
 * Ссылка для шапки Instagram: tish.kg/ig → регистрация клиники с меткой канала (nginx, иначе — SPA). Регистрация
 * запишется «из Instagram» и будет видна в «Платформа → Аналитика → Откуда пришли клиники» (V237 бэкенда).
 */
export const INSTAGRAM_SIGNUP = '/start?from=instagram'

/**
 * Связь с Tish по умолчанию — те же адреса, что были на /about. Страницы сайта сначала берут контакты из «Сведений о
 * платформе» (GET /web/links: supportWhatsapp, supportUrl), а эти — если там пусто или сервер не ответил.
 */
export const TISH_TELEGRAM = 'https://t.me/veratti_16'
export const TISH_WHATSAPP = '996773565895'
export const TISH_PHONE = '996558162998'

/** Ссылка WhatsApp Tish с готовым первым сообщением; number — из «Сведений о платформе», иначе {@link TISH_WHATSAPP}. */
export function tishWhatsapp(text?: string, number: string = TISH_WHATSAPP): string {
  return waLink(number, text)
}

/** Номер Tish для показа: 996558162998 → «0558 162 998» (как набирают в Кыргызстане); другой страны — +код и группы. */
export function localPhone(digits: string): string {
  const d = digits.replace(/\D/g, '')
  if (/^996\d{9}$/.test(d)) return `0${d.slice(3, 6)} ${d.slice(6, 9)} ${d.slice(9)}`
  return formatPhone(d)
}

/** «https://t.me/veratti_16» → «@veratti_16»; ссылка-приглашение (t.me/+…) и не Telegram — null. */
export function tgHandle(url: string): string | null {
  const m = /^https?:\/\/(?:t\.me|telegram\.me)\/([A-Za-z0-9_]{4,})\/?$/.exec(url.trim())
  return m ? `@${m[1]}` : null
}

/**
 * Кто стоит за Tish — реквизиты ИП как в свидетельстве о регистрации (2026-12-08). Нужны на сайте: Meta (проверка бизнеса),
 * Google Play, App Store и Microsoft Store сверяют название с документом буква в букву. Не сокращать и не переводить ФИО.
 */
export const TISH_LEGAL = {
  name: 'Эргешмамет уулу Канат',
  inn: '21608199800967',
  okpo: '35557302',
  address: 'Кыргызская Республика, г. Ош, улица 27, дом 41',
} as const
/** Строка в подвал: «Индивидуальный предприниматель …, ИНН …, ОКПО …» */
export const legalLine = (lang: 'ru' | 'ky' | 'en' = 'ru') => {
  const { name, inn, okpo } = TISH_LEGAL
  if (lang === 'ky') return `Жеке ишкер ${name}, ИСН ${inn}, ОКПО ${okpo}`
  if (lang === 'en') return `Individual entrepreneur ${name}, TIN ${inn}, OKPO ${okpo}`
  return `Индивидуальный предприниматель ${name}, ИНН ${inn}, ОКПО ${okpo}`
}

import { formatPhone, waLink } from './phone'

/** Instagram Tish (платформы, не клиники): видео-инструкции, советы, новости. Один адрес на всё приложение. */
export const TISH_INSTAGRAM = 'https://www.instagram.com/tish.app.kg/'
/** Бот Tish в Telegram — запись пациентов и вход сотрудников (в JSON-LD главной — sameAs, index.html). */
export const TISH_BOT = 'https://t.me/dental_stom_bot'
export const TISH_INSTAGRAM_NAME = '@tish.app.kg'

/**
 * Главная кнопка для клиник — одной фразой везде (главная, шапка сайта, /about, /join, /tour, /go, демо): «Регистрация
 * клиники» (2026-12-11, владелец: «давай уберём [разнобой] сразу начать / регистрация» — раньше рядом жили «Начать»,
 * «Начать бесплатно», «Подключить клинику», «Создать клинику», «Попробовать бесплатно»). Ведёт на /start — регистрация
 * сама, без заявки и звонка. Tish бесплатный, пробного срока нет — слова «бесплатно» в кнопке не нужно.
 */
export const OFFER = 'Регистрация клиники'

/** Та же кнопка на кыргызском и английском (главная tish.kg, каталог); short — для узкой шапки телефона. */
export const OFFER_I18N = {
  ru: { full: OFFER, short: 'Регистрация' },
  ky: { full: 'Клиниканы каттоо', short: 'Каттоо' },
  en: { full: 'Register a clinic', short: 'Sign up' },
} as const

/**
 * Вторая кнопка для клиник (белая с рамкой, рядом с «Регистрация клиники»): заявка «помогите подключить и перенести
 * пациентов» — форма на /join#form, владельцу платформы приходит уведомление в Telegram (ClinicApplications бэкенда).
 */
export const HELP_OFFER = 'Помогите подключить'
export const HELP_OFFER_I18N = { ru: HELP_OFFER, ky: 'Туташтырууга жардам бериңиз', en: 'Help me connect' } as const
export const HELP_FORM = '/join#form'

/**
 * Обещание переезда (владелец, 2027-01-02) — одной фразой на страницах для клиник (/about, /join, /crm, /compare). Что
 * переносим — листы «Шаблона Tish (всё)» (WorkbookSheet бэкенда): пациенты, услуги и цены, сотрудники, склад, будущие
 * записи и долги; историю лечения и снимки — нет, так и пишем рядом. Срок — с момента, когда получили таблицу: переносит
 * владелец платформы («Платформа → клиника → Перенос из Excel»). Кнопка ведёт в заявку «Помогите подключить» с уже
 * отмеченной галочкой переноса (/join?move=1#form).
 */
export const MOVE_PROMISE = 'Перенесём ваших пациентов и запустим за день'
export const MOVE_OFFER = 'Перенести пациентов'
export const MOVE_FORM = '/join?move=1#form'
export const MOVE_WHAT = 'пациентов, прайс, сотрудников, склад, будущие записи и долги'
export const MOVE_TERM = 'День считаем с момента, когда получили таблицу.'
export const MOVE_NOT = 'Историю лечения и снимки не переносим.'

/**
 * Ссылка на регистрацию с меткой «откуда пришли» (/start?from=…): регистрация посчитается в «Платформа → Аналитика →
 * Откуда пришли клиники». Метки только регистрации — ClinicSignups бэкенда: home, header, about, join, tour, demo, lab.
 */
export const signupLink = (from: 'home' | 'header' | 'about' | 'join' | 'tour' | 'demo' | 'lab') => `/start?from=${from}`

/**
 * Кабинет зуботехнической лаборатории (/l): вход по номеру через Telegram. Адреса — в одном месте: ссылки стоят на главной, на
 * экране входа сотрудников, на регистрации клиник и на /about.
 */
export const LAB_CABINET = '/l'

/** Рассказ о кабинете лаборатории — страница сайта (src/site/Labs.tsx), как /about для клиник. */
export const LAB_PAGE = '/labs'

/** Регистрация лаборатории: тот же кабинет, но форма с названием открыта сразу (LabCabinet читает «?new»). */
export const LAB_SIGNUP = '/l?new=1'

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
// WhatsApp и телефон — один номер (владелец 2026-12-14)
export const TISH_WHATSAPP = '996558162998'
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
/**
 * Строка в подвал: «Индивидуальный предприниматель …, ИНН …, ОКПО …, адрес: …, тел. …». Адрес и телефон — для проверки бизнеса
 * в Meta: она сверяет их с документами, поэтому адрес на всех языках один — как в свидетельстве, без перевода.
 */
export const legalLine = (lang: 'ru' | 'ky' | 'en' = 'ru') => {
  const { name, inn, okpo, address } = TISH_LEGAL
  const phone = formatPhone(TISH_PHONE)
  if (lang === 'ky') return `Жеке ишкер ${name}, ИСН ${inn}, ОКПО ${okpo}, дареги: ${address}, тел. ${phone}`
  if (lang === 'en') return `Individual entrepreneur ${name}, TIN ${inn}, OKPO ${okpo}, address: ${address}, phone ${phone}`
  return `Индивидуальный предприниматель ${name}, ИНН ${inn}, ОКПО ${okpo}, адрес: ${address}, тел. ${phone}`
}

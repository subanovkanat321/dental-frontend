/**
 * Главы «Клиника → О клинике» (2026-12-18, владелец: «вкладка очень длинная — раздели на главы, раскрывать/закрывать»).
 * Список — отдельно от экрана: его читает и поиск по приложению (search/searchIndex) — найти «Предоплату» или
 * «Сертификаты» и открыть сразу нужную главу (адрес #/clinic/about/<глава>), не скачивая код экрана.
 */
export type AboutChapterKey = 'main' | 'catalog' | 'doctors' | 'site' | 'faq' | 'photos' | 'awards' | 'documents' | 'links' | 'payment' | 'phone-hidden' | 'cashier-only' | 'festive' | 'web'

export type AboutChapter = {
  key: AboutChapterKey
  icon: string
  title: string
  /** Что внутри — подсказкой в поиске по приложению */
  hint: string
  /** Только руководителю (me.admin): глава «Предоплата» */
  adminOnly?: boolean
}

export const ABOUT_CHAPTERS: readonly AboutChapter[] = [
  { key: 'main', icon: '🏥', title: 'Основное', hint: 'Название, клиника или ИП, адрес, город, 2ГИС, телефоны, WhatsApp, Instagram' },
  { key: 'catalog', icon: '⭐', title: 'Отзывы и каталог', hint: 'Отзывы в Google, каталог /clinics, рассрочка, точка на карте' },
  { key: 'doctors', icon: '👥', title: 'Как работают врачи', hint: 'Одна клиника или врачи отдельно, общий или свой склад' },
  { key: 'site', icon: '🌐', title: 'Сайт клиники', hint: 'Мой сайт, слоган, цвет, «О клинике», что есть в клинике, ориентир' },
  { key: 'faq', icon: '❓', title: 'Частые вопросы', hint: 'Вопросы и ответы внизу страницы клиники' },
  { key: 'photos', icon: '📷', title: 'Логотип и фото', hint: 'Логотип в документах и на сайте, фото холла и кабинетов' },
  { key: 'awards', icon: '📜', title: 'Сертификаты и награды', hint: 'Лицензия, дипломы и сертификаты на сайте клиники' },
  { key: 'documents', icon: '🗂', title: 'Документы клиники', hint: 'Лицензии, договоры (в том числе на вывоз медицинских отходов), санитарные и пожарные акты — показать при проверке' },
  { key: 'links', icon: '🔗', title: 'Ссылки для записи', hint: 'Своя ссылка для Instagram, 2ГИС, WhatsApp и QR на ресепшн' },
  { key: 'payment', icon: '💳', title: 'Предоплата и QR', hint: 'Предоплата за запись, реквизиты и QR для оплаты', adminOnly: true },
  { key: 'phone-hidden', icon: '📵', title: 'Телефон пациента у врачей', hint: 'Скрыть номер пациента от врачей', adminOnly: true },
  { key: 'cashier-only', icon: '💳', title: 'Приём оплаты', hint: 'Кто принимает оплату: врач или только регистратор', adminOnly: true },
  { key: 'festive', icon: '🎄', title: 'Новогоднее оформление', hint: 'Новогодний узор в программе и на сайте' },
  { key: 'web', icon: '💻', title: 'Работать с компьютера', hint: 'Ссылка на программу в браузере' },
]

/** Открыта по умолчанию только первая — «Основное». */
export const DEFAULT_OPEN: readonly AboutChapterKey[] = ['main']

const KEYS = new Set<string>(ABOUT_CHAPTERS.map((c) => c.key))
export const isChapter = (k: unknown): k is AboutChapterKey => typeof k === 'string' && KEYS.has(k)

/** Глава из адреса: #/clinic/about/awards → 'awards' (и старый #/settings/about/awards); иначе null. */
export function chapterInHash(): AboutChapterKey | null {
  const [name, item, chapter] = window.location.hash.replace(/^#\/?/, '').split('/')
  return (name === 'clinic' || name === 'settings') && item === 'about' && isChapter(chapter) ? chapter : null
}

/** Главу из адреса открыли — адрес снова просто «О клинике» (заменой): обновили страницу — главы из сеанса, без прыжка. */
export function clearChapterInHash(): void {
  if (!chapterInHash()) return
  const [name] = window.location.hash.replace(/^#\/?/, '').split('/')
  window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}#/${name}/about`)
}

/**
 * Какие главы открыты — в sessionStorage этой вкладки: вернулись на «О клинике» — открыто, как оставили; закрыли
 * вкладку — снова только «Основное». Храним только ключи глав, без данных клиники и пациентов.
 */
const STORE = 'crm.aboutChapters'

export function loadOpen(): AboutChapterKey[] {
  try {
    const raw: unknown = JSON.parse(sessionStorage.getItem(STORE) ?? 'null')
    if (Array.isArray(raw)) return raw.filter(isChapter)
  } catch { /* приватный режим, битое значение */ }
  return [...DEFAULT_OPEN]
}

export function saveOpen(keys: readonly AboutChapterKey[]): void {
  try {
    sessionStorage.setItem(STORE, JSON.stringify(keys))
  } catch { /* приватный режим */ }
}

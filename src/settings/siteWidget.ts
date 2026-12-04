/** «Запись с вашего сайта»: код виджета, ссылки и цвет текста кнопки — для SiteWidgetPage и тестов. */

/** Цвета кнопки: как у сайта клиники в Tish (бирюзовый, синий, детский) и свой — из палитры браузера. */
export const WIDGET_COLORS = [
  { hex: '#0E8A80', title: 'Бирюзовый' },
  { hex: '#1A73E8', title: 'Синий' },
  { hex: '#C24E35', title: 'Тёплый' },
  { hex: '#0F2A30', title: 'Тёмный' },
] as const

export type WidgetOptions = { text: string; color: string; position: 'right' | 'left' }

export const DEFAULT_TEXT = 'Записаться онлайн'

const attr = (v: string) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Код для сайта клиники: тег script виджета (public/widget.js фронта) с кодом клиники и выбранными текстом, цветом, стороной. */
export function widgetSnippet(origin: string, code: string, o: WidgetOptions): string {
  const text = o.text.trim()
  return `<script src="${origin}/widget.js" data-clinic="${attr(code)}" data-color="${attr(o.color)}" data-position="${o.position}"`
    + `${text && text !== DEFAULT_TEXT ? ` data-text="${attr(text.slice(0, 40))}"` : ''} async></script>`
}

/** Своя кнопка или ссылка на сайте: без скрипта — просто страница записи, со скриптом — то же окно поверх сайта. */
export function linkSnippet(origin: string, code: string, text: string): string {
  return `<a href="${origin}/c/${attr(code)}?from=widget#book" data-tish-book>${attr(text.trim() || DEFAULT_TEXT)}</a>`
}

/** Ссылка записи с меткой «с вашего сайта» (?from=widget, канал WIDGET); врач — сразу к нему. */
export const siteLink = (origin: string, code: string, doctorId?: number) =>
  `${origin}/c/${code}?from=widget${doctorId ? `&doctor=${doctorId}` : ''}#book`

/** Белый или тёмный текст кнопки — что контрастнее (как в widget.js). */
export function inkOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  const lum = 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
  return 1.05 / (lum + 0.05) >= (lum + 0.05) / 0.071 ? '#FFFFFF' : '#0F2A30'
}

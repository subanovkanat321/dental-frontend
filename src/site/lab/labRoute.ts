/**
 * Адреса кабинета лаборатории — всё после «#/»: «Назад» браузера и телефона работает сам, вкладку можно обновить и открыть
 * заказ в соседней. Личного в адресе нет — только номера записей. Ссылки без «/» (#<секрет>, #c.…, #all.…) — страницы по ссылке.
 */
export type LabPageName = 'home' | 'orders' | 'clinics' | 'about' | 'team' | 'money' | 'reports' | 'stock' | 'tools' | 'wall' | 'prices' | 'page' | 'mine' | 'earned' | 'settings' | 'community' | 'bell' | 'help' | 'more'

export type LabRoute = {
  page: LabPageName
  /** own — своя запись, tish — клиника или наряд из Tish, new — форма, preview — сайт лаборатории глазами клиник */
  kind?: 'own' | 'tish' | 'new' | 'preview'
  id?: number
  /** Номер наряда клиники Tish: у наряда нет одного id, он — «лаборатория в клинике + номер» */
  number?: number
  edit?: boolean
  /** Бланк заказа — лист с QR для печати */
  blank?: boolean
  /** «Цены для клиники» */
  prices?: boolean
  query: URLSearchParams
}

/** Все страницы кабинета (сторож `src/help/known.test.ts`: про каждую «Альтрон» лаборатории отвечает, где она). */
export const LAB_PAGES: readonly LabPageName[] = ['home', 'orders', 'clinics', 'about', 'team', 'money', 'reports', 'stock', 'tools', 'wall', 'prices', 'page', 'mine', 'earned', 'settings', 'community', 'bell', 'help', 'more']

const num = (s: string | undefined) => s && /^\d{1,15}$/.test(s) ? Number(s) : undefined

export function labRoute(hash: string): LabRoute {
  const [path = '', search = ''] = hash.replace(/^#\/?/, '').split('?', 2)
  const [head, a, b, c, d] = path.split('/')
  const page = LAB_PAGES.find((p) => p === head) ?? 'home'
  const query = new URLSearchParams(search)
  if (a === 'new' || a === 'preview') return { page, kind: a, query }
  if (a === 'own') return num(b) == null ? { page, query } : { page, kind: 'own', id: num(b), edit: c === 'edit', blank: c === 'blank', prices: c === 'prices', query }
  if (a === 'tish') return num(b) == null ? { page, query } : { page, kind: 'tish', id: num(b), number: num(c), blank: d === 'blank', query }
  return num(a) == null ? { page, query } : { page, id: num(a), query }
}

/** Это кабинет, а не страница по ссылке: пусто или «#/…». */
export const isCabinet = (hash: string) => hash === '' || hash === '#' || hash.startsWith('#/')

export const ownOrderHref = (id: number) => `#/orders/own/${id}`
export const tishOrderHref = (labId: number, number: number) => `#/orders/tish/${labId}/${number}`
/** Что в QR бланка: адрес заказа в кабинете. Секрета в нём нет — без входа по номеру заказ не откроется. */
export const orderLink = (href: string) => `${window.location.origin}/l${href}`

/** Прочитали QR бланка → адрес заказа в кабинете; другой QR — null. */
export function scannedOrder(text: string): string | null {
  const found = /^https?:\/\/[^/?#]+\/l\/?(#\/orders\/(?:own\/\d{1,15}|tish\/\d{1,15}\/\d{1,15}))$/.exec(text.trim())
  return found?.[1] ?? null
}

export const ownClinicHref = (id: number) => `#/clinics/own/${id}`
export const clinicPricesHref = (id: number) => `${ownClinicHref(id)}/prices`
export const tishClinicHref = (labId: number) => `#/clinics/tish/${labId}`
export const techHref = (id: number) => `#/team/${id}`
/** «Сообщество»: список тем или сама тема */
export const communityHref = (id?: number) => id == null ? '#/community' : `#/community/${id}`
export const priceHref = (id: number) => `#/prices/${id}`

/** «Заказы» с фильтром: пустые значения в адрес не попадают. */
export function ordersHref(filter: Record<string, string | undefined> = {}): string {
  const q = new URLSearchParams(Object.entries(filter).filter((e): e is [string, string] => Boolean(e[1]))).toString()
  return q ? `#/orders?${q}` : '#/orders'
}

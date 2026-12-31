import { render, screen, within } from '@testing-library/react'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { LabOrderPage } from '../site/lab/LabOrderPage'
import { server } from './server'

/**
 * Кабинет лаборатории (/l) для тестов: фальшивый сервер и записи. Лаборатории, клиники, техники и номера — вымышленные,
 * пациентов там нет вовсе. «Сейчас» в тестах — 11 ноября 2026 (test/now.ts).
 */
type Cabinet = Schemas['LabLinkViewsCabinet']
type Own = Schemas['LabClientViewsOwn']
type Task = Schemas['LabTeamViewsTask']
type Tech = Schemas['LabTeamViewsTech']
type Item = Schemas['LabLinkViewsItem']
type Page = Schemas['LabPageViewsMine']
type PriceRow = Schemas['LabPriceViewsPriceRow']
type LabFile = Schemas['LabFileViewsFile']
type Talk = Schemas['LabTalkViewsTalk']

/** Секрет ссылки: 43 символа, как у настоящей. */
export const LAB_TOKEN = 'a'.repeat(43)

export const labClient = (over: Partial<Schemas['LabClientViewsClient']> = {}): Schemas['LabClientViewsClient'] => ({
  id: 3, name: 'Улыбка', phone: '996700000973', url: `https://tish.test/l#c.${LAB_TOKEN}`, open: 1, dueSom: 0, inTish: false, prices: [], doctors: [], ...over,
})

/** Заказ своей клиники. works — все работы; не назвали — одна, без расшифровки суммы, как у записанных до V567. */
export const labOrder = (over: Partial<Schemas['LabClientViewsOrder']> = {}): Schemas['LabClientViewsOrder'] => {
  const o = { work: 'Коронка', teeth: '36', shade: 'A2', ...over.works?.[0], ...over }
  return {
    id: 9, clientId: 3, number: 4, mark: 'К-12', dueOn: '2099-02-10', priceSom: 6000, status: 'ACCEPTED', paidSom: 0, rework: false,
    createdAt: '2026-11-10T05:00:00Z', works: [{ work: o.work, teeth: o.teeth, shade: o.shade }], unread: 0, ...o,
  }
}

/** Клиника Tish, которая шлёт лаборатории наряды. */
export const tishClinic = (labId: number, clinicName: string, orders: (Partial<Item> & { number: number })[]): Schemas['LabLinkViewsCabinetClinic'] => ({
  labId, board: { clinicName, clinicPhone: '996312000111', labName: 'Проба-Лаб', orders: orders.map((o) => ({ work: 'Коронка 36', received: false, rework: false, unread: 0, ...o })) },
})

/** Наряд клиники Tish целиком — страница наряда. */
export const tishOrder = (over: Partial<Schemas['LabLinkViewsPage']> = {}): Schemas['LabLinkViewsPage'] => ({
  state: 'OPEN', clinicName: 'Клиника-А', number: 12, sentOn: '2026-11-01', patientCode: 'П-0012', work: 'Коронка', teeth: '36, 37', fittings: [],
  works: [], rework: false, expiresAt: '2099-01-01T00:00:00Z', ...over,
})

export const labTech = (over: Partial<Tech> = {}): Tech => ({ id: 7, name: 'Азамат', phone: '996700000982', notified: false, open: 1, overdue: 0, dueSom: 0, noRate: 0, proposed: 0, done: 0, inTime: 0, role: 'TECHNICIAN', seesMoney: false, ...over })

export const labTask = (over: Partial<Task> = {}): Task => ({
  id: 1, techId: 7, techName: 'Азамат', labId: 5, number: 12, clinicName: 'Клиника-А', work: 'Коронка 36', operation: 'Каркас', units: 3,
  rateSom: 400, amountSom: 1200, dueOn: '2099-02-10', status: 'NEW', urgent: false, proposed: false, live: true, kind: 'WORK', line: 0, waiting: false,
  running: false, spentMin: 0, ...over,
})

/** Этап работы в заказе: step — место в пути; ждёт предыдущий — waiting. */
export const labStep = (step: number, name: string, over: Partial<Task> = {}): Task =>
  labTask({ id: 100 + step, step, operation: name, units: 1, rateSom: 500, amountSom: 500, dueOn: undefined, ...over })

/** Строка прайса; номер — из названия: одно и то же название — одна и та же работа. */
export const labPrice = (name: string, priceSom?: number, days?: number, since = '2026-10-01T06:00:00Z', over: Partial<PriceRow> = {}): PriceRow =>
  ({ id: [...name].reduce((sum, c) => sum * 31 % 9973 + c.charCodeAt(0), 1), name, priceSom, days, since, per: 'UNIT', stages: [], norms: [], ...over })

export const labStage = (name: string, over: Partial<PriceRow['stages'][number]> = {}): PriceRow['stages'][number] => ({ name, kind: 'WORK', per: 'UNIT', withPrev: false, techs: [], ...over })

export const labPhoto = (id: number, caption?: string): Schemas['LabSitesPhoto'] => ({ id, url: `/web/l/page/photos/${id}`, caption })

export const labFile = (id: number, over: Partial<LabFile> = {}): LabFile => ({
  id, name: `Работа ${id}.jpg`, photo: true, bytes: 348_160, url: `/web/l/files/${id}`, at: '2026-11-11T05:00:00Z', removable: true, ...over,
})

/** Статистика техника: units — сдано в последнем месяце, в предпоследнем — вдвое больше. */
export const labStats = (units = 0): Schemas['LabTeamViewsStats'] => ({
  done: units ? 15 : 0, inTime: units ? 14 : 0,
  months: Array.from({ length: 12 }, (_, i) => ({ month: `2026-${String(i + 1).padStart(2, '0')}`, units: i === 10 ? units * 2 : i === 11 ? units : 0, som: i === 11 && units ? 5600 : 0 })),
})

export type FakeLab = {
  cabinet: Cabinet; own: Own; techs: Tech[]
  /** null — вошёл не техник: своих заданий нет */
  mine: Schemas['LabTeamViewsMyTasks'] | null
  /** «Кто делает» в любом заказе */
  team: Schemas['LabTeamViewsOrderTasks']
  money: Schemas['LabClientViewsMoneyPage']
  /** «Моя страница» */
  page: Page
  /** «Фото и файлы» — у любого заказа и задания */
  files: LabFile[]
  talk: Talk
  /** Почему заказ возвращали — у любого заказа */
  reworks: Schemas['LabReworkViewsReworks']
  /** Что изменили на странице и в прайсе: «PUT /web/l/prices» и тело */
  sent: { what: string; body: unknown }[]
}

/**
 * Вошедшая лаборатория. Ответы берутся из возвращённого состояния при каждом запросе: тест меняет его, как меняется база, —
 * и кабинет увидит новое, когда перечитает данные.
 */
export function fakeLab(over: { cabinet?: Partial<Cabinet>; own?: Partial<Own>; techs?: Tech[]; mine?: Partial<Schemas['LabTeamViewsMyTasks']>
  team?: Partial<Schemas['LabTeamViewsOrderTasks']>; money?: Schemas['LabClientViewsMoneyPage']; page?: Partial<Page>; files?: LabFile[]; talk?: Partial<Talk> } = {}): FakeLab {
  const state: FakeLab = {
    cabinet: { labPhone: '996700000971', notified: true, technician: false, team: true, support: false, role: 'OWNER', money: true, paid: false, clinics: [], ...over.cabinet },
    own: { labName: 'Проба-Лаб', clients: [], orders: [], money: { dueSom: 0, monthSom: 0, workingSom: 0 }, payments: [], prices: [], ...over.own },
    techs: over.techs ?? [],
    mine: over.mine ? { labs: ['Проба-Лаб'], tasks: [], free: [], earnedSom: 0, advanceSom: 0, payouts: [], stats: labStats(), salarySom: 0, shifts: [], ...over.mine } : null,
    team: { tasks: [], techs: [], rates: [], unstaged: [], works: [], ...over.team },
    money: over.money ?? { months: [], receipts: [], expenses: [] },
    page: { name: 'Проба-Лаб', published: false, blocked: false, phone: '996700000971', photos: [], ...over.page },
    files: over.files ?? [],
    talk: { messages: [], told: true, ...over.talk },
    reworks: { reworked: false, list: [] },
    sent: [],
  }
  server.use(
    http.get('*/web/l/login', () => HttpResponse.json({ state: 'done' } satisfies Schemas['LabLinkViewsLogin'])),
    http.get('*/web/l/my', () => HttpResponse.json(state.cabinet)),
    http.get('*/web/l/own', () => HttpResponse.json(state.own)),
    http.get('*/web/l/team', () => HttpResponse.json({ techs: state.techs } satisfies Schemas['LabTeamViewsTeam'])),
    http.get('*/web/l/tasks', () => state.mine ? HttpResponse.json(state.mine) : HttpResponse.json({ status: 404 }, { status: 404 })),
    http.get('*/web/l/money', () => HttpResponse.json(state.money)),
    http.get('*/web/l/own/orders/:id/tasks', () => HttpResponse.json(state.team)),
    http.get('*/web/l/my/:lab/:number/tasks', () => HttpResponse.json(state.team)),
    http.get('*/web/l/own/orders/:id/reworks', () => HttpResponse.json(state.reworks)),
    http.get('*/web/l/my/:lab/:number/reworks', () => HttpResponse.json(state.reworks)),
    http.get('*/web/l/page', () => HttpResponse.json(state.page)),
    ...pageHandlers(state),
    ...fileHandlers(state),
    ...['own/orders/:id', 'my/:lab/:number'].flatMap((place) => talkHandlers(`*/web/l/${place}/messages`, state)),
  )
  return state
}

/** Сообщение ленты: чужое непрочитанное; своё — mine. */
export const talkMessage = (id: number, text: string, over: Partial<Talk['messages'][number]> = {}): Talk['messages'][number] =>
  ({ id, mine: false, text, at: '2026-11-11T05:00:00Z', read: false, ...over })

/** Переписка заказа, как у сервера: ответ — вся лента, открыли — чужое прочитано. Что именно ушло формой — в state.sent. */
export function talkHandlers(path: string, state: { talk: Talk; sent: { what: string; body: unknown }[] }) {
  const list = () => HttpResponse.json(state.talk)
  return [
    http.get(path, () => {
      const answer = HttpResponse.json(state.talk)
      state.talk = { ...state.talk, messages: state.talk.messages.map((m) => m.mine ? m : { ...m, read: true }) }
      return answer
    }),
    http.post(path, async ({ request }) => {
      const raw = await request.text()
      const text = /name="text"\r\n\r\n([\s\S]*?)\r\n--/.exec(raw)?.[1] ?? ''
      const name = /filename="([^"]*)"/.exec(raw)?.[1]
      state.sent.push({ what: `POST ${new URL(request.url).pathname}`, body: name ? { text, name } : { text } })
      const id = Math.max(0, ...state.talk.messages.map((m) => m.id ?? 0)) + 1
      state.talk = { ...state.talk, messages: [...state.talk.messages, talkMessage(id, text, { mine: true })] }
      return list()
    }),
    http.delete(`${path}/:message`, ({ params }) => {
      state.sent.push({ what: `DELETE message ${params.message}`, body: null })
      state.talk = { ...state.talk, messages: state.talk.messages.filter((m) => m.id !== Number(params.message)) }
      return list()
    }),
  ]
}

/** Фото и файлы: у заказа, наряда и задания — один список; добавленный получает номер по порядку. */
function fileHandlers(state: FakeLab) {
  const list = () => HttpResponse.json({ files: state.files, max: 20 } satisfies Schemas['LabFileViewsFiles'])
  return ['own/orders/:id', 'my/:lab/:number', 'tasks/:id'].flatMap((place) => [
    http.get(`*/web/l/${place}/files`, list),
    http.post(`*/web/l/${place}/files`, ({ request }) => {
      const id = Math.max(0, ...state.files.map((f) => f.id)) + 1
      state.sent.push({ what: `POST ${new URL(request.url).pathname}`, body: null })
      state.files = [...state.files, labFile(id)]
      return list()
    }),
  ]).concat(http.patch('*/web/l/files/:id', async ({ request, params }) => {
    const { shared } = await request.json() as Schemas['LabFileViewsShare']
    state.sent.push({ what: `PATCH file ${params.id}`, body: { shared } })
    state.files = state.files.map((f) => f.id === Number(params.id) ? { ...f, clinic: shared ? 'SHOWN' : 'HIDDEN' } : f)
    return new HttpResponse(null, { status: 204 })
  }), http.delete('*/web/l/files/:id', ({ params }) => {
    state.sent.push({ what: `DELETE file ${params.id}`, body: null })
    state.files = state.files.filter((f) => f.id !== Number(params.id))
    return new HttpResponse(null, { status: 204 })
  }))
}

/** Изменения прайса и страницы — как у сервера: ответ — новое состояние, название видно и в самом кабинете. */
function pageHandlers(state: FakeLab) {
  const changed = (what: string, body: unknown, part: Partial<Page>) => {
    state.sent.push({ what, body })
    state.page = { ...state.page, ...part }
    state.own = { ...state.own, labName: state.page.name, page: state.page.published && !state.page.blocked ? state.page.code : undefined }
    return HttpResponse.json(state.page)
  }
  return [
    http.put('*/web/l/prices', async ({ request }) => {
      const { prices } = await request.json() as Schemas['LabPriceViewsPriceList']
      state.sent.push({ what: 'PUT prices', body: prices })
      const kept = (id?: number) => state.own.prices.find((p) => p.id === id)
      const rows = prices!.map((p) => ({ ...labPrice(p.name!, p.priceSom, p.days), id: p.id ?? labPrice(p.name!).id, per: (p.per ?? 'UNIT') as PriceRow['per'], section: p.section || undefined, stages: kept(p.id)?.stages ?? [] }))
      state.own = { ...state.own, prices: rows }
      return HttpResponse.json({ prices: rows } satisfies Schemas['LabPriceViewsPrices'])
    }),
    http.put('*/web/l/prices/:id', async ({ request, params }) => {
      const draft = await request.json() as Schemas['LabPriceViewsDraft']
      state.sent.push({ what: `PUT price ${params.id}`, body: draft })
      const row = { ...labPrice(draft.name!, draft.priceSom, draft.days), id: Number(params.id), per: (draft.per ?? 'UNIT') as PriceRow['per'], section: draft.section, stages: draft.stages?.map((x) => labStage(x.name, { ...x, withPrev: x.withPrev ?? false })) ?? [] }
      state.own = { ...state.own, prices: state.own.prices.map((p) => p.id === row.id ? row : p) }
      return HttpResponse.json(row satisfies PriceRow)
    }),
    http.delete('*/web/l/prices/:id', ({ params }) => {
      state.sent.push({ what: `DELETE price ${params.id}`, body: null })
      state.own = { ...state.own, prices: state.own.prices.filter((p) => p.id !== Number(params.id)) }
      return new HttpResponse(null, { status: 204 })
    }),
    http.put('*/web/l/page', async ({ request }) => {
      const draft = await request.json() as Schemas['LabPageViewsDraft']
      return changed('PUT page', draft, { name: undefined, city: undefined, address: undefined, hours: undefined, about: undefined, instagram: undefined, ...draft })
    }),
    http.put('*/web/l/page/published', async ({ request }) => {
      const body = await request.json() as Schemas['LabPageViewsPublished']
      return changed('PUT published', body, { published: body.published, code: state.page.code ?? 'proba-lab' })
    }),
    http.post('*/web/l/page/photos', () => changed('POST photo', null, { photos: [...state.page.photos, labPhoto(Math.max(0, ...state.page.photos.map((p) => p.id)) + 1)] })),
    http.put('*/web/l/page/photos/order', async ({ request }) => {
      const { ids } = await request.json() as Schemas['LabPageViewsOrder']
      return changed('PUT order', ids, { photos: ids!.map((id) => state.page.photos.find((p) => p.id === id)!) })
    }),
    http.put('*/web/l/page/photos/:id', async ({ request, params }) => {
      const { caption } = await request.json() as Schemas['LabPageViewsCaption']
      return changed(`PUT photo ${params.id}`, caption, { photos: state.page.photos.map((p) => p.id === Number(params.id) ? { ...p, caption } : p) })
    }),
    http.delete('*/web/l/page/photos/:id', ({ params }) => changed(`DELETE photo ${params.id}`, null, { photos: state.page.photos.filter((p) => p.id !== Number(params.id)) })),
  ]
}

/** Кабинет — отдельный кусок (lazy): загрузить заранее, чтобы первый тест файла не ждал сборку модулей. */
export const warmLab = () => import('../site/lab/LabCabinet').then(() => undefined)

/** Чистая вкладка на /l; hash — «#/orders» или «#<секрет>». */
export function openLab(hash = '', search = '') {
  window.scrollTo = () => undefined
  window.history.replaceState(null, '', `/l${search}${hash}`)
  return { user: userEvent.setup(), view: render(<LabOrderPage />) }
}

/** Меню слева (компьютер): в jsdom видны оба меню, нижнее — второе. */
export const labMenu = () => within(screen.getAllByRole('navigation', { name: 'Разделы' })[0]!)

/** Кабинет открылся: данные загружены, меню на месте. */
export const labReady = async () => { await screen.findAllByRole('navigation', { name: 'Разделы' }) }

/** Пункт меню: рядом с названием может стоять число. */
export const menuItem = (name: string) => labMenu().getByRole('link', { name: new RegExp(`^${name}( \\d+)?$`) })

/** Строка работы: ссылка начинается с номера; кнопка следующего шага рядом — «№ 4: Готово — написать». */
export const workRow = (number: number) => screen.findByRole('link', { name: new RegExp(`^№ ${number}(?![\\d:])`) })

/** Выбрать пункт в списке Tish (layout/Select): открыть поле и нажать строку. */
export async function choose(user: UserEvent, field: string, option: string | RegExp) {
  await user.click(screen.getByRole('combobox', { name: field }))
  await user.click(within(await screen.findByRole('listbox')).getByRole('option', { name: option }))
}

/** Неразрывные пробелы в суммах — обычными: «6 000 сом» в тесте набирают с клавиатуры. */
export const plain = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ')

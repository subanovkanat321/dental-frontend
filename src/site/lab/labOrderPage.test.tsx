import { act, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../../api/client'
import { labInvite } from '../../lib/labInvite'
import { addDays, todayIn } from '../../lib/time'
import { fakeLab, LAB_TOKEN, labOrder, openLab, plain, tishClinic, tishOrder, warmLab, talkHandlers } from '../../test/lab'
import { server } from '../../test/server'
import { waitForSlow } from '../../test/wait'

/**
 * Страницы по ссылке из WhatsApp — /l#<секрет> (V338 бэкенда), #all.<секрет> и #c.<секрет> — и тот же наряд в кабинете. Клиника,
 * врач и лаборатория вымышленные; пациента нет вовсе.
 */
type Page = Schemas['LabLinkViewsPage']

const page = tishOrder({
  clinicName: 'Стоматология «Тест»', clinicAddress: 'ул. Тестовая, 1', clinicPhone: '996312000111', doctorName: 'Эрмек Лабов', sentOn: '2026-11-06',
  teeth: '36', material: 'цирконий', shade: 'A2', dueOn: '2026-11-13', dueAt: '15:00:00', fittings: ['2026-11-12T04:00:00Z'], note: 'Прикус в воске',
  works: [{ work: 'Коронка', teeth: '36', material: 'цирконий', shade: 'A2' }],
})

beforeEach(() => {
  localStorage.clear()
  server.use(...talkHandlers('*/web/l/:token/messages', { talk: { messages: [], told: true }, sent: [] }))
})
afterEach(() => window.history.replaceState(null, '', '/'))

const change = (hash: string) => act(() => {
  window.history.replaceState(null, '', `/l${hash}`)
  window.dispatchEvent(new HashChangeEvent('hashchange'))
})

/** Наряд по адресу path: сервер помнит отметки, как настоящий. */
function backend(start: Page, path = `/web/l/${LAB_TOKEN}`) {
  const state = { page: start, sent: [] as { body: Schemas['LabLinkViewsUpdate']; web: string | null }[] }
  server.use(
    http.get(`*${path}`, () => HttpResponse.json(state.page)),
    ...talkHandlers(`*${path}/messages`, { talk: { messages: [], told: true }, sent: [] }),
    http.patch(`*${path}`, async ({ request }) => {
      const body = await request.json() as Schemas['LabLinkViewsUpdate']
      state.sent.push({ body, web: request.headers.get('X-Dental-Web') })
      state.page = { ...state.page, status: body.status ?? state.page.status, labDueOn: body.dueOn, priceSom: body.priceSom, comment: body.comment, updatedAt: '2026-11-11T08:20:00Z' }
      return HttpResponse.json(state.page)
    }),
  )
  return state
}
const steps = () => within(screen.getByRole('group', { name: 'Состояние' }))

test('/l#<секрет>: наряд без входа — клиника, врач, код наряда вместо пациента, работа, зубы, материал, цвет, срок, примерка', async () => {
  backend(page)
  openLab(`#${LAB_TOKEN}`)
  expect(await screen.findByRole('heading', { level: 1, name: 'Наряд № 12' })).toBeInTheDocument()
  expect(screen.getByText('Стоматология «Тест»').parentElement).toHaveTextContent('Стоматология «Тест» · от 6 ноябряВрач: Эрмек Лабов · ул. Тестовая, 1')
  expect(screen.getByRole('link', { name: 'Позвонить в клинику' })).toHaveAttribute('href', 'tel:+996312000111')
  // Телефон врача — только если клиника указала
  expect(screen.queryByRole('link', { name: 'Позвонить врачу' })).toBeNull()
  const work = screen.getByRole('region', { name: 'Работа: Коронка' })
  expect(work).toHaveTextContent('Пациент: П-0012')
  expect(work).toHaveTextContent('Зубы (FDI): 36')
  expect(work).toHaveTextContent('Материал: цирконий')
  expect(work).toHaveTextContent('Цвет: A2')
  expect(work).toHaveTextContent('Срок клиники: 13 ноября, 15:00')
  expect(work).toHaveTextContent('Срок клиники: 13 ноября')
  expect(work).toHaveTextContent('Примерка: 12 ноября, 10:00')
  expect(work).toHaveTextContent('Данных пациента здесь нет')
  expect(screen.getByRole('region', { name: 'Комментарий клиники' })).toHaveTextContent('Прикус в воске')
})

test('несколько работ в наряде — списком: зубы, количество, материал, цвет; пациента нет', async () => {
  backend({ ...page, works: [
    { work: 'Коронка', teeth: '36, 46', material: 'цирконий', shade: 'A2', quantity: 2 },
    { work: 'Винир', teeth: '11, 21', shade: 'B1', quantity: 2 },
    { work: 'Капа', quantity: 1 },
  ] })
  openLab(`#${LAB_TOKEN}`)
  const works = await screen.findByRole('region', { name: 'Работы: 3' })
  const items = within(works).getAllByRole('listitem')
  expect(items).toHaveLength(3)
  expect(items[0]).toHaveTextContent('КоронкаЗубы (FDI): 36, 46Количество: 2 шт.Материал: цирконийЦвет: A2')
  expect(items[1]).toHaveTextContent('Винир')
  expect(items[1]).toHaveTextContent('Количество: 2 шт.')
  expect(items[2]).toHaveTextContent('Зубы (FDI): на всю челюсть')
  expect(works).toHaveTextContent('Пациент: П-0012')
  expect(works).toHaveTextContent('Данных пациента здесь нет')
})

test('Состояние сохраняется сразу с заголовком сайта; срок и сумма — «Сохранить»', async () => {
  const { sent } = backend({ ...page, doctorPhone: '996555123771', patientHint: 'Ж, 40–50' })
  const { user } = openLab(`#${LAB_TOKEN}`)
  expect(await screen.findByRole('link', { name: 'Позвонить врачу' })).toHaveAttribute('href', 'tel:+996555123771')
  expect(screen.getByRole('region', { name: 'Работа: Коронка' })).toHaveTextContent('П-0012 · Ж, 40–50')
  // Новый наряд: главная кнопка — принять
  await user.click(screen.getByRole('button', { name: 'Принять' }))
  await waitForSlow(() => expect(steps().getByRole('button', { name: /Принят/ })).toHaveAttribute('aria-pressed', 'true'))
  await user.click(steps().getByRole('button', { name: /В работе/ }))
  await waitForSlow(() => expect(steps().getByRole('button', { name: /В работе/ })).toHaveAttribute('aria-pressed', 'true'))
  expect(sent).toEqual(['ACCEPTED', 'IN_WORK'].map((status) => ({ web: '1', body: { status, dueOn: null, priceSom: null, comment: null } })))

  // Срок и сумму вписывают по кнопке, а сохранённое видно строками
  await user.click(screen.getByRole('button', { name: 'Указать' }))
  await user.click(screen.getByRole('button', { name: 'Через 3 дня' }))
  await user.type(screen.getByLabelText('Сумма за работу, сом'), '4500')
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Сохранено — клиника видит.')
  expect(sent[2]!.body).toEqual({ status: null, dueOn: addDays(todayIn(), 3), priceSom: 4500, comment: null })
  const answer = within(screen.getByRole('region', { name: 'Срок и сумма' }))
  expect(answer.getByText('Сумма').parentElement).toHaveTextContent(/4\s500 сом/)
  // «Отмена» возвращает сохранённое
  await user.click(answer.getByRole('button', { name: 'Изменить' }))
  await user.clear(screen.getByLabelText('Сумма за работу, сом'))
  await user.click(screen.getByRole('button', { name: 'Отмена' }))
  expect(screen.getByText('Сумма').parentElement).toHaveTextContent(/4\s500 сом/)
  expect(sent).toHaveLength(3)
})

test('Клиника уже установила работу — только чтение; пока меняли, заказ закрыли — показываем свежее', async () => {
  const state = backend(page)
  const { user } = openLab(`#${LAB_TOKEN}`)
  await screen.findByRole('button', { name: 'Принять' })
  state.page = { ...page, state: 'FITTED', status: 'SHIPPED', priceSom: 4500 }
  server.use(http.patch(`*/web/l/${LAB_TOKEN}`, () => HttpResponse.json({ code: 'lab-closed', detail: 'Заказ закрыт' }, { status: 409 })))
  await user.click(screen.getByRole('button', { name: 'Принять' }))
  expect(await screen.findByText('Клиника установила работу пациенту. Спасибо!')).toBeInTheDocument()
  expect(screen.queryByRole('group', { name: 'Состояние' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Сохранить' })).toBeNull()
  expect(screen.getByText(/4\s500 сом/)).toBeInTheDocument()
})

test('по-кыргызски; отменённый — «Заказ отменён клиникой»; устаревшая ссылка — «Ссылка устарела»', async () => {
  backend(page)
  const first = openLab(`#${LAB_TOKEN}`)
  await first.user.click(await screen.findByRole('button', { name: 'Кыргызча' }))
  expect(screen.getByRole('button', { name: /Иштелүүдө/ })).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Иш: Коронка' })).toHaveTextContent('Бейтап: П-0012')
  first.view.unmount()
  localStorage.clear()

  backend({ state: 'CANCELLED', clinicName: 'Стоматология «Тест»', number: 12, fittings: [], expiresAt: page.expiresAt, works: [], rework: false })
  const second = openLab(`#${LAB_TOKEN}`)
  expect(await screen.findByRole('region', { name: 'Заказ отменён клиникой' })).toHaveTextContent('Работу делать не нужно')
  expect(screen.queryByRole('group', { name: 'Состояние' })).toBeNull()
  second.view.unmount()

  server.use(http.get(`*/web/l/${LAB_TOKEN}`, () => HttpResponse.json({ status: 404 }, { status: 404 })))
  openLab(`#${LAB_TOKEN}`)
  expect(await screen.findByRole('alert')).toHaveTextContent('Ссылка устарелаПопросите клинику прислать наряд снова.')
  // Не тупик: наряды есть и в кабинете лаборатории
  expect(screen.getByRole('link', { name: 'Открыть кабинет' })).toHaveAttribute('href', '/l')
})

test('Нет связи — не «ссылка устарела»: «Повторить» открывает наряд; обрезанная ссылка — сразу «устарела»', async () => {
  let online = false
  server.use(http.get(`*/web/l/${LAB_TOKEN}`, () => online ? HttpResponse.json(page) : HttpResponse.error()))
  const { user, view } = openLab(`#${LAB_TOKEN}`)
  expect(await screen.findByRole('alert')).toHaveTextContent('Нет связи с интернетом')
  online = true
  await user.click(screen.getByRole('button', { name: 'Повторить' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Наряд № 12' })).toBeInTheDocument()
  view.unmount()
  openLab(`#${LAB_TOKEN.slice(0, 20)}`)
  expect(screen.getByRole('alert')).toHaveTextContent('Ссылка устарела')
})

test('Переделка: техник видит причину; у старых переделок причины нет — только что вернули', async () => {
  backend({ ...page, rework: true, reworkReason: 'Не тот цвет' })
  const { view } = openLab(`#${LAB_TOKEN}`)
  expect(await screen.findByRole('region', { name: 'Вернули на переделку' })).toHaveTextContent('Не тот цвет')
  view.unmount()
  backend({ ...page, rework: true })
  openLab(`#${LAB_TOKEN}`)
  expect((await screen.findByRole('region', { name: 'Вернули на переделку' })).textContent).toBe('Вернули на переделку')
})

test('В открытую вкладку вставили другую ссылку — показываем новый наряд без перезагрузки', async () => {
  backend(page)
  const other = 'k'.repeat(43)
  server.use(http.get(`*/web/l/${other}`, () => HttpResponse.json({ ...page, number: 13 } satisfies Page)))
  openLab(`#${LAB_TOKEN}`)
  await screen.findByRole('heading', { level: 1, name: 'Наряд № 12' })
  change(`#${other}`)
  expect(await screen.findByRole('heading', { level: 1, name: 'Наряд № 13' })).toBeInTheDocument()
})

test('/l#all.<секрет>: все наряды лаборатории — в работе и сдано; открыть, отметить, вернуться к списку', async () => {
  const state = backend(page, `/web/l/all/${LAB_TOKEN}/12`)
  server.use(http.get(`*/web/l/all/${LAB_TOKEN}`, () => HttpResponse.json({
    clinicName: 'Стоматология «Тест»', clinicPhone: '996312000111', labName: 'Дент-Лаб', orders: [
      { number: 12, work: 'Коронка 36', shade: 'A2', doctorName: 'Эрмек Лабов', dueOn: '2026-11-10', status: state.page.status, received: false, rework: false, unread: 1 },
      { number: 9, work: 'Винир 11', doctorName: 'Эрмек Лабов', dueOn: '2026-11-05', status: 'DONE', received: true, rework: false, unread: 0, priceSom: 4500 },
    ],
  } satisfies Schemas['LabLinkViewsBoard'])))
  const { user } = openLab(`#all.${LAB_TOKEN}`)
  expect(await screen.findByRole('heading', { level: 1, name: 'Наряды от клиники' })).toBeInTheDocument()
  expect(screen.getByText(/для лаборатории «Дент-Лаб»/)).toBeInTheDocument()
  const active = within(screen.getByRole('region', { name: 'В работе' }))
  expect(active.getByText('Новый')).toBeInTheDocument()
  expect(active.getByText('10 ноя')).toHaveTextContent('Просрочено · 10 ноя')
  expect(within(screen.getByRole('region', { name: 'Отдано' })).getByText('Винир 11')).toBeInTheDocument()
  await user.click(active.getByRole('link', { name: /№ 12/ }))
  await screen.findByRole('heading', { level: 1, name: 'Наряд № 12' })
  await user.click(steps().getByRole('button', { name: /В работе/ }))
  await waitForSlow(() => expect(state.sent).toHaveLength(1))
  await user.click(screen.getByRole('link', { name: 'Все наряды' }))
  await waitForSlow(() => expect(screen.getByRole('link', { name: /№ 12/ })).toHaveTextContent('В работе'))
})

test('Клиника по ссылке: сколько к оплате, что готово, что делают; «Подключить клинику» запоминает лабораторию', async () => {
  server.use(http.get(`*/web/l/client/${LAB_TOKEN}`, () => HttpResponse.json({
    clientName: 'Улыбка', labName: 'Проба-Лаб', labPhone: '996700000971', dueSom: 6000,
    orders: [
      { number: 4, work: 'Коронка', teeth: '36', doctor: 'Пробный Азамат Тестович', priceSom: 6000, paidSom: 0, paid: false, unread: 0, status: 'DONE', statusAt: '2026-11-10T06:00:00Z', works: [{ work: 'Коронка', teeth: '36' }] },
      { number: 5, work: 'Мост', mark: 'К-7', dueOn: '2026-11-12', dueAt: '15:00:00', priceSom: 26000, paidSom: 0, paid: false, unread: 0, status: 'IN_WORK', statusAt: '2026-11-10T06:00:00Z',
        works: [{ work: 'Мост', teeth: '35, 36, 37', shade: 'A2', units: 3, unitSom: 7000 }, { work: 'Винир', teeth: '11', units: 1, unitSom: 5000 }] },
      { number: 3, work: 'Винир', priceSom: 5000, paidSom: 5000, paid: true, unread: 0, status: 'SHIPPED', statusAt: '2026-11-08T06:00:00Z', works: [{ work: 'Винир' }] },
    ],
  } satisfies Schemas['LabClientViewsClientPage'])))
  openLab(`#c.${LAB_TOKEN}`)
  expect(await screen.findByText('Лаборатория «Проба-Лаб» · «Улыбка»')).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'К оплате' })).toHaveTextContent(/6\s000 сом/)
  expect(screen.getByRole('region', { name: 'Готово — можно забрать' })).toHaveTextContent(/Коронка, 36.*Пробный Азамат.*6\s000 сом · не оплачено/)
  // За то, что ещё делают, денег пока не просим
  const working = screen.getByRole('region', { name: 'В работе' })
  expect(working).toHaveTextContent(/Завтра, 15:00.*26\s000 сом(?! · не)/)
  // Несколько работ — строками, с расчётом: из чего сложилась сумма
  expect(within(working).getAllByRole('listitem').slice(1).map((li) => plain(li.textContent!))).toEqual(['К-7', 'Мост, 35, 36, 37, A23 × 7 000 = 21 000 сом', 'Винир, 115 000 сом'])
  expect(screen.getByRole('region', { name: 'Отдано' })).toHaveTextContent(/5\s000 сом · оплачено/)
  const join = screen.getByRole('link', { name: 'Подключить клинику' })
  expect(join).toHaveAttribute('href', '/start?from=lab')
  join.addEventListener('click', (e) => e.preventDefault())
  await userEvent.click(join)
  expect(labInvite()).toEqual({ token: LAB_TOKEN })
})

describe('Тот же наряд в кабинете', () => {
  beforeAll(warmLab, 60_000)

  test('Приняли наряд клиники Tish со сводки: сообщение ей не нужно — она видит сама', async () => {
    const lab = fakeLab({ cabinet: { clinics: [tishClinic(5, 'Клиника-А', [{ number: 21, dueOn: '2026-11-20' }])] }, own: { clients: [], orders: [labOrder({ clientId: 99 })] } })
    let sent: unknown
    server.use(http.post('*/web/l/my/5/21/status', async ({ request }) => {
      sent = await request.json()
      lab.cabinet = { ...lab.cabinet, clinics: [tishClinic(5, 'Клиника-А', [{ number: 21, dueOn: '2026-11-20', status: 'ACCEPTED' }])] }
      return new HttpResponse(null, { status: 204 })
    }))
    const { user } = openLab()
    await user.click(await screen.findByRole('button', { name: '№ 21: Принять' }))
    expect(await screen.findByText('№ 21 — Принят')).toBeInTheDocument()
    expect(sent).toEqual({ status: 'ACCEPTED' })
    expect(screen.queryByRole('link', { name: 'Написать клинике' })).toBeNull()
    expect(screen.queryByRole('region', { name: /Новые наряды клиник/ })).toBeNull()
  })

  test('Страница наряда: клиника — ссылкой, отметка сразу меняет список', async () => {
    const lab = fakeLab({ cabinet: { clinics: [tishClinic(5, 'Клиника-А', [{ number: 12, dueOn: '2026-11-20' }])] } })
    const state = backend(tishOrder({ dueOn: '2026-11-20' }), '/web/l/my/5/12')
    const { user } = openLab('#/orders/tish/5/12')
    expect(await screen.findByRole('link', { name: 'Клиника-А' })).toHaveAttribute('href', '#/clinics/tish/5')
    lab.cabinet = { ...lab.cabinet, clinics: [tishClinic(5, 'Клиника-А', [{ number: 12, dueOn: '2026-11-20', status: 'DONE' }])] }
    await user.click(steps().getByRole('button', { name: 'Готово' }))
    await waitForSlow(() => expect(state.sent[0]?.body.status).toBe('DONE'))
    await user.click(screen.getByRole('link', { name: 'Все заказы' }))
    expect(within(await screen.findByRole('region', { name: 'Готово, не отдано' })).getByRole('link', { name: /^№ 12/ })).toBeInTheDocument()
  })
})

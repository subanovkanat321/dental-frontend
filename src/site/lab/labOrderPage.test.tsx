import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../../api/client'
import { server } from '../../test/server'
import { waitForSlow } from '../../test/wait'
import { LabOrderPage } from './LabOrderPage'

/** Наряд лаборатории по ссылке /l#<секрет> (V338 бэкенда). Клиника, врач и лаборатория вымышленные; пациента нет вовсе. */
const TOKEN = 'l'.repeat(43)
type Page = Schemas['LabLinkViewsPage']

const page: Page = {
  state: 'OPEN', clinicName: 'Стоматология «Тест»', clinicAddress: 'ул. Тестовая, 1', clinicPhone: '996312000111',
  doctorName: 'Эрмек Лабов', number: 12, sentOn: '2026-12-06', patientCode: 'П-0012', work: 'Коронка', teeth: '36',
  material: 'цирконий', shade: 'A2', dueOn: '2026-12-13', fittings: ['2026-12-12T04:00:00Z'], note: 'Прикус в воске',
  expiresAt: '2027-02-04T04:00:00Z', works: [{ work: 'Коронка', teeth: '36', material: 'цирконий', shade: 'A2' }], rework: false,
}

afterEach(() => {
  window.history.replaceState(null, '', '/')
  localStorage.clear()
})

function backend(start: Page) {
  const sent: { body: Schemas['LabLinkViewsUpdate']; web: string | null }[] = []
  server.use(
    http.get(`*/web/l/${TOKEN}`, () => HttpResponse.json(start)),
    http.patch(`*/web/l/${TOKEN}`, async ({ request }) => {
      const body = await request.json() as Schemas['LabLinkViewsUpdate']
      sent.push({ body, web: request.headers.get('X-Dental-Web') })
      return HttpResponse.json({
        ...start, status: body.status ?? start.status, labDueOn: body.dueOn, priceSom: body.priceSom, comment: body.comment,
        updatedAt: '2026-12-06T08:20:00Z',
      } satisfies Page)
    }),
  )
  return sent
}

test('/l#<секрет>: наряд без входа — клиника, врач, код наряда вместо пациента, работа, зубы, материал, цвет, срок, примерка', async () => {
  window.history.replaceState(null, '', `/l#${TOKEN}`)
  backend(page)
  render(<LabOrderPage />)
  expect(await screen.findByRole('heading', { name: /Наряд № 12/ })).toHaveTextContent('от 6 декабря')
  expect(screen.getByText('Стоматология «Тест»')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /Позвонить в клинику/ })).toHaveAttribute('href', 'tel:+996312000111')
  // Телефон врача — только если клиника указала
  expect(screen.queryByRole('link', { name: /Позвонить врачу/ })).toBeNull()
  const work = screen.getByRole('region', { name: 'Работа: Коронка' })
  expect(work).toHaveTextContent('Пациент: П-0012')
  expect(work).toHaveTextContent('Зубы (FDI): 36')
  expect(work).toHaveTextContent('Материал: цирконий')
  expect(work).toHaveTextContent('Цвет (VITA): A2')
  expect(work).toHaveTextContent('Срок клиники: 13 декабря')
  expect(work).toHaveTextContent('Примерка: 12 декабря, 10:00')
  expect(work).toHaveTextContent('Данных пациента здесь нет')
  expect(screen.getByRole('region', { name: 'Комментарий клиники' })).toHaveTextContent('Прикус в воске')
})

test('несколько работ в наряде — списком: зубы, количество, материал, цвет; пациента нет', async () => {
  window.history.replaceState(null, '', `/l#${TOKEN}`)
  backend({ ...page, works: [
    { work: 'Коронка', teeth: '36, 46', material: 'цирконий', shade: 'A2', quantity: 2 },
    { work: 'Винир', teeth: '11, 21', shade: 'B1', quantity: 2 },
    { work: 'Капа', quantity: 1 },
  ] })
  render(<LabOrderPage />)
  const works = await screen.findByRole('region', { name: 'Работы: 3' })
  const items = works.querySelectorAll('li')
  expect(items).toHaveLength(3)
  expect(items[0]).toHaveTextContent('КоронкаЗубы (FDI): 36, 46Количество: 2 шт.Материал: цирконийЦвет (VITA): A2')
  expect(items[1]).toHaveTextContent('Винир')
  expect(items[1]).toHaveTextContent('Количество: 2 шт.')
  expect(items[2]).toHaveTextContent('Зубы (FDI): на всю челюсть')
  expect(works).toHaveTextContent('Пациент: П-0012')
  expect(works).toHaveTextContent('Данных пациента здесь нет')
})

test('«В работе» сохраняется сразу с заголовком сайта; срок, сумма и комментарий — «Сохранить»', async () => {
  window.history.replaceState(null, '', `/l#${TOKEN}`)
  const sent = backend({ ...page, doctorPhone: '996555123771', patientHint: 'Ж, 40–50' })
  render(<LabOrderPage />)
  expect(await screen.findByRole('link', { name: /Позвонить врачу/ })).toHaveAttribute('href', 'tel:+996555123771')
  expect(screen.getByRole('region', { name: 'Работа: Коронка' })).toHaveTextContent('П-0012 · Ж, 40–50')
  await userEvent.click(screen.getByRole('button', { name: 'В работе' }))
  await waitForSlow(() => expect(sent).toHaveLength(1))
  expect(sent[0]).toEqual({ web: '1', body: { status: 'IN_WORK', dueOn: null, priceSom: null, comment: null } })
  expect(await screen.findByRole('button', { name: 'В работе' })).toHaveAttribute('aria-pressed', 'true')

  await userEvent.click(screen.getByRole('button', { name: 'Через 3 дня' }))
  await userEvent.type(screen.getByLabelText('Сумма за работу, сом'), '4500')
  await userEvent.type(screen.getByLabelText('Ваш комментарий клинике'), 'Нужен новый слепок')
  await userEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
  await waitForSlow(() => expect(sent).toHaveLength(2))
  expect(sent[1]!.body).toMatchObject({ status: null, priceSom: 4500, comment: 'Нужен новый слепок' })
  expect(sent[1]!.body.dueOn).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  expect(await screen.findByRole('status')).toHaveTextContent('Сохранено — клиника видит.')
})

test('по-кыргызски; отменённый — «Заказ отменён клиникой»; устаревшая ссылка — «Ссылка устарела»', async () => {
  window.history.replaceState(null, '', `/l#${TOKEN}`)
  backend(page)
  const first = render(<LabOrderPage />)
  await userEvent.click(await screen.findByRole('button', { name: 'Кыргызча' }))
  expect(screen.getByRole('button', { name: 'Иштелүүдө' })).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Иш: Коронка' })).toHaveTextContent('Бейтап: П-0012')
  first.unmount()
  localStorage.clear()

  backend({ state: 'CANCELLED', clinicName: 'Стоматология «Тест»', number: 12, fittings: [], expiresAt: page.expiresAt, works: [], rework: false })
  const second = render(<LabOrderPage />)
  expect(await screen.findByRole('heading', { name: 'Заказ отменён клиникой' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Принят' })).toBeNull()
  second.unmount()

  server.use(http.get(`*/web/l/${TOKEN}`, () => HttpResponse.json({ status: 404 }, { status: 404 })))
  render(<LabOrderPage />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Ссылка устарела')
})

test('/l#all.<секрет>: все наряды лаборатории — в работе и сдано; открыть, отметить, вернуться к списку', async () => {
  window.scrollTo = () => undefined
  window.history.replaceState(null, '', `/l#all.${TOKEN}`)
  let mark: string | undefined
  const board = (): Schemas['LabLinkViewsBoard'] => ({
    clinicName: 'Стоматология «Тест»', clinicPhone: '996312000111', labName: 'Дент-Лаб', orders: [
      { number: 12, work: 'Коронка 36', shade: 'A2', doctorName: 'Эрмек Лабов', dueOn: '2026-01-10', status: mark, received: false, rework: false },
      { number: 9, work: 'Винир 11', doctorName: 'Эрмек Лабов', dueOn: '2026-01-05', status: 'DONE', received: true, rework: false, priceSom: 4500 },
    ],
  })
  server.use(
    http.get(`*/web/l/all/${TOKEN}`, () => HttpResponse.json(board())),
    http.get(`*/web/l/all/${TOKEN}/12`, () => HttpResponse.json(page)),
    http.patch(`*/web/l/all/${TOKEN}/12`, async ({ request }) => {
      mark = (await request.json() as Schemas['LabLinkViewsUpdate']).status ?? undefined
      return HttpResponse.json({ ...page, status: mark })
    }),
  )
  render(<LabOrderPage />)
  const active = await screen.findByRole('region', { name: 'В работе' })
  expect(active).toHaveTextContent('Новый')
  expect(active).toHaveTextContent('просрочено')
  expect(screen.getByRole('region', { name: 'Сдано' })).toHaveTextContent('Винир 11')
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: /№ 12/ }))
  await user.click(await screen.findByRole('button', { name: 'В работе' }))
  await user.click(await screen.findByRole('button', { name: /Все наряды/ }))
  await waitForSlow(() => expect(screen.getByRole('button', { name: /№ 12/ })).toHaveTextContent('В работе'))
})

test('/l без секрета: вход по номеру через бота, наряды двух клиник по сроку, открыть и выйти', async () => {
  window.scrollTo = () => undefined
  window.history.replaceState(null, '', '/l')
  let state: Schemas['LabLinkViewsLogin']['state'] = 'none'
  let notified = true
  const link = 'https://t.me/dental_bot?start=lab_x'
  const item = (number: number, dueOn: string) => ({ number, work: 'Коронка 36', doctorName: 'Эрмек Лабов', dueOn, received: false, rework: false })
  server.use(
    http.get('*/web/l/login', () => HttpResponse.json({ state, link: state === 'waiting' ? link : undefined } satisfies Schemas['LabLinkViewsLogin'])),
    http.post('*/web/l/login', ({ request }) => {
      expect(request.headers.get('X-Dental-Web')).toBe('1')
      state = 'waiting'
      return HttpResponse.json({ state, link })
    }),
    http.delete('*/web/l/login', () => { state = 'none'; return new HttpResponse(null, { status: 204 }) }),
    http.delete('*/web/l/notify', () => { notified = false; return new HttpResponse(null, { status: 204 }) }),
    http.post('*/web/l/notify', () => new HttpResponse(null, { status: 500 })),
    http.get('*/web/l/my', () => HttpResponse.json({ labPhone: '996700000961', notified, technician: false, team: false, clinics: [
      { labId: 5, board: { clinicName: 'Клиника-А', labName: 'Лаб', orders: [item(12, '2026-02-10')] } },
      { labId: 6, board: { clinicName: 'Клиника-Б', labName: 'Лаб', orders: [item(12, '2026-02-01')] } },
    ] } satisfies Schemas['LabLinkViewsCabinet'])),
    http.get('*/web/l/my/6/12', () => HttpResponse.json({ ...page, clinicName: 'Клиника-Б' })),
  )
  const user = userEvent.setup()
  render(<LabOrderPage />)
  await user.click(await screen.findByRole('button', { name: 'Войти по номеру' }))
  expect(await screen.findByRole('link', { name: 'Открыть Telegram' })).toHaveAttribute('href', link)
  state = 'done'
  document.dispatchEvent(new Event('visibilitychange'))
  const rows = await screen.findAllByRole('button', { name: /№ 12/ })
  expect(rows.map((r) => r.textContent)).toEqual([expect.stringContaining('Клиника-Б'), expect.stringContaining('Клиника-А')])
  await user.click(screen.getByRole('button', { name: 'Выключить' }))
  expect(await screen.findByText('Уведомления в Telegram выключены.')).toBeInTheDocument()
  // Не сохранилось — не делаем вид, что включили
  await user.click(screen.getByRole('button', { name: 'Включить' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Не получилось')
  expect(screen.getByText('Уведомления в Telegram выключены.')).toBeInTheDocument()
  await user.click(screen.getAllByRole('button', { name: /№ 12/ })[0]!)
  expect(await screen.findByText('Клиника-Б')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /Все наряды/ }))
  await user.click(await screen.findByRole('button', { name: 'Выйти' }))
  expect(await screen.findByRole('button', { name: 'Войти по номеру' })).toBeInTheDocument()
})

/** Вошедшая лаборатория без клиник Tish: «Мои клиники» с названием из регистрации. Лаборатория вымышленная. */
function registered(labName: string | null) {
  server.use(
    http.get('*/web/l/my', () => HttpResponse.json({ labPhone: '996700000969', notified: true, technician: false, team: labName != null, clinics: [] } satisfies Schemas['LabLinkViewsCabinet'])),
    http.get('*/web/l/own', () => HttpResponse.json({ labName: labName ?? undefined, clients: [], orders: [], money: { dueSom: 0, monthSom: 0, workingSom: 0 }, payments: [] } satisfies Schemas['LabClientViewsOwn'])),
  )
}

test('/l?new=1: регистрация лаборатории — название уходит с началом входа, после подтверждения в Telegram открыт кабинет', async () => {
  window.scrollTo = () => undefined
  window.history.replaceState(null, '', '/l?new=1')
  let state: Schemas['LabLinkViewsLogin']['state'] = 'none'
  const link = 'https://t.me/dental_bot?start=lab_r'
  const sent: { body: Schemas['LabLinkViewsLoginStart'] | null; web: string | null }[] = []
  server.use(
    http.get('*/web/l/login', () => HttpResponse.json({ state, link: state === 'waiting' ? link : undefined } satisfies Schemas['LabLinkViewsLogin'])),
    http.post('*/web/l/login', async ({ request }) => {
      sent.push({ body: await request.json().catch(() => null) as Schemas['LabLinkViewsLoginStart'] | null, web: request.headers.get('X-Dental-Web') })
      state = 'waiting'
      return HttpResponse.json({ state, link })
    }),
    http.delete('*/web/l/login', () => { state = 'none'; return new HttpResponse(null, { status: 204 }) }),
  )
  registered('Дент Лаб Ош')
  const user = userEvent.setup()
  render(<LabOrderPage />)
  // По ссылке «Регистрация лаборатории» форма открыта сразу; без названия дальше не пускаем
  expect(await screen.findByRole('heading', { name: 'Регистрация лаборатории' })).toBeInTheDocument()
  const go = screen.getByRole('button', { name: 'Продолжить — подтвердить номер' })
  expect(go).toBeDisabled()
  await user.type(screen.getByLabelText('Название лаборатории'), '  Дент Лаб Ош ')
  await user.click(go)
  expect(await screen.findByRole('link', { name: 'Открыть Telegram' })).toHaveAttribute('href', link)
  expect(sent).toEqual([{ body: { labName: 'Дент Лаб Ош' }, web: '1' }])
  state = 'done'
  document.dispatchEvent(new Event('visibilitychange'))
  // Кабинет открыт: «Мои клиники» и сразу вкладка «Техники»
  expect(await screen.findByRole('button', { name: 'Техники' })).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Мои клиники' })).toBeInTheDocument()
  // Название из регистрации — в шапке кабинета
  expect(screen.getByText('Дент Лаб Ош')).toBeInTheDocument()
  // Вышли — встречаем входом, а не формой регистрации
  await user.click(screen.getByRole('button', { name: 'Выйти' }))
  expect(await screen.findByRole('button', { name: 'Войти по номеру' })).toBeInTheDocument()
  expect(screen.queryByLabelText('Название лаборатории')).not.toBeInTheDocument()
})

test('/l: «Регистрация лаборатории» рядом со входом; ошибка сервера — под полем, «Назад» возвращает ко входу; по-кыргызски', async () => {
  window.history.replaceState(null, '', '/l')
  server.use(
    http.get('*/web/l/login', () => HttpResponse.json({ state: 'none' } satisfies Schemas['LabLinkViewsLogin'])),
    http.post('*/web/l/login', () => HttpResponse.json({ status: 422, detail: 'Проверьте поля', errors: [{ field: 'labName', message: 'Название лаборатории — не длиннее 80 знаков' }] }, { status: 422 })),
  )
  const user = userEvent.setup()
  render(<LabOrderPage />)
  // Обе кнопки на виду; вход — без названия
  expect(await screen.findByRole('button', { name: 'Войти по номеру' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Регистрация лаборатории' }))
  await user.type(screen.getByLabelText('Название лаборатории'), 'Лаб')
  await user.click(screen.getByRole('button', { name: 'Продолжить — подтвердить номер' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Название лаборатории — не длиннее 80 знаков')
  // Написанное не теряется, форма на месте
  expect(screen.getByLabelText('Название лаборатории')).toHaveValue('Лаб')
  await user.click(screen.getByRole('button', { name: 'Назад' }))
  expect(await screen.findByRole('button', { name: 'Войти по номеру' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Кыргызча' }))
  expect(await screen.findByRole('button', { name: 'Лабораторияны каттоо' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Номер менен кирүү' })).toBeInTheDocument()
})

test('Переделка: техник видит причину; у старых переделок причины нет — только что вернули', async () => {
  window.history.replaceState(null, '', `/l#${TOKEN}`)
  backend({ ...page, rework: true, reworkReason: 'Не тот цвет' })
  const view = render(<LabOrderPage />)
  expect(await screen.findByRole('heading', { name: /Вернули на переделку/ })).toBeInTheDocument()
  expect(screen.getByText('Не тот цвет')).toBeInTheDocument()
  view.unmount()
  backend({ ...page, rework: true })
  render(<LabOrderPage />)
  expect(await screen.findByRole('heading', { name: /Вернули на переделку/ })).toBeInTheDocument()
  expect(screen.queryByText('Не тот цвет')).toBeNull()
})

test('В открытую вкладку вставили другую ссылку — показываем новый наряд без перезагрузки', async () => {
  window.history.replaceState(null, '', `/l#${TOKEN}`)
  backend(page)
  const other = 'k'.repeat(43)
  server.use(http.get(`*/web/l/${other}`, () => HttpResponse.json({ ...page, number: 13 } satisfies Page)))
  render(<LabOrderPage />)
  await screen.findByRole('heading', { name: /Наряд № 12/ })
  act(() => {
    window.history.replaceState(null, '', `/l#${other}`)
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  })
  expect(await screen.findByRole('heading', { name: /Наряд № 13/ })).toBeInTheDocument()
})

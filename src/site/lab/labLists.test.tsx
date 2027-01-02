import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../../api/client'
import { addDays, todayIn } from '../../lib/time'
import { choose, fakeLab, labClient, labOrder, labReady, labTech, menuItem, openLab, tishClinic, warmLab, workRow } from '../../test/lab'
import { server } from '../../test/server'

/** Сводка, заказы (списком, доской, по неделе), клиники и деньги кабинета лаборатории. «Сейчас» — среда, 11 ноября 2026, полдень. */
beforeAll(warmLab, 60_000)
beforeEach(() => localStorage.clear())
afterEach(() => window.history.replaceState(null, '', '/'))

const day = (n: number) => addDays(todayIn(), n)
const region = (name: string | RegExp) => within(screen.getByRole('region', { name }))
const numbers = (box: Pick<typeof screen, 'getAllByRole'>) => box.getAllByRole('listitem').map((li) => /№ (\d+)/.exec(li.textContent ?? '')?.[1])
const pressed = (group: string) => within(screen.getByRole('group', { name: group })).getAllByRole('button', { pressed: true }).map((b) => b.textContent)

test('Сводка: сколько сдать сегодня и неделя вперёд; срочное — свои и Tish вместе, просроченное первым', async () => {
  fakeLab({
    cabinet: { clinics: [tishClinic(1, 'Тиш Дент', [{ number: 21, work: 'Мост', status: 'IN_WORK', dueOn: day(-2) }, { number: 22, work: 'Винир', status: 'DONE', dueOn: day(-3) }, { number: 23, work: 'Капа', dueOn: day(0) }])] },
    own: { clients: [labClient()], orders: [labOrder({ dueOn: day(1) }), labOrder({ id: 10, number: 5, dueOn: day(6) }), labOrder({ id: 11, number: 6, dueOn: day(0), status: 'IN_WORK' })], money: { dueSom: 0, monthSom: 15000, workingSom: 0 } },
    techs: [labTech({ open: 2, overdue: 1 }), labTech({ id: 8, name: 'Бакыт', open: 0 })],
  })
  const { user } = openLab()
  expect(await screen.findByRole('heading', { level: 1, name: 'Добрый день' })).toBeInTheDocument()
  // Просроченное — первым, новый наряд — в своей карточке, готовый срочным не считается
  expect(numbers(region(/^Срочное/))).toEqual(['21', '6', '4'])
  expect(region(/^Срочное/).getByText('9 ноя')).toHaveTextContent('Просрочено · 9 ноя')
  expect(numbers(region(/^Новые наряды клиник/))).toEqual(['23'])
  expect(numbers(region(/^Готово — пора отдать/))).toEqual(['22'])
  const hero = region('Сдать сегодня')
  expect(hero.getByRole('link', { name: 'Сдать сегодня2' })).toHaveAttribute('href', `#/orders?day=${day(0)}`)
  expect(hero.getByRole('link', { name: 'просрочено: 1' })).toHaveAttribute('href', '#/orders?show=late')
  expect(hero.getByText('ещё на неделе: 1')).toBeInTheDocument()
  expect(within(hero.getByRole('group', { name: 'Сроки на неделю' })).getAllByRole('link')).toHaveLength(7)
  // Плитка открывает тот список, из которого посчитана
  expect(screen.getByRole('link', { name: '1Готово, не отдано' })).toHaveAttribute('href', '#/orders?show=DONE')
  expect(screen.getByRole('link', { name: '5В работе' })).toHaveAttribute('href', '#/orders?show=making')
  // Второстепенное свёрнуто строкой: просрочка видна сразу, остальное — по нажатию
  await user.click(screen.getByRole('button', { name: 'Загрузка техников просрочено: Азамат 1' }))
  const load = region(/^Загрузка техников/)
  expect(load.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Азаматпросрочено: 1 из 2', 'Бакытсвободен'])
  await user.click(hero.getByRole('link', { name: 'Сдать сегодня2' }))
  expect(await screen.findByText(/11 ноября/)).toBeInTheDocument()
  expect(numbers(region('Сегодня'))).toEqual(['6', '23'])
})

test('Список: по срокам, готовое и отданное ниже; поиск находит и отданные; фильтр по клинике; пусто — «Сбросить»', async () => {
  fakeLab({ own: {
    clients: [labClient(), labClient({ id: 4, name: 'Жемчуг' })],
    orders: [labOrder({ id: 1, number: 1, dueOn: day(-1) }), labOrder({ id: 2, number: 2, dueOn: undefined, clientId: 4 }), labOrder({ id: 3, number: 3, status: 'DONE' }),
      ...Array.from({ length: 6 }, (_, i) => labOrder({ id: 20 + i, number: 20 + i, status: 'SHIPPED', clientId: i === 5 ? 4 : 3, dueOn: day(-20 + i) }))],
  } })
  const { user } = openLab('#/orders')
  await workRow(1)
  expect(numbers(region('Просрочено'))).toEqual(['1'])
  expect(numbers(region('Без срока'))).toEqual(['2'])
  expect(numbers(region('Готово, не отдано'))).toEqual(['3'])
  // Отданные — по кнопке: каждый день они не нужны
  expect(screen.queryByRole('region', { name: 'Отдано' })).toBeNull()
  const search = screen.getByRole('searchbox', { name: 'Найти: номер, клиника, работа' })
  await user.type(search, 'жемчуг №25')
  expect(numbers(region('Отдано'))).toEqual(['25'])
  await user.type(search, 'x')
  expect(screen.getByText('По этому фильтру ничего нет.')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Сбросить' }))
  expect(search).toHaveValue('')
  await user.click(screen.getByRole('button', { name: 'Все отданные · 6' }))
  // Последние отданные — первыми
  expect(numbers(region('Отдано'))).toEqual(['25', '24', '23', '22', '21', '20'])
  expect(pressed('Что показать')).toEqual(['Отдано6'])
  await user.click(screen.getByRole('button', { name: /^Не отдано/ }))
  await user.click(screen.getByRole('button', { name: 'Фильтр' }))
  await choose(user, 'Клиника', 'Жемчуг')
  expect(screen.getAllByRole('listitem')).toHaveLength(1)
  expect(numbers(region('Без срока'))).toEqual(['2'])
  // Фильтр — в адресе: открыли заказ и вернулись — список тот же
  expect(window.location.hash).toBe('#/orders?clinic=own-4')
})

test('Доска: перетащили карточку — состояние сохранилось; в «Новый» вернуть нельзя; вид запоминается', async () => {
  const lab = fakeLab({ cabinet: { clinics: [tishClinic(1, 'Тиш Дент', [{ number: 21, work: 'Мост', dueOn: day(5) }])] }, own: { clients: [labClient()], orders: [labOrder()] } })
  const sent: unknown[] = []
  server.use(http.patch('*/web/l/own/orders/9/status', async ({ request }) => {
    const body = await request.json() as { status: Schemas['LabClientViewsOrder']['status'] }
    sent.push(body)
    lab.own.orders = [labOrder({ status: body.status })]
    return HttpResponse.json(lab.own.orders[0])
  }))
  const { user, view } = openLab('#/orders')
  await user.click(await screen.findByRole('button', { name: 'Доска' }))
  const column = (name: string) => screen.getByRole('region', { name })
  expect(screen.getAllByRole('region').map((s) => s.getAttribute('aria-label'))).toEqual(['Новый', 'Принят', 'В работе', 'К примерке', 'Готово', 'Отдано'])
  expect(numbers(within(column('Новый')))).toEqual(['21'])
  const dataTransfer = { setData: () => undefined, effectAllowed: '' }
  const drag = (to: string) => {
    fireEvent.dragStart(within(column('Принят')).getByRole('listitem'), { dataTransfer })
    fireEvent.dragOver(column(to), { dataTransfer })
    fireEvent.drop(column(to), { dataTransfer })
  }
  drag('Новый')
  expect(numbers(within(column('Принят')))).toEqual(['4'])
  drag('В работе')
  await waitFor(() => expect(numbers(within(column('В работе')))).toEqual(['4']))
  await waitFor(() => expect(sent).toEqual([{ status: 'IN_WORK', told: false }]))
  view.unmount()
  // Вернулись в «Заказы» — снова доска; но по числу со сводки открывается список
  const second = openLab('#/orders')
  expect(await screen.findByRole('region', { name: 'Отдано' })).toHaveTextContent('Пусто')
  second.view.unmount()
  openLab('#/orders?show=NEW')
  await workRow(21)
  expect(pressed('Как показать')).toEqual(['Список'])
})

test('Неделя: каждый день — что сдавать, просроченное — отдельно; стрелкой — следующая неделя', async () => {
  fakeLab({ own: { clients: [labClient()], orders: [labOrder({ id: 1, number: 1, dueOn: day(-4) }), labOrder({ id: 2, number: 2, dueOn: day(0) }), labOrder({ id: 3, number: 3, dueOn: day(9) }), labOrder({ id: 4, number: 4, dueOn: day(0), status: 'DONE' })] } })
  const { user } = openLab('#/orders?view=week')
  await labReady()
  expect(numbers(region('Просрочено'))).toEqual(['1'])
  expect(numbers(region(/11 ноября/))).toEqual(['2'])
  expect(screen.getByText('11 ноя — 17 ноя')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Предыдущая неделя' })).toBeDisabled()
  await user.click(screen.getByRole('button', { name: 'Следующая неделя' }))
  expect(screen.getByText('18 ноя — 24 ноя')).toBeInTheDocument()
  expect(numbers(region(/20 ноября/))).toEqual(['3'])
  expect(screen.queryByRole('region', { name: 'Просрочено' })).toBeNull()
})

test('Клиники: кто должен — первым, у клиник Tish — пометка; клиника Tish без денег и правки', async () => {
  fakeLab({
    cabinet: { clinics: [tishClinic(5, 'Клиника-А', [{ number: 21, dueOn: day(2) }, { number: 22, status: 'IN_WORK' }, { number: 23, status: 'DONE' }])] },
    own: { clients: [labClient({ open: 0 }), labClient({ id: 4, name: 'Жемчуг', dueSom: 7000, seenAt: '2026-11-10T05:00:00Z' })], orders: [labOrder({ clientId: 4, status: 'SHIPPED', priceSom: 7000 })] },
  })
  const { user } = openLab('#/clinics')
  await labReady()
  const cards = within(screen.getByRole('main')).getAllByRole('listitem')
  expect(cards.map((c) => c.querySelector('strong')!.textContent)).toEqual(['Жемчуг', 'Клиника-А', 'Улыбка'])
  expect(cards[0]).toHaveTextContent(/сейчас работ нет7\s000 сомдолг$/)
  expect(cards[1]).toHaveTextContent('Клиника-АTishновых: 1в работе: 1готово: 1')
  // Клинике, которая уже в Tish, свои работы записывать не нужно — говорим, как подключить её
  expect(screen.getByRole('region', { name: 'Клиника уже работает в Tish?' })).toHaveTextContent('+996 700 000 971')
  await user.click(within(cards[1]!).getByRole('link'))
  expect(await screen.findByRole('heading', { level: 1, name: 'Клиника-А' })).toBeInTheDocument()
  expect(numbers(region('Новый'))).toEqual(['21'])
  expect(screen.queryByRole('region', { name: 'Оплата' })).toBeNull()
  expect(menuItem('Клиники')).toHaveAttribute('aria-current', 'page')
})

test('Клиники: завести можно до первого заказа — с названием и WhatsApp; ошибка сервера видна у формы, потом открыта её карточка', async () => {
  const lab = fakeLab({ own: { labName: undefined } })
  const sent: unknown[] = []
  server.use(http.post('*/web/l/own/clients', async ({ request }) => {
    const body = await request.json() as Schemas['LabClientViewsClientDraft']
    sent.push(body)
    if (body.phone === '+99670') return HttpResponse.json({ status: 422, errors: [{ field: 'clientPhone', message: 'Проверьте номер' }] }, { status: 422 })
    lab.own = { ...lab.own, labName: body.labName, clients: [labClient({ open: 0 })] }
    return HttpResponse.json(lab.own.clients[0])
  }))
  const { user } = openLab('#/clinics')
  await user.click(await screen.findByRole('button', { name: 'Добавить клинику' }))
  const save = screen.getByRole('button', { name: 'Сохранить' })
  await user.type(screen.getByRole('textbox', { name: /^Название клиники/ }), ' Улыбка ')
  await user.type(screen.getByLabelText('WhatsApp клиники'), '70')
  // Лаборатория ещё не назвалась: этим именем подпишутся сообщения клинике
  expect(save).toBeDisabled()
  await user.type(screen.getByLabelText(/Название вашей лаборатории/), 'Проба-Лаб')
  await user.click(save)
  expect(await screen.findByRole('alert')).toHaveTextContent('Проверьте номер')
  await user.type(screen.getByLabelText('WhatsApp клиники'), '0000973')
  await user.click(save)
  expect(await screen.findByRole('heading', { level: 1, name: 'Улыбка' })).toBeInTheDocument()
  expect(sent.at(-1)).toEqual({ name: 'Улыбка', phone: '+996700000973', labName: 'Проба-Лаб' })
})

test('Оплаты клиники свёрнуты: в заголовке — сколько и последняя; раскрыли — все, каждую можно отменить', async () => {
  const pay = (i: number) => ({ clientId: 3, paidAt: `2026-11-0${i}T05:00:00Z`, som: 1000 * i, orders: [i] })
  fakeLab({ own: { clients: [labClient({ dueSom: 6000 })], orders: [labOrder({ status: 'DONE' })], payments: [pay(9), pay(5), pay(2)] } })
  const { user } = openLab('#/clinics/own/3')
  const title = await screen.findByRole('button', { name: /^Последние оплаты/ })
  expect(title).toHaveTextContent(/3.*9\s000 сом · 9 ноября/)
  expect(title).toHaveAttribute('aria-expanded', 'false')
  expect(screen.queryByRole('button', { name: 'Отменить' })).toBeNull()
  await user.click(title)
  expect(region(/^Последние оплаты/).getAllByRole('button', { name: 'Отменить' })).toHaveLength(3)
})

test('Страница клиники: в строке заказа вместо её названия — сама работа, целиком: с переносом и подсказкой', async () => {
  fakeLab({ own: { clients: [labClient()], orders: [labOrder({ status: 'IN_WORK' })] } })
  openLab('#/clinics/own/3')
  const row = (await screen.findAllByRole('link', { name: /№ 4/ }))[0]!.closest('li')!
  // Класс снимает обрезку в одну строку: на телефоне было «Металлокерамическая к…» — без зубов и цвета
  expect(row).toHaveClass('has-worktop')
  expect(within(row).getByText(/^Коронка/)).toHaveAttribute('title', expect.stringMatching(/^Коронка.*36/))
})

test('Деньги: по месяцам — одна величина за раз и таблицей; кто должен; история оплат', async () => {
  const months = Array.from({ length: 12 }, (_, i) => ({ month: `2026-${String(i + 1).padStart(2, '0')}`, works: i, doneSom: i * 1000, tishSom: i === 11 ? 3000 : 0, gotSom: i * 500, techsSom: i * 100, spentSom: i * 10 }))
  const receipts = Array.from({ length: 10 }, (_, i) => ({ clientId: i === 0 ? undefined : 3, clientName: i === 0 ? 'Прежняя клиника' : 'Улыбка', paidAt: `2026-11-${String(10 - i).padStart(2, '0')}T05:00:00Z`, som: 1000 + i, orders: [i + 1] }))
  fakeLab({ own: { clients: [labClient({ dueSom: 6000 })], orders: [labOrder({ status: 'DONE' })], money: { dueSom: 6000, monthSom: 5500, workingSom: 0 } }, techs: [labTech({ dueSom: 1200 }), labTech({ id: 8, dueSom: 300 })], money: { months, receipts, expenses: [] } })
  const { user } = openLab('#/money')
  const chart = within(await screen.findByRole('region', { name: 'По месяцам' }))
  expect(chart.getByText('Декабрь · Сколько клиники заплатили').parentElement).toHaveTextContent(/^5\s500 сом/)
  await user.click(chart.getByRole('button', { name: 'Сдано' }))
  await user.click(chart.getByRole('button', { name: /^Ноябрь: 10\s000 сом$/ }))
  expect(chart.getByText('Ноябрь · На какую сумму сдали работ').parentElement).toHaveTextContent(/^10\s000 сом/)
  await user.click(chart.getByRole('button', { name: 'Таблицей' }))
  expect(within(chart.getByRole('row', { name: /Декабрь 2026/ })).getAllByRole('cell').map((c) => c.textContent!.replace(/\s/g, ' '))).toEqual(['11', '11 000', '5 500', '1 100', '110', '4 290'])
  // Оплату нарядов Tish отмечает сама клиника — иначе «Сдано» и «Получено» не сходились бы без объяснения
  expect(screen.getByText(/Из сданного в этом месяце 3\s000 сом — работы клиник Tish/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /^1\s500 сомВыплатить техникам$/ })).toHaveAttribute('href', '#/team')
  // Прошлые оплаты нужны редко — свёрнуты, последняя видна в заголовке
  const title = screen.getByRole('button', { name: /^История оплат/ })
  expect(title).toHaveTextContent(/10 ноября · Прежняя клиника · 1\s000 сом/)
  await user.click(title)
  const history = region(/^История оплат/)
  expect(history.getAllByRole('listitem')).toHaveLength(8)
  // Клинику уже убрали из списка — строка без ссылки, но деньги на месте
  expect(history.getAllByRole('link')).toHaveLength(7)
  await user.click(history.getByRole('button', { name: 'Показать ещё 2' }))
  expect(history.getAllByRole('listitem')).toHaveLength(10)
  expect(region(/^Кому напомнить об оплате/).getByRole('link', { name: 'Напомнить' })).toBeInTheDocument()
})

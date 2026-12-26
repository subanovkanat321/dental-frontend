import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, expect, test } from 'vitest'

import type { Schemas } from '../../api/client'
import { LabInvite } from '../../lab/LabInvite'
import { labInvite } from '../../lib/labInvite'
import { ConfirmHost } from '../../layout/Confirm'
import { server } from '../../test/server'
import { addDays, todayIn } from '../../lib/time'
import { waitForSlow } from '../../test/wait'
import { LabOrderPage } from './LabOrderPage'
import { billMessage, orderMessage, type OwnClient, type OwnOrder } from './labOwnTexts'

type Own = Schemas['LabClientViewsOwn']

const TOKEN = 'a'.repeat(43)
const URL_ = `https://tish.test/l#c.${TOKEN}`
const client = (over: Partial<OwnClient> = {}): OwnClient => ({ id: 3, name: 'Улыбка', phone: '996700000973', url: URL_, open: 1, dueSom: 0, inTish: false, ...over })
const order = (over: Partial<OwnOrder> = {}): OwnOrder => ({ id: 9, clientId: 3, number: 4, work: 'Коронка', teeth: '36', shade: 'A2', mark: 'К-12', dueOn: '2099-02-10', priceSom: 6000, status: 'ACCEPTED', paidSom: 0, rework: false, createdAt: '2026-12-25T05:00:00Z', ...over })

/** Фальшивый кабинет: вошли по номеру, ни одна клиника Tish его ещё не указала. */
function cabinet(own: Pick<Own, 'labName' | 'clients' | 'orders'> & Partial<Own>) {
  const state = { own: { payments: [], money: { dueSom: 0, monthSom: 0, workingSom: 0 }, ...own } satisfies Own }
  server.use(
    http.get('*/web/l/login', () => HttpResponse.json({ state: 'done' })),
    http.get('*/web/l/my', () => HttpResponse.json({ labPhone: '996700000971', notified: true, technician: false, team: false, clinics: [] } satisfies Schemas['LabLinkViewsCabinet'])),
    http.get('*/web/l/own/orders/:id/tasks', () => HttpResponse.json({ tasks: [], techs: [], rates: [] } satisfies Schemas['LabTeamViewsOrderTasks'])),
    http.get('*/web/l/own', () => HttpResponse.json(state.own)),
  )
  return state
}

beforeEach(() => {
  window.scrollTo = () => undefined
  window.history.replaceState(null, '', '/l')
  localStorage.clear()
})

test('Первый заказ: клиника, работа и название лаборатории одной формой; дальше — готовое сообщение', async () => {
  const state = cabinet({ clients: [], orders: [] })
  const sent: unknown[] = []
  server.use(http.post('*/web/l/own/orders', async ({ request }) => {
    expect(request.headers.get('X-Dental-Web')).toBe('1')
    const body = await request.json() as Schemas['LabClientViewsOrderDraft']
    sent.push(body)
    if (body.clientPhone === '12') return HttpResponse.json({ errors: [{ field: 'clientPhone', message: 'Проверьте номер' }] }, { status: 422 })
    const o = order({ teeth: undefined, shade: undefined, mark: undefined, dueOn: undefined, priceSom: undefined })
    state.own = { ...state.own, labName: 'Проба-Лаб', clients: [client()], orders: [o] }
    return HttpResponse.json(o)
  }))
  const user = userEvent.setup()
  render(<LabOrderPage />)
  expect(await screen.findByText('Ведите здесь и клиники, которых нет в Tish')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /Новый заказ/ }))
  await user.type(screen.getByLabelText('Клиника или врач'), 'Улыбка')
  await user.type(screen.getByLabelText('WhatsApp клиники'), '12')
  await user.click(screen.getByRole('button', { name: 'Коронка' }))
  expect(screen.getByRole('button', { name: 'Сохранить' })).toBeDisabled()
  await user.type(screen.getByLabelText('Название вашей лаборатории'), 'Проба-Лаб')
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  expect(await screen.findByText('Проверьте номер')).toBeInTheDocument()
  await user.clear(screen.getByLabelText(/WhatsApp клиники/))
  await user.type(screen.getByLabelText(/WhatsApp клиники/), '0700000973')
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  expect(await screen.findByRole('heading', { name: 'Заказ № 4 · Улыбка' })).toBeInTheDocument()
  expect(sent.at(-1)).toEqual({ clientName: 'Улыбка', clientPhone: '0700000973', labName: 'Проба-Лаб', work: 'Коронка' })
  expect(screen.getByText(/Приняли в работу/)).toBeInTheDocument()
  expect(screen.getByText('Об этом клинике ещё не писали')).toBeInTheDocument()
})

test('«Готово — написать» из списка: WhatsApp клиники с текстом и состояние — одним нажатием', async () => {
  const state = cabinet({ labName: 'Проба-Лаб', clients: [client()], orders: [order()] })
  let body: unknown
  server.use(http.patch('*/web/l/own/orders/9/status', async ({ request }) => {
    body = await request.json()
    const o = order({ status: 'DONE', told: 'DONE', toldAt: '2026-12-25T06:00:00Z' })
    state.own = { ...state.own, clients: [client({ dueSom: 6000 })], orders: [o] }
    return HttpResponse.json(o)
  }))
  const user = userEvent.setup()
  render(<LabOrderPage />)
  const link = await screen.findByRole('link', { name: /Готово — написать/ })
  const text = decodeURIComponent(link.getAttribute('href')!)
  expect(text).toContain('996700000973')
  expect(text).toContain('Работа готова')
  expect(text).toContain(URL_)
  link.addEventListener('click', (e) => e.preventDefault())
  await user.click(link)
  await waitForSlow(() => expect(body).toEqual({ status: 'DONE', told: true }))
  expect(await screen.findByRole('link', { name: /Отдано — написать/ })).toBeInTheDocument()
  expect(screen.getByText('должны 6 000 сом', { normalizer: (s) => s.replace(/\s/g, ' ') })).toBeInTheDocument()
})

test('Сообщения: срок — пока делают, сумма — когда готово и не оплачено; счёт — только по неоплаченным', () => {
  const plain = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ')
  const accepted = plain(orderMessage('ru', 'Проба-Лаб', order(), 'ACCEPTED', URL_))
  expect(accepted).toBe(`Здравствуйте! Это Проба-Лаб.\nЗаказ № 4: Коронка, 36, A2 (К-12). Приняли в работу.\nСрок — 10 февраля.\nВсе ваши работы у нас: ${URL_}`)
  expect(plain(orderMessage('ru', 'Проба-Лаб', order(), 'DONE'))).toContain('Сумма — 6 000 сом.')
  expect(orderMessage('ru', 'Проба-Лаб', order({ paidAt: '2026-12-25T05:00:00Z' }), 'SHIPPED')).not.toContain('Сумма')
  const bill = plain(billMessage('ru', 'Проба-Лаб', [order({ status: 'DONE' }), order({ id: 10, number: 5 }), order({ id: 11, number: 6, clientId: 8, status: 'DONE' })], client({ dueSom: 6000 })))
  expect(bill).toContain('№ 4 — Коронка')
  expect(bill).not.toMatch(/№ [56]/)
})

test('Клиника заплатила частью: сумма уходит серверу, остаток виден, ошибочную оплату отменяют', async () => {
  const money = { dueSom: 6000, monthSom: 0, workingSom: 0 }
  const state = cabinet({ labName: 'Проба-Лаб', clients: [client({ dueSom: 6000 })], orders: [order({ status: 'DONE', makers: 'Азамат ✓' })], money })
  const calls: unknown[] = []
  server.use(
    http.post('*/web/l/own/clients/3/pay', async ({ request }) => {
      calls.push(await request.json())
      state.own = { ...state.own, clients: [client({ dueSom: 2000 })], orders: [order({ status: 'DONE', paidSom: 4000 })], money: { ...money, dueSom: 2000, monthSom: 4000 },
        payments: [{ clientId: 3, paidAt: '2026-12-25T07:00:00Z', som: 4000, orders: [4] }] }
      return HttpResponse.json(client({ dueSom: 2000 }))
    }),
    http.post('*/web/l/own/clients/3/unpay', async ({ request }) => {
      calls.push(await request.json())
      state.own = { ...state.own, payments: [], money }
      return HttpResponse.json(client())
    }),
  )
  const user = userEvent.setup()
  render(<><LabOrderPage /><ConfirmHost /></>)
  expect(await screen.findByRole('region', { name: 'Вам должны' })).toHaveTextContent(/6\s000/)
  expect(screen.getByText('👤 Азамат ✓')).toBeInTheDocument()
  await user.click(screen.getByText('Улыбка'))
  await user.click(screen.getByRole('button', { name: 'Принять оплату' }))
  const sum = screen.getByLabelText('Сколько заплатили, сом')
  expect(sum).toHaveValue(6000)
  await user.clear(sum)
  await user.type(sum, '6001')
  expect(screen.getByRole('button', { name: 'Записать оплату' })).toBeDisabled()
  await user.clear(sum)
  await user.type(sum, '4000')
  await user.click(screen.getByRole('button', { name: 'Записать оплату' }))
  expect(await screen.findByText(/внесено 4\s000 сом, осталось 2\s000 сом/)).toBeInTheDocument()
  await user.click(await screen.findByRole('button', { name: 'Отменить' }))
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Отменить' }))
  await waitForSlow(() => expect(calls).toEqual([{ som: 4000 }, { paidAt: '2026-12-25T07:00:00Z' }]))
})

test('Клиника по ссылке: работы, сумма, «Подключить клинику» запоминает лабораторию', async () => {
  window.history.replaceState(null, '', `/l#c.${TOKEN}`)
  server.use(http.get(`*/web/l/client/${TOKEN}`, () => HttpResponse.json({
    clientName: 'Улыбка', labName: 'Проба-Лаб', labPhone: '996700000971', dueSom: 6000,
    orders: [{ number: 4, work: 'Коронка', teeth: '36', priceSom: 6000, paidSom: 0, paid: false, status: 'DONE', statusAt: '2026-12-25T06:00:00Z' }],
  } satisfies Schemas['LabClientViewsClientPage'])))
  const user = userEvent.setup()
  render(<LabOrderPage />)
  expect(await screen.findByText('Лаборатория «Проба-Лаб» для «Улыбка»')).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Готово, не отдано' })).toHaveTextContent('Коронка, 36')
  const join = screen.getByRole('link', { name: 'Подключить клинику' })
  expect(join).toHaveAttribute('href', '/start?from=lab')
  join.addEventListener('click', (e) => e.preventDefault())
  await user.click(join)
  expect(labInvite()).toBe(TOKEN)
})

test('После входа в Tish: предложение добавить лабораторию; добавили — больше не спрашиваем', async () => {
  localStorage.setItem('lab.invite', JSON.stringify({ token: TOKEN, at: Date.now() }))
  server.use(
    http.get(`*/web/l/client/${TOKEN}`, () => HttpResponse.json({ clientName: 'Улыбка', labName: 'Проба-Лаб', labPhone: '996700000971', dueSom: 0, orders: [] } satisfies Schemas['LabClientViewsClientPage'])),
    http.post('*/api/labs/invite', async ({ request }) => {
      expect(await request.json()).toEqual({ token: TOKEN })
      return HttpResponse.json({ labId: 5, name: 'Проба-Лаб', added: true } satisfies Schemas['LabClientViewsJoined'])
    }),
  )
  const user = userEvent.setup()
  render(<QueryClientProvider client={new QueryClient()}><LabInvite /></QueryClientProvider>)
  await user.click(await screen.findByRole('button', { name: 'Добавить' }))
  expect(await screen.findByText(/Лаборатория «Проба-Лаб» добавлена/)).toBeInTheDocument()
  expect(labInvite()).toBeNull()
})

const day = (n: number) => addDays(todayIn(), n)

test('«Срочное»: наряды клиник Tish и свои заказы вместе, просроченное — первым; нажатие открывает свой заказ', async () => {
  cabinet({ labName: 'Проба-Лаб', clients: [client()], orders: [order({ dueOn: day(1) }), order({ id: 10, number: 5, dueOn: day(6) })] })
  server.use(http.get('*/web/l/my', () => HttpResponse.json({ labPhone: '996700000971', notified: true, technician: false, team: true, clinics: [{ labId: 1, board: { clinicName: 'Тиш Дент', labName: 'Проба-Лаб', labPhone: '996700000971',
    orders: [{ number: 21, work: 'Мост', dueOn: day(-2), received: false, rework: false }, { number: 22, work: 'Винир', dueOn: day(-3), received: false, rework: false, status: 'DONE' }] } }] } as unknown as Schemas['LabLinkViewsCabinet'])))
  const user = userEvent.setup()
  render(<LabOrderPage />)
  const urgent = within(await screen.findByRole('region', { name: 'Срочное' }))
  expect(urgent.getByText('просрочено: 1 · завтра: 1')).toBeInTheDocument()
  const rows = urgent.getAllByRole('button')
  expect(rows.map((r) => r.textContent)).toEqual([expect.stringContaining('№ 21 · Тиш Дент'), expect.stringContaining('№ 4 · Улыбка')])
  await user.click(rows[1]!)
  expect(await screen.findByRole('heading', { name: 'Заказ № 4 · Улыбка' })).toBeInTheDocument()
})

test('Длинный список: поиск по номеру и клинике, отданное свёрнуто', async () => {
  cabinet({ labName: 'Проба-Лаб', clients: [client(), client({ id: 4, name: 'Жемчуг' })],
    orders: Array.from({ length: 9 }, (_, i) => order({ id: 20 + i, number: 20 + i, clientId: i === 8 ? 4 : 3, status: 'SHIPPED' })) })
  const user = userEvent.setup()
  render(<LabOrderPage />)
  const closed = within(await screen.findByRole('region', { name: 'Отдано' }))
  expect(closed.getAllByRole('listitem')).toHaveLength(3)
  await user.type(screen.getByRole('searchbox'), 'жемчуг №28')
  expect(within(screen.getByRole('region', { name: 'Отдано' })).getAllByRole('listitem')).toHaveLength(1)
  await user.type(screen.getByRole('searchbox'), 'x')
  expect(screen.getByText('Ничего не нашлось')).toBeInTheDocument()
  await user.clear(screen.getByRole('searchbox'))
  await user.click(screen.getByRole('button', { name: 'Показать ещё 6' }))
  expect(within(screen.getByRole('region', { name: 'Отдано' })).getAllByRole('listitem')).toHaveLength(9)
})

test('Повторить заказ: клиника и работа те же, зубы — нажатием, сумма — по цене единицы', async () => {
  cabinet({ labName: 'Проба-Лаб', clients: [client()], orders: [order({ status: 'SHIPPED', teeth: '35, 36, 37', priceSom: 18000 })] })
  let sent: unknown
  server.use(http.post('*/web/l/own/orders', async ({ request }) => {
    sent = await request.json()
    return HttpResponse.json(order())
  }))
  const user = userEvent.setup()
  render(<LabOrderPage />)
  await user.click(await screen.findByRole('button', { name: /№ 4 · Улыбка/ }))
  await user.click(screen.getByRole('button', { name: 'Повторить заказ' }))
  await user.click(screen.getByRole('button', { name: /Выбрать на схеме/ }))
  await user.click(screen.getByRole('button', { name: 'Зуб 12' }))
  await user.click(screen.getByRole('button', { name: 'Зуб 46' }))
  await user.click(screen.getByRole('button', { name: 'Зуб 11' }))
  await user.click(screen.getByRole('button', { name: 'Зуб 46' }))
  expect(screen.getByLabelText('Зубы')).toHaveValue('12, 11')
  expect(screen.getByLabelText(/Сумма, сом/)).toHaveValue(12000)
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  await waitForSlow(() => expect(sent).toEqual({ clientId: 3, work: 'Коронка', teeth: '12, 11', shade: 'A2', priceSom: 12000 }))
})

test('Вернули на переделку: новый срок, снова в работе и готовое сообщение клинике', async () => {
  const state = cabinet({ labName: 'Проба-Лаб', clients: [client()], orders: [order({ status: 'SHIPPED', told: 'SHIPPED', toldAt: '2026-12-25T06:00:00Z' })] })
  let sent: unknown
  server.use(http.post('*/web/l/own/orders/9/rework', async ({ request }) => {
    sent = await request.json()
    const o = order({ status: 'IN_WORK', rework: true, dueOn: day(3) })
    state.own = { ...state.own, orders: [o] }
    return HttpResponse.json(o)
  }))
  const user = userEvent.setup()
  render(<LabOrderPage />)
  await user.click(await screen.findByRole('button', { name: /№ 4 · Улыбка/ }))
  await user.click(screen.getByRole('button', { name: 'Вернули на переделку' }))
  await user.click(screen.getByRole('button', { name: 'Через 3 дня' }))
  await user.click(screen.getByRole('button', { name: 'В переделку' }))
  await waitForSlow(() => expect(sent).toEqual({ dueOn: day(3) }))
  expect(await screen.findByText(/Взяли на переделку/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Вернули на переделку' })).toBeNull()
})

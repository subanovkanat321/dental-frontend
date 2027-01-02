import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../../api/client'
import { LabInvite } from '../../lab/LabInvite'
import { labInvite } from '../../lib/labInvite'
import { addDays, somNumber, todayIn } from '../../lib/time'
import { choose, fakeLab, LAB_TOKEN, labClient, labMenu, labOrder, labPrice, openLab, plain, warmLab, workRow } from '../../test/lab'
import { server } from '../../test/server'
import { waitForSlow } from '../../test/wait'

/** Свои заказы лаборатории: записать, написать клинике, принять оплату, переделать. Клиники и лаборатория вымышленные. */
beforeAll(warmLab, 60_000)
beforeEach(() => localStorage.clear())
afterEach(() => window.history.replaceState(null, '', '/'))

const day = (n: number) => addDays(todayIn(), n)
const toast = (text: string | RegExp) => screen.findByText(text, { selector: '.lab-toast span' })

test('Первый заказ: клиника, работа и название лаборатории одной формой; ошибка — под полем; дальше — карточка с готовым сообщением', async () => {
  const lab = fakeLab({ own: { labName: undefined } })
  const sent: { body: Schemas['LabClientViewsOrderDraft']; web: string | null }[] = []
  server.use(http.post('*/web/l/own/orders', async ({ request }) => {
    const body = await request.json() as Schemas['LabClientViewsOrderDraft']
    sent.push({ body, web: request.headers.get('X-Dental-Web') })
    if (body.clientPhone !== '+996700000973') return HttpResponse.json({ status: 422, errors: [{ field: 'clientPhone', message: 'Проверьте номер' }] }, { status: 422 })
    const o = labOrder({ teeth: undefined, shade: undefined, mark: undefined, dueOn: undefined, priceSom: undefined })
    lab.own = { ...lab.own, labName: 'Проба-Лаб', clients: [labClient()], orders: [o] }
    return HttpResponse.json(o)
  }))
  const { user } = openLab()
  await user.click(await screen.findByRole('link', { name: /Запишите первый заказ/ }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Новый заказ' })).toBeInTheDocument()
  await user.type(screen.getByRole('textbox', { name: /^Название клиники/ }), 'Улыбка')
  // Код страны — в самом поле: +996 набирать не нужно
  expect(screen.getByRole('combobox', { name: 'Код страны' })).toHaveTextContent('+996')
  await user.type(screen.getByLabelText('WhatsApp клиники'), '700')
  await user.type(screen.getByLabelText('Врач'), 'Пробный Азамат')
  await choose(user, 'Что сделать', /^Коронка/)
  // Метку пациента придумывать не нужно: код уже стоит, его только пишут на модели
  const mark = (screen.getByLabelText(/Метка пациента/) as HTMLInputElement).value
  expect(mark).toMatch(/^[А-Я]-\d{3}$/)
  // Чего не хватает — сказано под полем, и фокус уже там; на сервер ничего не ушло
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Напишите название')
  await waitFor(() => expect(screen.getByLabelText(/Название вашей лаборатории/)).toHaveFocus())
  expect(sent).toHaveLength(0)
  await user.type(screen.getByLabelText(/Название вашей лаборатории/), 'Проба-Лаб')
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Проверьте номер')
  await user.clear(screen.getByLabelText(/WhatsApp клиники/))
  await user.type(screen.getByLabelText(/WhatsApp клиники/), '700000973')
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Заказ № 4' })).toBeInTheDocument()
  expect(sent.at(-1)).toEqual({ body: { clientName: 'Улыбка', clientPhone: '+996700000973', labName: 'Проба-Лаб', doctor: 'Пробный Азамат', mark, works: [{ work: 'Коронка', units: 1 }] }, web: '1' })
  expect(screen.getByRole('link', { name: 'Улыбка' })).toHaveAttribute('href', '#/clinics/own/3')
  const message = within(screen.getByRole('region', { name: 'Сообщение клинике' }))
  expect(message.getByText(/Приняли в работу/)).toBeInTheDocument()
  expect(message.getByText('Об этом клинике ещё не писали')).toBeInTheDocument()
})

test('«Готово — написать» из списка: WhatsApp клиники с текстом и состояние — одним нажатием', async () => {
  const lab = fakeLab({ own: { clients: [labClient()], orders: [labOrder()] } })
  let body: unknown
  server.use(http.patch('*/web/l/own/orders/9/status', async ({ request }) => {
    body = await request.json()
    const o = labOrder({ status: 'DONE', told: 'DONE', toldAt: '2026-11-11T06:00:00Z' })
    lab.own = { ...lab.own, clients: [labClient({ dueSom: 6000 })], orders: [o] }
    return HttpResponse.json(o)
  }))
  const { user } = openLab('#/orders')
  const link = await screen.findByRole('link', { name: '№ 4: Готово — написать' })
  const text = decodeURIComponent(link.getAttribute('href')!)
  expect(text).toContain('996700000973')
  expect(text).toContain('Работа готова')
  expect(text).toContain(labClient().url!)
  link.addEventListener('click', (e) => e.preventDefault())
  await user.click(link)
  expect(await toast('№ 4 — Готово')).toBeInTheDocument()
  expect(body).toEqual({ status: 'DONE', told: true })
  // Клинике уже пишут — второй раз не предлагаем; следующий шаг — отдать
  expect(screen.queryByRole('link', { name: 'Написать клинике' })).toBeNull()
  expect(within(screen.getByRole('region', { name: 'Готово, не отдано' })).getByRole('link', { name: '№ 4: Отдано — написать' })).toBeInTheDocument()
})

test('Состояние шагом в карточке: видно сразу и предлагает написать клинике; сервер отказал — вернули и сказали почему', async () => {
  const lab = fakeLab({ own: { clients: [labClient()], orders: [labOrder()] } })
  const sent: unknown[] = []
  let refuse = false
  server.use(http.patch('*/web/l/own/orders/9/status', async ({ request }) => {
    const body = await request.json() as { status: Schemas['LabClientViewsOrder']['status'] }
    sent.push(body)
    if (refuse) return HttpResponse.json({ detail: 'Заказ уже удалён' }, { status: 409 })
    lab.own.orders = [labOrder({ status: body.status })]
    return HttpResponse.json(lab.own.orders[0])
  }))
  const { user } = openLab('#/orders/own/9')
  const steps = within(await screen.findByRole('group', { name: 'Состояние' }))
  expect(steps.getByRole('button', { name: /Принят/ })).toHaveAttribute('aria-pressed', 'true')
  await user.click(steps.getByRole('button', { name: /Готово к примерке/ }))
  expect(await toast('№ 4 — Готово к примерке')).toBeInTheDocument()
  expect(decodeURIComponent(screen.getByRole('link', { name: 'Написать клинике' }).getAttribute('href')!)).toContain('Готово к примерке.')
  expect(sent).toEqual([{ status: 'FITTING_READY', told: false }])
  refuse = true
  await user.click(within(screen.getByRole('group', { name: 'Состояние' })).getByRole('button', { name: /Отдано/ }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Заказ уже удалён')
  expect(within(screen.getByRole('group', { name: 'Состояние' })).getByRole('button', { name: /Готово к примерке/ })).toHaveAttribute('aria-pressed', 'true')
})

test('Клиника заплатила частью: сумма уходит серверу, остаток виден, ошибочную оплату отменяют', async () => {
  const money = { dueSom: 6000, monthSom: 0, workingSom: 0 }
  const lab = fakeLab({ own: { clients: [labClient({ dueSom: 6000 })], orders: [labOrder({ status: 'DONE', makers: 'Азамат ✓' })], money } })
  const calls: unknown[] = []
  server.use(
    http.post('*/web/l/own/clients/3/pay', async ({ request }) => {
      calls.push(await request.json())
      lab.own = { ...lab.own, clients: [labClient({ dueSom: 2000 })], orders: [labOrder({ status: 'DONE', paidSom: 4000 })], money: { ...money, dueSom: 2000, monthSom: 4000 },
        payments: [{ clientId: 3, paidAt: '2026-11-11T05:00:00Z', som: 4000, orders: [4] }] }
      return HttpResponse.json(lab.own.clients[0])
    }),
    http.post('*/web/l/own/clients/3/unpay', async ({ request }) => {
      calls.push(await request.json())
      lab.own = { ...lab.own, clients: [labClient({ dueSom: 6000 })], orders: [labOrder({ status: 'DONE' })], payments: [], money }
      return HttpResponse.json(lab.own.clients[0])
    }),
  )
  const { user } = openLab()
  // На сводке — сколько должны и кто; отсюда — на страницу клиники
  const owed = within(await screen.findByRole('region', { name: /^Вам должны/ }))
  expect(owed.getByText(/^6\s000 сом$/)).toBeInTheDocument()
  expect(plain(decodeURIComponent(owed.getByRole('link', { name: 'Напомнить' }).getAttribute('href')!))).toContain('Всего — 6 000 сом.')
  await user.click(owed.getByRole('link', { name: /Улыбка/ }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Улыбка' })).toBeInTheDocument()
  expect(await workRow(4)).toHaveTextContent('Азамат ✓')
  await user.click(screen.getByRole('button', { name: 'Принять оплату' }))
  const sum = screen.getByLabelText('Сколько заплатили, сом')
  expect(sum).toHaveValue(somNumber(6000))
  // Больше долга не внести
  await user.clear(sum)
  await user.type(sum, '6001')
  expect(screen.getByRole('button', { name: 'Записать оплату' })).toBeDisabled()
  await user.clear(sum)
  await user.type(sum, '4000')
  await user.click(screen.getByRole('button', { name: 'Записать оплату' }))
  // Прошлые оплаты нужны редко: свёрнуты, но последняя видна и так
  const history = await screen.findByRole('button', { name: /Последние оплаты/ })
  expect(history).toHaveTextContent(/4\s000 сом/)
  await user.click(history)
  const payments = within(screen.getByRole('region', { name: /Последние оплаты/ }))
  expect(await workRow(4)).toHaveTextContent(/осталось 2\s000 сом/)
  await user.click(payments.getByRole('button', { name: 'Отменить' }))
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Отменить' }))
  await waitForSlow(() => expect(screen.queryByRole('button', { name: /Последние оплаты/ })).toBeNull())
  expect(calls).toEqual([{ som: 4000 }, { paidAt: '2026-11-11T05:00:00Z' }])
})

test('Оплата одного заказа: внесли остаток; отменили — снова не оплачен; удалить можно только неоплаченный', async () => {
  const lab = fakeLab({ own: { clients: [labClient({ dueSom: 5000 })], orders: [labOrder({ status: 'SHIPPED', paidSom: 1000 })] } })
  const calls: unknown[] = []
  server.use(
    http.post('*/web/l/own/orders/9/paid', async ({ request }) => {
      calls.push(await request.json())
      lab.own.orders = [labOrder({ status: 'SHIPPED', paidSom: 6000, paidAt: '2026-11-11T05:00:00Z' })]
      return HttpResponse.json(lab.own.orders[0])
    }),
    http.delete('*/web/l/own/orders/9/paid', () => {
      calls.push('unpaid')
      lab.own.orders = [labOrder({ status: 'SHIPPED' })]
      return HttpResponse.json(lab.own.orders[0])
    }),
    http.delete('*/web/l/own/orders/9', () => {
      calls.push('removed')
      lab.own.orders = []
      return new HttpResponse(null, { status: 204 })
    }),
  )
  const { user } = openLab('#/orders/own/9')
  const pay = within(await screen.findByRole('region', { name: 'Оплата' }))
  expect(pay.getByText('Осталось')).toHaveTextContent(/5\s000 сом/)
  expect(screen.queryByRole('button', { name: 'Удалить' })).toBeNull()
  await user.click(pay.getByRole('button', { name: 'Принять оплату' }))
  expect(pay.getByLabelText('Сколько заплатили, сом')).toHaveValue(somNumber(5000))
  await user.click(pay.getByRole('button', { name: 'Записать оплату' }))
  await waitForSlow(() => expect(pay.getByText('Осталось')).toHaveTextContent(/^Осталось0 сом/))
  expect(pay.queryByRole('button', { name: 'Принять оплату' })).toBeNull()
  await user.click(pay.getByRole('button', { name: 'Отменить оплату' }))
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Отменить оплату' }))
  await user.click(await screen.findByRole('button', { name: 'Удалить' }))
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Удалить' }))
  expect(await screen.findByText('Заказов пока нет')).toBeInTheDocument()
  expect(calls).toEqual([{ som: 5000 }, 'unpaid', 'removed'])
})

test('Повторить заказ: клиника и работа те же, зубы — нажатием, сумма — по цене единицы', async () => {
  fakeLab({ own: { clients: [labClient()], orders: [labOrder({ status: 'SHIPPED', teeth: '35, 36, 37', priceSom: 18000 })] } })
  let sent: unknown
  server.use(http.post('*/web/l/own/orders', async ({ request }) => {
    sent = await request.json()
    return HttpResponse.json(labOrder())
  }))
  const { user } = openLab('#/orders/own/9')
  await user.click(await screen.findByRole('link', { name: 'Повторить' }))
  expect(await screen.findByRole('combobox', { name: 'Что сделать' })).toHaveTextContent('Коронка')
  // Вторая такая же работа — другой пациент: метка новая
  const mark = (screen.getByLabelText(/Метка пациента/) as HTMLInputElement).value
  expect(mark).not.toBe('К-12')
  expect(screen.getByLabelText('Зубы')).toHaveValue('')
  // Схема зубов — сразу перед глазами, открывать её не нужно; на узком экране челюсть одна, вторая — кнопкой сверху
  const tap = (tooth: number) => user.click(screen.getByRole('button', { name: new RegExp(`Зуб ${tooth}`) }))
  await tap(12)
  await user.click(screen.getByRole('button', { name: 'Нижняя' }))
  await tap(46)
  await tap(46)
  await user.click(screen.getByRole('button', { name: 'Верхняя' }))
  await tap(11)
  // Сколько единиц набралось — рядом с подписью поля
  expect(screen.getByLabelText(/^Зубы/)).toHaveValue('12, 11')
  expect(screen.getByLabelText('Количество')).toHaveValue(2)
  expect(screen.getByLabelText('Цена за единицу, сом')).toHaveValue(somNumber(6000))
  expect(screen.getByText('Как этой клинике в прошлый раз')).toBeInTheDocument()
  expect(screen.getByText(/^= 12\s000 сом$/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  await waitForSlow(() => expect(sent).toEqual({ clientId: 3, mark, works: [{ work: 'Коронка', teeth: '12, 11', shade: 'A2', units: 2, unitSom: 6000 }] }))
})

test('Правка заказа: поля заполнены, клиника не меняется, уходит только сам заказ', async () => {
  const lab = fakeLab({ own: { clients: [labClient()], orders: [labOrder({ dueOn: day(-2) })] } })
  let sent: unknown
  server.use(http.patch('*/web/l/own/orders/9', async ({ request }) => {
    sent = await request.json()
    lab.own.orders = [labOrder({ dueOn: day(7), priceSom: 7000 })]
    return HttpResponse.json(lab.own.orders[0])
  }))
  const { user } = openLab('#/orders/own/9')
  await user.click(await screen.findByRole('link', { name: 'Изменить' }))
  const price = await screen.findByLabelText('Цена за единицу, сом')
  expect(price).toHaveValue(somNumber(6000))
  expect(screen.queryByLabelText('Клиника')).toBeNull()
  expect(screen.getByRole('region', { name: 'Для кого' })).toHaveTextContent('Улыбка')
  // Просроченный срок остаётся в поле: иначе браузер не дал бы сохранить ничего другого
  expect(screen.getByLabelText('Срок')).toHaveTextContent(/9 ноя/)
  await user.clear(price)
  await user.type(price, '7000')
  await user.click(screen.getByRole('button', { name: 'Через неделю' }))
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  expect(await screen.findByRole('region', { name: 'Оплата' })).toHaveTextContent(/7\s000 сом/)
  expect(sent).toEqual({ mark: 'К-12', dueOn: day(7), works: [{ line: 0, work: 'Коронка', teeth: '36', shade: 'A2', units: 1, unitSom: 7000 }] })
})

test('Вернули на переделку: новый срок, снова в работе и готовое сообщение клинике', async () => {
  const lab = fakeLab({ own: { clients: [labClient()], orders: [labOrder({ status: 'SHIPPED', told: 'SHIPPED', toldAt: '2026-11-10T06:00:00Z' })] } })
  let sent: unknown
  server.use(http.post('*/web/l/own/orders/9/rework', async ({ request }) => {
    sent = await request.json()
    lab.own.orders = [labOrder({ status: 'IN_WORK', rework: true, dueOn: day(3) })]
    return HttpResponse.json(lab.own.orders[0])
  }))
  const { user } = openLab('#/orders/own/9')
  await user.click(await screen.findByRole('button', { name: 'Вернули на переделку' }))
  await user.click(screen.getByRole('button', { name: 'Через 3 дня' }))
  await user.click(screen.getByRole('button', { name: 'В переделку' }))
  expect(await screen.findByText(/Взяли на переделку/)).toBeInTheDocument()
  expect(sent).toEqual({ dueOn: day(3) })
  expect(screen.queryByRole('button', { name: 'Вернули на переделку' })).toBeNull()
})

test('Заказа из ссылки уже нет — так и сказано, а не пустой экран', async () => {
  fakeLab({ own: { clients: [labClient()], orders: [labOrder()] } })
  openLab('#/orders/own/404')
  expect(await screen.findByRole('heading', { name: 'Этой записи больше нет.' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Все заказы' })).toHaveAttribute('href', '#/orders')
})

test('Своя клиника: контакты меняются, ссылку на страницу копируют и делают новую, пустую клинику убирают', async () => {
  const lab = fakeLab({ own: { clients: [labClient({ open: 0 })] } })
  const calls: string[] = []
  server.use(
    http.patch('*/web/l/own/clients/3', async ({ request }) => {
      calls.push(JSON.stringify(await request.json()))
      lab.own.clients = [labClient({ open: 0, name: 'Улыбка Плюс' })]
      return HttpResponse.json(lab.own.clients[0])
    }),
    http.post('*/web/l/own/clients/3/link', () => { calls.push('link'); return HttpResponse.json(lab.own.clients[0]) }),
    http.delete('*/web/l/own/clients/3', () => { calls.push('removed'); lab.own.clients = []; return new HttpResponse(null, { status: 204 }) }),
  )
  const { user } = openLab('#/clinics/own/3')
  expect(await screen.findByText('Заказов этой клиники ещё нет.')).toBeInTheDocument()
  // Долга нет — заголовком блока, с заглавной буквы
  expect(within(screen.getByRole('region', { name: 'Оплата' })).getByText('Долга нет')).toBeInTheDocument()
  // «Новый заказ» отсюда — сразу с этой клиникой
  for (const a of within(screen.getByRole('main')).getAllByRole('link', { name: 'Новый заказ' })) expect(a).toHaveAttribute('href', '#/orders/new?client=3')
  // Страница и контакты нужны редко — свёрнуты
  await user.click(screen.getByRole('button', { name: /^Страница клиники/ }))
  await user.click(screen.getByRole('button', { name: 'Скопировать' }))
  expect(await toast('Ссылка скопирована')).toBeInTheDocument()
  expect(await navigator.clipboard.readText()).toBe(labClient().url)
  await user.click(screen.getByRole('button', { name: /^Контакты/ }))
  await user.type(screen.getByLabelText('Название клиники'), ' Плюс')
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Улыбка Плюс' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Новая ссылка' }))
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Новая ссылка' }))
  await waitForSlow(() => expect(calls).toContain('link'))
  await user.click(screen.getByRole('button', { name: 'Убрать клинику' }))
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Убрать клинику' }))
  expect(await screen.findByText('Клиник пока нет')).toBeInTheDocument()
  expect(calls).toEqual([JSON.stringify({ name: 'Улыбка Плюс', phone: '+996700000973' }), 'link', 'removed'])
  expect(labMenu().getByRole('link', { name: /Клиники/ })).toHaveAttribute('aria-current', 'page')
})

test('После входа в Tish: предложение добавить лабораторию; добавили — больше не спрашиваем', async () => {
  localStorage.setItem('lab.invite', JSON.stringify({ token: LAB_TOKEN, at: Date.now() }))
  server.use(
    http.get(`*/web/l/client/${LAB_TOKEN}`, () => HttpResponse.json({ clientName: 'Улыбка', labName: 'Проба-Лаб', labPhone: '996700000971', dueSom: 0, orders: [] } satisfies Schemas['LabClientViewsClientPage'])),
    http.post('*/api/labs/invite', async ({ request }) => {
      expect(await request.json()).toEqual({ token: LAB_TOKEN })
      return HttpResponse.json({ labId: 5, name: 'Проба-Лаб', added: true } satisfies Schemas['LabClientViewsJoined'])
    }),
  )
  const user = userEvent.setup()
  render(<QueryClientProvider client={new QueryClient()}><LabInvite /></QueryClientProvider>)
  await user.click(await screen.findByRole('button', { name: 'Добавить' }))
  expect(await screen.findByText(/Лаборатория «Проба-Лаб» добавлена/)).toBeInTheDocument()
  await waitFor(() => expect(labInvite()).toBeNull())
})

test('Клиника из Tish: подсказка по фамилии врача, номер вписывать не нужно; клиника — в заказе кодом', async () => {
  const lab = fakeLab()
  const sent: Schemas['LabClientViewsOrderDraft'][] = []
  server.use(
    http.get('*/web/l/clinics', () => HttpResponse.json([
      { code: 'aa11', name: 'Белый Клык', city: 'Ош', address: 'ул. Пробная, 1', doctors: ['Пробный Азамат Тестович', 'Образцова Жылдыз'] },
      { code: 'bb22', name: 'Улыбка', city: 'Бишкек', doctors: ['Вымышленный Тимур'] },
    ] satisfies Schemas['LabClientViewsTishClinic'][])),
    http.post('*/web/l/own/orders', async ({ request }) => {
      sent.push(await request.json() as Schemas['LabClientViewsOrderDraft'])
      const o = labOrder({ id: 77, number: 9 })
      lab.own = { ...lab.own, orders: [o, ...lab.own.orders] }
      return HttpResponse.json(o)
    }),
  )
  const { user } = openLab('#/orders/new')
  const list = within(await screen.findByRole('group', { name: /Есть в Tish/ }))
  expect(list.getAllByRole('button')).toHaveLength(2)
  await user.type(screen.getByRole('textbox', { name: /^Название клиники/ }), 'азамат')
  await user.click(list.getByRole('button', { name: /Пробный Азамат.*Белый Клык/ }))
  expect(screen.queryByLabelText('WhatsApp клиники')).toBeNull()
  expect(screen.getByText(/подтвердит, что вы работаете вместе/)).toBeInTheDocument()
  // Врача, по фамилии которого нашли, подставили сами — отдельно от названия клиники
  expect(screen.getByRole('combobox', { name: 'Врач' })).toHaveTextContent('Пробный Азамат Тестович')
  await choose(user, 'Что сделать', /^Коронка/)
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  await waitFor(() => expect(sent).toHaveLength(1))
  expect(sent[0]).toMatchObject({ clinicCode: 'aa11', clientName: 'Белый Клык', doctor: 'Пробный Азамат Тестович' })
  expect(sent[0]).not.toHaveProperty('clientPhone')
})

test('Клиника ещё не ответила — видно в её карточке, просьбу можно забрать; номер есть в Tish — «Связать»', async () => {
  const lab = fakeLab()
  const calls: string[] = []
  lab.own.clients = [labClient({ link: 'ASKED', inTish: true, clinicName: 'Белый Клык' })]
  server.use(
    http.delete('*/web/l/own/clients/3/clinic', () => {
      calls.push('unlink')
      lab.own.clients = [labClient({ match: { code: 'aa11', name: 'Белый Клык', doctors: [] } })]
      return HttpResponse.json(lab.own.clients[0])
    }),
    http.post('*/web/l/own/clients/3/clinic', async ({ request }) => {
      calls.push(((await request.json()) as { code: string }).code)
      lab.own.clients = [labClient({ link: 'JOINED', inTish: true, clinicName: 'Белый Клык' })]
      return HttpResponse.json(lab.own.clients[0])
    }),
  )
  const { user } = openLab('#/clinics/own/3')
  expect(await screen.findByText(/Ждём ответа клиники «Белый Клык»/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /Не та клиника/ }))
  await user.click(await screen.findByRole('button', { name: 'Связать' }))
  // Связаны — говорить не о чём: знак под названием
  expect(await screen.findByText(/Работает в Tish/)).toBeInTheDocument()
  expect(calls).toEqual(['unlink', 'aa11'])
})

test('Сервер ещё прежней версии и не прислал «свои цены» клиники — «Новый заказ» открывается и считает по прайсу', async () => {
  const old = { ...labClient(), prices: undefined as never }
  fakeLab({ own: { clients: [old], prices: [labPrice('Коронка', 6000)] } })
  const { user } = openLab('#/orders/new?client=3')
  await screen.findByRole('combobox', { name: 'Что сделать' })
  await choose(user, 'Что сделать', /^Коронка/)
  expect(await screen.findByRole('button', { name: 'Сохранить' })).toBeEnabled()
  expect([...document.querySelectorAll('input')].map((i) => plain(`${i.value} ${i.placeholder}`)).join(' ')).toContain('6 000')
})

import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { todayIn } from '../lib/time'
import { appointment, expand, me, renderApp, freeLoaded, timeField, pickTime } from '../test/fixtures'
import { server } from '../test/server'
import { choose } from '../test/select'
import { waitForSlow } from '../test/wait'

type Appointment = Schemas['AppointmentView']

/** Один приём на день; изменения — как на сервере. */
function backend(start: Appointment) {
  let a = { ...start }
  const sent: { path: string; body: unknown }[] = []
  const save = async (path: string, request: Request, change: (body: Record<string, unknown>) => Partial<Appointment>) => {
    const body = (await request.json()) as Record<string, unknown>
    sent.push({ path, body })
    a = { ...a, ...change(body), version: a.version + 1 }
    return HttpResponse.json(a)
  }
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments', ({ request }) => HttpResponse.json(
      new URL(request.url).searchParams.get('doctorId') === String(a.doctorId) ? [a] : [])),
    http.post('*/api/appointments/:id/reschedule', ({ request }) => save('reschedule', request, (b) => ({ startAt: b.startAt as string }))),
    http.post('*/api/appointments/:id/transfer', ({ request }) => save('transfer', request, (b) => ({ doctorId: b.doctorId as number }))),
    http.put('*/api/appointments/:id/service', ({ request }) => save('service', request, () => ({ serviceName: 'Чистка' }))),
    http.post('*/api/appointments/:id/services', ({ request }) => save('services', request, () => ({
      serviceName: 'Чистка', services: [{ id: 1, serviceTypeId: 5, name: 'Чистка', priceSom: 3000, qty: 1, teeth: [], amountSom: 3000 }],
    }))),
    http.put('*/api/appointments/:id/comment', ({ request }) => save('comment', request, (b) => ({ comment: (b.comment as string) || undefined }))),
    http.get('*/api/service-types', () => HttpResponse.json([{ id: 5, name: 'Чистка', durationMinutes: 60, active: true, priceSom: 3000 }])),
  )
  return sent
}

async function openCard(name: RegExp) {
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name }))
  return screen.getByRole('complementary', { name: 'Карточка приёма' })
}

test('перенести на другое время у того же врача — /reschedule с версией', async () => {
  const sent = backend(appointment(10, 1, '15:00', 'Бакыт М.', { version: 2 }))
  const panel = await openCard(/Бакыт М\./)
  await userEvent.click(within(panel).getByRole('button', { name: 'Перенести или передать врачу' }))
  const form = within(panel).getByRole('form', { name: 'Перенос записи' })
  await userEvent.clear(await within(form).findByLabelText('Время'))
  await userEvent.type(within(form).getByLabelText('Время'), '16:30')
  await userEvent.click(within(form).getByRole('button', { name: 'Перенести' }))

  await waitForSlow(() => expect(sent).toHaveLength(1))
  expect(sent[0]).toEqual({ path: 'reschedule', body: { version: 2, startAt: new Date(`${todayIn()}T16:30:00+06:00`).toISOString(), durationMinutes: 30 } })
  expect(await screen.findByRole('button', { name: /^16:30/ })).toBeInTheDocument()
})

test('перенос по сетке свободного времени: старое время приёма не мешает, после — «напомните заново»', async () => {
  const sent = backend(appointment(10, 1, '15:00', 'Бакыт М.', { version: 2 }))
  const asked: URLSearchParams[] = []
  server.use(http.get('*/api/slots', ({ request }) => {
    asked.push(new URL(request.url).searchParams)
    return HttpResponse.json({ workingDay: true, starts: ['15:00', '16:30'].map((t) => new Date(`${todayIn()}T${t}:00+06:00`).toISOString()) })
  }))
  const panel = await openCard(/Бакыт М\./)
  await userEvent.click(within(panel).getByRole('button', { name: 'Перенести или передать врачу' }))
  const form = within(panel).getByRole('form', { name: 'Перенос записи' })
  await freeLoaded(form)
  expect(timeField(form)).toHaveValue('15:00')
  expect(asked.some((q) => q.get('exclude') === '10')).toBe(true)
  await pickTime(form, '16:30')
  expect(within(form).getByText('Приём: 16:30–17:00')).toBeInTheDocument()
  await userEvent.click(within(form).getByRole('button', { name: 'Перенести' }))

  expect(await within(panel).findByRole('status')).toHaveTextContent('напомните пациенту заново')
  expect(sent[0]).toMatchObject({ path: 'reschedule', body: { startAt: new Date(`${todayIn()}T16:30:00+06:00`).toISOString() } })
})

test('передать другому врачу — /transfer с врачом', async () => {
  const sent = backend(appointment(10, 1, '15:00', 'Бакыт М.'))
  const panel = await openCard(/Бакыт М\./)
  await userEvent.click(within(panel).getByRole('button', { name: 'Перенести или передать врачу' }))
  const form = within(panel).getByRole('form', { name: 'Перенос записи' })
  server.use(http.get('*/api/slots', () => HttpResponse.json({ workingDay: true, starts: [new Date(`${todayIn()}T15:00:00+06:00`).toISOString()] })))
  await userEvent.click(within(within(form).getByRole('group', { name: 'Врач' })).getByRole('button', { name: 'Дастан Т.' }))
  expect(within(form).getByText(/Новому врачу придёт уведомление/)).toBeInTheDocument()
  // Другой врач — время выбирают заново, по его сетке свободного
  await pickTime(form, '15:00')
  await userEvent.click(within(form).getByRole('button', { name: 'Передать' }))
  await waitForSlow(() => expect(sent.map((x) => x.path)).toEqual(['transfer']))
  expect(sent[0]!.body).toMatchObject({ doctorId: 2, durationMinutes: 30 })
})

test('услуга и комментарий меняются прямо в карточке: «＋ Услуга» — строкой (шаг 5А)', async () => {
  const sent = backend(appointment(10, 1, '15:00', 'Бакыт М.'))
  const panel = await openCard(/Бакыт М\./)
  await userEvent.click(within(panel).getByRole('button', { name: '＋ Услуга' }))
  await userEvent.click(await within(panel).findByRole('combobox', { name: 'Добавить услугу' }))
  await userEvent.click(within(screen.getByRole('listbox')).getAllByRole('option', { name: /Чистка/ })[0]!)
  expect(await within(panel).findByText('Чистка')).toBeInTheDocument()

  await userEvent.click(within(panel).getByRole('button', { name: '＋ Комментарий' }))
  await userEvent.type(within(panel).getByLabelText('Комментарий'), 'Аллергия на лидокаин')
  await userEvent.click(within(within(panel).getByRole('form', { name: 'Комментарий к записи' })).getByRole('button', { name: 'Сохранить' }))
  expect(await within(panel).findByText('Аллергия на лидокаин')).toBeInTheDocument()
  expect(sent.map((x) => x.path)).toEqual(['services', 'comment'])
  expect(sent[0]!.body).toEqual({ serviceTypeId: 5 })
})

test('услуга приёма убрана из прайса — строка остаётся, в «＋ Услуга» скрытые не предлагаются', async () => {
  backend(appointment(10, 1, '15:00', 'Бакыт М.', {
    serviceName: 'Синус-лифтинг', services: [{ id: 1, serviceTypeId: 7, name: 'Синус-лифтинг', priceSom: 30000, qty: 1, teeth: [], amountSom: 30000 }],
  }))
  server.use(http.get('*/api/service-types', () => HttpResponse.json([
    { id: 5, name: 'Чистка', durationMinutes: 60, active: true, priceSom: 3000 },
    { id: 7, name: 'Синус-лифтинг', durationMinutes: 120, active: false, priceSom: 30000 },
    { id: 8, name: 'Костная пластика', durationMinutes: 120, active: false },
  ] satisfies Schemas['ServiceTypeView'][])))
  const panel = await openCard(/Бакыт М\./)
  expect(within(panel).getByText('Синус-лифтинг')).toBeInTheDocument()
  await userEvent.click(within(panel).getByRole('button', { name: '＋ Услуга' }))
  const select = await within(panel).findByRole('combobox', { name: 'Добавить услугу' })
  await waitForSlow(() => expect(select).toBeEnabled())
  await userEvent.click(select)
  const options = within(screen.getByRole('listbox')).getAllByRole('option').map((o) => o.textContent?.replace(/\s/g, ' '))
  expect(options.join('|')).toContain('Чистка')
  expect(options.join('|')).not.toMatch(/Синус-лифтинг|Костная пластика/)
})

test('материалы на приёме: списать со склада, ещё −1, вернуть', async () => {
  backend(appointment(10, 1, '09:00', 'Бакыт М.', { status: 'DONE', paidSom: 1000, paymentMethod: 'CASH' }))
  let used = 0
  const moves: number[] = []
  server.use(
    http.get('*/api/supplies', () => HttpResponse.json([{ id: 3, name: 'Анестетик', unit: 'карп.', quantity: 5 - used, minQuantity: 1, low: false }])),
    http.get('*/api/appointments/:id/supplies', () => HttpResponse.json(used ? [{ supplyId: 3, name: 'Анестетик', unit: 'карп.', used }] : [])),
    http.post('*/api/appointments/:id/supplies/:supplyId', async ({ request }) => {
      const { delta } = (await request.json()) as { delta: number }
      moves.push(delta)
      used -= delta
      return HttpResponse.json({ supply: { id: 3 }, used: [] })
    }),
  )
  const panel = await openCard(/Бакыт М\./)
  const box = await expand(within(panel).getByRole('region', { name: 'Материалы на приёме' }))
  await choose(await within(box).findByLabelText('Материал со склада'), 'Анестетик · осталось 5 карп.')
  await userEvent.click(within(box).getByRole('button', { name: 'Списать 1' }))
  expect(await within(box).findByText(/Анестетик — /)).toHaveTextContent('Анестетик — 1 карп.')
  await userEvent.click(within(box).getByRole('button', { name: 'Списать ещё 1: Анестетик' }))
  await userEvent.click(await within(box).findByRole('button', { name: 'Вернуть 1: Анестетик' }))
  await waitForSlow(() => expect(moves).toEqual([-1, -1, 1]))
})

test('материалы на приёме в деньгах: «≈ 340 сом» — сервер отдаёт сумму тому, кто видит деньги приёма', async () => {
  backend(appointment(10, 1, '09:00', 'Бакыт М.', { status: 'DONE', paidSom: 1000, paymentMethod: 'CASH' }))
  server.use(
    http.get('*/api/supplies', () => HttpResponse.json([])),
    http.get('*/api/appointments/:id/supplies', () => HttpResponse.json([
      { supplyId: 3, name: 'Анестетик', unit: 'карп.', used: 2, costSom: 340 },
      { supplyId: 4, name: 'Валики', unit: 'шт', used: 3 },
    ] satisfies Schemas['SupplyQueryUsed'][])),
  )
  const panel = await openCard(/Бакыт М\./)
  const box = await expand(within(panel).getByRole('region', { name: 'Материалы на приёме' }))
  expect(await within(box).findByText(/Анестетик — /)).toHaveTextContent(/Анестетик — 2 карп\. · ≈ 340 сом/)
  expect(within(box).getByLabelText('Материалы в деньгах')).toHaveTextContent(/≈ 340 сом по средней цене покупки · без цены: 1/)
})

test('материалы услуги: «Обычно уходит» — поправить, убрать лишнее и «Списать всё» одним запросом', async () => {
  backend(appointment(10, 1, '09:00', 'Бакыт М.', { status: 'DONE', serviceName: 'Пломба' }))
  let used: Schemas['SupplyQueryUsed'][] = []
  let sent: Schemas['ServiceSupplyControllerLines'] | null = null
  server.use(
    http.get('*/api/appointments/:id/supplies/suggested', () => HttpResponse.json([
      { supplyId: 3, name: 'Анестетик', unit: 'карп.', quantity: 1, inStock: 5 },
      { supplyId: 4, name: 'Композит', unit: 'шт', quantity: 1, inStock: 2 },
      { supplyId: 6, name: 'Бонд', unit: 'шт', quantity: 1, inStock: 0 },
    ] satisfies Schemas['ServiceSuppliesItem'][])),
    http.get('*/api/appointments/:id/supplies', () => HttpResponse.json(used)),
    http.post('*/api/appointments/:id/supplies', async ({ request }) => {
      sent = await request.json() as Schemas['ServiceSupplyControllerLines']
      used = [{ supplyId: 3, name: 'Анестетик', unit: 'карп.', used: 2 }, { supplyId: 4, name: 'Композит', unit: 'шт', used: 1 }]
      return HttpResponse.json({ used, shortages: [] } satisfies Schemas['ServiceSuppliesSpent'])
    }),
  )
  const panel = await openCard(/Бакыт М\./)
  const box = await expand(within(panel).getByRole('region', { name: 'Материалы на приёме' }))
  expect(await within(box).findByText('Обычно уходит: Анестетик 1 карп., Композит 1 шт, Бонд 1 шт')).toBeInTheDocument()
  // Склад ничего не списал сам — только предложение
  expect(sent).toBeNull()
  expect(within(box).getByText(/на складе 0 шт/)).toBeInTheDocument()

  await userEvent.clear(within(box).getByLabelText('Сколько списать: Анестетик'))
  await userEvent.type(within(box).getByLabelText('Сколько списать: Анестетик'), '2')
  await userEvent.click(within(box).getByRole('button', { name: 'Не списывать: Бонд' }))
  await userEvent.click(within(box).getByRole('button', { name: 'Списать всё' }))

  expect(await within(box).findByText(/Композит — /)).toHaveTextContent('Композит — 1 шт')
  expect(sent).toEqual({ items: [{ supplyId: 3, quantity: 2 }, { supplyId: 4, quantity: 1 }] })
  expect(within(box).queryByRole('button', { name: 'Списать всё' })).not.toBeInTheDocument()
})

test('материалы услуги: уже что-то списали — не предлагаем; «Не нужно» скрывает', async () => {
  backend(appointment(10, 1, '09:00', 'Бакыт М.', { status: 'DONE' }))
  const suggested = [{ supplyId: 3, name: 'Анестетик', unit: 'карп.', quantity: 1, inStock: 5 }] satisfies Schemas['ServiceSuppliesItem'][]
  server.use(http.get('*/api/appointments/:id/supplies/suggested', () => HttpResponse.json(suggested)))
  const panel = await openCard(/Бакыт М\./)
  const box = await expand(within(panel).getByRole('region', { name: 'Материалы на приёме' }))
  await userEvent.click(await within(box).findByRole('button', { name: 'Не нужно' }))
  expect(within(box).queryByText(/Обычно уходит/)).not.toBeInTheDocument()
})

test('материалы услуги: на приёме уже списан материал — список «Обычно уходит» не показываем', async () => {
  backend(appointment(10, 1, '09:00', 'Бакыт М.', { status: 'DONE' }))
  server.use(
    http.get('*/api/appointments/:id/supplies/suggested', () => HttpResponse.json([
      { supplyId: 3, name: 'Анестетик', unit: 'карп.', quantity: 1, inStock: 5 },
    ] satisfies Schemas['ServiceSuppliesItem'][])),
    http.get('*/api/appointments/:id/supplies', () => HttpResponse.json([
      { supplyId: 3, name: 'Анестетик', unit: 'карп.', used: 1 },
    ] satisfies Schemas['SupplyQueryUsed'][])),
  )
  const panel = await openCard(/Бакыт М\./)
  const box = await expand(within(panel).getByRole('region', { name: 'Материалы на приёме' }))
  expect(await within(box).findByText(/Анестетик — /)).toBeInTheDocument()
  expect(within(box).queryByText(/Обычно уходит/)).not.toBeInTheDocument()
})

test('у услуги нет «Обычно уходит» — ссылка «настроить материалы услуги» открывает эту услугу в настройках', async () => {
  backend(appointment(10, 1, '09:00', 'Бакыт М.', { status: 'DONE', serviceName: 'Чистка' }))
  const panel = await openCard(/Бакыт М\./)
  const box = await expand(within(panel).getByRole('region', { name: 'Материалы на приёме' }))
  await userEvent.click(await within(box).findByRole('link', { name: 'настроить материалы услуги' }))
  window.dispatchEvent(new HashChangeEvent('hashchange'))
  const service = await screen.findByRole('complementary', { name: 'Услуга' })
  expect(within(service).getByRole('region', { name: 'Материалы по умолчанию' })).toBeInTheDocument()
})

describe('склад в карточке приёма (2026-12-03)', () => {
  // Предыдущий тест уходит в «Клинику» по ссылке — карточка открывается из расписания
  beforeEach(() => {
    window.location.hash = ''
  })

  test('«Списать всё» не хватило — списано, что было, и «Не хватило: … Внести остаток?» ведёт к материалу на складе', async () => {
    backend(appointment(10, 1, '09:00', 'Бакыт М.', { status: 'DONE', serviceName: 'Пломба' }))
    let used: Schemas['SupplyQueryUsed'][] = []
    server.use(
      http.get('*/api/appointments/:id/supplies/suggested', () => HttpResponse.json([
        { supplyId: 3, name: 'Анестетик', unit: 'карп.', quantity: 1, inStock: 5 },
        { supplyId: 7, name: 'Аппликаторы', unit: 'шт', quantity: 2, inStock: 0 },
      ] satisfies Schemas['ServiceSuppliesItem'][])),
      http.get('*/api/appointments/:id/supplies', () => HttpResponse.json(used)),
      http.post('*/api/appointments/:id/supplies', () => {
        used = [{ supplyId: 3, name: 'Анестетик', unit: 'карп.', used: 1 }]
        return HttpResponse.json({
          used, shortages: [{ supplyId: 7, name: 'Аппликаторы', unit: 'шт', wanted: 2, spent: 0 }],
        } satisfies Schemas['ServiceSuppliesSpent'])
      }),
    )
    const panel = await openCard(/Бакыт М\./)
    const box = await expand(within(panel).getByRole('region', { name: 'Материалы на приёме' }))
    await userEvent.click(await within(box).findByRole('button', { name: 'Списать всё' }))
    expect(await within(box).findByText(/Не хватило: Аппликаторы, на складе 0\./)).toBeInTheDocument()
    expect(within(box).getByText(/Анестетик — /)).toBeInTheDocument()
    await userEvent.click(within(box).getByRole('link', { name: 'Внести остаток?' }))
    expect(sessionStorage.getItem('crm.openSupply')).toBe('7')
    sessionStorage.clear()
  })

  test('«Приём состоялся» — строка «Списать по норме»: «✓ Списать» одним запросом, «Не сейчас» прячет', async () => {
    backend(appointment(10, 1, '09:00', 'Бакыт М.', { status: 'DONE', serviceName: 'Пломба' }))
    let used: Schemas['SupplyQueryUsed'][] = []
    let sent: Schemas['ServiceSupplyControllerLines'] | null = null
    server.use(
      http.get('*/api/appointments/:id/supplies/suggested', () => HttpResponse.json([
        { supplyId: 3, name: 'Анестетик', unit: 'карп.', quantity: 1, inStock: 5 },
        { supplyId: 8, name: 'Перчатки', unit: 'пар', quantity: 1, inStock: 40 },
      ] satisfies Schemas['ServiceSuppliesItem'][])),
      http.get('*/api/appointments/:id/supplies', () => HttpResponse.json(used)),
      http.post('*/api/appointments/:id/supplies', async ({ request }) => {
        sent = await request.json() as Schemas['ServiceSupplyControllerLines']
        used = [{ supplyId: 3, name: 'Анестетик', unit: 'карп.', used: 1 }, { supplyId: 8, name: 'Перчатки', unit: 'пар', used: 1 }]
        return HttpResponse.json({ used, shortages: [] } satisfies Schemas['ServiceSuppliesSpent'])
      }),
    )
    const panel = await openCard(/Бакыт М\./)
    const prompt = await within(panel).findByRole('group', { name: 'Списать по норме' })
    expect(prompt).toHaveTextContent('Списать по норме: Анестетик 1 карп., Перчатки 1 пар')
    await userEvent.click(within(prompt).getByRole('button', { name: '✓ Списать' }))
    await waitForSlow(() => expect(within(panel).queryByRole('group', { name: 'Списать по норме' })).not.toBeInTheDocument())
    expect(sent).toEqual({ items: [{ supplyId: 3, quantity: 1 }, { supplyId: 8, quantity: 1 }] })
  })

  test('«Приём состоялся» — «✎ Изменить»: количество на этот приём правится, лишнее убирается', async () => {
    backend(appointment(10, 1, '09:00', 'Бакыт М.', { status: 'DONE', serviceName: 'Пломба' }))
    let sent: Schemas['ServiceSupplyControllerLines'] | null = null
    server.use(
      http.get('*/api/appointments/:id/supplies/suggested', () => HttpResponse.json([
        { supplyId: 3, name: 'Анестетик', unit: 'карп.', quantity: 1, inStock: 5 },
        { supplyId: 8, name: 'Перчатки', unit: 'пар', quantity: 1, inStock: 40 },
      ] satisfies Schemas['ServiceSuppliesItem'][])),
      http.get('*/api/appointments/:id/supplies', () => HttpResponse.json([])),
      http.post('*/api/appointments/:id/supplies', async ({ request }) => {
        sent = await request.json() as Schemas['ServiceSupplyControllerLines']
        return HttpResponse.json({ used: [], shortages: [] } satisfies Schemas['ServiceSuppliesSpent'])
      }),
    )
    const panel = await openCard(/Бакыт М\./)
    const prompt = await within(panel).findByRole('group', { name: 'Списать по норме' })
    await userEvent.click(within(prompt).getByRole('button', { name: '✎ Изменить' }))
    const box = await within(panel).findByLabelText('Обычно уходит')
    expect(box).toHaveTextContent('Нормы для всех приёмов')
    const qty = within(box).getByRole('spinbutton', { name: 'Сколько списать: Анестетик' })
    await userEvent.clear(qty)
    await userEvent.type(qty, '2')
    await userEvent.click(within(box).getByRole('button', { name: 'Не списывать: Перчатки' }))
    await userEvent.click(within(box).getByRole('button', { name: 'Списать всё' }))
    await waitForSlow(() => expect(sent).toEqual({ items: [{ supplyId: 3, quantity: 2 }] }))
  })

  test('«Приём состоялся» — «Не сейчас» прячет строку до следующего открытия', async () => {
    backend(appointment(10, 1, '09:00', 'Бакыт М.', { status: 'DONE', serviceName: 'Пломба' }))
    server.use(http.get('*/api/appointments/:id/supplies/suggested', () => HttpResponse.json([
      { supplyId: 3, name: 'Анестетик', unit: 'карп.', quantity: 1, inStock: 5 },
    ] satisfies Schemas['ServiceSuppliesItem'][])))
    const panel = await openCard(/Бакыт М\./)
    const prompt = await within(panel).findByRole('group', { name: 'Списать по норме' })
    await userEvent.click(within(prompt).getByRole('button', { name: 'Не сейчас' }))
    expect(within(panel).queryByRole('group', { name: 'Списать по норме' })).not.toBeInTheDocument()
  })

  test('«Приём состоялся» при автосписании: «Материалы» прочли пустой список до него — не «✓ Списать», а «Списано по норме»', async () => {
    backend(appointment(10, 1, '00:05', 'Бакыт М.', { serviceName: 'Пломба' }))
    let used: Schemas['SupplyQueryUsed'][] = []
    let a = appointment(10, 1, '00:05', 'Бакыт М.', { serviceName: 'Пломба' })
    server.use(
      http.get('*/api/appointments', () => HttpResponse.json([a])),
      http.get('*/api/appointments/:id/supplies/suggested', () => HttpResponse.json([
        { supplyId: 3, name: 'Анестетик', unit: 'карп.', quantity: 1, inStock: 4 },
      ] satisfies Schemas['ServiceSuppliesItem'][])),
      http.get('*/api/appointments/:id/supplies', () => HttpResponse.json(used)),
      // Сервер при «Приём состоялся» сам списал по норме (Настройки склада)
      http.post('*/api/appointments/:id/status', () => {
        used = [{ supplyId: 3, name: 'Анестетик', unit: 'карп.', used: 1, auto: 1 }]
        a = { ...a, status: 'DONE', version: 2 }
        return HttpResponse.json(a)
      }),
    )
    // Кэш свежий 30 с, как в приложении: «Материалы» карточки уже прочли пустой список
    renderApp({ staleTime: 30_000 })
    await userEvent.click(await screen.findByRole('button', { name: /Бакыт М\./ }))
    const panel = screen.getByRole('complementary', { name: 'Карточка приёма' })
    await within(panel).findByText('не списаны')
    let prompted = false
    const watch = new MutationObserver(() => { prompted ||= panel.querySelector('[aria-label="Списать по норме"]') != null })
    watch.observe(panel, { subtree: true, childList: true })
    await userEvent.click(within(panel).getByRole('button', { name: 'Приём состоялся' }))
    expect((await within(panel).findAllByText(/Списано по норме/))[0]).toBeInTheDocument()
    watch.disconnect()
    expect(prompted).toBe(false)
  })

  test('списалось само по норме — «Списано по норме · Отменить» возвращает на склад', async () => {
    backend(appointment(10, 1, '09:00', 'Бакыт М.', { status: 'DONE', serviceName: 'Пломба' }))
    let used: Schemas['SupplyQueryUsed'][] = [{ supplyId: 3, name: 'Анестетик', unit: 'карп.', used: 1, auto: 1 }]
    let undone = false
    server.use(
      http.get('*/api/appointments/:id/supplies/suggested', () => HttpResponse.json([
        { supplyId: 3, name: 'Анестетик', unit: 'карп.', quantity: 1, inStock: 4 },
      ] satisfies Schemas['ServiceSuppliesItem'][])),
      http.get('*/api/appointments/:id/supplies', () => HttpResponse.json(used)),
      http.post('*/api/appointments/:id/supplies/auto/undo', () => {
        undone = true
        used = []
        return HttpResponse.json(used)
      }),
    )
    const panel = await openCard(/Бакыт М\./)
    const line = await within(panel).findAllByText(/Списано по норме/)
    await userEvent.click(within(line[0]!).getByRole('button', { name: 'Отменить' }))
    await waitForSlow(() => expect(undone).toBe(true))
    await waitForSlow(() => expect(within(panel).queryByText(/Списано по норме/)).not.toBeInTheDocument())
  })
})

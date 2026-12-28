import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'

type Me = Schemas['BookingViewsMe']
type Certificate = Schemas['GiftCertificatesCertificate']
type Overview = Schemas['GiftCertificatesOverview']
type Patient = Schemas['PatientView']
type Advance = Schemas['AdvancesView']

const reception: Me = { ...me, admin: false, reception: true, doctorId: undefined, fullName: 'Жылдыз' }

const SOLD: Certificate = {
  id: 7, code: 'KM7P4XQA', amountSom: 5000, from: 'Азамата', method: 'CASH', expiresOn: '2027-12-17', createdAt: '2026-12-17T06:00:00Z',
  soldBy: 'Жылдыз', status: 'ACTIVE', free: false,
}

/** Сертификаты на «сервере»: продажа добавляет строку и отдаёт её с кодом, отмена — меняет состояние. */
function giftBackend(who: Me, start: Certificate[] = []) {
  let items = start
  const sent: { path: string; body: unknown }[] = []
  const overview = (): Overview => ({
    items, activeCount: items.filter((c) => c.status === 'ACTIVE').length,
    activeSom: items.filter((c) => c.status === 'ACTIVE').reduce((s, c) => s + c.amountSom, 0), freeCount: 0, freeSom: 0,
  })
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(who)),
    http.get('*/api/gift-certificates', () => HttpResponse.json(overview())),
    http.post('*/api/gift-certificates', async ({ request }) => {
      const body = (await request.json()) as { amountSom: number; from?: string; expiresOn?: string }
      sent.push({ path: 'sell', body })
      const sold = { ...SOLD, amountSom: body.amountSom, from: body.from, expiresOn: body.expiresOn }
      items = [sold, ...items]
      return HttpResponse.json(sold)
    }),
    http.post('*/api/gift-certificates/:id/cancel', async ({ request, params }) => {
      sent.push({ path: `cancel ${String(params.id)}`, body: await request.json() })
      items = items.map((c) => (c.id === Number(params.id) ? { ...c, status: 'CANCELLED', cancelReason: 'Ошиблись суммой' } : c))
      return HttpResponse.json(items[0])
    }),
  )
  return sent
}

test('руководитель продаёт сертификат: код на листе A5, строка в списке, отмена с причиной', async () => {
  const sent = giftBackend(me)
  window.location.hash = '/cash/gifts'
  renderApp()
  const block = await screen.findByRole('region', { name: 'Подарочные сертификаты' })
  expect(await within(block).findByText('Сертификатов ещё нет')).toBeInTheDocument()
  // Сертификаты общие на клинику — выбора «Чья касса» в шапке нет (2026-12-18)
  expect(screen.queryByRole('button', { name: /^Чья касса/ })).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Чья касса')).not.toBeInTheDocument()
  await userEvent.click(within(block).getByRole('button', { name: '＋ Продать сертификат' }))
  const form = within(block).getByRole('form', { name: 'Продать сертификат' })
  await userEvent.type(within(form).getByLabelText('Сумма сертификата, сом'), '5000')
  await userEvent.type(within(form).getByLabelText(/От кого/), 'Азамата')
  await userEvent.click(within(form).getByRole('button', { name: /^Продать за 5\s000 сом/ }))

  // Лист A5 с кодом двумя четвёрками
  const sheet = await screen.findByRole('dialog', { name: 'Печать: подарочный сертификат' })
  expect(sheet).toHaveTextContent('KM7P-4XQA')
  expect(sheet).toHaveTextContent(/действует до \d\d\.\d\d\.\d{4}/)
  expect(sent[0]?.path).toBe('sell')
  expect(sent[0]?.body).toMatchObject({ amountSom: 5000, method: 'CASH', from: 'Азамата' })
  await userEvent.keyboard('{Escape}')

  const table = await within(block).findByRole('table', { name: 'Сертификаты' })
  expect(table).toHaveTextContent('Действует')
  expect(within(block).getByText(/Действуют:/)).toHaveTextContent(/1 на 5\s000 сом/)
  await userEvent.click(within(table).getByRole('button', { name: 'Отменить' }))
  const cancel = within(table).getByRole('form', { name: 'Отменить сертификат' })
  // Форма — своей строкой на всю ширину таблицы, а не в узкой ячейке «Действия» (она раздвигала таблицу за край экрана)
  const cell = cancel.closest('td')!
  expect(cell).toHaveAttribute('colspan', '6')
  expect(cell.closest('tr')).not.toHaveTextContent('Действует')
  expect(within(table).getByRole('button', { name: 'Печать: сертификат KM7P-4XQA' })).toBeInTheDocument()
  await userEvent.type(within(cancel).getByLabelText('Причина'), 'Ошиблись суммой')
  await userEvent.click(within(cancel).getByRole('button', { name: 'Отменить сертификат' }))
  expect(await within(table).findByText(/Отменён: Ошиблись суммой/)).toBeInTheDocument()
  expect(sent[1]).toEqual({ path: 'cancel 7', body: { method: 'CASH', reason: 'Ошиблись суммой' } })
})

test('регистратура без кресла: сертификаты на её экране «Кассы», отменить не может', async () => {
  giftBackend(reception, [SOLD])
  server.use(http.get('*/api/appointments/to-pay', () => HttpResponse.json([])))
  window.location.hash = '/cash'
  renderApp()
  const block = await screen.findByRole('region', { name: 'Подарочные сертификаты' })
  expect(await within(block).findByRole('table', { name: 'Сертификаты' })).toHaveTextContent('KM7P-4XQA')
  expect(within(block).queryByRole('button', { name: 'Отменить' })).not.toBeInTheDocument()
})

test('погашение в «Деньгах» пациента: проверить код → зачесть в аванс', async () => {
  const patient: Patient = { id: 21, fullName: 'Вымышленная Айгуль', phone: '996700330021', telegram: false }
  let advance: Advance = { patientId: 21, balanceSom: 0, members: [], entries: [] }
  const sent: unknown[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(reception)),
    http.get('*/api/patients/recent', () => HttpResponse.json([patient])),
    http.get('*/api/appointments', () => HttpResponse.json([])),
    http.get('*/api/patients/:id/family', () => new HttpResponse(null, { status: 204 })),
    http.get('*/api/patient-tags', () => HttpResponse.json([])),
    http.get('*/api/appointments/by-patient/:id', () => HttpResponse.json({ patient, done: 0, noShow: 0, cancelled: 0, upcoming: [], past: [] })),
    http.get('*/api/patients/:id/advance', () => HttpResponse.json(advance)),
    http.post('*/api/gift-certificates/check', async ({ request }) => {
      sent.push(await request.json())
      return HttpResponse.json(SOLD)
    }),
    http.post('*/api/patients/:id/gift-certificate', async ({ request }) => {
      sent.push(await request.json())
      advance = { ...advance, balanceSom: 5000, entries: [{ at: '2026-12-17T07:00:00Z', kind: 'GIFT', deltaSom: 5000,
        comment: 'Подарочный сертификат KM7P4XQA от Азамата', patientId: 21, by: 'Жылдыз' }] }
      return HttpResponse.json({ amountSom: 5000, from: 'Азамата', advance, free: false } satisfies Schemas['GiftCertificatesRedeemed'])
    }),
  )
  window.location.hash = '/patients'
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Вымышленная Айгуль' }))
  const card = await screen.findByRole('complementary', { name: 'Карточка пациента' })
  await userEvent.click(await within(card).findByRole('tab', { name: 'Деньги' }))
  await userEvent.click(await within(card).findByRole('button', { name: '🎁 Сертификат' }))
  const form = within(card).getByRole('group', { name: 'Погасить сертификат' })
  await userEvent.type(within(form).getByLabelText('Код с листа сертификата'), 'km7p-4xqa')
  await userEvent.click(within(form).getByRole('button', { name: 'Проверить' }))
  expect(await within(form).findByRole('status')).toHaveTextContent(/KM7P-4XQA: 5\s000 сом · от Азамата · действует до 17\.12\.2027/)
  await userEvent.click(within(form).getByRole('button', { name: /Зачесть 5\s000 сом в аванс/ }))

  expect(await within(card).findByRole('heading', { name: /Аванс: 5\s000 сом/ })).toBeInTheDocument()
  expect(within(card).getByRole('list', { name: 'История аванса' })).toHaveTextContent('🎁 Подарочный сертификат KM7P4XQA от Азамата')
  expect(sent).toEqual([{ code: 'KM7P4XQA' }, { code: 'KM7P4XQA' }])
})

const GIVEN: Certificate = { id: 7, code: 'AB2C3D4E', amountSom: 3000, note: 'на чистку', expiresOn: '2027-12-28', createdAt: '2026-12-28T06:00:00Z',
  soldBy: 'Директоров Э.', status: 'ACTIVE', free: true, leftSom: 3000 }

test('руководитель дарит сертификат от клиники: без оплаты, лист с кодом; отмена — только причина; номера с проданными не путаются', async () => {
  giftBackend(me, [SOLD])
  let items = [SOLD]
  const sent: unknown[] = []
  server.use(
    http.get('*/api/gift-certificates', () => HttpResponse.json({ items, activeCount: 1, activeSom: 5000, freeCount: items.length - 1, freeSom: items.length > 1 ? 3000 : 0 } satisfies Overview)),
    http.post('*/api/clinic-gifts', async ({ request }) => { sent.push(await request.json()); items = [GIVEN, SOLD]; return HttpResponse.json({ items: [GIVEN] }) }),
    http.post('*/api/clinic-gifts/7/cancel', async ({ request }) => {
      sent.push(await request.json())
      items = [{ ...GIVEN, status: 'CANCELLED', cancelReason: 'Передумали' }, SOLD]
      return HttpResponse.json(items[0])
    }),
  )
  window.location.hash = '/cash/gifts'
  renderApp()
  const block = await screen.findByRole('region', { name: 'Подарочные сертификаты' })
  await userEvent.click(await within(block).findByRole('button', { name: '🎁 Подарить от клиники' }))
  const form = within(block).getByRole('form', { name: 'Подарить сертификат' })
  expect(within(form).queryByRole('group', { name: 'Как заплатили' })).not.toBeInTheDocument()
  await userEvent.type(within(form).getByLabelText('Сумма подарка, сом'), '3000')
  await userEvent.type(within(form).getByLabelText(/За что/), 'на чистку')
  await userEvent.click(within(form).getByRole('button', { name: /^Подарить 3\s000 сом/ }))
  const sheet = await screen.findByRole('dialog', { name: 'Печать: подарочный сертификат' })
  expect(sheet).toHaveTextContent('AB2C-3D4E')
  expect(sheet).toHaveTextContent('подарок от нашей клиники')
  await userEvent.keyboard('{Escape}')
  expect(sent[0]).toMatchObject({ amountSom: 3000, note: 'на чистку', count: 1 })

  const row = (await within(block).findByText(/AB2C-3D4E/)).closest('tr')!
  expect(row).toHaveTextContent('от клиники, на чистку')
  await userEvent.click(within(row).getByRole('button', { name: 'Отменить' }))
  // Форма одна: у проданного с тем же номером она не открылась
  const cancel = within(block).getByRole('form', { name: 'Отменить сертификат' })
  expect(within(cancel).queryByRole('group', { name: 'Как вернули' })).not.toBeInTheDocument()
  await userEvent.type(within(cancel).getByLabelText('Причина'), 'Передумали')
  await userEvent.click(within(cancel).getByRole('button', { name: 'Отменить сертификат' }))
  expect(await within(block).findByText('Отменён: Передумали')).toBeInTheDocument()
  expect(sent[1]).toEqual({ reason: 'Передумали' })
})

test('регистратура продаёт, но от клиники не дарит', async () => {
  giftBackend(reception, [SOLD])
  server.use(http.get('*/api/appointments/to-pay', () => HttpResponse.json([])))
  window.location.hash = '/cash'
  renderApp()
  const block = await screen.findByRole('region', { name: 'Подарочные сертификаты' })
  expect(await within(block).findByRole('button', { name: '＋ Продать сертификат' })).toBeInTheDocument()
  expect(within(block).queryByRole('button', { name: /Подарить/ })).not.toBeInTheDocument()
})

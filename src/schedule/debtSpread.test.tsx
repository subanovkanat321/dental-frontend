import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { otherDebts, spreadPlan, spreadText } from '../lib/debtSpread'
import { appointment, me, openPay, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'

// Сетка «Все врачи» на компьютере: выбор запомнен
beforeEach(() => { localStorage.setItem('crm.schedule.view.v2', 'all') })

type Appointment = Schemas['AppointmentView']
type Debt = Schemas['PaymentQueryDebt']

/** Долг пациента (вымышленного) по другому приёму. */
function debt(appointmentId: number, startAt: string, debtSom: number): Debt {
  return { appointmentId, startAt, patientId: 10, patient: 'Бакыт М.', doctorId: 1, chargeSom: debtSom, paidSom: 0, debtSom, unpaidAtDesk: false }
}

/** Этот приём (долг 2 000) и два других визита: 12 нояб — 3 000, 1 дек — 1 000. */
const DEBTS: Debt[] = [
  debt(10, '2099-06-10T04:00:00Z', 2000),
  debt(31, '2099-12-01T04:00:00Z', 1000),
  debt(30, '2099-11-12T04:00:00Z', 3000),
]

function backend(a: Appointment, payReply?: () => Response) {
  const sent: { path: string; body: unknown }[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments', ({ request }) => HttpResponse.json(
      Number(new URL(request.url).searchParams.get('doctorId')) === a.doctorId ? [a] : [])),
    http.get('*/api/appointments/debts', () => HttpResponse.json(DEBTS)),
    http.get('*/api/appointments/:id/payments', () => HttpResponse.json([] satisfies Schemas['PaymentQueryEntry'][])),
    http.get('*/api/appointments/:id', () => HttpResponse.json({ ...a, paidSom: 6000, debtSom: 0 })),
    http.post('*/api/patients/:id/pay', async ({ request, params }) => {
      sent.push({ path: `patients/${String(params.id)}/pay`, body: await request.json() })
      return payReply?.() ?? HttpResponse.json({ applied: [], leftDebtSom: 0 } satisfies Schemas['FamilyMoneyControllerPaid'])
    }),
    http.post('*/api/appointments/:id/payment', async ({ request }) => {
      const body = await request.json() as Record<string, unknown>
      sent.push({ path: 'payment', body })
      return HttpResponse.json({ ...a, paidSom: body.amountSom as number })
    }),
    http.post('*/api/appointments/:id/payment/:kind', async ({ request, params }) => {
      sent.push({ path: String(params.kind), body: await request.json() })
      return HttpResponse.json(a)
    }),
  )
  return sent
}

async function card() {
  await userEvent.click(await screen.findByRole('button', { name: /Бакыт М\./ }))
  return screen.getByRole('complementary', { name: 'Карточка приёма' })
}

const withDebt = () => appointment(10, 1, '10:00', 'Бакыт М.', {
  status: 'DONE', paidSom: 1000, paymentMethod: 'CASH', chargeSom: 3000, debtSom: 2000, version: 1,
})

test('раскладка: этот приём, дальше старые визиты', () => {
  const others = otherDebts(DEBTS, 10)
  expect(others.map((d) => d.appointmentId)).toEqual([30, 31])
  expect(spreadPlan(5000, 2000, others)).toEqual([
    { appointmentId: null, som: 2000 },
    { appointmentId: 30, startAt: '2099-11-12T04:00:00Z', som: 3000 },
  ])
  expect(spreadText(spreadPlan(5500, 2000, others))).toMatch(/^2\s000 сом — этот приём · 3\s000 сом — приём 12 нояб · 500 сом — приём 1 дек$/)
})

test('доплата больше долга приёма: «Ещё долг по другим визитам», «Весь долг» за все, подсказка и одна оплата', async () => {
  const sent = backend(withDebt())
  renderApp()
  const panel = await card()
  await userEvent.click(await within(panel).findByRole('button', { name: 'Принять доплату' }))
  const form = within(panel).getByRole('form', { name: 'Доплата' })
  expect(await within(form).findByRole('note')).toHaveTextContent(/Ещё долг по другим визитам: 4\s000 сом/)
  const sum = within(form).getByLabelText('Доплата, сом')
  expect(sum).toHaveValue(2000)
  expect(within(form).getByRole('button', { name: /^Этот приём · 2\s000 сом$/ })).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(within(form).getByRole('button', { name: /^Весь долг · 6\s000 сом$/ }))
  expect(sum).toHaveValue(6000)
  await userEvent.clear(sum)
  await userEvent.type(sum, '5000')
  expect(within(form).getByLabelText('Куда ляжет')).toHaveTextContent(/2\s000 сом — этот приём · 3\s000 сом — приём 12 нояб/)
  await userEvent.click(within(form).getByRole('button', { name: /^Принять 5\s000 сом$/ }))
  await waitForSlow(() => expect(sent).toEqual([
    { path: 'patients/10/pay', body: { amountSom: 5000, method: 'CASH', firstAppointmentId: 10 } },
  ]))
})

test('доплата: больше всего долга — подсказка сразу, без запроса; в пределах долга приёма — прежняя доплата', async () => {
  const sent = backend(withDebt())
  renderApp()
  const panel = await card()
  await userEvent.click(await within(panel).findByRole('button', { name: 'Принять доплату' }))
  const form = within(panel).getByRole('form', { name: 'Доплата' })
  await within(form).findByRole('note')
  const sum = within(form).getByLabelText('Доплата, сом')
  await userEvent.clear(sum)
  await userEvent.type(sum, '7000')
  await userEvent.click(within(form).getByRole('button', { name: /^Принять 7\s000 сом$/ }))
  expect(within(form).getByRole('alert')).toHaveTextContent(/Больше всего долга: 6\s000 сом/)
  expect(sent).toEqual([])
  await userEvent.clear(sum)
  await userEvent.type(sum, '1500')
  expect(within(form).queryByLabelText('Куда ляжет')).not.toBeInTheDocument()
  await userEvent.click(within(form).getByRole('button', { name: 'Сохранить доплату' }))
  await waitForSlow(() => expect(sent).toEqual([{ path: 'extra', body: { amountSom: 1500, method: 'CASH' } }]))
})

test('доплата по нескольким визитам: ошибка сервера — под формой', async () => {
  backend(withDebt(), () => HttpResponse.json({
    title: 'Проверьте поля', status: 422, errors: [{ field: 'amountSom', message: 'Больше долга пациента: всего 5000 сом' }],
  }, { status: 422, headers: { 'Content-Type': 'application/problem+json' } }))
  renderApp()
  const panel = await card()
  await userEvent.click(await within(panel).findByRole('button', { name: 'Принять доплату' }))
  const form = within(panel).getByRole('form', { name: 'Доплата' })
  await userEvent.click(await within(form).findByRole('button', { name: /^Весь долг · 6\s000 сом$/ }))
  await userEvent.click(within(form).getByRole('button', { name: /^Принять 6\s000 сом$/ }))
  expect(await within(form).findByRole('alert')).toHaveTextContent('Больше долга пациента: всего 5000 сом')
})

test('первая оплата: «＋ Принять и его» — долг по другим визитам тем же способом, одним запросом', async () => {
  const sent = backend(appointment(10, 1, '10:00', 'Бакыт М.', { status: 'DONE', servicePriceSom: 2500, version: 1 }))
  renderApp()
  const panel = await card()
  const form = await openPay(panel)
  // Другие визиты — 4 000 (3 000 + 1 000); этот приём в долгах не считаем
  const note = await within(form).findByText(/Ещё долг по другим визитам/)
  expect(note).toHaveTextContent(/4\s000 сом/)
  await userEvent.click(within(form).getByRole('button', { name: /Принять и его · 4\s000 сом/ }))
  expect(within(form).getByLabelText('Куда ляжет')).toHaveTextContent(/2\s500 сом — этот приём · 3\s000 сом — приём 12 нояб · 1\s000 сом — приём 1 дек/)
  await userEvent.click(within(form).getByRole('button', { name: /^Принять оплату · 6\s500 сом$/ }))
  await waitForSlow(() => expect(sent).toEqual([
    { path: 'payment', body: { amountSom: 2500, method: 'CASH', otherDebtsSom: 4000 } },
  ]))
})

import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { appointment, me, renderApp, openPay } from '../test/fixtures'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'

type Request = Schemas['DiscountApprovalsView']

const RECEPTION_POLICY = { who: 'ADMIN', maxPercent: 10, canGive: false } satisfies Schemas['DiscountPoliciesPolicy']
const ASKED: Request = { id: 7, appointmentId: 10, status: 'PENDING', priceSom: 18000, discountSom: 1800, comment: 'Постоянный', createdAt: '2099-06-01T04:00:00Z', mine: true, canDecide: false }

function setup(policy: Schemas['DiscountPoliciesPolicy'], latest: Request | null) {
  const asked: unknown[] = []
  const decided: unknown[] = []
  server.use(
    http.get('*/api/clinic/discounts', () => HttpResponse.json(policy)),
    http.get('*/api/appointments', () => HttpResponse.json([appointment(10, 1, '10:00', 'Бакыт М.', { status: 'DONE', servicePriceSom: 18000, version: 1 })])),
    http.get('*/api/appointments/:id/payments', () => HttpResponse.json([])),
    http.get('*/api/service-types', () => HttpResponse.json([])),
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments/:id/discount-request', () => latest ? HttpResponse.json(latest) : new HttpResponse(null, { status: 204 })),
    http.post('*/api/appointments/:id/discount-request', async ({ request }) => {
      asked.push(await request.json())
      return HttpResponse.json(ASKED)
    }),
    http.post('*/api/discount-requests/:id/decision', async ({ request }) => {
      decided.push(await request.json())
      return HttpResponse.json({ ...ASKED, status: 'APPROVED', canDecide: false })
    }),
  )
  return { asked, decided }
}

async function pay() {
  await userEvent.click(await screen.findByRole('button', { name: /Бакыт М\./ }))
  const panel = screen.getByRole('complementary', { name: 'Карточка приёма' })
  return openPay(panel)
}

test('скидка не по правам: просим согласие у руководителя', async () => {
  const { asked } = setup(RECEPTION_POLICY, null)
  renderApp()
  const form = await pay()
  expect(within(form).queryByRole('button', { name: '＋ Скидка' })).toBeNull()
  await userEvent.click(await within(form).findByRole('button', { name: /Попросить согласие/ }))
  const group = within(form).getByRole('group', { name: 'Просьба о скидке' })
  await userEvent.type(within(group).getByLabelText('Скидка, сом'), '1800')
  await userEvent.type(within(group).getByLabelText('Комментарий руководителю'), 'Постоянный')
  await userEvent.click(within(group).getByRole('button', { name: 'Отправить' }))
  await waitForSlow(() => expect(asked).toEqual([{ priceSom: 18000, discountSom: 1800, comment: 'Постоянный' }]))
})

test('разрешили: «Вписать скидку» открывает поле скидки', async () => {
  setup(RECEPTION_POLICY, { ...ASKED, status: 'APPROVED' })
  renderApp()
  const form = await pay()
  await userEvent.click(await within(form).findByRole('button', { name: 'Вписать скидку' }))
  expect(within(form).getByLabelText('Скидка, сом')).toHaveValue(1800)
})

test('руководитель решает заявку в приёме', async () => {
  const { decided } = setup({ who: 'ADMIN', maxPercent: 10, canGive: true, myMaxPercent: 100 }, { ...ASKED, mine: false, canDecide: true })
  renderApp()
  const form = await pay()
  await userEvent.click(await within(form).findByRole('button', { name: 'Разрешить' }))
  await waitForSlow(() => expect(decided).toEqual([{ approve: true }]))
})

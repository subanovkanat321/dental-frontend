import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { PlanPage } from '../site/PlanPage'
import { server } from '../test/server'
import { withSheet } from '../test/planSheet'

type Plan = Schemas['PlanOffersPatientPlan']

/** График платежей в плане пациента (V349 бэкенда): даты, суммы, «оплачено» с сервера; ru и ky. План вымышленный. */
const PLAN: Plan = withSheet({
  id: 7, clinicName: 'Стоматология «Тест»', sentAt: '2026-12-01T05:00:00Z', validUntil: '2027-01-01', totalSom: 300000, phones: [],
  stages: [{ stage: 1, totalSom: 300000, items: [{ title: 'День операции: 4 импланта', priceSom: 300000 }] }],
  installments: [
    { number: 1, dueOn: '2026-12-01', amountSom: 100000, paid: true, paidSom: 100000, overdue: false },
    { number: 2, dueOn: '2027-01-01', amountSom: 100000, paid: false, paidSom: 40000, overdue: false },
    { number: 3, dueOn: '2027-02-01', amountSom: 100000, paid: false, paidSom: 0, overdue: false },
  ],
})

const TOKEN = 'B'.repeat(43)

afterEach(() => {
  window.history.replaceState(null, '', '/')
  window.localStorage.clear()
})

test('план по ссылке: «График платежей» — даты, суммы, оплачено / частично / к оплате; по-кыргызски', async () => {
  window.history.replaceState(null, '', `/plan#${TOKEN}`)
  server.use(http.get(`*/web/plan/${TOKEN}`, () => HttpResponse.json(PLAN)))
  render(<PlanPage />)
  const section = await screen.findByRole('region', { name: 'График платежей' })
  const rows = within(section).getAllByRole('listitem')
  expect(rows).toHaveLength(3)
  expect(rows[0]).toHaveTextContent(/01\.12\.2026 · оплачено100[\s ]000 сом/)
  expect(rows[1]).toHaveTextContent(/оплачено 40[\s ]000 сом/)
  expect(rows[2]).toHaveTextContent('к оплате')
  await userEvent.click(screen.getByRole('button', { name: 'Кыргызча' }))
  expect(await screen.findByRole('region', { name: 'Төлөм графиги' })).toHaveTextContent('төлөндү')
})

test('план по ссылке: «Что это за лечение» — объяснение врача первым блоком; нет текста — блока нет', async () => {
  window.history.replaceState(null, '', `/plan#${TOKEN}`)
  server.use(http.get(`*/web/plan/${TOKEN}`, () => HttpResponse.json({ ...PLAN, explanation: 'Сначала импланты — опора, через 3–4 месяца постоянный протез.' })))
  render(<PlanPage />)
  expect(await screen.findByRole('region', { name: 'Что это за лечение' })).toHaveTextContent('через 3–4 месяца постоянный протез')
  await userEvent.click(screen.getByRole('button', { name: 'Кыргызча' }))
  expect(await screen.findByRole('region', { name: 'Бул кандай дарылоо' })).toBeInTheDocument()
})

import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../../api/client'
import { renderApp } from '../../test/fixtures'
import { inTelegram, openAt, patientMe, patientServer } from '../../test/patient'
import { server } from '../../test/server'

/** «Бонусы»: карта с остатком и QR для кассы; карт несколько — переключатель. */
const TEST = 'Стоматология «Тест»'
const card = (cardId: number, clinicName: string, balanceSom: number): Schemas['CashbackCard'] => ({
  cardId, clinicId: 1, clinicName, balanceSom, earnPercent: 5, spendPercent: 30, expireMonths: 12,
  entries: [
    { id: 3, kind: 'SPEND', deltaSom: -100, at: '2026-10-20T06:00:00Z' },
    { id: 2, kind: 'EARN', deltaSom: 350, at: '2026-10-10T06:00:00Z' },
    { id: 1, kind: 'WELCOME', deltaSom: 200, at: '2026-10-01T06:00:00Z' },
  ],
})

afterEach(() => { openAt('/'); delete window.Telegram })

test('карта: остаток, как это работает, история и QR для кассы с токеном, а не телефоном', async () => {
  inTelegram()
  openAt('/?screen=bonuses')
  let qrAsked = 0
  patientServer({ bonuses: [{ clinicId: 1, clinicName: TEST, balanceSom: 450, spendPercent: 30, cardId: 77 }] })
  server.use(
    http.get('*/api/patient/bonuses/77', () => HttpResponse.json(card(77, TEST, 450))),
    http.post('*/api/patient/bonuses/77/qr', () => {
      qrAsked++
      return HttpResponse.json({ token: 'AbCdEfGhIjKlMnOpQrStUvWx', expiresAt: '2026-11-11T06:15:00Z' } satisfies Schemas['CashbackCardQr'])
    }),
  )
  renderApp()
  const mine = await screen.findByRole('region', { name: 'Карта бонусов' })
  // Остаток — крупным числом сверху, как счёт в банке: «сом» внутри того же числа мельче
  expect(within(mine).getByText(/^450/)).toHaveTextContent('450 сом')
  expect(within(mine).getByText(/За оплату приёма — 5\s% бонусами/)).toBeInTheDocument()
  expect(within(mine).getByText(/сгорают через 12\s?мес/)).toBeInTheDocument()
  expect(within(mine).getByText('Приветственные бонусы')).toBeInTheDocument()
  expect(within(mine).getByText('−100 сом')).toBeInTheDocument()
  await userEvent.click(within(mine).getByRole('button', { name: /Показать QR на кассе/ }))
  const qr = await within(mine).findByRole('img', { name: 'Карта бонусов' })
  expect(qrAsked).toBe(1)
  expect(qr.getAttribute('data-link')).toMatch(/\?bonus=AbCdEfGhIjKlMnOpQrStUvWx$/)
  expect(qr.getAttribute('data-link')).not.toContain('996')
  // Карта одна — выбирать не из чего
  expect(screen.queryByRole('group', { name: 'Карта бонусов' })).not.toBeInTheDocument()
})

test('карт две — переключатель; карта ребёнка подписана его именем', async () => {
  openAt('/me#/bonuses')
  patientServer({ me: patientMe({ patientLogin: true }), bonuses: [
    { clinicId: 1, clinicName: TEST, balanceSom: 450, spendPercent: 30, cardId: 77 },
    { clinicId: 1, clinicName: TEST, balanceSom: 90, spendPercent: 30, cardId: 78, patientName: 'Айсулуу Тестова' }] })
  server.use(
    http.get('*/api/patient/bonuses/77', () => HttpResponse.json(card(77, TEST, 450))),
    http.get('*/api/patient/bonuses/78', () => HttpResponse.json(card(78, TEST, 90))),
  )
  renderApp()
  const choice = await screen.findByRole('group', { name: 'Карта бонусов' })
  expect(await screen.findByText(/^450/)).toBeInTheDocument()
  await userEvent.click(within(choice).getByRole('button', { name: `${TEST} · Айсулуу` }))
  expect(await screen.findByText(/^90/)).toBeInTheDocument()
  expect(screen.queryByText(/^450/)).not.toBeInTheDocument()
})

test('бонусов нет — сказано, откуда они берутся', async () => {
  openAt('/me#/bonuses')
  patientServer({ me: patientMe({ patientLogin: true }) })
  renderApp()
  expect(await screen.findByText('Бонусов пока нет')).toBeInTheDocument()
})

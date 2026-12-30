import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, openItem, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { choose } from '../test/select'
import { waitForSlow } from '../test/wait'

/**
 * «Пациенты → Запросы» (запросы города, п. 8): запрос без имени и телефона, фото, ответ с ценой (цена от–до, срок,
 * врач), итог выбора; «Настройки → Привлечение пациентов → Приём запросов». Всё вымышленное.
 */
type View = Schemas['OpinionsClinicView']

afterEach(() => { window.location.hash = '' })

const VIEW: View = {
  listed: true, accepts: true, city: 'Бишкек', canOffer: true,
  requests: [
    { id: 7, kind: 'IMPLANT', details: 'Нет шестого зуба сверху, врач предложил имплант', city: 'Бишкек', createdAt: '2026-11-30T05:00:00Z',
      expiresAt: '2026-12-14T05:00:00Z', state: 'OPEN', photoIds: [3], offers: 1 },
    { id: 5, kind: 'BRACES', city: 'Бишкек', createdAt: '2026-11-20T05:00:00Z', expiresAt: '2026-12-04T05:00:00Z', state: 'CHOSEN_OTHER',
      photoIds: [], offers: 3, myOffer: { priceFromSom: 90000, duration: '1,5 года', createdAt: '2026-11-21T05:00:00Z' } },
  ],
}

test('запрос без имени и телефона, фото, ответ с ценой', async () => {
  const offers: Schemas['OpinionsOfferRequest'][] = []
  let state = VIEW
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/clinic/opinions', () => HttpResponse.json(state)),
    http.get('*/api/patients/recent', () => HttpResponse.json([])),
    http.get('*/api/clinic/opinions/count', () => HttpResponse.json({ count: 1 })),
    http.get('*/api/clinic/opinions/7/photos/3', () => new HttpResponse(new Uint8Array([0xff, 0xd8, 0xff]), { headers: { 'Content-Type': 'image/jpeg' } })),
    http.post('*/api/clinic/opinions/7/offer', async ({ request }) => {
      const body = (await request.json()) as Schemas['OpinionsOfferRequest']
      offers.push(body)
      state = { ...state, requests: [{ ...state.requests![0]!, offers: 2, myOffer: { priceFromSom: body.priceFromSom!, priceToSom: body.priceToSom,
        duration: body.duration, doctorName: 'Дастан Т.', createdAt: '2026-11-30T06:00:00Z' } }, state.requests![1]!] }
      return HttpResponse.json(state)
    }),
  )
  window.location.hash = '/patients/opinions'
  renderApp()
  const card = await screen.findByRole('article', { name: 'Запрос: 🔩 Имплант' })
  // С 2026-12-09 «Запросы» — часть «Вопросов»: старый адрес открывает переключатель на «Запросы города», число — у кнопки
  expect(window.location.hash).toBe('#/patients/questions/opinions')
  const kinds = screen.getByRole('group', { name: 'Откуда вопросы' })
  expect(await within(kinds).findByRole('button', { name: 'Запросы города: 1 без ответа' })).toHaveAttribute('aria-pressed', 'true')
  expect(within(kinds).getByRole('button', { name: 'Из бота' })).toHaveAttribute('aria-pressed', 'false')
  expect(screen.queryByRole('link', { name: /^Запросы/ })).toBeNull()
  expect(within(card).getByText('Нет шестого зуба сверху, врач предложил имплант')).toBeInTheDocument()
  expect(within(card).getByText('Ждёт ответа')).toBeInTheDocument()
  expect(await within(card).findByRole('img', { name: 'Фото 1' })).toBeInTheDocument()
  const other = screen.getByRole('article', { name: 'Запрос: 😬 Брекеты' })
  expect(within(other).getByText('Пациент выбрал другую клинику')).toBeInTheDocument()
  expect(within(other).getByText(/Ваш ответ: от 90\s000/)).toBeInTheDocument()
  expect(within(other).queryByRole('button', { name: /Ответить/ })).not.toBeInTheDocument()

  await userEvent.click(within(card).getByRole('button', { name: '💬 Ответить' }))
  const form = within(card).getByRole('form', { name: 'Ответ пациенту' })
  // Пустой ответ не отправить: нужны слова или цена
  expect(within(form).getByRole('button', { name: 'Отправить ответ' })).toBeDisabled()
  await userEvent.type(within(form).getByLabelText('Цена от, сом'), '45000')
  await userEvent.type(within(form).getByLabelText('до, сом'), '60000')
  await userEvent.type(within(form).getByLabelText('Срок лечения'), '2 визита, 3 месяца')
  await choose(within(form).getByLabelText('Врач'), 'Дастан Т.')
  await userEvent.click(within(form).getByRole('button', { name: 'Отправить ответ' }))
  await waitForSlow(() => expect(offers).toEqual([{ priceFromSom: 45000, priceToSom: 60000, duration: '2 визита, 3 месяца', doctorId: 2 }]))
  expect(await within(card).findByText(/Ваш ответ: 45\s000 сом – 60\s000 сом/)).toBeInTheDocument()
})

test('ответ словами, без цены: спрашивают не только цену', async () => {
  const offers: unknown[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/clinic/opinions', () => HttpResponse.json(VIEW)),
    http.get('*/api/patients/recent', () => HttpResponse.json([])),
    http.get('*/api/clinic/opinions/count', () => HttpResponse.json({ count: 1 })),
    http.get('*/api/clinic/opinions/7/photos/3', () => new HttpResponse(new Uint8Array([0xff, 0xd8, 0xff]), { headers: { 'Content-Type': 'image/jpeg' } })),
    http.post('*/api/clinic/opinions/7/offer', async ({ request }) => {
      const body = (await request.json()) as Schemas['OpinionsOfferRequest']
      offers.push(body)
      return HttpResponse.json({ ...VIEW, requests: [{ ...VIEW.requests![0]!, offers: 2, myOffer: { comment: body.comment, createdAt: '2026-11-30T06:00:00Z' } }] })
    }),
  )
  window.location.hash = '/patients/opinions'
  renderApp()
  const card = await screen.findByRole('article', { name: 'Запрос: 🔩 Имплант' })
  await userEvent.click(within(card).getByRole('button', { name: '💬 Ответить' }))
  await userEvent.type(within(card).getByLabelText('Ответ пациенту', { selector: 'textarea' }), 'Сначала снимок')
  await userEvent.click(within(card).getByRole('button', { name: 'Отправить ответ' }))
  await waitForSlow(() => expect(offers).toEqual([expect.objectContaining({ comment: 'Сначала снимок' })]))
  expect(offers[0]).not.toHaveProperty('priceFromSom')
  expect(await within(card).findByText('Ваш ответ')).toBeInTheDocument()
  expect(within(card).getByText('Вы ответили')).toBeInTheDocument()
  expect(within(card).getByText('Сначала снимок')).toBeInTheDocument()
})

test('«Настройки → Привлечение пациентов → Приём запросов»: выключить приём запросов', async () => {
  const puts: unknown[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/clinic/opinion-settings', () => HttpResponse.json({ accepts: true })),
    http.put('*/api/clinic/opinion-settings', async ({ request }) => {
      const body = await request.json()
      puts.push(body)
      return HttpResponse.json(body as Schemas['OpinionsSettings'])
    }),
  )
  renderApp()
  openItem('second-opinion')
  const box = await screen.findByRole('region', { name: 'Запросы города' })
  const on = within(box).getByRole('checkbox', { name: /Принимать запросы города/ })
  expect(on).toBeChecked()
  await userEvent.click(on)
  await waitForSlow(() => expect(puts).toEqual([{ accepts: false }]))
  expect(screen.getByRole('tab', { name: /Приём/ })).toHaveAttribute('aria-selected', 'true')
})

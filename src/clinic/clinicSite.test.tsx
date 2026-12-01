import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'

const clinic: Schemas['ClinicView'] = {
  brandName: 'Стоматология «Тест»', phones: ['996555123456'], code: 'test1', workStart: '09:00:00', workEnd: '18:00:00',
  workDays: ['MONDAY'], listed: true, independentDoctors: false, separateSupplies: false, settingUp: false, ownHours: false, recallMonths: 6,
}
const empty: Schemas['ClinicProfile'] = { amenities: [], faq: [] }
const photo = (id: number, caption: string): Schemas['ClinicPhotosPhoto'] => ({ id, url: `/web/clinic-photos/${id}`, caption })

beforeEach(() => {
  window.location.hash = '/clinic/about'
  server.use(
    http.get('*/api/clinic', () => HttpResponse.json(clinic)),
    http.get('*/api/clinic/deposit', () => HttpResponse.json({ mode: 'OFF', hasQr: false } satisfies Schemas['DepositsSettings'])),
    http.get('*/api/service-types', () => HttpResponse.json([])),
  )
})
afterEach(() => {
  window.location.hash = ''
})

test('руководитель: галочки «Что есть в клинике», слоган, год, вопрос из подсказки — уходят на сервер своим «Сохранить»', async () => {
  let sent: Schemas['ClinicProfile'] | null = null
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/clinic/profile', () => HttpResponse.json(empty)),
    http.get('*/api/clinic/photos', () => HttpResponse.json([])),
    http.put('*/api/clinic/profile', async ({ request }) => {
      sent = await request.json() as Schemas['ClinicProfile']
      return HttpResponse.json(sent)
    }),
  )
  const user = userEvent.setup()
  renderApp()
  const form = await screen.findByRole('form', { name: 'Страница клиники для пациентов' })
  await user.click(within(form).getByRole('checkbox', { name: /Свой рентген/ }))
  await user.click(within(form).getByRole('checkbox', { name: /Лечение под наркозом/ }))
  await user.type(within(form).getByRole('textbox', { name: 'Слоган' }), 'Лечим без боли')
  await user.type(within(form).getByRole('textbox', { name: 'Работаем с года' }), '2015')
  expect(within(form).getByText(/лет работы/)).toBeInTheDocument()
  await user.type(within(form).getByRole('textbox', { name: 'Как нас найти' }), 'рядом с площадью Победы')
  await user.click(within(form).getByRole('button', { name: '+ Будет ли больно?' }))
  await user.type(within(form).getByRole('textbox', { name: 'Ответ' }), 'Нет, с анестезией.')
  await user.click(within(form).getByRole('button', { name: 'Сохранить страницу' }))
  await waitFor(() => expect(sent).toMatchObject({
    amenities: ['ANESTHESIA', 'XRAY_CT'], slogan: 'Лечим без боли', foundedYear: 2015, landmark: 'рядом с площадью Победы',
    faq: [{ q: 'Будет ли больно?', a: 'Нет, с анестезией.' }],
  }))
})

test('фото клиники: подсказка «без пациентов», порядок стрелками, удаление; регистратура — только смотрит', async () => {
  let order: unknown = null
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/clinic/profile', () => HttpResponse.json(empty)),
    http.get('*/api/clinic/photos', () => HttpResponse.json([photo(1, 'Холл'), photo(2, 'Кабинет 1')])),
    http.put('*/api/clinic/photos/order', async ({ request }) => {
      order = await request.json()
      return HttpResponse.json([photo(2, 'Кабинет 1'), photo(1, 'Холл')])
    }),
    http.delete('*/api/clinic/photos/1', () => HttpResponse.json([photo(2, 'Кабинет 1')])),
  )
  const user = userEvent.setup()
  const app = renderApp()
  expect(await screen.findByText(/Только помещения: без пациентов и их лиц/)).toBeInTheDocument()
  expect(await screen.findByRole('img', { name: 'Холл' })).toHaveAttribute('src', '/web/clinic-photos/1')
  await user.click(screen.getByRole('button', { name: 'Фото 1 позже' }))
  await waitFor(() => expect(order).toEqual({ ids: [2, 1] }))
  await user.click(await screen.findByRole('button', { name: 'Удалить фото 2' }))
  await waitFor(() => expect(screen.queryByRole('img', { name: 'Холл' })).toBeNull())
  expect(screen.getByText('1 из 8')).toBeInTheDocument()
  app.unmount()

  server.use(http.get('*/api/patient/me', () => HttpResponse.json({ ...me, admin: false, reception: true, doctorId: undefined })))
  renderApp()
  expect(await screen.findByRole('img', { name: 'Кабинет 1' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Удалить фото/ })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Сохранить страницу' })).toBeNull()
})

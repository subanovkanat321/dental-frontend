import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, openChapter, renderApp } from '../test/fixtures'
import { server } from '../test/server'

vi.mock('../medical/thumb', () => ({ resizePhoto: (file: Blob) => Promise.resolve(file) }))

/** «Сертификаты и награды» в «Клиника → О клинике»: вымышленная клиника и врачи. */
const clinic: Schemas['ClinicView'] = {
  brandName: 'Стоматология «Тест»', phones: ['996555123456'], code: 'test1', workStart: '09:00:00', workEnd: '18:00:00',
  workDays: ['MONDAY'], listed: true, independentDoctors: false, separateSupplies: false, settingUp: false, ownHours: false, recallMonths: 6,
}
const award = (id: number, title: string, extra: Partial<Schemas['ClinicAwardsAward']> = {}): Schemas['ClinicAwardsAward'] =>
  ({ id, title, hidden: false, imageUrl: `/api/clinic/awards/${id}/image`, ...extra })

beforeEach(() => {
  window.location.hash = '/clinic/about'
  server.use(
    http.get('*/api/clinic', () => HttpResponse.json(clinic)),
    http.get('*/api/clinic/deposit', () => HttpResponse.json({ mode: 'OFF', hasQr: false, noShows: 2 } satisfies Schemas['DepositsSettings'])),
    http.get('*/api/service-types', () => HttpResponse.json([])),
    http.get('*/api/clinic/profile', () => HttpResponse.json({ amenities: [], faq: [] } satisfies Schemas['ClinicProfile'])),
    http.get('*/api/clinic/photos', () => HttpResponse.json([])),
    http.get('*/api/clinic/awards/:id/image', () => new HttpResponse(new Uint8Array([0xff, 0xd8, 0xff]), { headers: { 'Content-Type': 'image/jpeg' } })),
    http.get('*/web/clinic', () => HttpResponse.json({
      name: 'Тест', settingUp: false, services: [], doctors: [{ id: 7, fullName: 'Айгуль Тестова' }],
    } satisfies Schemas['ClinicPageControllerPage'])),
  )
})
afterEach(() => {
  window.location.hash = ''
})

test('руководитель: подпись, год и врач уходят с файлом; без подписи — подсказка, файл не уходит', async () => {
  const sent: FormData[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.post('*/api/clinic/awards', async ({ request }) => {
      sent.push(await request.formData())
      return HttpResponse.json([award(1, 'Диплом конгресса 2025', { year: 2025, doctorId: 7 })])
    }),
  )
  const user = userEvent.setup()
  renderApp()
  await openChapter('Сертификаты и награды')
  const block = await screen.findByRole('region', { name: 'Сертификаты и награды' })
  const file = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'diploma.jpg', { type: 'image/jpeg' })
  await user.upload(within(block).getByLabelText('Фото или скан сертификата'), file)
  expect(await within(block).findByRole('alert')).toHaveTextContent('Сначала напишите подпись')
  expect(sent).toHaveLength(0)

  await user.type(within(block).getByRole('textbox', { name: 'Подпись' }), 'Диплом конгресса 2025')
  await user.type(within(block).getByRole('textbox', { name: 'Год (необязательно)' }), '2025')
  await user.click(within(block).getByRole('combobox', { name: 'Врач нового сертификата' }))
  await user.click(await screen.findByRole('option', { name: 'Айгуль Тестова' }))
  await user.upload(within(block).getByLabelText('Фото или скан сертификата'), file)
  await waitFor(() => expect(sent).toHaveLength(1))
  expect(sent[0]!.get('title')).toBe('Диплом конгресса 2025')
  expect(sent[0]!.get('year')).toBe('2025')
  expect(sent[0]!.get('doctorId')).toBe('7')
  expect(await within(block).findByRole('textbox', { name: 'Подпись сертификата 1' })).toHaveValue('Диплом конгресса 2025')
  expect(within(block).getByText('1 из 30')).toBeInTheDocument()
})

test('скрыть с сайта, порядок стрелками, удалить; регистратура — только смотрит', async () => {
  let put: unknown = null
  let order: unknown = null
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/clinic/awards', () => HttpResponse.json([award(1, 'Лицензия Минздрава КР', { year: 2020 }), award(2, 'Сертификат курса')])),
    http.put('*/api/clinic/awards/order', async ({ request }) => {
      order = await request.json()
      return HttpResponse.json([award(2, 'Сертификат курса'), award(1, 'Лицензия Минздрава КР', { year: 2020, hidden: true })])
    }),
    http.put('*/api/clinic/awards/:id', async ({ request }) => {
      put = await request.json()
      return HttpResponse.json([award(1, 'Лицензия Минздрава КР', { year: 2020, hidden: true }), award(2, 'Сертификат курса')])
    }),
    http.delete('*/api/clinic/awards/2', () => HttpResponse.json([award(1, 'Лицензия Минздрава КР', { year: 2020, hidden: true })])),
  )
  const user = userEvent.setup()
  const app = renderApp()
  await openChapter('Сертификаты и награды')
  const block = await screen.findByRole('region', { name: 'Сертификаты и награды' })
  expect(await within(block).findByText('На сайте показано: 2 из 2')).toBeInTheDocument()
  await user.click(within(block).getAllByRole('button', { name: 'Скрыть' })[0]!)
  await waitFor(() => expect(put).toEqual({ title: 'Лицензия Минздрава КР', year: 2020, hidden: true }))
  expect(await within(block).findByText('Скрыт с сайта')).toBeInTheDocument()
  expect(within(block).getByText('На сайте показано: 1 из 2')).toBeInTheDocument()
  await user.click(within(block).getByRole('button', { name: 'Сертификат 1 позже' }))
  await waitFor(() => expect(order).toEqual({ ids: [2, 1] }))
  await user.click(await within(block).findByRole('button', { name: 'Удалить сертификат 1' }))
  await waitFor(() => expect(within(block).queryByDisplayValue('Сертификат курса')).toBeNull())
  app.unmount()

  server.use(http.get('*/api/patient/me', () => HttpResponse.json({ ...me, admin: false, reception: true, doctorId: undefined })))
  renderApp()
  await openChapter('Сертификаты и награды')
  const view = await screen.findByRole('region', { name: 'Сертификаты и награды' })
  expect(await within(view).findByDisplayValue('Лицензия Минздрава КР')).toBeDisabled()
  expect(within(view).queryByRole('button', { name: /Удалить сертификат/ })).toBeNull()
  expect(within(view).queryByLabelText('Фото или скан сертификата')).toBeNull()
})

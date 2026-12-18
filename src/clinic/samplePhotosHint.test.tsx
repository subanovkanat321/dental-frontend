import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, openChapter, renderApp } from '../test/fixtures'
import { server } from '../test/server'

/** CRM «О клинике»: где на сайте фото-примеры и рисунки вместо фото врачей — с подсказкой загрузить свои. Клиника вымышленная. */
const clinic: Schemas['ClinicView'] = {
  brandName: 'Стоматология «Тест»', phones: ['996555123456'], code: 'test1', workStart: '09:00:00', workEnd: '18:00:00',
  workDays: ['MONDAY'], listed: true, independentDoctors: false, separateSupplies: false, settingUp: false, ownHours: false, recallMonths: 6,
}
const empty: Schemas['ClinicProfile'] = { amenities: [], faq: [] }

function serve(photos: Schemas['ClinicPhotosPhoto'][], doctors: Schemas['ClinicPageControllerDoctor'][]) {
  window.location.hash = '/clinic/about'
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/clinic', () => HttpResponse.json(clinic)),
    http.get('*/api/clinic/deposit', () => HttpResponse.json({ mode: 'OFF', hasQr: false, noShows: 2 } satisfies Schemas['DepositsSettings'])),
    http.get('*/api/service-types', () => HttpResponse.json([])),
    http.get('*/api/clinic/profile', () => HttpResponse.json(empty)),
    http.get('*/api/clinic/photos', () => HttpResponse.json(photos)),
    http.get('*/web/clinic', () => HttpResponse.json({ name: 'Тест', settingUp: false, doctors, services: [], photos } satisfies Schemas['ClinicPageControllerPage'])),
  )
}
afterEach(() => {
  window.location.hash = ''
})

test('своих фото нет: «Сейчас на сайте фото-примеры — загрузите свои» в «Мой сайт» и у «Фото клиники»; у врача без фото — рисунок', async () => {
  serve([], [{ fullName: 'Врач Один', photoUrl: '/doctors/1/photo?v=1' }, { fullName: 'Врач Два' }])
  const user = userEvent.setup()
  renderApp()
  await openChapter('Сайт клиники')
  const card = await screen.findByRole('region', { name: 'Мой сайт' })
  const note = await within(card).findByRole('note')
  expect(note).toHaveTextContent('Сейчас на сайте фото-примеры — загрузите свои.')
  expect(note).toHaveTextContent('У 1 врача на сайте рисунок вместо фото.')
  // «Загрузить фото клиники» в «Моём сайте» раскрывает свёрнутую главу «Логотип и фото» и ставит курсор в неё
  const chapter = screen.getByRole('button', { name: /^Логотип и фото/ })
  expect(chapter).toHaveAttribute('aria-expanded', 'false')
  await user.click(within(note).getByRole('button', { name: 'Загрузить фото клиники' }))
  expect(chapter).toHaveAttribute('aria-expanded', 'true')
  const photos = await screen.findByRole('region', { name: 'Фото клиники' })
  expect(photos.contains(document.activeElement)).toBe(true)
  expect(await within(photos).findByText(/Сейчас на сайте фото-примеры/)).toBeInTheDocument()
  // «загрузите свои» — подпись к выбору файла
  expect(within(photos).getByText('загрузите свои').closest('label')).toHaveAttribute('for', within(photos).getByLabelText('Фото клиники').id)
  await user.click(within(note).getByRole('button', { name: 'Загрузить фото врачей' }))
  expect(window.location.hash).toBe('#/clinic/staff')
})

test('свои фото есть и у всех врачей фото — подсказок нет', async () => {
  serve([{ id: 1, url: '/web/clinic-photos/1', caption: 'Холл' }], [{ fullName: 'Врач Один', photoUrl: '/doctors/1/photo?v=1' }])
  renderApp()
  await openChapter('Сайт клиники')
  await openChapter('Логотип и фото')
  const card = await screen.findByRole('region', { name: 'Мой сайт' })
  await within(card).findByText(/Сайт заполнен на/)
  expect(within(card).queryByRole('note')).toBeNull()
  expect(screen.queryByText(/фото-примеры/)).toBeNull()
})

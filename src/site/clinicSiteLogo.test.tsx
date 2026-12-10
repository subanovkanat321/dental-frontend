import { fireEvent, render, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'

import { server } from '../test/server'
import { ClinicSite } from './ClinicSite'
import type { ClinicPage } from './web'

afterEach(() => window.history.replaceState(null, '', '/'))

// Вымышленная клиника
const page: ClinicPage = {
  name: 'Жемчуг', city: 'Бишкек', address: 'ул. Тестовая 7', settingUp: false, bookingUrl: null,
  hours: { days: ['MONDAY'], start: '09:00', end: '18:00' }, doctors: [], services: [],
}

function show(data: ClinicPage) {
  window.history.replaceState(null, '', '/c/abc123')
  server.use(http.get('*/web/clinic', () => HttpResponse.json(data)))
  render(<ClinicSite />)
}

test('логотип клиники — в первом экране и в шапке вместо буквы; картинка не открылась — снова буква', async () => {
  show({ ...page, logoUrl: '/web/clinic-logo/7' })
  await waitFor(() => expect(document.querySelector('img.cs-monogram')).not.toBeNull())
  const hero = document.querySelector('img.cs-monogram')!
  expect(hero).toHaveAttribute('src', '/web/clinic-logo/7')
  // Рядом название текстом — логотип для чтения с экрана не дублируем
  expect(hero).toHaveAttribute('alt', '')
  expect(document.querySelector('img.cs-nav-logo')).toHaveAttribute('src', '/web/clinic-logo/7')
  expect(document.querySelector('span.cs-monogram')).toBeNull()
  fireEvent.error(hero)
  await waitFor(() => expect(document.querySelector('span.cs-monogram')).toHaveTextContent('Ж'))
})

test('логотипа нет — первая буква названия, как раньше', async () => {
  show(page)
  await waitFor(() => expect(document.querySelector('span.cs-monogram')).toHaveTextContent('Ж'))
  expect(document.querySelector('span.cs-nav-logo')).toHaveTextContent('Ж')
  expect(document.querySelector('img.cs-monogram, img.cs-nav-logo')).toBeNull()
})

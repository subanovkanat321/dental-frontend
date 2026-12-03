import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { server } from '../test/server'
import { ClinicSite } from './ClinicSite'
import type { ClinicPage, DirectoryClinic } from './web'

afterEach(() => {
  window.history.replaceState(null, '', '/')
  localStorage.clear()
})

// Вымышленная детская клиника
const kids: ClinicPage = {
  name: 'Тиш-Бала Тест', city: 'Бишкек', address: 'ул. Детская 5', phones: ['996555000333'], settingUp: false,
  hours: { days: ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'], start: '09:00', end: '18:00' },
  profile: { amenities: ['KIDS_ZONE'], faq: [], siteColor: 'KIDS', audience: 'KIDS' },
  doctors: [{ fullName: 'Асель Тестова', id: 7, childrenFrom: 1 }, { fullName: 'Бакыт Тестов', id: 8, childrenFrom: 3 }],
  services: [{ name: 'Адаптационный визит', durationMinutes: 30, priceSom: 800 }, { name: 'Осмотр ребёнка', durationMinutes: 30, priceSom: 500 }],
}

function show(p: ClinicPage) {
  window.history.replaceState(null, '', '/c/kids01')
  server.use(http.get('*/web/clinic', () => HttpResponse.json(p)), http.get('*/web/prices/clinic/*', () => HttpResponse.json([])))
  return render(<ClinicSite />)
}

test('детская клиника: «Детская стоматология» в кикере, плитка «1+», «Первый визит — знакомство» с ценой адаптации, детская палитра', async () => {
  show(kids)
  await screen.findByRole('heading', { level: 1, name: 'Тиш-Бала Тест' })
  expect(document.querySelector('.cs-kicker')).toHaveTextContent('Детская стоматология · Бишкек')
  expect(document.querySelector('main.clinic-site')).toHaveClass('site-color-kids')
  expect(screen.getByRole('list', { name: 'Клиника в цифрах' }).firstElementChild).toHaveTextContent('1+лет — принимаем детей')
  // Возраст — плиткой, без повтора таблеткой
  expect(screen.queryByText('Принимаем детей с 1 года')).toBeNull()
  const first = screen.getByRole('region', { name: 'Первый визит — знакомство' })
  expect(within(first).getAllByRole('listitem').map((li) => li.querySelector('strong')?.textContent)).toEqual(
    ['Знакомимся', 'Смотрим зубки', 'Учимся ухаживать', 'Решаем вместе'])
  expect(first).toHaveTextContent('Адаптационный визит — от 800 сом')
  expect(screen.getByRole('navigation', { name: 'Разделы страницы' })).toHaveTextContent('Первый визит')
})

test('взрослая и детская: «Принимаем детей с 3 лет», без блока знакомства; только взрослая — о детях ни слова', async () => {
  const mixed = { ...kids, name: 'Семейная Тест', profile: { ...kids.profile!, audience: 'MIXED', siteColor: 'TEAL' }, doctors: [{ fullName: 'Асель Тестова', id: 7, childrenFrom: 3 }] } satisfies ClinicPage
  const app = show(mixed)
  await screen.findByRole('heading', { level: 1, name: 'Семейная Тест' })
  expect(screen.getByText('Принимаем детей с 3 лет')).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Первый визит — знакомство' })).toBeNull()
  expect(document.querySelector('.cs-kicker')).toHaveTextContent(/^Стоматология · Бишкек/)
  app.unmount()

  show({ ...mixed, name: 'Взрослая Тест', profile: { ...mixed.profile, audience: 'ADULTS', amenities: [] } })
  await screen.findByRole('heading', { level: 1, name: 'Взрослая Тест' })
  expect(screen.queryByText(/Принимаем детей/)).toBeNull()
  expect(screen.queryByText(/Лечим детей/)).toBeNull()
})

test('каталог: чип «Детские клиники» и бейдж «Детская клиника» (V310 бэкенда); фильтр оставляет только детские', async () => {
  const { Directory } = await import('./Directory')
  const clinic = (name: string, audience: DirectoryClinic['audience']): DirectoryClinic => ({ name, pageUrl: `/c/${name}`, doctors: [], audience, kids: audience === 'KIDS' })
  server.use(
    http.get('*/web/clinics', () => HttpResponse.json([clinic('Тиш-Бала Тест', 'KIDS'), clinic('Взрослая Тест', 'ADULTS')])),
    http.get('*/web/prices', () => HttpResponse.json([])),
    http.get('*/web/free-today', () => HttpResponse.json({ slots: [] })),
  )
  window.history.replaceState(null, '', '/clinics')
  const user = userEvent.setup()
  render(<Directory />)
  const card = (await screen.findByRole('heading', { name: 'Тиш-Бала Тест' })).closest('article')!
  expect(within(card).getByText('🧸 Детская клиника')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: '🧸 Детские клиники' }))
  expect(screen.queryByRole('heading', { name: 'Взрослая Тест' })).toBeNull()
  expect(window.location.search).toContain('kidsClinic=1')
})

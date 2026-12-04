import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { server } from '../test/server'
import { doctorFromUrl } from './bookingPreset'
import { ClinicSite } from './ClinicSite'
import { Directory } from './Directory'
import { doctorPath } from './doctorPath'
import { DoctorSite, type DoctorPage } from './DoctorSite'
import type { ClinicPage, DirectoryClinic } from './web'

afterEach(() => {
  window.history.replaceState(null, '', '/')
  localStorage.clear()
})

const DOCTOR: DoctorPage = {
  id: 7, fullName: 'Бермет Касымова', about: 'Лечу бережно', specialty: 'Ортодонт', experienceYears: 14, languages: ['ru', 'ky'],
  education: 'КГМА, 2011\nКурс по брекетам, 2019', services: [{ name: 'Консультация ортодонта', durationMinutes: 30, priceSom: 800 }],
  rating: { average: 4.9, count: 12 }, reviews: [{ author: 'Айгуль Т.', rating: 5, text: 'Спасибо!', visitedOn: '2026-11-20', doctorName: 'Бермет Касымова' }],
  clinicName: 'Улыбка', clinicUrl: '/c/abc123', address: 'Киевская 95', city: 'Бишкек', bookingUrl: '/c/abc123?doctor=7#book',
  clinicListed: true, pageUrl: '/c/abc123/d/7',
}

test('адрес врача и врач из ссылки записи', () => {
  expect(doctorPath('/c/abc123/d/7')).toEqual({ code: 'abc123', id: 7 })
  expect(doctorPath('/c/abc123')).toEqual({ code: null, id: null })
  expect(doctorFromUrl('?doctor=7')).toBe(7)
  expect(doctorFromUrl('?doctor=x')).toBeNull()
})

test('страница врача: специализация, опыт, языки, образование, услуги, рейтинг, отзывы и «Записаться к врачу»', async () => {
  window.history.replaceState(null, '', '/c/abc123/d/7')
  let asked = ''
  server.use(http.get('*/web/doctor', ({ request }) => {
    asked = new URL(request.url).search
    return HttpResponse.json(DOCTOR)
  }))
  const user = userEvent.setup()
  render(<DoctorSite />)
  expect(await screen.findByRole('heading', { level: 1, name: 'Бермет Касымова' })).toBeInTheDocument()
  expect(asked).toBe('?code=abc123&id=7')
  expect(screen.getByText('Ортодонт')).toBeInTheDocument()
  expect(screen.getByText('Опыт 14 лет')).toBeInTheDocument()
  expect(screen.getByText('кыргызский')).toBeInTheDocument()
  expect(screen.getByText('Курс по брекетам, 2019')).toBeInTheDocument()
  expect(screen.getByText(/от 800 сом/)).toBeInTheDocument()
  expect(screen.getAllByText('4,9')[0]).toBeInTheDocument()
  expect(within(screen.getByRole('region', { name: 'Отзывы пациентов' })).getByText('Спасибо!')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /Записаться к врачу/ })).toHaveAttribute('href', '/c/abc123?doctor=7#book')
  expect(document.title).toBe('Бермет Касымова — Ортодонт в «Улыбка» | Tish')
  await user.click(screen.getByRole('button', { name: 'Кыргызча' }))
  expect(screen.getByRole('link', { name: /Дарыгерге жазылуу/ })).toBeInTheDocument()
})

test('врача нет (скрыт или чужая клиника) — «не найден» и ссылки на клинику и каталог', async () => {
  window.history.replaceState(null, '', '/c/abc123/d/99')
  server.use(http.get('*/web/doctor', () => new HttpResponse(null, { status: 404 })))
  render(<DoctorSite />)
  expect(await screen.findByText(/Врач не найден/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Все врачи клиники' })).toHaveAttribute('href', '/c/abc123')
})

test('страница клиники: врач — ссылкой на профиль, со специализацией и опытом', async () => {
  window.history.replaceState(null, '', '/c/abc123')
  server.use(http.get('*/web/clinic', () => HttpResponse.json({
    name: 'Улыбка', settingUp: false, services: [],
    doctors: [{ fullName: 'Бермет Касымова', id: 7, pageUrl: '/c/abc123/d/7', specialty: 'Ортодонт', experienceYears: 14, languages: ['ky'] }],
  } satisfies ClinicPage)))
  render(<ClinicSite />)
  const link = await screen.findByRole('link', { name: 'Бермет Касымова' })
  expect(link).toHaveAttribute('href', '/c/abc123/d/7')
  expect(link.closest('article')).toHaveTextContent('Ортодонт')
  expect(link.closest('article')).toHaveTextContent('14 лет опыта')
  expect(screen.getByRole('link', { name: /Профиль врача/ })).toHaveAttribute('href', '/c/abc123/d/7')
})

test('каталог: чип «Кыргызча» — когда хоть один врач принимает на кыргызском; фильтрует клиники', async () => {
  const clinic = (name: string, ky: boolean): DirectoryClinic => ({
    name, pageUrl: `/c/${name}`, doctors: [{ fullName: `Врач ${name}`, pageUrl: `/c/${name}/d/1`, languages: ky ? ['ru', 'ky'] : ['ru'] }],
  })
  server.use(
    http.get('*/web/clinics', () => HttpResponse.json([clinic('Улыбка', true), clinic('Дент', false)])),
    http.get('*/web/prices', () => HttpResponse.json([])),
    http.get('*/web/free-today', () => HttpResponse.json({ slots: [] })),
  )
  window.history.replaceState(null, '', '/clinics')
  const user = userEvent.setup()
  render(<Directory />)
  await screen.findByRole('heading', { name: 'Дент' })
  expect(screen.getByRole('link', { name: /^Врач Улыбка/ })).toHaveAttribute('href', '/c/Улыбка/d/1')
  await user.click(screen.getByRole('button', { name: '🗣 Кыргызча' }))
  expect(screen.queryByRole('heading', { name: 'Дент' })).toBeNull()
  expect(screen.getByRole('heading', { name: 'Улыбка' })).toBeInTheDocument()
  expect(window.location.search).toContain('ky=1')
})

test('каталог: языки приёма — чип «🗣 English», у врача — «🗣 русский, английский»', async () => {
  server.use(
    http.get('*/web/clinics', () => HttpResponse.json([
      { name: 'Улыбка', pageUrl: '/c/a', doctors: [{ fullName: 'Врач А', pageUrl: '/c/a/d/1', languages: ['ru', 'en'] }] },
      { name: 'Дент', pageUrl: '/c/b', doctors: [{ fullName: 'Врач Б', pageUrl: '/c/b/d/1', languages: ['ru'] }] },
    ] satisfies DirectoryClinic[])),
    http.get('*/web/prices', () => HttpResponse.json([])),
    http.get('*/web/free-today', () => HttpResponse.json({ slots: [] })),
  )
  window.history.replaceState(null, '', '/clinics')
  const user = userEvent.setup()
  render(<Directory />)
  await screen.findByRole('heading', { name: 'Дент' })
  expect(screen.getByText('🗣 русский, английский')).toBeInTheDocument()
  // Кыргызского нет ни у кого — и чипа нет
  expect(screen.queryByRole('button', { name: '🗣 Кыргызча' })).toBeNull()
  await user.click(screen.getByRole('button', { name: '🗣 English' }))
  expect(screen.queryByRole('heading', { name: 'Дент' })).toBeNull()
  expect(window.location.search).toContain('en=1')
})

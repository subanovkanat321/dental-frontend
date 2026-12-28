import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../../api/client'
import { renderApp } from '../../test/fixtures'
import { inTelegram, openAt, patientMe, patientServer, patientSmile } from '../../test/patient'
import { server } from '../../test/server'

/** «Клиники и врачи»: где лечился, как связаться, запись в другую клинику; визиты с прежнего Telegram. */
beforeEach(() => openAt('/me#/clinics'))
afterEach(() => { vi.restoreAllMocks(); openAt('/'); delete window.Telegram })

const cardOf = (name: string) => screen.getByRole('heading', { level: 2, name }).closest('article')!

test('где лечился: выбранная клиника отмечена, у другой — свои контакты; онлайн не записывает — «Записаться» нет', async () => {
  const smile = patientSmile()
  smile.clinics![1] = { ...smile.clinics![1]!, phones: ['996700333444'], whatsappPhone: '996700333444' }
  patientServer({ me: patientMe({ patientLogin: true }), smile })
  renderApp()
  await screen.findByRole('list', { name: 'Мои клиники' })
  const mine = cardOf('Стоматология «Тест»')
  expect(mine).toHaveTextContent('Бишкек, Чуй 1')
  expect(within(mine).getByText('Выбрана')).toBeInTheDocument()
  expect(within(mine).getByRole('link', { name: 'Позвонить +996 555 123 456' })).toHaveAttribute('href', 'tel:+996555123456')
  expect(within(mine).getByRole('button', { name: 'Записаться: Стоматология «Тест»' })).toBeInTheDocument()
  const other = cardOf('Улыбка Б')
  expect(within(other).queryByText('Выбрана')).not.toBeInTheDocument()
  expect(within(other).getByRole('link', { name: 'WhatsApp' }).getAttribute('href')).toContain('996700333444')
  expect(within(other).queryByRole('button', { name: /Записаться/ })).not.toBeInTheDocument()
})

test('«Записаться» в другую клинику: сначала она выбирается на сервере, потом запись', async () => {
  const smile = patientSmile()
  smile.clinics![1]!.canBook = true
  let chosen: number | null = null
  patientServer({ smile, me: () => patientMe({ patientLogin: true, ...(chosen === 2 ? { clinic: { ...patientMe().clinic!, brandName: 'Улыбка Б' } } : {}) }) })
  server.use(
    http.get('*/api/patient/free-days', () => HttpResponse.json([])),
    http.put('*/api/patient/clinic', async ({ request }) => {
      chosen = ((await request.json()) as Schemas['PatientBookingControllerClinicChoice']).clinicId ?? null
      return new HttpResponse(null, { status: 204 })
    }),
  )
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Записаться: Улыбка Б' }))
  expect(await screen.findByRole('heading', { name: 'Запись к стоматологу' })).toBeInTheDocument()
  expect(chosen).toBe(2)
  await waitFor(() => expect(screen.getAllByText('Улыбка Б').length).toBeGreaterThan(0))
})

test('«Найти врача» — поиск внутри приложения, а не каталог в браузере', async () => {
  inTelegram()
  const opened = vi.spyOn(window, 'open').mockImplementation(() => null)
  patientServer({ smile: { reminders: false, clinics: [], checkups: [] } })
  server.use(http.get('*/api/patient/clinics', () => HttpResponse.json([])), http.get('*/web/clinics', () => HttpResponse.json([])))
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /^Найти врача/ }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Найти стоматолога' })).toBeInTheDocument()
  expect(opened).not.toHaveBeenCalled()
})

test('истории нет, а карточка осталась на прежнем Telegram: «Подтянуть мои визиты» переносит её', async () => {
  inTelegram()
  openAt('/#/visits/past')
  const calls: string[] = []
  patientServer({ smile: { reminders: false, clinics: [], checkups: [] } })
  server.use(http.post('*/api/patient/link-by-phone', () => {
    calls.push('link')
    return HttpResponse.json({ linked: 1, phoneKnown: true })
  }))
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Подтянуть мои визиты' }))
  expect(await screen.findByText('Нашли ваши визиты — они уже здесь.')).toBeInTheDocument()
  expect(calls).toEqual(['link'])
})

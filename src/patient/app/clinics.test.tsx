import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../../api/client'
import { renderApp } from '../../test/fixtures'
import { deafTelegram, inTelegram, openAt, patientMe, patientServer, patientSmile } from '../../test/patient'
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

test('у клиники есть филиал — запись начинается с «В какой филиал записаться?»', async () => {
  let chosen: number | undefined
  const own = patientMe({ patientLogin: true }).clinic!
  patientServer({ me: () => patientMe({ patientLogin: true, ...(chosen === 2
    ? { clinic: { ...own, name: 'Улыбка — Джал', brandName: 'Улыбка — Джал', address: 'Токомбаева 1' }, branches: [{ id: 1, name: 'Стоматология «Тест»', code: 'aaa' }] }
    : { branches: [{ id: 2, name: 'Улыбка — Джал', code: 'bbb', address: 'Токомбаева 1', city: 'Ош' }] }) }) })
  server.use(
    http.get('*/api/patient/free-days', () => HttpResponse.json([])),
    http.put('*/api/patient/clinic', async ({ request }) => {
      chosen = ((await request.json()) as Schemas['PatientBookingControllerClinicChoice']).clinicId
      return new HttpResponse(null, { status: 204 })
    }),
  )
  openAt('/me#/book')
  renderApp()
  const branches = await screen.findByRole('group', { name: 'В какой филиал записаться?' })
  expect(within(branches).getByRole('radio', { name: /Стоматология «Тест»/ })).toBeChecked()
  // Филиалы бывают в разных городах — город стоит перед адресом
  expect(within(branches).getByRole('radio', { name: /Улыбка — Джал/ })).toHaveAccessibleName(expect.stringContaining('Ош, Токомбаева 1'))
  await userEvent.click(within(branches).getByRole('radio', { name: /Улыбка — Джал/ }))
  await waitFor(() => expect(screen.getByRole('radio', { name: /Улыбка — Джал/ })).toBeChecked())
  expect(chosen).toBe(2)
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

test('номера ещё нет: «Поделиться номером» — здесь же, а визиты находятся сами', async () => {
  const requestContact = vi.fn((shared: (ok: boolean) => void) => shared(true))
  inTelegram({ requestContact })
  openAt('/#/visits/past')
  let phoneKnown = false
  patientServer({ smile: { reminders: false, clinics: [], checkups: [] } })
  server.use(http.post('*/api/patient/link-by-phone', () => HttpResponse.json({ linked: phoneKnown ? 2 : 0, phoneKnown })))
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Подтянуть мои визиты' }))
  expect(await screen.findByText('Нужен ваш номер — по нему и найдём визиты.')).toBeInTheDocument()
  phoneKnown = true
  await userEvent.click(screen.getByRole('button', { name: 'Поделиться номером' }))
  expect(await screen.findByText('Нашли ваши визиты — они уже здесь.')).toBeInTheDocument()
  expect(requestContact).toHaveBeenCalledTimes(1)
})

test('Telegram не слышит страницу: номером делимся в чате с ботом, а не командой, которая пропадёт', async () => {
  const requestContact = vi.fn()
  const answer = deafTelegram({ requestContact })
  openAt('/#/visits/past')
  const open = vi.spyOn(window, 'open').mockReturnValue(null)
  patientServer({ smile: { reminders: false, clinics: [], checkups: [] } })
  server.use(
    http.get('*/web/config', () => HttpResponse.json({ botUsername: 'tish_test_bot' })),
    http.post('*/api/patient/link-by-phone', () => HttpResponse.json({ linked: 0, phoneKnown: false })),
  )
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: 'Подтянуть мои визиты' }))
  await userEvent.click(await screen.findByRole('button', { name: 'Поделиться номером' }))
  expect(open).toHaveBeenCalledWith('https://t.me/tish_test_bot?start=pphone', '_blank', 'noopener')
  expect(requestContact).not.toHaveBeenCalled()
  answer()
})

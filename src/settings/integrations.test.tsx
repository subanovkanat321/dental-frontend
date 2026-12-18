import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'

/**
 * «Настройки → Интеграции» (2026-12-12): «Подключено N из M» по уже существующим ответам, строка — переход на прежний экран,
 * роль видит только свои пункты. Instagram, сайт и карты — «Настроить ›» без статуса и не в счёте. Данные вымышленные.
 */

type Me = Schemas['BookingViewsMe']
type Overview = Schemas['CalendarFeedControllerOverview']

afterEach(() => { window.location.hash = '' })

function backend(who: Me, o: { telegram?: boolean; calendar?: boolean; clinicCalendar?: boolean; mine?: Partial<Schemas['WhatsAppAdminMyLineView']> } = {}) {
  // Как сервер: своя лента — у кого кресло, лента клиники — руководителю и регистратуре
  const overview: Overview = {
    own: who.doctorId != null ? { enabled: o.calendar ?? false, showPatientNames: false } : undefined,
    clinic: who.admin || who.reception ? { enabled: o.clinicCalendar ?? false, showPatientNames: false } : undefined,
  }
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(who)),
    http.get('*/api/me/telegram', () => HttpResponse.json({ telegram: o.telegram ?? true, available: true } satisfies Schemas['TelegramChangeControllerMyTelegram'])),
    http.get('*/api/calendar-feed/overview', () => HttpResponse.json(overview)),
  )
  if (o.mine) {
    server.use(http.get('*/api/clinic/whatsapp/mine', () => HttpResponse.json({ mode: 'DOCTORS', available: true, connected: true, working: true,
      coexistence: false, tokenInvalid: false, approved: 3, pending: 0, rejected: 0, total: 3, clinicNumber: false, ...o.mine } satisfies Schemas['WhatsAppAdminMyLineView'])))
  }
}

const list = async () => screen.findByRole('region', { name: 'Интеграции' })
const row = (box: HTMLElement, name: RegExp) => within(box).getByRole('link', { name })

test('руководитель-врач: «Подключено 2 из 4» — Telegram и календарь да, WhatsApp и банк нет; Instagram, сайт и карты — «Настроить» вне счёта', async () => {
  backend(me, { telegram: true, calendar: true })
  window.location.hash = '/settings/integrations'
  renderApp()
  const box = await list()
  expect(await within(box).findByRole('heading', { name: 'Подключено 2 из 4' })).toBeInTheDocument()
  expect(row(box, /^Telegram/)).toHaveTextContent('Подключено')
  expect(row(box, /^Календарь \(Google, Apple\)/)).toHaveTextContent('Подключено')
  expect(row(box, /^WhatsApp/)).toHaveTextContent('Подключить')
  expect(row(box, /^WhatsApp/)).toHaveAttribute('href', '#/settings/integrations/whatsapp')
  for (const name of [/^Instagram/, /^Виджет на сайт/, /^2ГИС и Google Карты/]) expect(row(box, name)).toHaveTextContent('Настроить')
  expect(row(box, /^Telegram/)).toHaveAttribute('href', '#/me/profile')
  expect(row(box, /^Банк: оплата по QR/)).toHaveTextContent('Подключить')
  expect(row(box, /^Банк: оплата по QR/)).toHaveAttribute('href', '#/settings/integrations/bank')
})

test('строка ведёт на прежний экран: WhatsApp — вкладка «Интеграций», календарь — «Я → Календарь в телефоне»', async () => {
  backend(me, { calendar: false })
  window.location.hash = '/settings/integrations'
  const user = userEvent.setup()
  renderApp()
  const box = await list()
  expect(await within(box).findByRole('heading', { name: 'Подключено 1 из 4' })).toBeInTheDocument()
  await user.click(row(box, /^WhatsApp/))
  expect(await screen.findByRole('region', { name: 'Не подключён' })).toBeInTheDocument()
  expect(window.location.hash).toBe('#/settings/integrations/whatsapp')

  window.location.hash = '/settings/integrations'
  const again = await list()
  await user.click(row(again, /^Календарь \(Google, Apple\)/))
  await waitFor(() => expect(window.location.hash).toBe('#/me/calendar'))
  expect(await screen.findByRole('heading', { name: 'Календарь в телефоне' })).toBeInTheDocument()
})

test('ассистент видит только свой Telegram: без WhatsApp клиники, календаря, Instagram, сайта и карт', async () => {
  const assistant: Me = { ...me, admin: false, doctor: true, doctorId: undefined, assistantOf: [1] }
  backend(assistant, { telegram: false })
  window.location.hash = '/settings/integrations'
  renderApp()
  const box = await list()
  expect(await within(box).findByRole('heading', { name: 'Подключено 0 из 1' })).toBeInTheDocument()
  expect(within(box).getAllByRole('link')).toHaveLength(1)
  expect(row(box, /^Telegram/)).toHaveTextContent('Подключить')
})

test('руководитель без своего кресла видит календарь клиники: «Подключено ✓», когда лента клиники включена', async () => {
  const boss: Me = { ...me, doctorId: undefined }
  backend(boss, { clinicCalendar: true })
  window.location.hash = '/settings/integrations'
  renderApp()
  const box = await list()
  const calendar = await within(box).findByRole('link', { name: /^Календарь \(Google, Apple\)/ })
  await waitFor(() => expect(calendar).toHaveTextContent('Подключено'))
  expect(calendar).toHaveTextContent('Приёмы всех врачей клиники')
  expect(calendar).toHaveAttribute('href', '#/me/calendar')
})

test('регистратура без кресла: календарь клиники ещё не включён — «Подключить ›»', async () => {
  const desk: Me = { ...me, admin: false, reception: true, doctorId: undefined }
  backend(desk)
  window.location.hash = '/settings/integrations'
  renderApp()
  const box = await list()
  const calendar = await within(box).findByRole('link', { name: /^Календарь \(Google, Apple\)/ })
  await waitFor(() => expect(calendar).toHaveTextContent('Подключить'))
})

test('врач без прав руководителя: «Мой WhatsApp» (свой номер у каждого врача) вместо WhatsApp клиники', async () => {
  const doctor: Me = { ...me, admin: false }
  backend(doctor, { calendar: false, mine: {} })
  window.location.hash = '/settings/integrations'
  renderApp()
  const box = await list()
  expect(await within(box).findByRole('heading', { name: 'Подключено 2 из 3' })).toBeInTheDocument()
  expect(row(box, /^Мой WhatsApp/)).toHaveTextContent('Подключено')
  expect(within(box).queryByRole('link', { name: /^WhatsApp/ })).not.toBeInTheDocument()
})

test('старые адреса WhatsApp, Instagram, сайта и карт ведут во вкладки «Интеграций»', async () => {
  backend(me)
  window.location.hash = '/settings/messages/whatsapp'
  renderApp()
  expect(await screen.findByRole('region', { name: 'Не подключён' })).toBeInTheDocument()
  expect(window.location.hash).toBe('#/settings/integrations/whatsapp')
  const tabs = screen.getByRole('tablist', { name: 'Интеграции' })
  expect(within(tabs).getByRole('tab', { selected: true })).toHaveTextContent('WhatsApp')
  expect(within(screen.queryByRole('tablist', { name: 'Сообщения пациентам' }) ?? document.createElement('div')).queryByRole('tab', { name: 'WhatsApp' })).toBeNull()
})

import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { kindText, markText, statusText, templateStatusText } from '../lib/whatsapp'
import { me, openItem, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'

type View = Schemas['WhatsAppAdminClinicView']

const connected: View = {
  available: true, connected: true, displayPhone: '+996 555 900 900', confirmation: true, reminder: true, soon: true,
  templates: [
    { name: 'appointment_confirmation', kind: 'CONFIRMATION', lang: 'ru', status: 'APPROVED' },
    { name: 'appointment_reminder', kind: 'REMINDER', lang: 'ru', status: 'APPROVED' },
    { name: 'appointment_reminder', kind: 'REMINDER', lang: 'ky_KG', status: 'REJECTED', reason: 'INVALID_FORMAT' },
    { name: 'appointment_soon', kind: 'SOON', lang: 'ru', status: 'PENDING' },
  ],
  recent: [
    { id: 3, createdAt: '2026-11-24T12:00:00Z', kind: 'REMINDER', status: 'READ', appointmentId: 10 },
    { id: 2, createdAt: '2026-11-24T11:00:00Z', kind: 'CONFIRMATION', status: 'FAILED', errorCode: 131026, appointmentId: 11 },
  ],
}

function backend(view: View) {
  const puts: unknown[] = []
  let submits = 0
  let state = view
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/clinic/whatsapp', () => HttpResponse.json(state)),
    http.put('*/api/clinic/whatsapp', async ({ request }) => {
      const body = (await request.json()) as Schemas['WhatsAppControllerKinds']
      puts.push(body)
      state = { ...state, confirmation: body.confirmation ?? true, reminder: body.reminder ?? true, soon: body.soon ?? true,
        auto: (body.auto ?? state.auto) as View['auto'] }
      return HttpResponse.json(state)
    }),
    http.post('*/api/clinic/whatsapp/templates', () => {
      submits++
      return HttpResponse.json(state)
    }),
  )
  return { puts, submits: () => submits }
}

afterEach(() => { window.location.hash = '' })

test('«Отправлять само»: этап 3 — галочки видов, рекламные помечены, сохраняется список auto', async () => {
  const { puts } = backend({ ...connected, auto: ['DEBT'] })
  renderApp()
  openItem('whatsapp')
  const box = await screen.findByRole('region', { name: 'Отправлять само' })
  expect(within(box).getByRole('checkbox', { name: /Напоминание о долге/ })).toBeChecked()
  const groups = within(box).getByRole('checkbox', { name: /Сообщения группам/ })
  expect(groups).not.toBeChecked()
  expect(groups.closest('label')).toHaveTextContent('реклама')
  expect(box).toHaveTextContent('«Стоп»')
  await userEvent.click(groups)
  await waitForSlow(() => expect(puts).toEqual([{ confirmation: true, reminder: true, soon: true, auto: ['DEBT', 'GROUP'] }]))
  await waitForSlow(() => expect(within(box).getByRole('checkbox', { name: /Сообщения группам/ })).toBeChecked())
  expect(statusText('HELD')).toBe('ждёт «Показать»')
  expect(kindText('DOCUMENTS')).toBe('Документы после приёма')
})

test('«Настройки → Сообщения пациентам → WhatsApp» не подключён: что это и «Подключение — через владельца Tish»', async () => {
  backend({ available: false, connected: false, confirmation: true, reminder: true, soon: true, templates: [], recent: [] })
  renderApp()
  openItem('whatsapp')
  const box = await screen.findByRole('region', { name: 'Не подключён' })
  expect(box).toHaveTextContent('Подключение — через владельца Tish')
  expect(box).toHaveTextContent('«Приду / Перенести / Отменить»')
  expect(screen.queryByRole('region', { name: 'Что отправлять' })).not.toBeInTheDocument()
})

test('«Настройки → Сообщения пациентам → WhatsApp» подключён: номер, галочки, статусы шаблонов, последние сообщения без имён и номеров', async () => {
  const { puts, submits } = backend(connected)
  renderApp()
  openItem('whatsapp')
  expect(await screen.findByRole('region', { name: 'Подключение' })).toHaveTextContent('+996 555 900 900')

  const kinds = screen.getByRole('region', { name: 'Что отправлять' })
  const soon = within(kinds).getByRole('checkbox', { name: /За 2 часа/ })
  expect(soon).toBeChecked()
  await userEvent.click(soon)
  await waitForSlow(() => expect(puts).toEqual([{ confirmation: true, reminder: true, soon: false }]))
  await waitForSlow(() => expect(within(kinds).getByRole('checkbox', { name: /За 2 часа/ })).not.toBeChecked())

  const templates = screen.getByRole('region', { name: 'Шаблоны' })
  const reminderRow = within(templates).getByRole('row', { name: /Напоминание накануне/ })
  expect(reminderRow).toHaveTextContent('утверждён')
  expect(reminderRow).toHaveTextContent('отклонён')
  expect(within(templates).getByRole('row', { name: /За 2 часа/ })).toHaveTextContent('на проверке')
  await userEvent.click(within(templates).getByRole('button', { name: 'Отправить шаблоны на проверку' }))
  await waitForSlow(() => expect(submits()).toBe(1))

  const recent = screen.getByRole('region', { name: 'Последние сообщения' })
  expect(recent).toHaveTextContent('прочитано')
  expect(recent).toHaveTextContent('не доставлено · код 131026')
  expect(recent).not.toHaveTextContent('996')
})

test('подписи статусов WhatsApp', () => {
  expect(markText({ kind: 'REMINDER', status: 'DELIVERED' })).toBe('📲 WhatsApp: доставлено')
  expect(markText({ kind: 'SOON', status: 'READ' })).toBe('📲 WhatsApp: прочитано')
  expect(markText({ kind: 'REMINDER', status: 'FAILED' })).toBe('📲 WhatsApp: не доставлено')
  expect(markText(undefined)).toBeNull()
  expect(statusText('QUEUED')).toBe('отправляется')
  expect(kindText('CONFIRMATION')).toBe('Вы записаны')
  expect(templateStatusText(undefined)).toBe('не отправлен')
})

test('«Запись через WhatsApp»: готовая ссылка wa.me с «Записаться» — скопировать и QR; не подключён — блока нет', async () => {
  const link = 'https://wa.me/996555900900?text=%D0%97%D0%B0%D0%BF%D0%B8%D1%81%D0%B0%D1%82%D1%8C%D1%81%D1%8F'
  backend({ ...connected, bookingLink: link })
  const user = userEvent.setup()
  renderApp()
  openItem('whatsapp')
  const box = await screen.findByRole('region', { name: 'Запись через WhatsApp' })
  expect(within(box).getByRole('link', { name: 'wa.me/996555900900?text=Записаться' })).toHaveAttribute('href', link)
  expect(box).toHaveTextContent('Чат WhatsApp')
  await user.click(within(box).getByRole('button', { name: 'Скопировать' }))
  expect(await navigator.clipboard.readText()).toBe(link)
  expect(await within(box).findByText('Ссылка скопирована')).toBeInTheDocument()
  expect(await within(box).findByRole('img', { name: 'QR-код записи через WhatsApp' })).toHaveAttribute('data-link', link)
  expect(within(box).getByRole('button', { name: 'Скачать QR' })).toBeInTheDocument()
})

test('«Запись через WhatsApp» не показывается без ссылки (WhatsApp не подключён или выключен)', async () => {
  backend(connected)
  renderApp()
  openItem('whatsapp')
  await screen.findByRole('region', { name: 'Что отправлять' })
  expect(screen.queryByRole('region', { name: 'Запись через WhatsApp' })).not.toBeInTheDocument()
})

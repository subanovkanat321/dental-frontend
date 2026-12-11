import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { appointment, contactMenu, me, pickContact, pickStatus, renderApp, statusMenu } from '../test/fixtures'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'
import { todayIn } from '../lib/time'

type Appointment = Schemas['AppointmentView']

function backend(start: Appointment) {
  let a = { ...start }
  const calls: string[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/appointments', ({ request }) => HttpResponse.json(new URL(request.url).searchParams.get('doctorId') === '1' ? [a] : [])),
    http.post('*/api/appointments/:id/remind-telegram', () => {
      calls.push('telegram')
      a = { ...a, reminderOpenedAt: new Date().toISOString(), version: a.version + 1 }
      return HttpResponse.json(a)
    }),
    http.post('*/api/appointments/:id/reminder-opened', () => {
      calls.push('opened')
      a = { ...a, reminderOpenedAt: new Date().toISOString() }
      return new HttpResponse(null, { status: 204 })
    }),
    http.post('*/api/appointments/:id/reply', async ({ request }) => {
      const body = (await request.json()) as { reply: Appointment['reply']; version: number }
      calls.push(`reply:${body.reply}:v${body.version}`)
      a = { ...a, reply: body.reply, version: a.version + 1 }
      return HttpResponse.json(a)
    }),
  )
  return calls
}

test('напомнить в Telegram (пациент записан через бота) — сервер шлёт, «Уже напоминали»', async () => {
  const calls = backend(appointment(10, 1, '23:30', 'Бакыт М.', { patient: { id: 10, fullName: 'Бакыт М.', phone: '996555123456', telegram: true } }))
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Бакыт М\./ }))
  const panel = screen.getByRole('complementary', { name: 'Карточка приёма' })
  await pickContact(panel, 'Напомнить о приёме в Telegram')
  expect(await within(panel).findByText(/^Напоминание отправлено/)).toBeInTheDocument()
  expect(calls).toEqual(['telegram'])
})

test('напомнить в WhatsApp — текст с подписью клиники; ответ «Подтвердил» — в списке статуса, «Записан» — снять', async () => {
  const calls = backend(appointment(10, 1, '23:30', 'Бакыт М.'))
  const opened: string[] = []
  vi.spyOn(window, 'open').mockImplementation((url) => { opened.push(String(url)); return null })
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Бакыт М\./ }))
  const panel = screen.getByRole('complementary', { name: 'Карточка приёма' })
  await pickContact(panel, 'Напомнить о приёме в WhatsApp')
  expect(decodeURIComponent(opened[0]!)).toContain('Ответьте цифрой:\n1 — приду\n2 — перенести')
  expect(decodeURIComponent(opened[0]!)).toContain('Стоматология «Тест»')

  // Отдельного ряда «Подтвердил / Перенос / Нет ответа» нет — ответ в списке статуса
  expect(within(panel).queryByRole('group', { name: 'Ответ пациента' })).not.toBeInTheDocument()
  await pickStatus(panel, 'Подтвердил')
  await waitForSlow(() => expect(statusMenu(panel)).toHaveAccessibleName('Статус: Подтвердил'))
  await pickStatus(panel, 'Записан')
  await waitForSlow(() => expect(calls).toEqual(['opened', 'reply:CONFIRMED:v0', 'reply:NONE:v1']))
  vi.restoreAllMocks()
})

test('«Просит перенести» в списке статуса — пилюля «🔁 Просит перенести», сразу «Перенести сейчас?» — форма переноса', async () => {
  const calls = backend(appointment(10, 1, '23:30', 'Бакыт М.'))
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Бакыт М\./ }))
  const panel = screen.getByRole('complementary', { name: 'Карточка приёма' })
  await pickStatus(panel, 'Просит перенести')
  await waitForSlow(() => expect(statusMenu(panel)).toHaveAccessibleName('Статус: Просит перенести'))
  expect(statusMenu(panel)).toHaveTextContent('🔁')
  await waitForSlow(() => expect(confirm).toHaveBeenCalledWith('Пациент просит перенести. Перенести сейчас?'))
  await waitForSlow(() => expect(panel.querySelector('.appt-move')).not.toBeNull())
  expect(calls).toEqual(['reply:RESCHEDULE:v0'])
  vi.restoreAllMocks()
})

test('«Нет ответа» в списке статуса — переноса не предлагает', async () => {
  const calls = backend(appointment(10, 1, '23:30', 'Бакыт М.'))
  const confirm = vi.spyOn(window, 'confirm')
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Бакыт М\./ }))
  const panel = screen.getByRole('complementary', { name: 'Карточка приёма' })
  await pickStatus(panel, 'Нет ответа')
  await waitForSlow(() => expect(statusMenu(panel)).toHaveAccessibleName('Статус: Нет ответа'))
  expect(calls).toEqual(['reply:NO_ANSWER:v0'])
  expect(confirm).not.toHaveBeenCalled()
  expect(panel.querySelector('.appt-move')).toBeNull()
  vi.restoreAllMocks()
})

test('уже напоминали — «Уже напоминали: сегодня в 10:15», повтор после вопроса и другим текстом', async () => {
  const calls = backend(appointment(10, 1, '23:30', 'Бакыт М.', { reminderOpenedAt: `${todayIn()}T04:15:00Z` }))
  const opened: string[] = []
  vi.spyOn(window, 'open').mockImplementation((url) => { opened.push(String(url)); return null })
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Бакыт М\./ }))
  const panel = screen.getByRole('complementary', { name: 'Карточка приёма' })
  // Когда напоминали — мелко под пунктом «Связаться»
  await userEvent.click(contactMenu(panel)!)
  const wa = screen.getByRole('menuitem', { name: /^Напомнить о приёме в WhatsApp/ })
  expect(wa).toHaveTextContent('уже напоминали сегодня в 10:15')
  await waitForSlow(() => expect(screen.getByRole('menuitem', { name: /^Напомнить о приёме в WhatsApp/ })).toBeEnabled())
  await userEvent.click(screen.getByRole('menuitem', { name: /^Напомнить о приёме в WhatsApp/ }))
  await waitForSlow(() => expect(confirm).toHaveBeenCalledTimes(1))
  expect(confirm.mock.calls[0]![0]).toBe('Уже напоминали в 10:15. Отправить ещё раз?')
  expect(opened).toEqual([])

  await pickContact(panel, 'Напомнить о приёме в WhatsApp')
  await waitForSlow(() => expect(opened).toHaveLength(1))
  const text = decodeURIComponent(opened[0]!)
  expect(text).toContain('Ещё раз напоминаем о приёме у стоматолога 🦷\n\n🗓 Сегодня, 23:30\n👨‍⚕️ Врач: ')
  expect(text).toContain('Ответьте цифрой:\n1 — приду\n2 — перенести')
  await waitForSlow(() => expect(calls).toEqual(['opened']))
  vi.restoreAllMocks()
})

test('пациент уже ответил «Приду» — «Всё равно напомнить?»; нет — ничего не уходит', async () => {
  const calls = backend(appointment(10, 1, '23:30', 'Бакыт М.', { reply: 'CONFIRMED',
    patient: { id: 10, fullName: 'Бакыт М.', phone: '996555123456', telegram: true } }))
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Бакыт М\./ }))
  const panel = screen.getByRole('complementary', { name: 'Карточка приёма' })
  await pickContact(panel, 'Напомнить о приёме в Telegram')
  await waitForSlow(() => expect(confirm).toHaveBeenCalledTimes(1))
  expect(confirm.mock.calls[0]![0]).toBe('Пациент уже ответил „Приду“. Всё равно напомнить?')
  expect(calls).toEqual([])
  await pickContact(panel, 'Напомнить о приёме в Telegram')
  await waitForSlow(() => expect(calls).toEqual(['telegram']))
  vi.restoreAllMocks()
})

test('заметка о приёме у прошедшего приёма — сохранить', async () => {
  backend(appointment(10, 1, '00:00', 'Бакыт М.', { status: 'DONE', paidSom: 1000, paymentMethod: 'CASH' }))
  let saved: unknown
  server.use(
    http.get('*/api/appointments/10/note', () => HttpResponse.json({ note: '' })),
    http.put('*/api/appointments/10/note', async ({ request }) => {
      const body = (await request.json()) as { note: string }
      saved = body
      return HttpResponse.json(body)
    }),
  )
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Бакыт М\./ }))
  const panel = screen.getByRole('complementary', { name: 'Карточка приёма' })
  await userEvent.click(await within(panel).findByRole('button', { name: 'или заполнить вручную' }))
  await userEvent.type(await within(panel).findByRole('textbox', { name: /Заметка о приёме/ }), 'Пломба 36, контроль через полгода')
  await userEvent.click(within(panel).getByRole('button', { name: 'Сохранить заметку' }))
  expect(await within(panel).findByText('Сохранено')).toBeInTheDocument()
  expect(saved).toEqual({ note: 'Пломба 36, контроль через полгода' })
})

test('карточка приёма: «Откуда узнал» не выбран — «⋯ → Откуда узнал о клинике», варианты сразу, врач отмечает прямо в приёме', async () => {
  backend(appointment(10, 1, '23:30', 'Бакыт М.'))
  let saved: Record<string, unknown> | null = null
  server.use(http.put('*/api/patients/:id', async ({ request }) => {
    saved = await request.json() as Record<string, unknown>
    return HttpResponse.json({ id: 10, fullName: 'Бакыт М.', phone: '996555123456', sourceId: saved.sourceId as number })
  }))
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Бакыт М\./ }))
  const panel = screen.getByRole('complementary', { name: 'Карточка приёма' })
  // Пустой строки на карточке нет (2026-12-11) — пункт в «⋯»
  expect(within(panel).queryByRole('group', { name: 'Откуда узнал о клинике' })).not.toBeInTheDocument()
  await userEvent.click(within(panel).getByRole('button', { name: 'Ещё действия' }))
  await userEvent.click(screen.getByRole('menuitem', { name: /^Откуда узнал о клинике/ }))
  const source = within(panel).getByRole('group', { name: 'Откуда узнал о клинике' })
  await userEvent.click(within(source).getByRole('button', { name: '📱 Instagram' }))
  await waitForSlow(() => expect(saved).toMatchObject({ fullName: 'Бакыт М.', sourceId: expect.any(Number) }))
})

test('телефон: «Связаться» → «Напомнить о приёме по SMS» — «Сообщения» с номером пациента, текстом напоминания и ссылкой на бота', async () => {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36')
  const calls = backend(appointment(10, 1, '23:30', 'Бакыт М.'))
  server.use(http.get('*/api/settings', () => HttpResponse.json({ clinicSignature: 'Стоматология «Тест»', botUrl: 'https://t.me/test_bot?start=c_test' })))
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Бакыт М\./ }))
  const panel = screen.getByRole('complementary', { name: 'Карточка приёма' })
  await userEvent.click(contactMenu(panel)!)
  const sms = await screen.findByRole('menuitem', { name: /^Напомнить о приёме по SMS/ })
  const href = sms.getAttribute('href')!
  expect(href.startsWith('sms:+996555123456?&body=')).toBe(true)
  expect(decodeURIComponent(href)).toContain('Здравствуйте, Бакыт М.!')
  expect(decodeURIComponent(href)).toContain('в Telegram: https://t.me/test_bot?start=c_test')
  sms.addEventListener('click', (e) => e.preventDefault())
  await userEvent.click(sms)
  await waitForSlow(() => expect(calls).toContain('opened'))
  vi.restoreAllMocks()
})

test('свой текст напоминания клиники — в WhatsApp: врач и услуга приёма, «Ответьте 1…», ссылка на бота', async () => {
  backend(appointment(10, 1, '23:30', 'Бакыт М.', { serviceName: 'Чистка' }))
  server.use(http.get('*/api/settings', () => HttpResponse.json({
    clinicSignature: 'Стоматология «Тест»', botUrl: 'https://t.me/test_bot?start=c_test', clinicName: 'Стоматология «Тест»',
    reminderTemplate: '{имя}, ждём вас {когда}: {врач}, {услуга}. {клиника}', reminderContact: 'CLINIC', doctorPhones: {},
  } satisfies Schemas['SettingsControllerSettings'])))
  const opened: string[] = []
  vi.spyOn(window, 'open').mockImplementation((url) => { opened.push(String(url)); return null })
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Бакыт М\./ }))
  const panel = screen.getByRole('complementary', { name: 'Карточка приёма' })
  await pickContact(panel, 'Напомнить о приёме в WhatsApp')
  const text = decodeURIComponent(opened[0]!)
  expect(text).toMatch(/Бакыт М\., ждём вас (сегодня|завтра) в 23:30: Айгерим Садыкова, Чистка\. Стоматология «Тест»\nОтветьте 1 — приду, 2 — перенести\./)
  // {клиника} в тексте — подпись второй раз не ставим
  expect(text.split('Стоматология «Тест»')).toHaveLength(2)
  expect(text).toContain('📲 Записываться самим и получать напоминания можно в Telegram: https://t.me/test_bot?start=c_test')
  vi.restoreAllMocks()
})

test('«Номер в напоминаниях» = врача: {телефон} в WhatsApp — номер врача приёма', async () => {
  backend(appointment(10, 1, '23:30', 'Бакыт М.'))
  server.use(http.get('*/api/settings', () => HttpResponse.json({
    clinicSignature: 'Стоматология «Тест»', clinicName: 'Стоматология «Тест»', clinicPhone: '+996 555 000 000',
    reminderTemplate: '{имя}, ждём вас {когда}. Телефон: {телефон}. {клиника}', reminderContact: 'DOCTOR',
    doctorPhones: { 1: '+996 700 123 456' },
  } satisfies Schemas['SettingsControllerSettings'])))
  const opened: string[] = []
  vi.spyOn(window, 'open').mockImplementation((url) => { opened.push(String(url)); return null })
  renderApp()
  await userEvent.click(await screen.findByRole('button', { name: /Бакыт М\./ }))
  await pickContact(screen.getByRole('complementary', { name: 'Карточка приёма' }), 'Напомнить о приёме в WhatsApp')
  expect(decodeURIComponent(opened[0]!)).toContain('Телефон: +996 700 123 456.')
  vi.restoreAllMocks()
})

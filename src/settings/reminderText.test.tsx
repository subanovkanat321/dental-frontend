import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { findSubs, me, openItem, renderApp } from '../test/fixtures'
import { server } from '../test/server'

type Settings = Schemas['SettingsControllerSettings']
type Templates = Schemas['ClinicControllerReminderRequest']

const SETTINGS: Settings = {
  clinicSignature: 'Стоматология «Тест»', botUrl: 'https://t.me/test_bot?start=c_test', clinicName: 'Стоматология «Тест»',
  clinicAddress: 'Бишкек, ул. Тестовая 1', clinicPhone: '+996 555 000 000', reminderContact: 'CLINIC', doctorPhones: {},
}

function backend(settings: Settings = SETTINGS, who: Schemas['BookingViewsMe'] = me) {
  const saved: Templates[] = []
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(who)),
    http.get('*/api/settings', () => HttpResponse.json(settings)),
    http.put('*/api/clinic/reminder-template', async ({ request }) => {
      const body = (await request.json()) as Templates
      saved.push(body)
      return HttpResponse.json({ ru: body.reminderTemplate, ky: body.reminderTemplateKy } satisfies Schemas['ClinicServiceReminderTemplates'])
    }),
  )
  return saved
}

afterEach(() => { window.location.hash = '' })

/** Полный стандартный текст бота, записанный переменными: так он стоит в поле, пока у клиники нет своего. */
const FULL_RU = 'Здравствуйте, {имя}! 👋 Напоминаем: {когда} приём у стоматолога 🦷 {кнопки}\n📍 Адрес: {адрес}\n{клиника}'
const FULL_KY = 'Саламатсызбы, {имя}! 👋 Эскертебиз: {когда} тиш дарыгеринин кабыл алуусу 🦷 {кнопки}\n📍 Дарек: {адрес}\n{клиника}'

const count = (text: string | null, part: string) => (text ?? '').split(part).length - 1

test('поле сразу с полным сообщением, которое уходит сейчас; без правок сохраняется пусто (стандартный)', async () => {
  const saved = backend()
  renderApp()
  openItem('reminder')
  const field = await screen.findByRole('textbox', { name: 'Текст по-русски' })
  expect(field).toHaveValue(FULL_RU)
  // Предпросмотр — ровно стандартный текст бота: адрес и подпись по одному разу
  const telegram = screen.getByRole('figure', { name: 'Telegram' })
  const bubble = telegram.querySelector('.reminder-bubble')!.textContent
  expect(bubble).toBe('Здравствуйте, Айгуль! 👋 Напоминаем: 12.11.2026 10:00 приём у стоматолога 🦷 Нажмите кнопку ниже: «Приду» или «Нужно перенести».'
    + '\n📍 Адрес: Бишкек, ул. Тестовая 1\nСтоматология «Тест»')
  // В WhatsApp кнопок нет: {кнопки} пустая, вместо неё «Ответьте 1 — приду…»
  expect(screen.getByRole('figure', { name: 'WhatsApp' })).not.toHaveTextContent('Нажмите кнопку')

  await userEvent.click(screen.getByRole('button', { name: 'Кыргызский' }))
  expect(screen.getByRole('textbox', { name: 'Текст по-кыргызски' })).toHaveValue(FULL_KY)
  const ky = screen.getByRole('figure', { name: 'Telegram' }).querySelector('.reminder-bubble')!.textContent
  expect(ky).toContain('Төмөндөгү баскычты басыңыз')
  expect(count(ky, '📍 Дарек: Бишкек, ул. Тестовая 1')).toBe(1)
  expect(count(ky, 'Стоматология «Тест»')).toBe(1)

  // Лишний пробел и пустая строка — всё ещё стандартный: сохранять нечего (уйдёт пусто — стандартный бота)
  await userEvent.click(screen.getByRole('button', { name: 'Русский' }))
  await userEvent.type(screen.getByRole('textbox', { name: 'Текст по-русски' }), '{Enter} ')
  expect(screen.queryByRole('button', { name: 'Сохранить' })).not.toBeInTheDocument()
  // Одна правка — есть что сохранять; вернули стандартный — снова пусто
  await userEvent.type(screen.getByRole('textbox', { name: 'Текст по-русски' }), 'Ждём!')
  expect(screen.getByRole('button', { name: 'Сохранить' })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Вернуть стандартный текст' }))
  expect(screen.queryByRole('button', { name: 'Сохранить' })).not.toBeInTheDocument()
  expect(saved).toEqual([])
})

test('поправили полный текст — в предпросмотре адрес и подпись не удваиваются, сохраняется целиком', async () => {
  const saved = backend()
  renderApp()
  openItem('reminder')
  const field = await screen.findByRole('textbox', { name: 'Текст по-русски' }) as HTMLTextAreaElement
  field.setSelectionRange(0, 'Здравствуйте'.length)
  await userEvent.type(field, 'Добрый день', { initialSelectionStart: 0, initialSelectionEnd: 'Здравствуйте'.length })
  const edited = FULL_RU.replace('Здравствуйте', 'Добрый день')
  expect(field).toHaveValue(edited)
  const bubble = screen.getByRole('figure', { name: 'Telegram' }).querySelector('.reminder-bubble')!.textContent
  expect(bubble).toMatch(/^Добрый день, Айгуль!/)
  expect(count(bubble, '📍 Адрес: Бишкек, ул. Тестовая 1')).toBe(1)
  expect(count(bubble, 'Стоматология «Тест»')).toBe(1)
  const whatsapp = screen.getByRole('figure', { name: 'WhatsApp' }).querySelector('.reminder-bubble')!.textContent
  expect(count(whatsapp, '📍 Адрес: Бишкек, ул. Тестовая 1')).toBe(1)
  expect(count(whatsapp, 'Стоматология «Тест»')).toBe(1)
  expect(whatsapp).not.toContain('Нажмите кнопку')

  await userEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
  expect(await screen.findByText('Текст напоминания сохранён')).toBeInTheDocument()
  // Свой русский — кыргызский стандартный в поле уходит как есть: кыргызоязычные получат то, что видно в поле
  expect(saved).toEqual([{ reminderTemplate: edited, reminderTemplateKy: FULL_KY }])
})

test('подпись не равна названию — {клиника} в поле нет, подпись бот допишет сам (один раз)', async () => {
  backend({ ...SETTINGS, clinicSignature: '— ваша клиника Тест' })
  renderApp()
  openItem('reminder')
  const field = await screen.findByRole('textbox', { name: 'Текст по-русски' })
  expect(field).toHaveValue('Здравствуйте, {имя}! 👋 Напоминаем: {когда} приём у стоматолога 🦷 {кнопки}\n📍 Адрес: {адрес}')
  const bubble = screen.getByRole('figure', { name: 'Telegram' }).querySelector('.reminder-bubble')!.textContent
  expect(bubble).toMatch(/\n📍 Адрес: Бишкек, ул\. Тестовая 1\n— ваша клиника Тест$/)
  expect(bubble).not.toContain('Стоматология «Тест»')
})

test('«Текст напоминания»: стандартный текст, вставка переменной в курсор, предпросмотр Telegram и WhatsApp, сохранение', async () => {
  const saved = backend()
  renderApp()
  openItem('reminder')
  const field = await screen.findByRole('textbox', { name: 'Текст по-русски' }) as HTMLTextAreaElement
  expect(field.value).toBe(FULL_RU)
  const telegram = screen.getByRole('figure', { name: 'Telegram' })
  // Стандартный текст бота — с «Нажмите кнопку ниже» и адресом с подписью
  expect(telegram).toHaveTextContent('Здравствуйте, Айгуль! 👋 Напоминаем: 12.11.2026 10:00 приём у стоматолога 🦷 Нажмите кнопку ниже')
  expect(telegram).toHaveTextContent('📍 Адрес: Бишкек, ул. Тестовая 1')
  expect(telegram).toHaveTextContent('👍 Приду')

  await userEvent.clear(field)
  await userEvent.type(field, 'Ждём вас  у врача {{врач}.')
  // Курсор между «вас» и «у»: вставка {когда} туда
  field.setSelectionRange(9, 9)
  await userEvent.click(within(screen.getByRole('group', { name: 'Вставить переменную' })).getByRole('button', { name: '＋ когда' }))
  expect(field.value).toBe('Ждём вас {когда} у врача {врач}.')
  expect(telegram).toHaveTextContent('Ждём вас 12.11.2026 10:00 у врача Айгерим Садыкова.')
  const whatsapp = screen.getByRole('figure', { name: 'WhatsApp' })
  expect(whatsapp).toHaveTextContent('Ответьте 1 — приду, 2 — перенести.')
  expect(whatsapp).toHaveTextContent('https://t.me/test_bot?start=c_test')
  expect(telegram).not.toHaveTextContent('t.me')

  await userEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
  expect(await screen.findByText('Текст напоминания сохранён')).toBeInTheDocument()
  expect(saved).toEqual([{ reminderTemplate: 'Ждём вас {когда} у врача {врач}.', reminderTemplateKy: FULL_KY }])
})

test('«Напоминание о приёме»: для справки — повтор и «⏰ Ждём вас» за 2 часа (их клиника не меняет)', async () => {
  backend()
  renderApp()
  openItem('reminder')
  expect(await screen.findByRole('heading', { name: 'Сообщения пациентам' })).toBeInTheDocument()
  expect(screen.getByRole('tab', { name: 'Напоминание о приёме' })).toHaveAttribute('aria-selected', 'true')
  const others = await screen.findByRole('region', { name: 'Другие сообщения о приёме' })
  expect(within(others).getByRole('figure', { name: 'За 2 часа до приёма' }))
    .toHaveTextContent('⏰ Ждём вас сегодня в 10:00 на приёме у стоматолога 😊 📍 Адрес: Бишкек, ул. Тестовая 1')
  expect(within(others).getByRole('figure', { name: 'Повторное напоминание' }))
    .toHaveTextContent('Здравствуйте, Айгуль! 👋 Ещё раз напоминаем о приёме у стоматолога 🦷 🗓 12.11.2026 10:00 👨‍⚕️ Врач:')
})

test('неизвестная переменная — ошибка и сохранить нельзя; без {когда} — предупреждение', async () => {
  backend({ ...SETTINGS, reminderTemplate: 'Ждём {когда}' })
  renderApp()
  openItem('reminder')
  const field = await screen.findByRole('textbox', { name: 'Текст по-русски' })
  await userEvent.clear(field)
  await userEvent.type(field, 'Привет, {{name}!')
  expect(screen.getByRole('alert')).toHaveTextContent('Tish не знает переменную {name}')
  expect(field).toHaveAttribute('aria-invalid', 'true')
  expect(screen.getByRole('button', { name: 'Сохранить' })).toBeDisabled()
  expect(screen.getByText(/пациент не узнает, когда приём/)).toBeInTheDocument()
  // Незакрытая скобка — понятным сообщением, сохранить нельзя
  await userEvent.clear(field)
  await userEvent.type(field, 'Ждём {{когда} у {{врач')
  expect(screen.getByRole('alert')).toHaveTextContent('Скобка не закрыта: «{врач»')
  expect(screen.getByRole('button', { name: 'Сохранить' })).toBeDisabled()
})

test('«Как увидит пациент» — сразу под полем, на вымышленном пациенте', async () => {
  backend()
  renderApp()
  openItem('reminder')
  const preview = await screen.findByRole('region', { name: 'Как увидит пациент' })
  expect(within(preview).getByRole('figure', { name: 'Telegram' })).toHaveTextContent('Здравствуйте, Айгуль!')
  expect(preview).toHaveTextContent('{имя} → «Айгуль»')
  expect(screen.getByRole('button', { name: 'Вернуть стандартный текст' })).toBeDisabled()
})

test('«Вернуть стандартный текст» — сохраняется пусто; кыргызский пустой — уйдёт русский текст клиники', async () => {
  const saved = backend({ ...SETTINGS, reminderTemplate: 'Ждём {когда}' })
  renderApp()
  openItem('reminder')
  await userEvent.click(await screen.findByRole('button', { name: 'Кыргызский' }))
  expect(screen.getByRole('textbox', { name: 'Текст по-кыргызски' })).toHaveValue('')
  expect(screen.getByText('Кыргызоязычным пациентам уйдёт русский текст клиники.')).toBeInTheDocument()
  // Пусто по-кыргызски — бот шлёт русский текст клиники, и {когда} по-русски
  expect(screen.getByRole('figure', { name: 'Telegram' })).toHaveTextContent('Ждём 12.11.2026 10:00')
  expect(screen.getByRole('figure', { name: 'Telegram' })).toHaveTextContent('👍 Келем')

  await userEvent.click(screen.getByRole('button', { name: 'Русский' }))
  await userEvent.click(screen.getByRole('button', { name: 'Вернуть стандартный текст' }))
  expect(screen.getByRole('textbox', { name: 'Текст по-русски' })).toHaveValue(FULL_RU)
  await userEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
  expect(await screen.findByText('Текст напоминания сохранён')).toBeInTheDocument()
  expect(saved).toEqual([{}])
})

test('не админ пункта не видит', async () => {
  backend(SETTINGS, { ...me, admin: false })
  renderApp()
  openItem('')
  const tabs = await findSubs('Настройки')
  expect(tabs.get('Документы для пациента')).toBeInTheDocument()
  expect(tabs.query(/Сообщения пациентам/)).not.toBeInTheDocument()
})

test('«Номер в напоминаниях»: по умолчанию клиники; «Номер врача приёма» сохраняется сразу, предпросмотр — с номером врача', async () => {
  const sent: unknown[] = []
  backend({ ...SETTINGS, reminderTemplate: 'Ждём {когда}. Телефон: {телефон}', doctorPhones: { 1: '+996 700 123 456' } })
  server.use(http.put('*/api/clinic/reminder-contact', async ({ request }) => {
    const body = await request.json() as Schemas['ClinicControllerReminderContactRequest']
    sent.push(body)
    return HttpResponse.json(body)
  }))
  renderApp()
  openItem('reminder')
  const box = await screen.findByRole('region', { name: 'Номер в напоминаниях' })
  expect(within(box).getByRole('radio', { name: /Номер клиники/ })).toBeChecked()
  expect(within(box).getByRole('status')).toHaveTextContent('В напоминание уйдёт: +996 555 000 000 — номер клиники.')
  expect(screen.getByRole('figure', { name: 'Telegram' })).toHaveTextContent('Телефон: +996 555 000 000')

  await userEvent.click(within(box).getByRole('radio', { name: /Номер врача приёма/ }))
  expect(sent).toEqual([{ reminderContact: 'DOCTOR' }])
  await waitFor(() => expect(within(box).getByRole('status')).toHaveTextContent('+996 700 123 456 — номер врача Айгерим Садыкова.'))
  expect(screen.getByRole('figure', { name: 'Telegram' })).toHaveTextContent('Телефон: +996 700 123 456')
  expect(screen.getByRole('figure', { name: 'WhatsApp' })).toHaveTextContent('Телефон: +996 700 123 456')
  expect(screen.getByRole('figure', { name: 'За 2 часа до приёма' })).toHaveTextContent('позвоните, пожалуйста: +996 700 123 456')
  // У второго врача номера нет — подсказка, что его пациентам уйдёт номер клиники
  expect(box).toHaveTextContent('Без «Телефона для пациентов»: Дастан Т. — их пациентам уйдёт номер клиники.')
  // Где ещё уходит номер врача: долг одного врача, памятка, квитанция, план, приглашение вернуться
  expect(box).toHaveTextContent('напоминание о долге (если весь долг — за приёмы этого врача)')
  expect(box).toHaveTextContent('памятка после процедуры («Телефон врача»), квитанция, план лечения и приглашение вернуться')
})

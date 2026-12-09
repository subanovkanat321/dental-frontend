import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, openItem, renderApp } from '../test/fixtures'
import { server } from '../test/server'

/**
 * «Настройки → Главное» (2026-11-30, владелец: «настройки — удобнее, для пользования — просто»): первый экран — часы работы,
 * услуги и цены, напоминания пациентам (вкл/выкл и когда), сообщения пациентам; остальное — свёрнуто в «Дополнительно».
 * Данные вымышленные.
 */

type Auto = Schemas['AutoRemindersControllerAutoRemindersView']
type Me = Schemas['BookingViewsMe']

afterEach(() => { window.location.hash = '' })

function autoBackend(start: Auto = { enabled: true, hour: 19, minute: 0, hours: [12, 15, 19], prepTip: true, aftercareTips: false, twoDays: false, anamnesis: false, installmentReminders: false }) {
  const sent: Schemas['AutoRemindersControllerAutoRemindersRequest'][] = []
  let now = start
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/clinic/auto-reminders', () => HttpResponse.json(now)),
    http.put('*/api/clinic/auto-reminders', async ({ request }) => {
      const body = await request.json() as Schemas['AutoRemindersControllerAutoRemindersRequest']
      sent.push(body)
      now = { ...now, enabled: body.enabled, hour: body.hour ?? now.hour, prepTip: body.prepTip ?? now.prepTip, aftercareTips: body.aftercareTips ?? now.aftercareTips, twoDays: body.twoDays ?? now.twoDays, anamnesis: body.anamnesis ?? now.anamnesis }
      return HttpResponse.json(now)
    }),
  )
  return sent
}

test('#/settings — «Главное»: часы, прайс, напоминания, сообщения пациентам; остальное — в «Дополнительно»', async () => {
  autoBackend()
  window.location.hash = '/settings'
  renderApp()
  expect(await screen.findByRole('heading', { name: 'Главное' })).toBeInTheDocument()
  expect(await screen.findByRole('form', { name: 'Часы клиники' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /Прайс клиники/ })).toHaveAttribute('href', '#/clinic/services')
  const messages = screen.getByRole('region', { name: 'Сообщения пациентам' })
  expect(await within(messages).findByRole('link', { name: /Оценка приёма.*через 2 часа после приёма/ }))
    .toHaveAttribute('href', '#/settings/messages/reviews')
  expect(within(messages).getByRole('link', { name: /Напоминание о долге/ })).toHaveAttribute('href', '#/settings/messages/debt')
  expect(await within(messages).findByRole('link', { name: /Позвать снова автоматически.*выключено/ })).toBeInTheDocument()

  const more = screen.getByRole('region', { name: 'Дополнительно' })
  expect(within(more).queryByRole('link', { name: /Документы для пациента/ })).not.toBeInTheDocument()
  await userEvent.click(within(more).getByRole('button', { name: /Дополнительно/ }))
  expect(within(more).getByRole('link', { name: /Документы для пациента/ })).toHaveAttribute('href', '#/settings/documents')
  expect(within(more).queryByRole('link', { name: /^Главное/ })).not.toBeInTheDocument()
})

test('«Напоминания пациентам»: переключатель и время накануне — сохраняются сразу', async () => {
  const sent = autoBackend()
  openItem('main')
  renderApp()
  const box = await screen.findByRole('region', { name: 'Напоминания пациентам' })
  const toggle = await within(box).findByRole('switch', { name: 'Напоминать накануне приёма' })
  expect(toggle).toBeChecked()
  expect(within(box).getByRole('button', { name: '19:00' })).toHaveAttribute('aria-pressed', 'true')

  await userEvent.click(within(box).getByRole('button', { name: '15:00' }))
  await waitFor(() => expect(sent).toEqual([{ enabled: true, hour: 15 }]))
  await waitFor(() => expect(within(box).getByRole('button', { name: '15:00' })).toHaveAttribute('aria-pressed', 'true'))

  await userEvent.click(toggle)
  await waitFor(() => expect(sent.at(-1)).toEqual({ enabled: false }))
  expect(await within(box).findByRole('status')).toHaveTextContent('Бот сам не напоминает')
  expect(within(box).queryByRole('button', { name: '15:00' })).not.toBeInTheDocument()
})

test('не руководитель: напоминания видно, но не меняются; сообщений пациентам нет', async () => {
  autoBackend()
  const doctor: Me = { ...me, admin: false, doctorId: 2 }
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(doctor)))
  openItem('main')
  renderApp()
  const box = await screen.findByRole('region', { name: 'Напоминания пациентам' })
  expect(await within(box).findByRole('switch', { name: 'Напоминать накануне приёма' })).toBeDisabled()
  expect(box).toHaveTextContent('Меняет руководитель клиники.')
  expect(screen.queryByRole('region', { name: 'Сообщения пациентам' })).not.toBeInTheDocument()
})

test('частная практика: в «Пациенты и скидки» нет «Скидок» — врач один, решает сам', async () => {
  const solo: Me = { ...me, doctors: [me.doctors![0]!] }
  server.use(http.get('*/api/patient/me', () => HttpResponse.json(solo)))
  openItem('patients')
  renderApp()
  expect(await screen.findByRole('heading', { name: 'Пациенты и скидки' }, { timeout: 5000 })).toBeInTheDocument()
  // Видна одна вкладка («Метки») — ряда вкладок нет
  await waitFor(() => expect(screen.queryByRole('tab', { name: 'Скидки' })).not.toBeInTheDocument())
  // По адресу — открывается
  openItem('patients/discounts')
  expect(await screen.findByRole('tab', { name: 'Скидки' })).toHaveAttribute('aria-selected', 'true')
})

test('«Памятка перед первым визитом» в «Напоминаниях пациентам»: включена по умолчанию, выключается сразу', async () => {
  const sent = autoBackend()
  openItem('main')
  renderApp()
  const box = await screen.findByRole('region', { name: 'Напоминания пациентам' })
  const tip = await within(box).findByRole('switch', { name: 'Памятка перед первым визитом' })
  expect(tip).toBeChecked()
  await userEvent.click(tip)
  await waitFor(() => expect(sent).toEqual([{ enabled: true, prepTip: false }]))
  await waitFor(() => expect(within(box).getByRole('switch', { name: 'Памятка перед первым визитом' })).not.toBeChecked())
})

test('«Советы по уходу после лечения»: выключены по умолчанию, включаются сразу', async () => {
  const sent = autoBackend()
  openItem('main')
  renderApp()
  const box = await screen.findByRole('region', { name: 'Напоминания пациентам' })
  const tips = await within(box).findByRole('switch', { name: 'Советы по уходу после лечения' })
  expect(tips).not.toBeChecked()
  await userEvent.click(tips)
  await waitFor(() => expect(sent).toEqual([{ enabled: true, aftercareTips: true }]))
  await waitFor(() => expect(within(box).getByRole('switch', { name: 'Советы по уходу после лечения' })).toBeChecked())
})

test('«Ещё и за 2 дня»: выключено по умолчанию, включается сразу; при выключенных напоминаниях не показываем', async () => {
  const sent = autoBackend()
  window.location.hash = '/settings'
  renderApp()
  const box = await screen.findByRole('region', { name: 'Напоминания пациентам' })
  const two = await within(box).findByRole('switch', { name: 'Ещё и за 2 дня' })
  expect(two).not.toBeChecked()
  await userEvent.click(two)
  await waitFor(() => expect(sent).toEqual([{ enabled: true, twoDays: true }]))
  await waitFor(() => expect(within(box).getByRole('switch', { name: 'Ещё и за 2 дня' })).toBeChecked())

  await userEvent.click(within(box).getByRole('switch', { name: 'Напоминать накануне приёма' }))
  await waitFor(() => expect(within(box).queryByRole('switch', { name: 'Ещё и за 2 дня' })).not.toBeInTheDocument())
})

test('«🎁 Бонусы как в супермаркете»: руководителю, пока бонусы выключены; «Не сейчас» — больше не показываем', async () => {
  window.localStorage.removeItem('tish.bonuses-prompt.dismissed')
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json(me)),
    http.get('*/api/clinic/cashback', () => HttpResponse.json({ enabled: false, earnPercent: 5, spendPercent: 30 } satisfies Schemas['CashbackSettings'])),
  )
  window.location.hash = '/settings'
  const { unmount } = renderApp()
  const tip = await screen.findByRole('complementary', { name: 'Подсказка: бонусы пациентам' })
  expect(within(tip).getByRole('link', { name: 'Включить бонусы' })).toHaveAttribute('href', '#/settings/attract/cashback')
  await userEvent.click(within(tip).getByRole('button', { name: 'Не сейчас' }))
  expect(screen.queryByRole('complementary', { name: 'Подсказка: бонусы пациентам' })).not.toBeInTheDocument()
  unmount()
  window.location.hash = '/settings'
  renderApp()
  await screen.findByRole('heading', { name: 'Главное' })
  expect(screen.queryByRole('complementary', { name: 'Подсказка: бонусы пациентам' })).not.toBeInTheDocument()
  window.localStorage.removeItem('tish.bonuses-prompt.dismissed')
})

test('«Анкета до визита»: выключена по умолчанию, включается сразу', async () => {
  const sent = autoBackend()
  openItem('main')
  renderApp()
  const box = await screen.findByRole('region', { name: 'Напоминания пациентам' })
  const anamnesis = await within(box).findByRole('switch', { name: 'Анкета до визита' })
  expect(anamnesis).not.toBeChecked()
  await userEvent.click(anamnesis)
  await waitFor(() => expect(sent).toEqual([{ enabled: true, anamnesis: true }]))
  await waitFor(() => expect(within(box).getByRole('switch', { name: 'Анкета до визита' })).toBeChecked())
})

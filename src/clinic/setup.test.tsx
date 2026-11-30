import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { me, renderApp } from '../test/fixtures'
import { server } from '../test/server'
import { waitForSlow } from '../test/wait'
import { SETUP_HINT_CLOSED } from './setupSteps'

/** «Что настроить»: строка над расписанием и список в «О клинике». Клиники и врачи — вымышленные. */
const fresh = { brandName: 'Новая', listed: false, settingUp: false, ownHours: true, workStart: '09:00:00', workEnd: '18:00:00',
  workDays: ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'],
  independentDoctors: false, separateSupplies: false, recallMonths: 6 } satisfies Schemas['ClinicView']

const onlyMe = [{ id: 1, fullName: 'Айгерим', active: true, telegramLinked: true }] satisfies Schemas['BookingViewsMe']['doctors']

function backend(clinic: Schemas['ClinicView'], doctors: Schemas['BookingViewsMe']['doctors'] = onlyMe) {
  const sent: { body?: Schemas['ClinicControllerRequest'] } = {}
  server.use(
    http.get('*/api/patient/me', () => HttpResponse.json({ ...me, doctors, clinic: sent.body ? { ...clinic, listed: true, settingUp: false } : clinic })),
    http.get('*/api/clinic', () => HttpResponse.json(clinic)),
    http.get('*/api/service-types', () => HttpResponse.json([
      { id: 1, name: 'Осмотр', durationMinutes: 30, active: true },
    ] satisfies Schemas['ServiceTypeView'][])),
    http.put('*/api/clinic', async ({ request }) => {
      sent.body = await request.json() as Schemas['ClinicControllerRequest']
      return HttpResponse.json({ ...clinic, listed: true, settingUp: false } satisfies Schemas['ClinicView'])
    }),
  )
  return sent
}

afterEach(() => {
  localStorage.removeItem(SETUP_HINT_CLOSED)
  window.location.hash = '/schedule'
})

test('зарегистрировался сам: над расписанием настроечных плашек нет; в «Настройках» — строка «Что настроить · осталось 2»', async () => {
  backend(fresh)
  const user = userEvent.setup()
  const first = renderApp()
  // Главный экран — расписание без «Что настроить» (2026-11-30, владелец: «быстрее блокнота»)
  await screen.findByRole('group', { name: 'Требует внимания' })
  await new Promise((r) => setTimeout(r, 300))
  expect(screen.queryByRole('region', { name: 'Что настроить' })).not.toBeInTheDocument()
  first.unmount()
  window.location.hash = '/settings'
  renderApp()
  const hint = await screen.findByRole('region', { name: 'Что настроить' })
  await waitForSlow(() => expect(hint).toHaveTextContent('Что настроить · осталось 2'))
  // Отдельной плашки «Заполните „О клинике“» нет — это пункт строки (2026-11-30)
  expect(screen.queryByText(/Заполните «О клинике»/)).not.toBeInTheDocument()
  // Большого блока и кнопки над расписанием нет — расписание видно
  expect(screen.queryByRole('region', { name: 'Настройка клиники' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Показать пациентам' })).not.toBeInTheDocument()
  // Раскрыли: часы ✓, цены ✗, «О клинике» ✗, коллеги и приложение — по желанию (не в счёт «осталось»)
  await user.click(within(hint).getByText(/Что настроить/))
  const steps = within(hint).getAllByRole('listitem')
  expect(steps[0]).toHaveTextContent('✓Часы работы — Пн–Сб, 09:00–18:00')
  expect(steps[1]).toHaveTextContent('✗Услуги с ценами')
  expect(steps[2]).toHaveTextContent('✗О клинике — Название клиники или ИП')
  expect(steps[3]).toHaveTextContent('+Пригласите коллег (если есть) — Врачи, регистратура, ассистенты')
  expect(within(steps[3]!).getByLabelText('по желанию')).toBeInTheDocument()
  expect(steps[4]).toHaveTextContent('+Установите приложение')
  await user.click(within(hint).getByRole('button', { name: 'Установите приложение' }))
  await waitForSlow(() => expect(window.location.hash).toBe('#/me/install'))
})

test('приложение ставили в этом браузере (открыли во вкладке) — «Установите приложение» уже ✓', async () => {
  backend(fresh)
  localStorage.setItem('tish.app.installed', '1')
  const user = userEvent.setup()
  window.location.hash = '/settings'
  renderApp()
  const hint = await screen.findByRole('region', { name: 'Что настроить' })
  await waitForSlow(() => expect(hint).toHaveTextContent('Что настроить · осталось 2'))
  await user.click(within(hint).getByText(/Что настроить/))
  expect(within(hint).getAllByRole('listitem')[4]).toHaveTextContent('✓Установите приложение — Tish уже на экране')
  localStorage.removeItem('tish.app.installed')
})

test('✕ скрывает строку и помнит это на устройстве', async () => {
  backend(fresh)
  const user = userEvent.setup()
  window.location.hash = '/settings'
  const first = renderApp()
  const hint = await screen.findByRole('region', { name: 'Что настроить' })
  await user.click(within(hint).getByRole('button', { name: 'Скрыть «Что настроить»' }))
  expect(screen.queryByRole('region', { name: 'Что настроить' })).not.toBeInTheDocument()
  expect(localStorage.getItem(SETUP_HINT_CLOSED)).toBe('1')
  first.unmount()
  renderApp()
  await screen.findByRole('navigation', { name: 'Разделы' })
  await new Promise((r) => setTimeout(r, 300))
  expect(screen.queryByRole('region', { name: 'Что настроить' })).not.toBeInTheDocument()
})

test('клиника с платформы ещё не показана пациентам: в «Настройках» — пункт, кнопка — в «О клинике»', async () => {
  const sent = backend({ ...fresh, settingUp: true }, [...onlyMe, { id: 2, fullName: 'Дастан', active: true, telegramLinked: true }])
  const user = userEvent.setup()
  window.location.hash = '/settings'
  renderApp()
  const hint = await screen.findByRole('region', { name: 'Что настроить' })
  expect(hint).toHaveTextContent('клиника не видна пациентам')
  expect(screen.queryByRole('button', { name: 'Показать пациентам' })).not.toBeInTheDocument()
  await user.click(within(hint).getByText(/Что настроить/))
  await user.click(within(hint).getByRole('button', { name: '«О клинике» → «Показать пациентам»' }))
  const card = await screen.findByRole('region', { name: 'Настройка клиники' })
  expect(card).toHaveTextContent('Клиника пока не видна пациентам')
  expect(within(card).getAllByRole('listitem')[3]).toHaveTextContent('✓Пригласите коллег (если есть) — Врачей: 2')
  const show = within(card).getByRole('button', { name: 'Показать пациентам' })
  await waitForSlow(() => expect(show).toBeEnabled())
  await user.click(show)
  await waitForSlow(() => expect(sent.body?.listed).toBe(true))
  expect(sent.body?.brandName).toBe('Новая')
  window.location.hash = '/schedule'
})

test('без работающего врача — пункт «Врачи», «Показать пациентам» выключена; не админу — ничего', async () => {
  backend({ ...fresh, settingUp: true }, [{ id: 1, fullName: 'Айгерим', active: false, telegramLinked: true }])
  window.location.hash = '/settings/about'
  const first = renderApp()
  const card = await screen.findByRole('region', { name: 'Настройка клиники' })
  expect(card).toHaveTextContent('✗Врачи — Добавьте хотя бы одного врача')
  expect(within(card).getByRole('button', { name: 'Показать пациентам' })).toBeDisabled()
  expect(card).toHaveTextContent('сначала добавьте врача')
  first.unmount()
  window.location.hash = '/schedule'

  server.use(http.get('*/api/patient/me', () => HttpResponse.json({ ...me, admin: false, clinic: fresh })))
  renderApp()
  await screen.findByRole('group', { name: 'Требует внимания' })
  expect(screen.queryByRole('region', { name: 'Что настроить' })).not.toBeInTheDocument()
})

test('демо-клиника: «Что настроить» гостю не показываем — клиника уже заполнена', async () => {
  backend(fresh)
  document.cookie = 'tish_demo=owner; path=/'
  try {
    renderApp()
    await screen.findByRole('group', { name: 'Требует внимания' })
    expect(screen.queryByRole('region', { name: 'Что настроить' })).not.toBeInTheDocument()
  } finally {
    document.cookie = 'tish_demo=; path=/; max-age=0'
  }
})

test('обязательное сделано (часы, цены, «О клинике») — строки нет, хотя коллег и приложения нет: они по желанию', async () => {
  backend({ ...fresh, legalName: 'ИП Тестова', address: 'ул. Тестовая, 1' })
  server.use(http.get('*/api/service-types', () => HttpResponse.json([
    { id: 1, name: 'Осмотр', durationMinutes: 30, priceSom: 500, active: true },
  ] satisfies Schemas['ServiceTypeView'][])))
  window.location.hash = '/settings'
  renderApp()
  await screen.findByRole('navigation', { name: 'Разделы' })
  await new Promise((r) => setTimeout(r, 500))
  expect(screen.queryByRole('region', { name: 'Что настроить' })).not.toBeInTheDocument()
})

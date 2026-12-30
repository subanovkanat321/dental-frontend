import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { startButtonIcons } from '../../lib/buttonIcons'
import { renderApp } from '../../test/fixtures'
import { inTelegram, onComputer, openAt, patientBooking, patientMe, patientPlan, patientServer } from '../../test/patient'

/** Оболочка: «таблетка» и «Ещё» на телефоне, меню слева на компьютере, адрес и «Назад». */
beforeEach(() => openAt('/me'))
afterEach(() => { vi.unstubAllGlobals(); openAt('/'); delete window.Telegram })

const menu = () => screen.findByRole('navigation', { name: 'Разделы' })
const names = (nav: HTMLElement) => within(nav).getAllByRole('link').map((a) => a.getAttribute('aria-label') ?? a.textContent)
const debt = { appointmentId: 1, startAt: '2026-11-01T06:00:00Z', clinicId: 1, clinicName: 'Тест', serviceName: 'Осмотр', chargeSom: 5000, paidSom: 0, debtSom: 5000, payments: [] }

test('телефон: внизу пять кнопок, «＋» — запись; в «Ещё» — остальные разделы, без повторов вкладок и профиля', async () => {
  patientServer({ me: patientMe({ patientLogin: true, booking: patientBooking() }) })
  const user = userEvent.setup()
  renderApp()
  const tabs = await menu()
  expect(names(tabs)).toEqual(['Главная', 'Приёмы', 'Записаться', 'Семья', 'Ещё'])
  expect(within(tabs).getByRole('link', { name: 'Главная' })).toHaveAttribute('aria-current', 'page')
  await user.click(within(tabs).getByRole('link', { name: 'Ещё' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Ещё' })).toBeInTheDocument()
  const tiles = screen.getAllByRole('navigation', { name: 'Разделы' })[0]!
  expect(within(tiles).getAllByRole('link').map((a) => a.querySelector('strong')?.textContent)).toEqual(['Лечение', 'Оплаты и документы', 'Бонусы', 'Чистка зубов', 'Клиники и врачи'])
  // Раздел из «Ещё» открыт — подсвечено «Ещё»: другой его кнопки внизу нет
  await user.click(within(tiles).getByRole('link', { name: /^Лечение/ }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Лечение' })).toBeInTheDocument()
  expect(within(await menu()).getByRole('link', { name: 'Ещё' })).toHaveAttribute('aria-current', 'page')
  await waitFor(() => expect(document.title).toBe('Лечение — Стоматология «Тест»'))
  // Профиль — кружком в шапке
  await user.click(screen.getByRole('link', { name: 'Профиль' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Профиль' })).toBeInTheDocument()
  expect(within(await menu()).queryAllByRole('link', { current: 'page' })).toHaveLength(0)
})

test('во время записи подсвечен «＋»; «Назад» браузера возвращает туда, откуда записывались', async () => {
  patientServer({ me: patientMe({ patientLogin: true, booking: patientBooking() }) })
  const user = userEvent.setup()
  renderApp()
  await user.click(within(await menu()).getByRole('link', { name: 'Семья' }))
  expect(await screen.findByRole('heading', { level: 1, name: /^Семья/ })).toBeInTheDocument()
  await user.click(within(await menu()).getByRole('link', { name: 'Записаться' }))
  expect(await screen.findByRole('heading', { name: 'Запись к стоматологу' })).toBeInTheDocument()
  expect(within(await menu()).getByRole('link', { name: 'Записаться' })).toHaveAttribute('aria-current', 'page')
  expect(within(await menu()).getByRole('link', { name: 'Семья' })).not.toHaveAttribute('aria-current')
  await waitFor(() => expect(window.location.hash).toBe('#/book'))
  window.history.back()
  expect(await screen.findByRole('heading', { level: 1, name: /^Семья/ })).toBeInTheDocument()
})

test('открыли приём по ссылке — «Назад» есть и ведёт к списку приёмов, а не из приложения', async () => {
  openAt('/me#/visit/30')
  patientServer({ me: patientMe({ patientLogin: true, booking: patientBooking() }) })
  renderApp()
  expect(await screen.findByRole('heading', { level: 1, name: 'Ваша запись' })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Назад' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Приёмы' })).toBeInTheDocument()
})

test('компьютер: все разделы сразу в меню слева, с числами приёмов, планов и долгов; «Ещё» не нужно; «Выйти» — внизу', async () => {
  onComputer()
  patientServer({ me: patientMe({ patientLogin: true, booking: patientBooking() }), plans: [patientPlan()], papers: { payments: [debt] } })
  renderApp()
  const side = await menu()
  expect(within(side).getAllByRole('link').map((a) => a.querySelector('.pa-nav-name')?.textContent)).toEqual(
    ['Главная', 'Приёмы', 'Семья', 'Лечение', 'Оплаты и документы', 'Бонусы', 'Чистка зубов', 'Клиники и врачи', 'Профиль'])
  await waitFor(() => expect(within(side).getByRole('link', { name: /^Оплаты/ })).toHaveTextContent('Оплаты и документы1'))
  expect(within(side).getByRole('link', { name: /^Приёмы/ })).toHaveTextContent('Приёмы1')
  expect(within(side).getByRole('link', { name: /^Лечение/ })).toHaveTextContent('Лечение1')
  expect(within(side).queryByRole('link', { name: /Ещё/ })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Выйти' })).toBeInTheDocument()
  expect(screen.getAllByRole('button', { name: 'Записаться' }).length).toBeGreaterThan(0)
})

test('в Telegram «Выйти» нет: вход — сам Telegram; кнопки со своими значками эмодзи не получают', async () => {
  inTelegram()
  onComputer()
  patientServer({ me: patientMe({ booking: patientBooking() }) })
  const stop = startButtonIcons(document.body)
  renderApp()
  await menu()
  expect(screen.queryByRole('button', { name: 'Выйти' })).not.toBeInTheDocument()
  await screen.findByRole('button', { name: 'Перенести' })
  // Наблюдатель за страницей срабатывает следующим тиком
  await new Promise((done) => { setTimeout(done, 50) })
  expect(document.querySelectorAll('.pa [data-ico], .pa [data-tone]')).toHaveLength(0)
  stop()
})

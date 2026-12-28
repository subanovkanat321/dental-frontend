import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { renderApp } from '../../test/fixtures'
import { inTelegram, openAt, patientMe, patientServer } from '../../test/patient'
import { server } from '../../test/server'

/** «Профиль»: свои данные, язык и оформление, выход. Люди вымышленные. */
beforeEach(() => openAt('/my#/profile'))
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); openAt('/'); delete window.Telegram })

test('имя и телефон; тема меняется сразу; семьи здесь нет — она отдельным разделом', async () => {
  patientServer({ me: patientMe({ patientLogin: true }) })
  const user = userEvent.setup()
  renderApp()
  const mine = await screen.findByRole('region', { name: 'Мои данные' })
  expect(within(mine).getByLabelText('Имя')).toHaveValue('Жылдыз Тестова')
  expect(within(mine).getByText('+996 700 111 222')).toBeInTheDocument()
  const look = screen.getByRole('region', { name: 'Язык и оформление' })
  await user.click(within(look).getByRole('button', { name: 'Тёмная' }))
  expect(document.documentElement.dataset.theme).toBe('dark')
  await user.click(within(look).getByRole('button', { name: 'Светлая' }))
  expect(document.documentElement.dataset.theme).toBe('light')
  expect(screen.queryByText('Айсулуу Тестова')).not.toBeInTheDocument()
})

test('меняет имя — уходит PUT /profile, «Сохранить» — только при изменении', async () => {
  const sent: unknown[] = []
  patientServer({ me: patientMe({ patientLogin: true }) })
  server.use(http.put('*/api/patient/profile', async ({ request }) => {
    sent.push(await request.json())
    return new HttpResponse(null, { status: 204 })
  }))
  const user = userEvent.setup()
  renderApp()
  const save = await screen.findByRole('button', { name: 'Сохранить' })
  expect(save).toBeDisabled()
  const name = screen.getByLabelText('Имя')
  await user.clear(name)
  await user.type(name, 'Жылдыз Новая')
  await user.click(save)
  await waitFor(() => expect(sent).toEqual([{ fullName: 'Жылдыз Новая' }]))
})

test('первый приём ещё впереди, карточки нет — имя только показываем', async () => {
  patientServer({ me: patientMe({ patientLogin: true, hasCard: false }) })
  renderApp()
  const mine = await screen.findByRole('region', { name: 'Мои данные' })
  expect(within(mine).queryByLabelText('Имя')).not.toBeInTheDocument()
  expect(within(mine).queryByRole('button', { name: 'Сохранить' })).not.toBeInTheDocument()
})

test('язык: по-кыргызски — весь экран сразу, выбор уходит на сервер', async () => {
  let lang: unknown = null
  patientServer({ me: patientMe({ patientLogin: true }) })
  server.use(http.put('*/api/patient/language', async ({ request }) => { lang = await request.json(); return new HttpResponse(null, { status: 204 }) }))
  const user = userEvent.setup()
  renderApp()
  await user.click(within(await screen.findByRole('region', { name: 'Язык и оформление' })).getByRole('button', { name: 'Кыргызча' }))
  expect(await screen.findByRole('region', { name: 'Менин маалыматым' })).toBeInTheDocument()
  await waitFor(() => expect(lang).toEqual({ lang: 'ky' }))
})

test('«Выйти на всех устройствах»: после подтверждения сервер гасит все входы, браузер — на страницу входа', async () => {
  let header: string | null = null
  patientServer({ me: patientMe({ patientLogin: true }) })
  server.use(http.post('*/api/patient/logout-all', ({ request }) => {
    header = request.headers.get('X-Dental-Web')
    return new HttpResponse(null, { status: 204 })
  }))
  const assign = vi.fn()
  vi.stubGlobal('location', { ...window.location, assign, reload: vi.fn() })
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
  renderApp()
  const button = await screen.findByRole('button', { name: 'Выйти на всех устройствах' })
  await userEvent.click(button)
  expect(header).toBeNull()
  await userEvent.click(button)
  await waitFor(() => expect(assign).toHaveBeenCalledWith('/my'))
  expect(header).toBe('1')
  expect(confirm).toHaveBeenCalledTimes(2)
})

test('в Telegram обычного выхода нет; «Выйти на всех устройствах» закрывает забытые браузеры, сам кабинет остаётся', async () => {
  inTelegram()
  let called = false
  patientServer()
  server.use(http.post('*/api/patient/logout-all', () => { called = true; return new HttpResponse(null, { status: 204 }) }))
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  renderApp()
  const exit = await screen.findByRole('region', { name: 'Вход' })
  expect(within(exit).queryByRole('button', { name: 'Выйти' })).not.toBeInTheDocument()
  await userEvent.click(within(exit).getByRole('button', { name: 'Выйти на всех устройствах' }))
  expect(await within(exit).findByText('Готово: кабинет закрыт во всех браузерах и в приложении.')).toBeInTheDocument()
  expect(called).toBe(true)
  // Удаление данных (App Store 5.1.1(v), Google Play) — в Telegram тоже
  expect(screen.getByRole('button', { name: 'Удалить мои данные' })).toBeInTheDocument()
})
